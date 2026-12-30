import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import type { BackupSummary, BitableBase } from '../src/types';
import { BASES_DIR, DATA_DIR, UPLOADS_DIR } from './localStore';

const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const MAX_BACKUPS = 16;
const SAFE_BACKUP_NAME = /^snap_[a-zA-Z0-9_-]{1,80}_\d{8}-\d{6}_[a-f0-9]{4}\.json$/;

interface SnapshotEnvelope {
  reason: string;
  createdAt: string;
  base: BitableBase;
}

function ensureBackupsDir(): void {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

function resolveSnapshotPath(filename: string): string | null {
  const safe = path.basename(filename);
  if (!SAFE_BACKUP_NAME.test(safe)) return null;
  const full = path.resolve(BACKUPS_DIR, safe);
  if (!full.startsWith(BACKUPS_DIR + path.sep)) return null;
  return full;
}

function stampString(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function trimOldBackups(): void {
  ensureBackupsDir();
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => SAFE_BACKUP_NAME.test(f))
    .map((f) => ({
      name: f,
      mtime: fs.statSync(path.join(BACKUPS_DIR, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  for (const stale of files.slice(MAX_BACKUPS)) {
    try {
      fs.unlinkSync(path.join(BACKUPS_DIR, stale.name));
    } catch {
      // ignore delete errors
    }
  }
}

export function createBackupSnapshot(base: BitableBase, reason = 'manual'): BackupSummary {
  ensureBackupsDir();
  const now = new Date();
  const safeBaseId = base.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'base';
  const rand = crypto.randomBytes(2).toString('hex');
  const filename = `snap_${safeBaseId}_${stampString(now)}_${rand}.json`;
  const target = path.resolve(BACKUPS_DIR, filename);

  const envelope: SnapshotEnvelope = {
    reason: reason.slice(0, 40),
    createdAt: now.toISOString(),
    base,
  };
  const payload = JSON.stringify(envelope, null, 2);
  fs.writeFileSync(target, payload, 'utf-8');
  trimOldBackups();

  return {
    filename,
    baseId: base.id,
    baseTitle: base.title,
    reason: envelope.reason,
    size: Buffer.byteLength(payload, 'utf-8'),
    createdAt: envelope.createdAt,
  };
}

export function ensureDailyBackup(base: BitableBase): void {
  try {
    ensureBackupsDir();
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const dayPrefix = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
    const safeBaseId = base.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'base';
    const existing = fs
      .readdirSync(BACKUPS_DIR)
      .some((f) => f.startsWith(`snap_${safeBaseId}_${dayPrefix}-`));
    if (!existing) {
      createBackupSnapshot(base, 'daily-auto');
    }
  } catch {
    // never fail primary writes because of backup issues
  }
}

export function listBackups(): BackupSummary[] {
  ensureBackupsDir();
  const files = fs.readdirSync(BACKUPS_DIR).filter((f) => SAFE_BACKUP_NAME.test(f));
  const out: BackupSummary[] = [];

  for (const file of files) {
    const full = path.join(BACKUPS_DIR, file);
    try {
      const stat = fs.statSync(full);
      const raw = fs.readFileSync(full, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<SnapshotEnvelope>;
      if (!parsed?.base || !Array.isArray(parsed.base.tables)) continue;
      out.push({
        filename: file,
        baseId: String(parsed.base.id || ''),
        baseTitle: String(parsed.base.title || '未命名表格'),
        reason: String(parsed.reason || 'manual'),
        size: stat.size,
        createdAt: String(parsed.createdAt || stat.mtime.toISOString()),
      });
    } catch {
      // skip corrupt snapshot
    }
  }

  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function readBackupSnapshot(filename: string): BitableBase | null {
  const full = resolveSnapshotPath(filename);
  if (!full || !fs.existsSync(full)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(full, 'utf-8')) as Partial<SnapshotEnvelope>;
    if (parsed?.base && Array.isArray(parsed.base.tables) && parsed.base.tables.length > 0) {
      return parsed.base;
    }
  } catch {
    return null;
  }
  return null;
}

export function deleteBackupSnapshot(filename: string): boolean {
  const full = resolveSnapshotPath(filename);
  if (!full || !fs.existsSync(full)) return false;
  fs.unlinkSync(full);
  return true;
}

const SAFE_UPLOAD_NAME = /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/;

export async function buildFullZipBuffer(): Promise<{ buffer: Buffer; filename: string; fileCount: number }> {
  const zip = new JSZip();
  let fileCount = 0;

  if (fs.existsSync(BASES_DIR)) {
    const basesFolder = zip.folder('bases');
    for (const file of fs.readdirSync(BASES_DIR)) {
      if (!file.endsWith('.json')) continue;
      const full = path.resolve(BASES_DIR, file);
      if (!full.startsWith(BASES_DIR + path.sep)) continue;
      try {
        basesFolder?.file(file, fs.readFileSync(full));
        fileCount++;
      } catch {
        // skip unreadable file
      }
    }
  }

  if (fs.existsSync(UPLOADS_DIR)) {
    const uploadsFolder = zip.folder('uploads');
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      if (!SAFE_UPLOAD_NAME.test(file)) continue;
      const full = path.resolve(UPLOADS_DIR, file);
      if (!full.startsWith(UPLOADS_DIR + path.sep)) continue;
      try {
        uploadsFolder?.file(file, fs.readFileSync(full));
        fileCount++;
      } catch {
        // skip unreadable file
      }
    }
  }

  const now = new Date();
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        exportedAt: now.toISOString(),
        fileCount,
        version: 'bitable-backup-v1',
      },
      null,
      2
    )
  );

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const filename = `bitable-full-backup-${stampString(now)}.zip`;
  return { buffer, filename, fileCount };
}

export interface OrphanUploadItem {
  filename: string;
  size: number;
  updatedAt: string;
}

export function listOrphanUploads(): OrphanUploadItem[] {
  if (!fs.existsSync(UPLOADS_DIR)) return [];
  const referenced = new Set<string>();

  if (fs.existsSync(BASES_DIR)) {
    for (const file of fs.readdirSync(BASES_DIR)) {
      if (!file.endsWith('.json')) continue;
      const full = path.resolve(BASES_DIR, file);
      if (!full.startsWith(BASES_DIR + path.sep)) continue;
      try {
        const text = fs.readFileSync(full, 'utf-8');
        const matches = text.match(/\/api\/uploads\/([a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)/g);
        if (matches) {
          for (const m of matches) {
            referenced.add(path.basename(m));
          }
        }
      } catch {
        // skip
      }
    }
  }

  const orphans: OrphanUploadItem[] = [];
  for (const file of fs.readdirSync(UPLOADS_DIR)) {
    if (!SAFE_UPLOAD_NAME.test(file)) continue;
    if (referenced.has(file)) continue;
    const full = path.resolve(UPLOADS_DIR, file);
    if (!full.startsWith(UPLOADS_DIR + path.sep)) continue;
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      orphans.push({
        filename: file,
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    } catch {
      // skip
    }
  }

  return orphans.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteOrphanUploads(filenames: string[]): { deleted: number; freedBytes: number } {
  const orphanSet = new Set(listOrphanUploads().map((o) => o.filename));
  let deleted = 0;
  let freedBytes = 0;

  for (const rawName of filenames) {
    const safe = path.basename(String(rawName || ''));
    if (!SAFE_UPLOAD_NAME.test(safe) || !orphanSet.has(safe)) continue;
    const full = path.resolve(UPLOADS_DIR, safe);
    if (!full.startsWith(UPLOADS_DIR + path.sep)) continue;
    try {
      const stat = fs.statSync(full);
      fs.unlinkSync(full);
      deleted++;
      freedBytes += stat.size;
    } catch {
      // skip
    }
  }

  return { deleted, freedBytes };
}

export interface WebDavStatus {
  configured: boolean;
  targetOrigin: string | null;
}

function readWebDavConfig(): { url: string; username: string; password: string } | null {
  const rawUrl = (process.env.WEBDAV_URL ?? '').trim();
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return {
      url: rawUrl.replace(/\/+$/, ''),
      username: (process.env.WEBDAV_USERNAME ?? '').trim(),
      password: (process.env.WEBDAV_PASSWORD ?? '').trim(),
    };
  } catch {
    return null;
  }
}

export function getWebDavStatus(): WebDavStatus {
  const cfg = readWebDavConfig();
  if (!cfg) return { configured: false, targetOrigin: null };
  try {
    return { configured: true, targetOrigin: new URL(cfg.url).origin };
  } catch {
    return { configured: false, targetOrigin: null };
  }
}

export async function syncZipToWebDav(): Promise<{
  ok: boolean;
  filename: string;
  size: number;
  status: number;
}> {
  const cfg = readWebDavConfig();
  if (!cfg) {
    throw new Error(
      '服务端尚未配置 WEBDAV_URL 环境变量，请在 .env 中配置 WebDAV 地址及可选账号密码后重启服务。'
    );
  }
  const { buffer, filename } = await buildFullZipBuffer();
  const targetUrl = `${cfg.url}/${encodeURIComponent(filename)}`;
  const parsed = new URL(targetUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('WEBDAV_URL 仅支持 http/https 协议');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/zip',
    'Content-Length': String(buffer.length),
  };
  if (cfg.username || cfg.password) {
    headers.Authorization = `Basic ${Buffer.from(`${cfg.username}:${cfg.password}`).toString('base64')}`;
  }

  const resp = await fetch(targetUrl, {
    method: 'PUT',
    headers,
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(30000),
  });

  if (!resp.ok) {
    throw new Error(`WebDAV 上传失败 (${resp.status} ${resp.statusText})`);
  }

  return {
    ok: true,
    filename,
    size: buffer.length,
    status: resp.status,
  };
}

