-- GoatBase (PostgreSQL 模式) 多维表格数据表结构
-- 可直接在 GoatBase Studio SQL Editor 或 psql 中执行

CREATE TABLE IF NOT EXISTS public.bitable_bases (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  is_starred BOOLEAN NOT NULL DEFAULT FALSE,
  active_table_id TEXT NOT NULL,
  trash_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_logs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  automations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  inbound_token TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bitable_members (
  id TEXT PRIMARY KEY,
  base_id TEXT NOT NULL REFERENCES public.bitable_bases(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#3370FF',
  initials TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.bitable_tables (
  id TEXT PRIMARY KEY,
  base_id TEXT NOT NULL REFERENCES public.bitable_bases(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'table',
  description TEXT NOT NULL DEFAULT '',
  active_view_id TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.bitable_fields (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES public.bitable_tables(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  width INTEGER NOT NULL DEFAULT 140,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  options JSONB,
  number_format TEXT,
  description TEXT,
  relation_table_id TEXT,
  relation_bidirectional BOOLEAN NOT NULL DEFAULT FALSE,
  reverse_field_id TEXT,
  lookup_relation_field_id TEXT,
  lookup_target_field_id TEXT,
  lookup_mode TEXT,
  formula TEXT,
  ai_config JSONB,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.bitable_views (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES public.bitable_tables(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.bitable_records (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES public.bitable_tables(id) ON DELETE CASCADE,
  "values" JSONB NOT NULL DEFAULT '{}'::jsonb,
  parent_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bitable_comments (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES public.bitable_records(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 常用索引
CREATE INDEX IF NOT EXISTS idx_bitable_members_base ON public.bitable_members(base_id);
CREATE INDEX IF NOT EXISTS idx_bitable_tables_base ON public.bitable_tables(base_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_bitable_fields_table ON public.bitable_fields(table_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_bitable_views_table ON public.bitable_views(table_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_bitable_records_table ON public.bitable_records(table_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bitable_comments_record ON public.bitable_comments(record_id, created_at);

-- 启用 Row Level Security（默认由服务端使用 service_role_key 访问，确保前端不会直连数据库）
ALTER TABLE public.bitable_bases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitable_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitable_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitable_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitable_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitable_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitable_comments ENABLE ROW LEVEL SECURITY;

-- 已有旧库增量迁移参考：
-- ALTER TABLE public.bitable_bases ADD COLUMN IF NOT EXISTS trash_json JSONB NOT NULL DEFAULT '[]'::jsonb;
-- ALTER TABLE public.bitable_bases ADD COLUMN IF NOT EXISTS activity_logs_json JSONB NOT NULL DEFAULT '[]'::jsonb;
-- ALTER TABLE public.bitable_bases ADD COLUMN IF NOT EXISTS automations_json JSONB NOT NULL DEFAULT '[]'::jsonb;
-- ALTER TABLE public.bitable_bases ADD COLUMN IF NOT EXISTS inbound_token TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS relation_table_id TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS relation_bidirectional BOOLEAN NOT NULL DEFAULT FALSE;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS reverse_field_id TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS lookup_relation_field_id TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS lookup_target_field_id TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS lookup_mode TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS formula TEXT;
-- ALTER TABLE public.bitable_fields ADD COLUMN IF NOT EXISTS ai_config JSONB;
-- ALTER TABLE public.bitable_records ADD COLUMN IF NOT EXISTS parent_id TEXT;
