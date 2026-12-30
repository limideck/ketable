import type { DataTable, FieldSchema, FieldType, OptionColorKey, TableRecord } from '../src/types';

export interface AIStatus {
  configured: boolean;
  baseUrlOrigin: string | null;
  model: string | null;
  hasApiKey: boolean;
  providerHint: string;
}

interface AIConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

const VALID_FIELD_TYPES = new Set<FieldType>([
  'text',
  'longText',
  'select',
  'multiSelect',
  'owner',
  'date',
  'dateRange',
  'number',
  'rating',
  'progress',
  'checkbox',
  'url',
]);

const VALID_OPTION_COLORS: OptionColorKey[] = [
  'blue',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'violet',
  'cyan',
  'slate',
];

function validateBaseUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function readAIConfig(): AIConfig | null {
  const rawBase = process.env.AI_BASE_URL?.trim() || '';
  const model = process.env.AI_MODEL?.trim() || '';
  const apiKey = process.env.AI_API_KEY?.trim() || '';

  if (!rawBase || !model) return null;
  const parsed = validateBaseUrl(rawBase);
  if (!parsed) return null;

  // Normalize trailing slash (keep /v1 or custom prefix intact)
  const normalized = rawBase.replace(/\/+$/, '');
  return { baseUrl: normalized, apiKey, model };
}

function inferProviderHint(origin: string | null): string {
  if (!origin) return '未配置';
  if (origin.includes('11434') || origin.includes('ollama')) return 'Ollama 本地模型';
  if (origin.includes('deepseek')) return 'DeepSeek';
  if (origin.includes('siliconflow')) return 'SiliconFlow';
  if (origin.includes('openai.com')) return 'OpenAI';
  return 'OpenAI 兼容接口';
}

export function getAIStatus(): AIStatus {
  const rawBase = process.env.AI_BASE_URL?.trim() || '';
  const model = process.env.AI_MODEL?.trim() || null;
  const hasApiKey = Boolean(process.env.AI_API_KEY?.trim());
  const parsed = rawBase ? validateBaseUrl(rawBase) : null;
  const origin = parsed ? parsed.origin : null;

  return {
    configured: Boolean(parsed && model),
    baseUrlOrigin: origin,
    model,
    hasApiKey,
    providerHint: inferProviderHint(origin),
  };
}

export class AIConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function callChatCompletion(
  systemPrompt: string,
  userPrompt: string,
  options?: { temperature?: number; maxTokens?: number }
): Promise<string> {
  const cfg = readAIConfig();
  if (!cfg) {
    throw new AIConfigError(
      '服务端尚未配置 AI_BASE_URL 与 AI_MODEL 环境变量，请在 .env 中配置 OpenAI 兼容接口或本地 Ollama 地址后重启服务。',
      503
    );
  }

  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const safeSystem = systemPrompt.slice(0, 4000);
  const safeUser = userPrompt.slice(0, 12000);

  let resp: Response;
  try {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: safeSystem },
          { role: 'user', content: safeUser },
        ],
        temperature: options?.temperature ?? 0.3,
        max_tokens: options?.maxTokens ?? 1024,
      }),
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'AI 接口请求超时（45秒），请检查模型响应速度或网络连通性。'
        : `无法连接到 AI 服务 (${err instanceof Error ? err.message : '网络异常'})`;
    throw new AIConfigError(msg, 502);
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    let detail = errText.slice(0, 240);
    try {
      const parsed = JSON.parse(errText);
      detail = parsed?.error?.message || parsed?.message || detail;
    } catch {
      // keep raw snippet
    }
    throw new AIConfigError(
      `AI 接口返回异常 (${resp.status}): ${detail || resp.statusText}`,
      502
    );
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new AIConfigError('AI 接口未返回有效文本内容', 502);
  }
  return content;
}

