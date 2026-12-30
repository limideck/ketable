import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { BaseSummary, BitableBase } from '../src/types';
import { SEED_BASE } from '../src/data/seedData';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_STORE_PATH = path.resolve(DATA_DIR, 'bitable-store.json');
export const BASES_DIR = path.resolve(DATA_DIR, 'bases');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

function generateInboundToken(): string {
  return crypto.randomBytes(20).toString('hex');
}

function ensureInboundToken(base: BitableBase): BitableBase {
  if (typeof base.inboundToken === 'string' && base.inboundToken.length >= 24) {
    return base;
  }
  return { ...base, inboundToken: generateInboundToken() };
}

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BASES_DIR)) fs.mkdirSync(BASES_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

function baseFilePath(baseId: string): string {
  if (!isValidId(baseId)) {
    throw new Error('无效的 Base ID');
  }
  const resolved = path.resolve(BASES_DIR, `${baseId}.json`);
  if (!resolved.startsWith(BASES_DIR + path.sep)) {
    throw new Error('非法路径访问');
  }
  return resolved;
}

function migrateLegacyIfNeeded(): void {
  ensureDirs();
  const existing = fs.readdirSync(BASES_DIR).filter((f) => f.endsWith('.json'));
  if (existing.length > 0) return;

  if (fs.existsSync(LEGACY_STORE_PATH)) {
    try {
      const raw = fs.readFileSync(LEGACY_STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as BitableBase;
      if (parsed && typeof parsed.id === 'string' && Array.isArray(parsed.tables) && parsed.tables.length > 0) {
        const safeId = isValidId(parsed.id) ? parsed.id : SEED_BASE.id;
        writeBaseFile({ ...parsed, id: safeId });
        return;
      }
    } catch {
      // fall through to seed
    }
  }
  writeBaseFile(structuredClone(SEED_BASE));
}

function writeBaseFile(base: BitableBase): void {
  ensureDirs();
  const target = baseFilePath(base.id);
  const payload = JSON.stringify(
    { ...base, updatedAt: new Date().toISOString() },
    null,
    2
  );
  const tmpPath = `${target}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf-8');
  fs.renameSync(tmpPath, target);

  // Mirror default/latest active base to legacy path for backwards compatibility
  const legacyTmp = `${LEGACY_STORE_PATH}.tmp`;
  fs.writeFileSync(legacyTmp, payload, 'utf-8');
  fs.renameSync(legacyTmp, LEGACY_STORE_PATH);
}

export function listLocalBases(): BaseSummary[] {
  migrateLegacyIfNeeded();
  const files = fs.readdirSync(BASES_DIR).filter((f) => f.endsWith('.json'));
  const summaries: BaseSummary[] = [];

  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(BASES_DIR, file), 'utf-8');
      const parsed = JSON.parse(raw) as BitableBase;
      if (!parsed || !Array.isArray(parsed.tables)) continue;
      summaries.push({
        id: parsed.id,
        title: parsed.title || '未命名多维表格',
        isStarred: Boolean(parsed.isStarred),
        tableCount: parsed.tables.length,
        recordCount: parsed.tables.reduce((acc, t) => acc + (t.records?.length ?? 0), 0),
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      });
    } catch {
      // skip corrupt file
    }
  }

  if (summaries.length === 0) {
    const fresh = structuredClone(SEED_BASE);
    writeBaseFile(fresh);
    return [
      {
        id: fresh.id,
        title: fresh.title,
        isStarred: fresh.isStarred,
        tableCount: fresh.tables.length,
        recordCount: fresh.tables.reduce((acc, t) => acc + t.records.length, 0),
        updatedAt: fresh.updatedAt,
      },
    ];
  }

  return summaries.sort((a, b) => {
    if (a.isStarred !== b.isStarred) return a.isStarred ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function readLocalBaseById(baseId: string): BitableBase | null {
  migrateLegacyIfNeeded();
  if (!isValidId(baseId)) return null;
  const target = baseFilePath(baseId);
  if (!fs.existsSync(target)) return null;
  try {
    const raw = fs.readFileSync(target, 'utf-8');
    const parsed = JSON.parse(raw) as BitableBase;
    if (parsed && Array.isArray(parsed.tables) && parsed.tables.length > 0) {
      if (!parsed.inboundToken || parsed.inboundToken.length < 24) {
        const updated = ensureInboundToken(parsed);
        writeBaseFile(updated);
        return updated;
      }
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function readLocalBase(): BitableBase {
  const list = listLocalBases();
  const preferred = list[0];
  if (preferred) {
    const loaded = readLocalBaseById(preferred.id);
    if (loaded) return loaded;
  }
  const fallback = structuredClone(SEED_BASE);
  writeBaseFile(fallback);
  return fallback;
}

export function writeLocalBase(base: BitableBase): void {
  const safeId = isValidId(base.id) ? base.id : SEED_BASE.id;
  writeBaseFile(ensureInboundToken({ ...base, id: safeId }));
}

export function rotateLocalBaseInboundToken(baseId: string): string | null {
  const existing = readLocalBaseById(baseId);
  if (!existing) return null;
  const nextToken = generateInboundToken();
  writeBaseFile({ ...existing, inboundToken: nextToken });
  return nextToken;
}

export function createLocalBase(title: string): BitableBase {
  migrateLegacyIfNeeded();
  const id = `base_${crypto.randomBytes(4).toString('hex')}`;
  const tblId = `tbl_${crypto.randomBytes(4).toString('hex')}`;
  const fTitle = `f_${crypto.randomBytes(3).toString('hex')}`;
  const fStatus = `f_${crypto.randomBytes(3).toString('hex')}`;
  const fOwner = `f_${crypto.randomBytes(3).toString('hex')}`;
  const fDate = `f_${crypto.randomBytes(3).toString('hex')}`;
  const fNotes = `f_${crypto.randomBytes(3).toString('hex')}`;
  const vGrid = `v_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();

  const fresh: BitableBase = {
    id,
    title: title.trim().slice(0, 48) || '新建多维表格',
    isStarred: false,
    activeTableId: tblId,
    members: structuredClone(SEED_BASE.members),
    trash: [],
    activityLogs: [
      {
        id: `log_${crypto.randomBytes(3).toString('hex')}`,
        timestamp: now,
        action: 'create_base',
        summary: `创建多维表格「${title.trim() || '新建多维表格'}」`,
      },
    ],
    automations: [],
    updatedAt: now,
    tables: [
      {
        id: tblId,
        name: '数据表 1',
        icon: 'table',
        description: '从这里开始记录与管理你的数据。',
        activeViewId: vGrid,
        fields: [
          { id: fTitle, name: '标题', type: 'text', width: 240, isPrimary: true },
          {
            id: fStatus,
            name: '状态',
            type: 'select',
            width: 120,
            options: [
              { id: 'opt_todo', label: '待处理', color: 'slate' },
              { id: 'opt_doing', label: '进行中', color: 'blue' },
              { id: 'opt_done', label: '已完成', color: 'emerald' },
            ],
          },
          { id: fOwner, name: '负责人', type: 'owner', width: 120 },
          { id: fDate, name: '日期', type: 'date', width: 124 },
          { id: fNotes, name: '备注详情', type: 'longText', width: 200 },
        ],
        views: [
          {
            id: vGrid,
            name: '表格视图',
            type: 'grid',
            hiddenFieldIds: [],
            fieldOrder: [fTitle, fStatus, fOwner, fDate, fNotes],
            filters: [],
            filterConjunction: 'and',
            sorts: [],
            groupByFieldId: null,
            rowHeight: 'medium',
            freezeFirstCol: true,
            aggregations: { [fTitle]: 'count' },
          },
        ],
        records: [
          {
            id: `rec_${crypto.randomBytes(4).toString('hex')}`,
            values: { [fTitle]: '欢迎使用新的多维表格', [fStatus]: 'opt_doing' },
            comments: [],
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    ],
  };

  writeBaseFile(fresh);
  return fresh;
}

export function deleteLocalBase(baseId: string): boolean {
  const list = listLocalBases();
  if (list.length <= 1) return false;
  if (!isValidId(baseId)) return false;
  const target = baseFilePath(baseId);
  if (!fs.existsSync(target)) return false;
  fs.unlinkSync(target);
  return true;
}

export function resetLocalBase(): BitableBase {
  const fresh = structuredClone(SEED_BASE);
  writeBaseFile(fresh);
  return fresh;
}

const ALLOWED_UPLOAD_EXTENSIONS = new Map<string, { mime: string; isImage: boolean }>([
  ['.png', { mime: 'image/png', isImage: true }],
  ['.jpg', { mime: 'image/jpeg', isImage: true }],
  ['.jpeg', { mime: 'image/jpeg', isImage: true }],
  ['.webp', { mime: 'image/webp', isImage: true }],
  ['.gif', { mime: 'image/gif', isImage: true }],
  ['.pdf', { mime: 'application/pdf', isImage: false }],
  ['.txt', { mime: 'text/plain; charset=utf-8', isImage: false }],
  ['.md', { mime: 'text/markdown; charset=utf-8', isImage: false }],
  ['.csv', { mime: 'text/csv; charset=utf-8', isImage: false }],
  ['.json', { mime: 'application/json; charset=utf-8', isImage: false }],
  ['.doc', { mime: 'application/msword', isImage: false }],
  ['.docx', { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', isImage: false }],
  ['.xls', { mime: 'application/vnd.ms-excel', isImage: false }],
  ['.xlsx', { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', isImage: false }],
  ['.zip', { mime: 'application/zip', isImage: false }],
]);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB

export function saveUploadedFile(originalName: string, base64Data: string): {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'file';
  size: number;
} {
  ensureDirs();
  const cleanName = path.basename(originalName || 'file').replace(/[^\w.\-\u4e00-\u9fa5]/g, '_').slice(0, 120);
  const ext = path.extname(cleanName).toLowerCase();
  const meta = ALLOWED_UPLOAD_EXTENSIONS.get(ext);
  if (!meta) {
    throw new Error(`不支持的文件格式 (${ext || '未知'})。允许图片、PDF、TXT、MD、CSV、Office 与 ZIP 文件（出于安全考虑禁止 HTML/SVG）。`);
  }

  const stripped = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const buf = Buffer.from(stripped, 'base64');
  if (buf.length === 0) throw new Error('文件内容为空');
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error('文件大小超过 10MB 上限');

  const id = `att_${crypto.randomBytes(6).toString('hex')}`;
  const storedName = `${id}${ext}`;
  const fullPath = path.resolve(UPLOADS_DIR, storedName);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('非法文件路径');
  }
  fs.writeFileSync(fullPath, buf);

  return {
    id,
    name: cleanName,
    url: `/api/uploads/${storedName}`,
    type: meta.isImage ? 'image' : 'file',
    size: buf.length,
  };
}

export function resolveUploadedFile(filename: string): { path: string; mime: string; isImage: boolean } | null {
  const safeName = path.basename(filename);
  if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(safeName)) return null;
  const ext = path.extname(safeName).toLowerCase();
  const meta = ALLOWED_UPLOAD_EXTENSIONS.get(ext);
  if (!meta) return null;
  const fullPath = path.resolve(UPLOADS_DIR, safeName);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) return null;
  if (!fs.existsSync(fullPath)) return null;
  return { path: fullPath, mime: meta.mime, isImage: meta.isImage };
}
