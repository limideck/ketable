import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityLogEntry,
  AIFieldConfig,
  AutomationRule,
  BitableBase,
  CellValue,
  DataTable,
  FieldSchema,
  LookupMode,
  RecordComment,
  SelectOption,
  TableRecord,
  TableView,
  TeamMember,
  TrashItem,
} from '../src/types';
import { SEED_BASE } from '../src/data/seedData';

function parseJsonValue<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function toBool(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  if (typeof raw === 'string') return raw === 'true' || raw === '1';
  return false;
}

function isValidHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface GoatBaseConfigStatus {
  configured: boolean;
  urlOrigin: string | null;
}

export function getGoatBaseConfigStatus(): GoatBaseConfigStatus {
  const url = (process.env.GOATBASE_URL ?? '').trim();
  const key = (process.env.GOATBASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !key || !isValidHttpUrl(url)) {
    return { configured: false, urlOrigin: null };
  }
  return { configured: true, urlOrigin: new URL(url).origin };
}

export class GoatBaseAdapter {
  private client: SupabaseClient;
  public readonly origin: string;
  private readonly isSqlite: boolean;

  constructor(url: string, serviceRoleKey: string, dialect?: 'sqlite' | 'postgres') {
    this.origin = new URL(url).origin;
    const envDialect = (dialect ?? process.env.GOATBASE_DB ?? 'sqlite').toLowerCase();
    this.isSqlite = envDialect !== 'postgres' && envDialect !== 'postgresql';
    this.client = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  private encodeBool(val: boolean): boolean | number {
    return this.isSqlite ? (val ? 1 : 0) : val;
  }

  private encodeJson(val: unknown): unknown {
    if (val === null || val === undefined) return null;
    return this.isSqlite ? JSON.stringify(val) : val;
  }

  static fromEnv(): GoatBaseAdapter | null {
    const url = (process.env.GOATBASE_URL ?? '').trim();
    const key = (process.env.GOATBASE_SERVICE_ROLE_KEY ?? '').trim();
    if (!url || !key || !isValidHttpUrl(url)) return null;
    return new GoatBaseAdapter(url, key);
  }

  async ping(): Promise<boolean> {
    const { error } = await this.client
      .from('bitable_bases')
      .select('id')
      .limit(1);
    return !error;
  }

  async listBases(): Promise<
    Array<{
      id: string;
      title: string;
      isStarred: boolean;
      tableCount: number;
      recordCount: number;
      updatedAt: string;
    }>
  > {
    const { data: bases, error } = await this.client
      .from('bitable_bases')
      .select('id,title,is_starred,updated_at')
      .order('updated_at', { ascending: false });
    if (error || !bases) return [];
    const results = [];
    for (const b of bases) {
      const { data: tbls } = await this.client
        .from('bitable_tables')
        .select('id')
        .eq('base_id', b.id);
      const tids = (tbls ?? []).map((t) => String(t.id));
      let recordCount = 0;
      if (tids.length > 0) {
        const { count } = await this.client
          .from('bitable_records')
          .select('id', { count: 'exact', head: true })
          .in('table_id', tids);
        recordCount = count ?? 0;
      }
      results.push({
        id: String(b.id),
        title: String(b.title || '未命名多维表格'),
        isStarred: toBool(b.is_starred),
        tableCount: tids.length,
        recordCount,
        updatedAt: String(b.updated_at || new Date().toISOString()),
      });
    }
    return results;
  }

  async loadBase(): Promise<BitableBase> {
    return this.loadBaseById();
  }

  async loadBaseById(targetBaseId?: string): Promise<BitableBase> {
    let query = this.client.from('bitable_bases').select('*');
    if (targetBaseId) {
      query = query.eq('id', targetBaseId);
    }
    const { data: bases, error: baseErr } = await query.limit(1);

    if (baseErr) {
      throw new Error(`GoatBase 读取 bitable_bases 失败: ${baseErr.message}`);
    }

    if (!bases || bases.length === 0) {
      if (targetBaseId) {
        throw new Error(`GoatBase 中未找到指定多维表格: ${targetBaseId}`);
      }
      await this.replaceEntireBase(structuredClone(SEED_BASE));
      return structuredClone(SEED_BASE);
    }

    const baseRow = bases[0];
    const baseId = String(baseRow.id);

    const [membersRes, tablesRes] = await Promise.all([
      this.client.from('bitable_members').select('*').eq('base_id', baseId),
      this.client
        .from('bitable_tables')
        .select('*')
        .eq('base_id', baseId)
        .order('sort_order', { ascending: true }),
    ]);

    if (membersRes.error) throw new Error(membersRes.error.message);
    if (tablesRes.error) throw new Error(tablesRes.error.message);

    const tableRows = tablesRes.data ?? [];
    const tableIds = tableRows.map((t) => String(t.id));

    let fieldRows: Record<string, unknown>[] = [];
    let viewRows: Record<string, unknown>[] = [];
    let recordRows: Record<string, unknown>[] = [];
    let commentRows: Record<string, unknown>[] = [];

    if (tableIds.length > 0) {
      const [fieldsRes, viewsRes, recordsRes] = await Promise.all([
        this.client
          .from('bitable_fields')
          .select('*')
          .in('table_id', tableIds)
          .order('sort_order', { ascending: true }),
        this.client
          .from('bitable_views')
          .select('*')
          .in('table_id', tableIds)
          .order('sort_order', { ascending: true }),
        this.client
          .from('bitable_records')
          .select('*')
          .in('table_id', tableIds)
          .order('created_at', { ascending: true }),
      ]);

      if (fieldsRes.error) throw new Error(fieldsRes.error.message);
      if (viewsRes.error) throw new Error(viewsRes.error.message);
      if (recordsRes.error) throw new Error(recordsRes.error.message);

      fieldRows = fieldsRes.data ?? [];
      viewRows = viewsRes.data ?? [];
      recordRows = recordsRes.data ?? [];

      const recordIds = recordRows.map((r) => String(r.id));
      if (recordIds.length > 0) {
        const commentsRes = await this.client
          .from('bitable_comments')
          .select('*')
          .in('record_id', recordIds)
          .order('created_at', { ascending: true });
        if (commentsRes.error) throw new Error(commentsRes.error.message);
        commentRows = commentsRes.data ?? [];
      }
    }

    const commentsByRec = new Map<string, RecordComment[]>();
    for (const row of commentRows) {
      const rid = String(row.record_id);
      const list = commentsByRec.get(rid) ?? [];
      list.push({
        id: String(row.id),
        authorId: String(row.author_id),
        content: String(row.content),
        createdAt: String(row.created_at),
      });
      commentsByRec.set(rid, list);
    }

    const members: TeamMember[] = (membersRes.data ?? []).map((m) => ({
      id: String(m.id),
      name: String(m.name),
      role: String(m.role ?? ''),
      color: String(m.color ?? '#3370FF'),
      initials: String(m.initials ?? ''),
    }));

    const tables: DataTable[] = tableRows.map((t) => {
      const tid = String(t.id);
      const fields: FieldSchema[] = fieldRows
        .filter((f) => String(f.table_id) === tid)
        .map((f) => ({
          id: String(f.id),
          name: String(f.name),
          type: String(f.type) as FieldSchema['type'],
          width: Number(f.width ?? 140),
          isPrimary: toBool(f.is_primary),
          options: f.options
            ? parseJsonValue<SelectOption[] | undefined>(f.options, undefined)
            : undefined,
          numberFormat: f.number_format
            ? (String(f.number_format) as FieldSchema['numberFormat'])
            : undefined,
          description: f.description ? String(f.description) : undefined,
          relationTableId: f.relation_table_id ? String(f.relation_table_id) : undefined,
          relationBidirectional: toBool(f.relation_bidirectional) || undefined,
          reverseFieldId: f.reverse_field_id ? String(f.reverse_field_id) : undefined,
          lookupRelationFieldId: f.lookup_relation_field_id
            ? String(f.lookup_relation_field_id)
            : undefined,
          lookupTargetFieldId: f.lookup_target_field_id
            ? String(f.lookup_target_field_id)
            : undefined,
          lookupMode: f.lookup_mode ? (String(f.lookup_mode) as LookupMode) : undefined,
          formula: f.formula ? String(f.formula) : undefined,
          aiConfig: f.ai_config
            ? parseJsonValue<AIFieldConfig | undefined>(f.ai_config, undefined)
            : undefined,
        }));

      const views: TableView[] = viewRows
        .filter((v) => String(v.table_id) === tid)
        .map((v) => {
          const cfg = parseJsonValue<Partial<TableView>>(v.config, {});
          return {
            id: String(v.id),
            name: String(v.name),
            type: String(v.type) as TableView['type'],
            hiddenFieldIds: cfg.hiddenFieldIds ?? [],
            fieldOrder: cfg.fieldOrder ?? fields.map((f) => f.id),
            filters: cfg.filters ?? [],
            filterConjunction: cfg.filterConjunction ?? 'and',
            sorts: cfg.sorts ?? [],
            groupByFieldId: cfg.groupByFieldId ?? null,
            rowHeight: cfg.rowHeight ?? 'medium',
            freezeFirstCol: cfg.freezeFirstCol ?? true,
            conditionalFormats: cfg.conditionalFormats,
            kanbanGroupByFieldId: cfg.kanbanGroupByFieldId ?? null,
            kanbanVisibleFieldIds: cfg.kanbanVisibleFieldIds,
            galleryCoverFieldId: cfg.galleryCoverFieldId ?? null,
            galleryVisibleFieldIds: cfg.galleryVisibleFieldIds,
            ganttDateFieldId: cfg.ganttDateFieldId ?? null,
            ganttColorFieldId: cfg.ganttColorFieldId ?? null,
            calendarDateFieldId: cfg.calendarDateFieldId ?? null,
            calendarMode: cfg.calendarMode,
            dashboardWidgets: cfg.dashboardWidgets,
            formTitle: cfg.formTitle,
            formDescription: cfg.formDescription,
            formHiddenFieldIds: cfg.formHiddenFieldIds,
            formRequiredFieldIds: cfg.formRequiredFieldIds,
            formConditions: cfg.formConditions,
            aggregations: cfg.aggregations ?? {},
          };
        });

      const records: TableRecord[] = recordRows
        .filter((r) => String(r.table_id) === tid)
        .map((r) => ({
          id: String(r.id),
          values: parseJsonValue<Record<string, CellValue>>(r.values, {}),
          comments: commentsByRec.get(String(r.id)) ?? [],
          parentId: r.parent_id ? String(r.parent_id) : null,
          createdAt: String(r.created_at),
          updatedAt: String(r.updated_at),
        }));

      return {
        id: tid,
        name: String(t.name),
        icon: String(t.icon ?? 'table') as DataTable['icon'],
        description: String(t.description ?? ''),
        activeViewId: String(t.active_view_id || views[0]?.id || ''),
        fields,
        views,
        records,
      };
    });

    return {
      id: baseId,
      title: String(baseRow.title),
      isStarred: toBool(baseRow.is_starred),
      activeTableId: String(baseRow.active_table_id || tables[0]?.id || ''),
      members,
      tables,
      trash: parseJsonValue<TrashItem[]>(baseRow.trash_json, []),
      activityLogs: parseJsonValue<ActivityLogEntry[]>(baseRow.activity_logs_json, []),
      automations: parseJsonValue<AutomationRule[]>(baseRow.automations_json, []),
      inboundToken: baseRow.inbound_token ? String(baseRow.inbound_token) : undefined,
      updatedAt: String(baseRow.updated_at),
    };
  }

  async replaceEntireBase(base: BitableBase): Promise<void> {
    // Delete previous records for this base id cleanly (CASCADE removes child rows)
    const { data: existingBases } = await this.client
      .from('bitable_bases')
      .select('id');
    if (existingBases && existingBases.length > 0) {
      const ids = existingBases.map((b) => String(b.id));
      await this.client.from('bitable_bases').delete().in('id', ids);
    }

    const now = new Date().toISOString();
    const { error: baseErr } = await this.client.from('bitable_bases').upsert({
      id: base.id,
      title: base.title,
      is_starred: this.encodeBool(base.isStarred),
      active_table_id: base.activeTableId,
      trash_json: this.encodeJson(base.trash ?? []),
      activity_logs_json: this.encodeJson(base.activityLogs ?? []),
      automations_json: this.encodeJson(base.automations ?? []),
      inbound_token: base.inboundToken ?? null,
      updated_at: base.updatedAt || now,
    });
    if (baseErr) throw new Error(baseErr.message);

    if (base.members.length > 0) {
      const { error } = await this.client.from('bitable_members').upsert(
        base.members.map((m) => ({
          id: m.id,
          base_id: base.id,
          name: m.name,
          role: m.role,
          color: m.color,
          initials: m.initials,
        }))
      );
      if (error) throw new Error(error.message);
    }

    for (let tIdx = 0; tIdx < base.tables.length; tIdx++) {
      const tbl = base.tables[tIdx];
      await this.upsertTable(base.id, tbl, tIdx);

      if (tbl.fields.length > 0) {
        const { error } = await this.client.from('bitable_fields').upsert(
          tbl.fields.map((f, idx) => ({
            id: f.id,
            table_id: tbl.id,
            name: f.name,
            type: f.type,
            width: f.width,
            is_primary: this.encodeBool(Boolean(f.isPrimary)),
            options: f.options ? this.encodeJson(f.options) : null,
            number_format: f.numberFormat ?? null,
            description: f.description ?? null,
            relation_table_id: f.relationTableId ?? null,
            relation_bidirectional: this.encodeBool(Boolean(f.relationBidirectional)),
            reverse_field_id: f.reverseFieldId ?? null,
            lookup_relation_field_id: f.lookupRelationFieldId ?? null,
            lookup_target_field_id: f.lookupTargetFieldId ?? null,
            lookup_mode: f.lookupMode ?? null,
            formula: f.formula ?? null,
            ai_config: f.aiConfig ? this.encodeJson(f.aiConfig) : null,
            sort_order: idx,
          }))
        );
        if (error) throw new Error(error.message);
      }

      if (tbl.views.length > 0) {
        const { error } = await this.client.from('bitable_views').upsert(
          tbl.views.map((v, idx) => ({
            id: v.id,
            table_id: tbl.id,
            name: v.name,
            type: v.type,
            config: this.encodeJson(this.stripViewConfig(v)),
            sort_order: idx,
          }))
        );
        if (error) throw new Error(error.message);
      }

      if (tbl.records.length > 0) {
        const { error } = await this.client.from('bitable_records').upsert(
          tbl.records.map((r) => ({
            id: r.id,
            table_id: tbl.id,
            values: this.encodeJson(r.values),
            parent_id: r.parentId ?? null,
            created_at: r.createdAt || now,
            updated_at: r.updatedAt || now,
          }))
        );
        if (error) throw new Error(error.message);

        const allComments = tbl.records.flatMap((r) =>
          r.comments.map((c) => ({
            id: c.id,
            record_id: r.id,
            author_id: c.authorId,
            content: c.content,
            created_at: c.createdAt || now,
          }))
        );
        if (allComments.length > 0) {
          const { error: cErr } = await this.client
            .from('bitable_comments')
            .upsert(allComments);
          if (cErr) throw new Error(cErr.message);
        }
      }
    }
  }

  private stripViewConfig(v: TableView): Record<string, unknown> {
    const { id: _id, name: _name, type: _type, ...rest } = v;
    return rest;
  }

  async updateBaseMeta(
    baseId: string,
    patch: { title?: string; isStarred?: boolean; activeTableId?: string }
  ): Promise<void> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.title !== undefined) payload.title = patch.title;
    if (patch.isStarred !== undefined) payload.is_starred = this.encodeBool(patch.isStarred);
    if (patch.activeTableId !== undefined) payload.active_table_id = patch.activeTableId;

