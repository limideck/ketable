export type FieldType =
  | 'text'
  | 'longText'
  | 'select'
  | 'multiSelect'
  | 'owner'
  | 'date'
  | 'dateRange'
  | 'number'
  | 'rating'
  | 'progress'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'phone'
  | 'attachment'
  | 'relation'
  | 'lookup'
  | 'formula'
  | 'autoNumber'
  | 'createdAt'
  | 'updatedAt'
  | 'ai';

export type OptionColorKey =
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'cyan'
  | 'slate';

export interface SelectOption {
  id: string;
  label: string;
  color: OptionColorKey;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  color: string;
  initials: string;
}

export interface DateRangeValue {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

export interface AttachmentValue {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'file';
}

export type CellValue =
  | string
  | number
  | boolean
  | string[]
  | DateRangeValue
  | AttachmentValue[]
  | null
  | undefined;

export type AggregationType =
  | 'none'
  | 'count'
  | 'filled'
  | 'empty'
  | 'sum'
  | 'avg'
  | 'max'
  | 'min'
  | 'checkedRate';

export type NumberFormat = 'plain' | 'currency' | 'percent';

export type LookupMode = 'concat' | 'sum' | 'avg' | 'count' | 'max' | 'min';

export type AITaskMode = 'summary' | 'tags' | 'extract' | 'custom';

export interface AIFieldConfig {
  mode: AITaskMode;
  sourceFieldIds: string[];
  prompt: string;
}

export interface FieldSchema {
  id: string;
  name: string;
  type: FieldType;
  width: number;
  isPrimary?: boolean;
  options?: SelectOption[];
  numberFormat?: NumberFormat;
  description?: string;
  // Relation config
  relationTableId?: string;
  relationBidirectional?: boolean;
  reverseFieldId?: string;
  // Lookup config
  lookupRelationFieldId?: string;
  lookupTargetFieldId?: string;
  lookupMode?: LookupMode;
  // Formula config
  formula?: string;
  // Auto-number format config
  autoNumberPrefix?: string;
  autoNumberPad?: number;
  // Validation rules
  validation?: FieldValidation;
  // AI field config
  aiConfig?: AIFieldConfig;
}

export interface FieldValidation {
  required?: boolean;
  unique?: boolean;
  min?: number;
  max?: number;
}

export interface RecordComment {
  id: string;
  authorId: string;
  content: string;
  createdAt: string;
}

export interface TableRecord {
  id: string;
  values: Record<string, CellValue>;
  comments: RecordComment[];
  parentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ViewType =
  | 'grid'
  | 'kanban'
  | 'gallery'
  | 'gantt'
  | 'calendar'
  | 'dashboard'
  | 'form';

export type RowHeightMode = 'compact' | 'medium' | 'tall';

export type FilterOperator =
  | 'contains'
  | 'notContains'
  | 'equals'
  | 'notEquals'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'gt'
  | 'lt';

export interface FilterRule {
  id: string;
  fieldId: string;
  operator: FilterOperator;
  value: string;
}

export interface SortRule {
  id: string;
  fieldId: string;
  direction: 'asc' | 'desc';
}

export type DashboardWidgetType = 'kpi' | 'bar' | 'donut' | 'progress' | 'trend';

export type DashboardMetric = 'count' | 'sum' | 'avg' | 'checkedRate';

export type TrendGranularity = 'day' | 'week' | 'month';

export interface DashboardWidget {
  id: string;
  title: string;
  type: DashboardWidgetType;
  fieldId?: string; // groupBy field for bar/donut, date field for trend, value field for kpi/progress
  valueFieldId?: string; // optional numeric metric field for bar/donut/trend
  trendGranularity?: TrendGranularity;
  metric: DashboardMetric;
  span: 3 | 4 | 6 | 12;
}

export interface ConditionalFormatRule {
  id: string;
  fieldId: string;
  operator: FilterOperator;
  value: string;
  bgColor: OptionColorKey;
  scope: 'row' | 'cell';
}

export interface FormConditionRule {
  id: string;
  targetFieldId: string;
  whenFieldId: string;
  operator: 'equals' | 'notEquals' | 'isNotEmpty';
  value: string;
}

export interface TrashItem {
  id: string;
  tableId: string;
  tableName: string;
  record: TableRecord;
  deletedAt: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  action: string;
  summary: string;
  tableId?: string;
}

export type AutomationTriggerType = 'recordCreated' | 'fieldChanged' | 'schedule';
export type AutomationActionType = 'updateField' | 'webhook' | 'aiFill';

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  tableId: string;
  trigger: AutomationTriggerType;
  triggerFieldId?: string;
  triggerValue?: string;
  // Schedule trigger config
  scheduleFreq?: 'daily' | 'weekly';
  scheduleTime?: string; // HH:MM
  scheduleDay?: number; // 0 (Sun) - 6 (Sat)
  action: AutomationActionType;
  actionFieldId?: string;
  actionValue?: string;
  webhookUrl?: string;
  autoDigest?: boolean;
  lastRunAt?: string;
  lastResult?: string;
  runCount?: number;
}

export interface BackupSummary {
  filename: string;
  baseId: string;
  baseTitle: string;
  reason: string;
  size: number;
  createdAt: string;
}

export interface BaseSummary {
  id: string;
  title: string;
  isStarred: boolean;
  tableCount: number;
  recordCount: number;
  updatedAt: string;
}

export interface TableView {
  id: string;
  name: string;
  type: ViewType;
  hiddenFieldIds: string[];
  fieldOrder: string[];
  filters: FilterRule[];
  filterConjunction: 'and' | 'or';
  sorts: SortRule[];
  groupByFieldId: string | null;
  rowHeight: RowHeightMode;
  freezeFirstCol: boolean;
  conditionalFormats?: ConditionalFormatRule[];
  kanbanGroupByFieldId?: string | null;
  kanbanVisibleFieldIds?: string[];
  galleryCoverFieldId?: string | null;
  galleryVisibleFieldIds?: string[];
  ganttDateFieldId?: string | null;
  ganttColorFieldId?: string | null;
  calendarDateFieldId?: string | null;
  calendarMode?: 'month' | 'week';
  dashboardWidgets?: DashboardWidget[];
  formTitle?: string;
  formDescription?: string;
  formHiddenFieldIds?: string[];
  formRequiredFieldIds?: string[];
  formConditions?: FormConditionRule[];
  aggregations: Record<string, AggregationType>;
}

export interface DataTable {
  id: string;
  name: string;
  icon: 'tasks' | 'lightbulb' | 'users' | 'table';
  description: string;
  fields: FieldSchema[];
  records: TableRecord[];
  views: TableView[];
  activeViewId: string;
}

export interface BitableBase {
  id: string;
  title: string;
  isStarred: boolean;
  activeTableId: string;
  members: TeamMember[];
  tables: DataTable[];
  trash?: TrashItem[];
  activityLogs?: ActivityLogEntry[];
  automations?: AutomationRule[];
  inboundToken?: string;
  updatedAt: string;
}

export const OPTION_COLOR_MAP: Record<
  OptionColorKey,
  { bg: string; text: string; dot: string; bar: string }
> = {
  blue: {
    bg: 'bg-[#EBF2FF]',
    text: 'text-[#245BDB]',
    dot: 'bg-[#3370FF]',
    bar: '#3370FF',
  },
  indigo: {
    bg: 'bg-[#EEF0FF]',
    text: 'text-[#4348B8]',
    dot: 'bg-[#5B62E6]',
    bar: '#5B62E6',
  },
  emerald: {
    bg: 'bg-[#E8F8F0]',
    text: 'text-[#157B48]',
    dot: 'bg-[#1FA862]',
    bar: '#1FA862',
  },
  amber: {
    bg: 'bg-[#FFF5E5]',
    text: 'text-[#B25E09]',
    dot: 'bg-[#F08C00]',
    bar: '#F08C00',
  },
  rose: {
    bg: 'bg-[#FEECEC]',
    text: 'text-[#C02E2E]',
    dot: 'bg-[#E5484D]',
    bar: '#E5484D',
  },
  violet: {
    bg: 'bg-[#F4EEFF]',
    text: 'text-[#6A3EC8]',
    dot: 'bg-[#8250DF]',
    bar: '#8250DF',
  },
  cyan: {
    bg: 'bg-[#E6F7FA]',
    text: 'text-[#0E7490]',
    dot: 'bg-[#0891B2]',
    bar: '#0891B2',
  },
  slate: {
    bg: 'bg-[#EFF0F1]',
    text: 'text-[#4E5969]',
    dot: 'bg-[#86909C]',
    bar: '#86909C',
  },
};

export const OPTION_COLOR_KEYS: OptionColorKey[] = [
  'blue',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'violet',
  'cyan',
  'slate',
];

export const FIELD_TYPE_META: Record<FieldType, { label: string; desc: string }> = {
  text: { label: '单行文本', desc: '标题、备注、简短说明' },
  longText: { label: '长文本', desc: '多行备注，详情支持 Markdown' },
  select: { label: '单选', desc: '状态、优先级、阶段' },
  multiSelect: { label: '多选', desc: '标签、涉及模块' },
  owner: { label: '人员', desc: '负责人、协作成员' },
  date: { label: '日期', desc: '截止日期、跟进时间' },
  dateRange: { label: '日期区间', desc: '排期起止，用于甘特/日历' },
  number: { label: '数字', desc: '预算金额、工时、评分' },
  rating: { label: '评分', desc: '1–5 星等级评价' },
  progress: { label: '进度', desc: '0% 至 100% 完成度' },
  checkbox: { label: '复选框', desc: '验收标记、关键里程碑' },
  url: { label: '超链接', desc: '设计稿、文档或代码地址' },
  email: { label: '邮箱', desc: '联系电子邮箱地址' },
  phone: { label: '电话', desc: '手机或座机联系电话' },
  attachment: { label: '附件', desc: '图片与文件上传/预览' },
  relation: { label: '关联记录', desc: '跨表建立单向或双向关联' },
  lookup: { label: '查找引用', desc: '提取关联表中的字段值' },
  formula: { label: '公式', desc: '基于其他字段实时计算' },
  autoNumber: { label: '自动编号', desc: '按顺序自动生成唯一行号' },
  createdAt: { label: '创建时间', desc: '系统自动记录创建日期时间' },
  updatedAt: { label: '更新时间', desc: '系统自动记录最后修改时间' },
  ai: { label: 'AI 智能字段', desc: '摘要、打标、提取或自定义' },
};

export const AGGREGATION_LABELS: Record<AggregationType, string> = {
  none: '无统计',
  count: '记录总数',
  filled: '已填写',
  empty: '未填写',
  sum: '求和',
  avg: '平均值',
  max: '最大值',
  min: '最小值',
  checkedRate: '勾选占比',
};

export const LOOKUP_MODE_LABELS: Record<LookupMode, string> = {
  concat: '文本拼接',
  sum: '求和',
  avg: '平均值',
  count: '数量',
  max: '最大值',
  min: '最小值',
};

export const AI_MODE_LABELS: Record<AITaskMode, { label: string; desc: string; defaultPrompt: string }> = {
  summary: {
    label: '智能摘要',
    desc: '提炼选中字段的核心要点',
    defaultPrompt: '请将以下记录内容浓缩为一句精炼中文摘要（不超过35字），不要输出多余前后缀。',
  },
  tags: {
    label: '分类打标',
    desc: '自动识别 2–3 个关键词标签',
    defaultPrompt: '请根据内容提取 2 至 3 个简短中文关键词标签，使用英文逗号分隔，不要解释。',
  },
  extract: {
    label: '关键信息提取',
    desc: '抽取行动项、风险或核心结论',
    defaultPrompt: '请从内容中提取最关键的行动项或结论，用简洁中文一句话表达。',
  },
  custom: {
    label: '自定义指令',
    desc: '自由填写处理规则与提示词',
    defaultPrompt: '请根据参考内容完成整理，并直接返回简洁的中文结果。',
  },
};
