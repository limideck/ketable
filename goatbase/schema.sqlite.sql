-- GoatBase (SQLite 单文件模式) 多维表格数据表结构
-- 可直接在 GoatBase Studio SQL Editor 或 goatbase sql 中执行

CREATE TABLE IF NOT EXISTS bitable_bases (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  is_starred INTEGER NOT NULL DEFAULT 0,
  active_table_id TEXT NOT NULL,
  trash_json TEXT NOT NULL DEFAULT '[]',
  activity_logs_json TEXT NOT NULL DEFAULT '[]',
  automations_json TEXT NOT NULL DEFAULT '[]',
  inbound_token TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bitable_members (
  id TEXT PRIMARY KEY,
  base_id TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#3370FF',
  initials TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (base_id) REFERENCES bitable_bases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bitable_tables (
  id TEXT PRIMARY KEY,
  base_id TEXT NOT NULL,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'table',
  description TEXT NOT NULL DEFAULT '',
  active_view_id TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (base_id) REFERENCES bitable_bases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bitable_fields (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  width INTEGER NOT NULL DEFAULT 140,
  is_primary INTEGER NOT NULL DEFAULT 0,
  options TEXT,
  number_format TEXT,
  description TEXT,
  relation_table_id TEXT,
  relation_bidirectional INTEGER NOT NULL DEFAULT 0,
  reverse_field_id TEXT,
  lookup_relation_field_id TEXT,
  lookup_target_field_id TEXT,
  lookup_mode TEXT,
  formula TEXT,
  ai_config TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (table_id) REFERENCES bitable_tables(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bitable_views (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (table_id) REFERENCES bitable_tables(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bitable_records (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  "values" TEXT NOT NULL DEFAULT '{}',
  parent_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (table_id) REFERENCES bitable_tables(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bitable_comments (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (record_id) REFERENCES bitable_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bitable_members_base ON bitable_members(base_id);
CREATE INDEX IF NOT EXISTS idx_bitable_tables_base ON bitable_tables(base_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_bitable_fields_table ON bitable_fields(table_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_bitable_views_table ON bitable_views(table_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_bitable_records_table ON bitable_records(table_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bitable_comments_record ON bitable_comments(record_id, created_at);

-- 已有旧库增量迁移参考（按需手动执行）：
-- ALTER TABLE bitable_bases ADD COLUMN trash_json TEXT NOT NULL DEFAULT '[]';
-- ALTER TABLE bitable_bases ADD COLUMN activity_logs_json TEXT NOT NULL DEFAULT '[]';
-- ALTER TABLE bitable_bases ADD COLUMN automations_json TEXT NOT NULL DEFAULT '[]';
-- ALTER TABLE bitable_bases ADD COLUMN inbound_token TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN relation_table_id TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN relation_bidirectional INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE bitable_fields ADD COLUMN reverse_field_id TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN lookup_relation_field_id TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN lookup_target_field_id TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN lookup_mode TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN formula TEXT;
-- ALTER TABLE bitable_fields ADD COLUMN ai_config TEXT;
-- ALTER TABLE bitable_records ADD COLUMN parent_id TEXT;
