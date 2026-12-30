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