    const { error } = await this.client
      .from('bitable_bases')
      .update(payload)
      .eq('id', baseId);
    if (error) throw new Error(error.message);
  }

  async upsertTable(baseId: string, table: DataTable, sortOrder = 0): Promise<void> {
    const { error } = await this.client.from('bitable_tables').upsert({
      id: table.id,
      base_id: baseId,
      name: table.name,
      icon: table.icon,
      description: table.description,
      active_view_id: table.activeViewId,
      sort_order: sortOrder,
    });
    if (error) throw new Error(error.message);
  }

  async deleteTable(tableId: string): Promise<void> {
    const { error } = await this.client
      .from('bitable_tables')
      .delete()
      .eq('id', tableId);
    if (error) throw new Error(error.message);
  }

  async upsertField(tableId: string, field: FieldSchema, sortOrder = 0): Promise<void> {
    const { error } = await this.client.from('bitable_fields').upsert({
      id: field.id,
      table_id: tableId,
      name: field.name,
      type: field.type,
      width: field.width,
      is_primary: this.encodeBool(Boolean(field.isPrimary)),
      options: field.options ? this.encodeJson(field.options) : null,
      number_format: field.numberFormat ?? null,
      description: field.description ?? null,
      relation_table_id: field.relationTableId ?? null,
      relation_bidirectional: this.encodeBool(Boolean(field.relationBidirectional)),
      reverse_field_id: field.reverseFieldId ?? null,
      lookup_relation_field_id: field.lookupRelationFieldId ?? null,
      lookup_target_field_id: field.lookupTargetFieldId ?? null,
      lookup_mode: field.lookupMode ?? null,
      formula: field.formula ?? null,
      ai_config: field.aiConfig ? this.encodeJson(field.aiConfig) : null,
      sort_order: sortOrder,
    });
    if (error) throw new Error(error.message);
  }

  async deleteField(fieldId: string): Promise<void> {
    const { error } = await this.client
      .from('bitable_fields')
      .delete()
      .eq('id', fieldId);
    if (error) throw new Error(error.message);
  }

  async upsertView(tableId: string, view: TableView, sortOrder = 0): Promise<void> {
    const { error } = await this.client.from('bitable_views').upsert({
      id: view.id,
      table_id: tableId,
      name: view.name,
      type: view.type,
      config: this.encodeJson(this.stripViewConfig(view)),
      sort_order: sortOrder,
    });
    if (error) throw new Error(error.message);
  }

  async deleteView(viewId: string): Promise<void> {
    const { error } = await this.client
      .from('bitable_views')
      .delete()
      .eq('id', viewId);
    if (error) throw new Error(error.message);
  }

  async upsertRecord(tableId: string, record: TableRecord): Promise<void> {
    const { error } = await this.client.from('bitable_records').upsert({
      id: record.id,
      table_id: tableId,
      values: this.encodeJson(record.values),
      parent_id: record.parentId ?? null,
      created_at: record.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
  }

  async deleteRecords(recordIds: string[]): Promise<void> {
    if (recordIds.length === 0) return;
    const { error } = await this.client
      .from('bitable_records')
      .delete()
      .in('id', recordIds);
    if (error) throw new Error(error.message);
  }

  async addComment(recordId: string, comment: RecordComment): Promise<void> {
    const { error } = await this.client.from('bitable_comments').insert({
      id: comment.id,
      record_id: recordId,
      author_id: comment.authorId,
      content: comment.content,
      created_at: comment.createdAt,
    });
    if (error) throw new Error(error.message);
  }
}