export async function generateCellText(params: {
  mode: string;
  prompt: string;
  contextText: string;
}): Promise<string> {
  const sys =
    '你是一个多维表格内置的数据整理助手。严格遵循用户指令，只输出最终单元格文本结果，不要输出 Markdown 代码块、解释说明或多余前缀。';
  const user = [
    `任务类型: ${params.mode}`,
    `指令要求: ${params.prompt}`,
    '',
    '当前记录参考字段:',
    params.contextText || '(空)',
  ].join('\n');

  const raw = await callChatCompletion(sys, user, {
    temperature: 0.2,
    maxTokens: 320,
  });
  return raw.replace(/^["'`]+|["'`]+$/g, '').trim();
}

export async function testAIConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string | null;
  reply: string;
}> {
  const status = getAIStatus();
  const started = Date.now();
  const reply = await callChatCompletion(
    '你是连通性测试助手，请只回复 OK。',
    'ping',
    { temperature: 0, maxTokens: 16 }
  );
  return {
    ok: true,
    latencyMs: Date.now() - started,
    model: status.model,
    reply: reply.slice(0, 40),
  };
}

export async function generateFormulaFromPrompt(params: {
  instruction: string;
  fieldNames: string[];
}): Promise<string> {
  const list = params.fieldNames.map((n) => `{${n}}`).join('、');
  const sys = `你是飞书多维表格公式专家。只输出一条可直接求值的纯公式表达式（不要等号、不要代码块、不要任何解释）。
允许的语法：
- 字段引用：{字段名}（当前表可用字段：${list || '无'}）
- 运算符：+ - * / % & = != > < >= <=
- 函数：IF(cond, a, b), AND(...), OR(...), NOT(x), SUM(...), AVG(...), MIN(...), MAX(...), ROUND(x, digits), ABS(x), CONCAT(...), LEN(s), UPPER(s), LOWER(s), TRIM(s), TODAY(), DATEDIFF(d1, d2), ISBLANK(x)`;

  const raw = await callChatCompletion(sys, params.instruction, {
    temperature: 0.1,
    maxTokens: 160,
  });
  return raw
    .replace(/^```[\w]*\s*|\s*```$/g, '')
    .replace(/^=+/, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function generateTableFromPrompt(
  prompt: string,
  members: Array<{ id: string; name: string }>
): Promise<DataTable> {
  const systemPrompt = `你是飞书多维表格建模专家。根据用户的自然语言需求，设计一张结构清晰的数据表并生成 4 条真实感强的示例记录。
必须只输出纯 JSON 对象（不要任何解释），格式严格如下：
{
  "name": "数据表中文名（4-8字）",
  "description": "一句话说明用途",
  "fields": [
    {
      "name": "字段中文名",
      "type": "text | longText | select | multiSelect | date | number | rating | progress | checkbox | url",
      "isPrimary": true,
      "options": ["选项1", "选项2"]
    }
  ],
  "records": [
    { "字段中文名": "示例值" }
  ]
}
规则：
1. fields 数量控制在 6-9 个，第 1 个字段必须是 text 且 isPrimary 为 true。
2. 只有在 type 为 select 或 multiSelect 时提供 options 字符串数组（3-5项）。
3. records 里 number/rating/progress 填数字，checkbox 填布尔值，date 填 YYYY-MM-DD，select 填某个 option 文案，multiSelect 填 option 文案数组。`;

  const raw = await callChatCompletion(systemPrompt, prompt, {
    temperature: 0.4,
    maxTokens: 2048,
  });

  const parsed = extractJsonObject(raw);
  if (!parsed) {
    throw new AIConfigError('模型返回内容无法解析为合法 JSON 表结构，请重试或换个描述。', 502);
  }

  const tableName =
    typeof parsed.name === 'string' && parsed.name.trim()
      ? parsed.name.trim().slice(0, 24)
      : 'AI 生成数据表';
  const tableDesc =
    typeof parsed.description === 'string' ? parsed.description.trim().slice(0, 120) : '';

  const rawFields = Array.isArray(parsed.fields) ? parsed.fields : [];
  if (rawFields.length === 0) {
    throw new AIConfigError('模型未生成有效字段列表，请补充更具体的描述后重试。', 502);
  }

  const fieldNameMap = new Map<string, FieldSchema>();
  const fields: FieldSchema[] = rawFields.slice(0, 12).map((item, idx) => {
    const obj = (item ?? {}) as Record<string, unknown>;
    const rawType = typeof obj.type === 'string' ? obj.type.trim() : 'text';
    const type: FieldType =
      idx === 0
        ? 'text'
        : VALID_FIELD_TYPES.has(rawType as FieldType)
          ? (rawType as FieldType)
          : 'text';
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 18)
        : `字段${idx + 1}`;
    const fieldId = makeId('f');

    const schema: FieldSchema = {
      id: fieldId,
      name,
      type,
      width:
        idx === 0
          ? 240
          : type === 'longText'
            ? 200
            : type === 'multiSelect'
              ? 168
              : type === 'progress'
                ? 144
                : 128,
      ...(idx === 0 ? { isPrimary: true } : {}),
    };

    if ((type === 'select' || type === 'multiSelect') && Array.isArray(obj.options)) {
      schema.options = obj.options
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .slice(0, 8)
        .map((label, oi) => ({
          id: makeId('opt'),
          label: label.trim().slice(0, 16),
          color: VALID_OPTION_COLORS[oi % VALID_OPTION_COLORS.length],
        }));
    }

    fieldNameMap.set(name, schema);
    return schema;
  });

  const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
  const now = new Date().toISOString();
  const records: TableRecord[] = rawRecords.slice(0, 10).map((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const values: Record<string, string | number | boolean | string[] | null> = {};

    for (const field of fields) {
      const val = row[field.name];
      if (val === undefined || val === null) {
        if (field.type === 'checkbox') values[field.id] = false;
        else if (field.type === 'progress') values[field.id] = 0;
        else values[field.id] = '';
        continue;
      }

      if (field.type === 'select' && field.options?.length) {
        const matched = field.options.find((o) => o.label === String(val).trim());
        values[field.id] = matched ? matched.id : field.options[0].id;
      } else if (field.type === 'multiSelect' && field.options?.length) {
        const arr = Array.isArray(val) ? val : [val];
        values[field.id] = arr
          .map((lbl) => field.options?.find((o) => o.label === String(lbl).trim())?.id)
          .filter((x): x is string => Boolean(x));
      } else if (field.type === 'owner' && members.length > 0) {
        const m = members.find((mem) => mem.name === String(val).trim());
        values[field.id] = m ? m.id : members[0].id;
      } else if (field.type === 'number' || field.type === 'rating' || field.type === 'progress') {
        const num = Number(val);
        if (Number.isNaN(num)) values[field.id] = null;
        else if (field.type === 'rating') values[field.id] = Math.max(0, Math.min(5, Math.round(num)));
        else if (field.type === 'progress') values[field.id] = Math.max(0, Math.min(100, Math.round(num)));
        else values[field.id] = num;
      } else if (field.type === 'checkbox') {
        values[field.id] = Boolean(val);
      } else {
        values[field.id] = String(val);
      }
    }

    return {
      id: makeId('rec'),
      values,
      comments: [],
      createdAt: now,
      updatedAt: now,
    };
  });

  const primaryField = fields[0];
  const gridViewId = makeId('v');
  const firstDateField = fields.find((f) => f.type === 'date' || f.type === 'dateRange');
  const firstSelectField = fields.find((f) => f.type === 'select');

  const views: DataTable['views'] = [
    {
      id: gridViewId,
      name: '表格视图',
      type: 'grid',
      hiddenFieldIds: [],
      fieldOrder: fields.map((f) => f.id),
      filters: [],
      filterConjunction: 'and',
      sorts: [],
      groupByFieldId: null,
      rowHeight: 'medium',
      freezeFirstCol: true,
      aggregations: primaryField ? { [primaryField.id]: 'count' } : {},
    },
  ];

  if (firstSelectField) {
    views.push({
      id: makeId('v'),
      name: '看板视图',
      type: 'kanban',
      hiddenFieldIds: [],
      fieldOrder: fields.map((f) => f.id),
      filters: [],
      filterConjunction: 'and',
      sorts: [],
      groupByFieldId: null,
      rowHeight: 'medium',
      freezeFirstCol: true,
      kanbanGroupByFieldId: firstSelectField.id,
      kanbanVisibleFieldIds: fields
        .filter((f) => !f.isPrimary && f.id !== firstSelectField.id)
        .slice(0, 4)
        .map((f) => f.id),
      aggregations: {},
    });
  }

  if (firstDateField) {
    views.push({
      id: makeId('v'),
      name: '日历视图',
      type: 'calendar',
      hiddenFieldIds: [],
      fieldOrder: fields.map((f) => f.id),
      filters: [],
      filterConjunction: 'and',
      sorts: [],
      groupByFieldId: null,
      rowHeight: 'medium',
      freezeFirstCol: true,
      calendarDateFieldId: firstDateField.id,
      calendarMode: 'month',
      aggregations: {},
    });
  }

  return {
    id: makeId('tbl'),
    name: tableName,
    icon: 'table',
    description: tableDesc,
    fields,
    records,
    views,
    activeViewId: gridViewId,
  };
}

const VALID_FILTER_OPERATORS = new Set([
  'contains',
  'notContains',
  'equals',
  'notEquals',
  'isEmpty',
  'isNotEmpty',
  'gt',
  'lt',
]);

function coerceExtractedValue(
  field: FieldSchema,
  rawVal: unknown
): string | number | boolean | string[] | null {
  if (rawVal === undefined || rawVal === null || rawVal === '') {
    if (field.type === 'checkbox') return false;
    return null;
  }
  if (field.type === 'select') {
    const opts = field.options ?? [];
    const s = String(rawVal).trim();
    const matched = opts.find((o) => o.label === s || o.id === s || o.label.includes(s) || s.includes(o.label));
    return matched ? matched.id : null;
  }
  if (field.type === 'multiSelect') {
    const opts = field.options ?? [];
    const arr = Array.isArray(rawVal)
      ? rawVal
      : String(rawVal)
          .split(/[,，、;；]/)
          .map((x) => x.trim())
          .filter(Boolean);
    const ids = arr
      .map((lbl) => opts.find((o) => o.label === String(lbl).trim() || o.id === String(lbl).trim())?.id)
      .filter((x): x is string => Boolean(x));
    return ids;
  }
  if (field.type === 'number' || field.type === 'rating' || field.type === 'progress') {
    const cleaned = typeof rawVal === 'string' ? rawVal.replace(/[^\d.-]/g, '') : rawVal;
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return null;
    if (field.type === 'rating') return Math.max(0, Math.min(5, Math.round(num)));
    if (field.type === 'progress') return Math.max(0, Math.min(100, Math.round(num)));
    return num;
  }
  if (field.type === 'checkbox') {
    if (typeof rawVal === 'boolean') return rawVal;
    const s = String(rawVal).trim().toLowerCase();
    return s === 'true' || s === '1' || s === '是' || s === '已完成' || s === 'yes';
  }
  if (field.type === 'date') {
    const s = String(rawVal).trim();
    const m = s.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/);
    if (m) {
      return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    }
    return s.slice(0, 10);
  }
  return String(rawVal).trim();
}

export async function extractRecordFromText(params: {
  text: string;
  fields: FieldSchema[];
}): Promise<{ values: Record<string, string | number | boolean | string[] | null> }> {
  const editableFields = params.fields.filter(
    (f) =>
      f.type !== 'formula' &&
      f.type !== 'lookup' &&
      f.type !== 'autoNumber' &&
      f.type !== 'createdAt' &&
      f.type !== 'updatedAt' &&
      f.type !== 'attachment' &&
      f.type !== 'ai' &&
      f.type !== 'relation' &&
      f.type !== 'owner' &&
      f.type !== 'dateRange'
  );

  const schemaDesc = editableFields.map((f) => {
    const base: Record<string, unknown> = { id: f.id, name: f.name, type: f.type };
    if (f.options?.length) base.options = f.options.map((o) => o.label);
    return base;
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const sys = `你是多维表格智能录表助手。请从用户粘贴的文本中提取结构化字段值，只输出纯 JSON 对象（不要解释、不要代码块），键必须使用给定的字段 id。
今天日期：${todayStr}
可用字段 schema：
${JSON.stringify(schemaDesc, null, 2)}
规则：
1. 若文本未提及某字段，请省略或填 null，不要臆造。
2. select 填匹配的 option label，multiSelect 填 option label 数组。
3. date 严格使用 YYYY-MM-DD 格式。
4. number/rating/progress 填数字，checkbox 填布尔值。`;

  const raw = await callChatCompletion(sys, params.text.slice(0, 6000), {
    temperature: 0.1,
    maxTokens: 1024,
  });

  const parsed = extractJsonObject(raw);
  if (!parsed) {
    throw new AIConfigError('AI 返回内容无法解析为合法 JSON，请精简文本后重试。', 502);
  }

  const values: Record<string, string | number | boolean | string[] | null> = {};
  for (const field of editableFields) {
    const candidate = parsed[field.id] !== undefined ? parsed[field.id] : parsed[field.name];
    if (candidate === undefined) continue;
    const coerced = coerceExtractedValue(field, candidate);
    if (coerced !== null) {
      values[field.id] = coerced;
    }
  }

  return { values };
}

export async function queryTableWithNaturalLanguage(params: {
  question: string;
  fields: FieldSchema[];
  sampleRecords: Array<Record<string, unknown>>;
}): Promise<{
  answer: string;
  filters: Array<{ id: string; fieldId: string; operator: string; value: string }>;
  sorts: Array<{ id: string; fieldId: string; direction: 'asc' | 'desc' }>;
}> {
  const fieldMeta = params.fields.map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    ...(f.options?.length ? { options: f.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
  }));

  const sys = `你是多维表格自然语言查询与分析助手。根据字段定义与记录摘要回答用户问题，并在适合时给出可一键应用的筛选(filters)与排序(sorts)规则。
必须只输出纯 JSON 对象（不要代码块、不要额外文字）：
{
  "answer": "用 1-3 句精炼中文直接回答用户问题或统计结论",
  "filters": [
    { "fieldId": "字段id", "operator": "contains|notContains|equals|notEquals|isEmpty|isNotEmpty|gt|lt", "value": "字符串值" }
  ],
  "sorts": [
    { "fieldId": "字段id", "direction": "asc|desc" }
  ]
}
注意：select 字段筛选 value 必须使用对应 option 的 id；若无需筛选或排序，返回空数组 []。`;

  const user = [
    `用户问题：${params.question.slice(0, 600)}`,
    '',
    `字段定义：${JSON.stringify(fieldMeta)}`,
    '',
    `记录摘要（共 ${params.sampleRecords.length} 条）：`,
    JSON.stringify(params.sampleRecords.slice(0, 80)),
  ].join('\n');

  const raw = await callChatCompletion(sys, user, {
    temperature: 0.2,
    maxTokens: 1024,
  });

  const parsed = extractJsonObject(raw);
  if (!parsed) {
    return { answer: raw.slice(0, 500), filters: [], sorts: [] };
  }

  const fieldIdSet = new Set(params.fields.map((f) => f.id));
  const rawFilters = Array.isArray(parsed.filters) ? parsed.filters : [];
  const filters = rawFilters
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .filter(
      (f) =>
        typeof f.fieldId === 'string' &&
        fieldIdSet.has(f.fieldId) &&
        typeof f.operator === 'string' &&
        VALID_FILTER_OPERATORS.has(f.operator)
    )
    .slice(0, 6)
    .map((f) => ({
      id: makeId('flt'),
      fieldId: String(f.fieldId),
      operator: String(f.operator),
      value: f.value !== undefined && f.value !== null ? String(f.value) : '',
    }));

  const rawSorts = Array.isArray(parsed.sorts) ? parsed.sorts : [];
  const sorts = rawSorts
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .filter((s) => typeof s.fieldId === 'string' && fieldIdSet.has(s.fieldId))
    .slice(0, 3)
    .map((s) => ({
      id: makeId('srt'),
      fieldId: String(s.fieldId),
      direction: s.direction === 'desc' ? ('desc' as const) : ('asc' as const),
    }));

  const answer =
    typeof parsed.answer === 'string' && parsed.answer.trim()
      ? parsed.answer.trim()
      : '已为你生成对应的筛选与排序建议。';

  return { answer, filters, sorts };
}

export async function cleanFieldValuesWithAI(params: {
  instruction: string;
  field: FieldSchema;
  records: Array<{ id: string; currentValue: string; contextText: string }>;
}): Promise<{
  changes: Array<{
    recordId: string;
    proposedValue: string | number | boolean | string[] | null;
    displayValue: string;
  }>;
}> {
  const limited = params.records.slice(0, 60);
  if (limited.length === 0) return { changes: [] };

  const fieldInfo: Record<string, unknown> = {
    name: params.field.name,
    type: params.field.type,
  };
  if (params.field.options?.length) {
    fieldInfo.options = params.field.options.map((o) => o.label);
  }

  const sys = `你是多维表格数据清洗与批量分类助手。请根据用户指令，对每条记录的目标字段提出清洗后的新值。
目标字段定义：${JSON.stringify(fieldInfo)}
必须只输出纯 JSON 对象（不要代码块、不要任何解释），格式严格如下：
{
  "items": [
    { "id": "记录id", "value": "清洗后的值" }
  ]
}
规则：
1. 若某条记录无需修改或无法判断，请省略该条记录或保持与当前值一致。
2. select 只能填给定 options 中的某个 label；multiSelect 填 option label 数组。
3. date 严格使用 YYYY-MM-DD 格式。
4. number/rating/progress 填数字，checkbox 填布尔值。`;

  const user = [
    `清洗规则：${params.instruction.slice(0, 500)}`,
    '',
    '待处理记录：',
    JSON.stringify(
      limited.map((r) => ({
        id: r.id,
        current: r.currentValue,
        context: r.contextText.slice(0, 240),
      }))
    ),
  ].join('\n');

  const raw = await callChatCompletion(sys, user, {
    temperature: 0.1,
    maxTokens: 2048,
  });

  const parsed = extractJsonObject(raw);
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new AIConfigError('AI 返回的清洗结果无法解析为有效 JSON，请简化规则或减少记录数后重试。', 502);
  }

  const validIds = new Set(limited.map((r) => r.id));
  const currentMap = new Map(limited.map((r) => [r.id, r.currentValue]));
  const changes: Array<{
    recordId: string;
    proposedValue: string | number | boolean | string[] | null;
    displayValue: string;
  }> = [];

  for (const item of parsed.items) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rid = typeof obj.id === 'string' ? obj.id : '';
    if (!rid || !validIds.has(rid)) continue;
    const coerced = coerceExtractedValue(params.field, obj.value);
    if (coerced === null) continue;

    let displayValue = '';
    if (params.field.type === 'select' && params.field.options?.length) {
      displayValue =
        params.field.options.find((o) => o.id === coerced)?.label ?? String(coerced);
    } else if (params.field.type === 'multiSelect' && Array.isArray(coerced)) {
      displayValue = coerced
        .map((id) => params.field.options?.find((o) => o.id === id)?.label ?? id)
        .join('、');
    } else if (params.field.type === 'checkbox') {
      displayValue = coerced ? '是' : '否';
    } else {
      displayValue = String(coerced);
    }

    if (displayValue !== (currentMap.get(rid) ?? '')) {
      changes.push({ recordId: rid, proposedValue: coerced, displayValue });
    }
  }

  return { changes };
}

export async function generateDigestWithAI(params: {
  baseTitle: string;
  tableName: string;
  statsText: string;
  recentRows: string[];
}): Promise<string> {
  const sys =
    '你是个人效率助理。请基于多维表格的统计指标和近期记录，输出一份简明清晰的中文工作简报（包含：整体进展、待办/逾期重点、下一步建议），纯文本排版，控制在 250 字以内。';
  const user = [
    `多维表格：${params.baseTitle}`,
    `数据表：${params.tableName}`,
    `统计概览：${params.statsText}`,
    '',
    '记录摘要：',
    params.recentRows.slice(0, 30).join('\n') || '(暂无记录)',
  ].join('\n');

  return callChatCompletion(sys, user, {
    temperature: 0.35,
    maxTokens: 600,
  });
}

