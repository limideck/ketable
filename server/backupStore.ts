import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { BackupSummary, BitableBase } from '../src/types';
import { DATA_DIR } from './localStore';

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
