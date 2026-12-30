import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import type { BitableBase, CellValue, FieldSchema } from './src/types';
import { SEED_BASE } from './src/data/seedData';
import {
  GoatBaseAdapter,
  getGoatBaseConfigStatus,
} from './server/goatbaseClient';
import {
  createLocalBase,
  deleteLocalBase,
  listLocalBases,
  readLocalBase,
  readLocalBaseById,
  resetLocalBase,
  resolveUploadedFile,
  rotateLocalBaseInboundToken,
  saveUploadedFile,
  writeLocalBase,
} from './server/localStore';
import {
  AIConfigError,
  cleanFieldValuesWithAI,
  extractRecordFromText,
  generateCellText,
  generateDigestWithAI,
  generateFormulaFromPrompt,
  generateTableFromPrompt,
  getAIStatus,
  queryTableWithNaturalLanguage,
  testAIConnection,
} from './server/aiClient';
import { dispatchWebhook } from './server/automationEngine';
import {
  buildFullZipBuffer,
  createBackupSnapshot,
  deleteBackupSnapshot,
  deleteOrphanUploads,
  ensureDailyBackup,
  getWebDavStatus,
  listBackups,
  listOrphanUploads,
  readBackupSnapshot,
  syncZipToWebDav,
} from './server/backupStore';
import { startAutomationScheduler } from './server/scheduler';

function safeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const goatbase = GoatBaseAdapter.fromEnv();
  let goatbaseConnected = false;

  if (goatbase) {
    try {
      goatbaseConnected = await goatbase.ping();
      console.log(
        goatbaseConnected
          ? `[backend] 已连接 GoatBase (${goatbase.origin})`
          : `[backend] 检测到 GOATBASE_URL 但暂不可达，已回退到本地持久化存储`
      );
    } catch {
      goatbaseConnected = false;
      console.log('[backend] GoatBase 探测异常，暂使用本地持久化存储');
    }
  } else {
    console.log(
      '[backend] 未配置 GOATBASE_URL / GOATBASE_SERVICE_ROLE_KEY，使用内置本地存储 (data/bitable-store.json)'
    );
  }

  const getActiveBackend = () => (goatbase && goatbaseConnected ? goatbase : null);

  // Health & Backend Mode Info (no secrets exposed)
  app.get('/api/health', async (_req, res) => {
    const cfg = getGoatBaseConfigStatus();
    if (goatbase) {
      goatbaseConnected = await goatbase.ping().catch(() => false);
    }
    const mode = goatbase && goatbaseConnected ? 'goatbase' : 'local';
    res.json({
      ok: true,
      mode,
      goatbaseConfigured: cfg.configured,
      goatbaseOrigin: cfg.urlOrigin,
      goatbaseConnected,
    });
  });

  // Multi-Base management (lists bases in local store, or active base in GoatBase mode)
  app.get('/api/bases', async (_req, res) => {
    try {
      const gb = getActiveBackend();
      if (gb) {
        const list = await gb.listBases();
        if (list.length > 0) {
          res.json({ mode: 'goatbase', bases: list });
          return;
        }
        const b = await gb.loadBase();
        res.json({
          mode: 'goatbase',
          bases: [
            {
              id: b.id,
              title: b.title,
              isStarred: b.isStarred,
              tableCount: b.tables.length,
              recordCount: b.tables.reduce((acc, t) => acc + t.records.length, 0),
              updatedAt: b.updatedAt,
            },
          ],
        });
        return;
      }
      res.json({ mode: 'local', bases: listLocalBases() });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '获取空间列表失败',
      });
    }
  });

  app.post('/api/bases', async (req, res) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const created = createLocalBase(title || '新建多维表格');
      res.json({ ok: true, mode: 'local', base: created });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '创建多维表格失败',
      });
    }
  });

  app.get('/api/bases/:baseId', async (req, res) => {
    try {
      const { baseId } = req.params;
      const gb = getActiveBackend();
      if (gb) {
        const b = await gb.loadBaseById(baseId);
        res.json({ mode: 'goatbase', base: b });
        return;
      }
      const found = readLocalBaseById(baseId);
      if (!found) {
        res.status(404).json({ error: '未找到该多维表格' });
        return;
      }
      res.json({ mode: 'local', base: found });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '读取多维表格失败',
      });
    }
  });

  app.put('/api/bases/:baseId', async (req, res) => {
    try {
      const body = req.body as BitableBase;
      if (!body || !Array.isArray(body.tables) || body.tables.length === 0) {
        res.status(400).json({ error: '无效的多维表格数据结构' });
        return;
      }
      const normalized: BitableBase = {
        ...body,
        id: req.params.baseId,
        updatedAt: new Date().toISOString(),
      };
      const gb = getActiveBackend();
      if (gb) {
        await gb.replaceEntireBase(normalized);
        ensureDailyBackup(normalized);
        res.json({ ok: true, mode: 'goatbase', updatedAt: normalized.updatedAt });
        return;
      }
      writeLocalBase(normalized);
      ensureDailyBackup(normalized);
      res.json({ ok: true, mode: 'local', updatedAt: normalized.updatedAt });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '保存多维表格失败',
      });
    }
  });

  app.delete('/api/bases/:baseId', (req, res) => {
    try {
      const deleted = deleteLocalBase(req.params.baseId);
      if (!deleted) {
        res.status(400).json({ error: '至少保留一个多维表格，或目标不存在' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '删除多维表格失败',
      });
    }
  });

  // Load entire Bitable base (legacy single-base shortcut)
  app.get('/api/base', async (_req, res) => {
    try {
      const gb = getActiveBackend();
      if (gb) {
        const base = await gb.loadBase();
        res.json({ mode: 'goatbase', base });
        return;
      }
      const base = readLocalBase();
      res.json({ mode: 'local', base });
    } catch (err) {
      console.error('[GET /api/base]', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : '读取数据失败',
      });
    }
  });

  // Save full Bitable base snapshot (keeps client mutations consistent across both GoatBase & local store)
  app.put('/api/base', async (req, res) => {
    try {
      const body = req.body as BitableBase;
      if (!body || typeof body.id !== 'string' || !Array.isArray(body.tables) || body.tables.length === 0) {
        res.status(400).json({ error: '无效的多维表格数据结构' });
        return;
      }

      const normalized: BitableBase = {
        ...body,
        updatedAt: new Date().toISOString(),
      };

      const gb = getActiveBackend();
      if (gb) {
        await gb.replaceEntireBase(normalized);
        ensureDailyBackup(normalized);
        res.json({ ok: true, mode: 'goatbase', updatedAt: normalized.updatedAt });
        return;
      }

      writeLocalBase(normalized);
      ensureDailyBackup(normalized);
      res.json({ ok: true, mode: 'local', updatedAt: normalized.updatedAt });
    } catch (err) {
      console.error('[PUT /api/base]', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : '保存数据失败',
      });
    }
  });

  // Update base metadata (title / starred / activeTableId)
  app.patch('/api/base/meta', async (req, res) => {
    try {
      const { id, title, isStarred, activeTableId } = req.body ?? {};
      const gb = getActiveBackend();
      if (gb && typeof id === 'string') {
        await gb.updateBaseMeta(id, { title, isStarred, activeTableId });
        res.json({ ok: true, mode: 'goatbase' });
        return;
      }
      const current = readLocalBase();
      if (typeof title === 'string') current.title = title;
      if (typeof isStarred === 'boolean') current.isStarred = isStarred;
      if (typeof activeTableId === 'string') current.activeTableId = activeTableId;
      writeLocalBase(current);
      res.json({ ok: true, mode: 'local' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '更新元数据失败',
      });
    }
  });

  // Upsert a single record (fast path for cell editing, Kanban drag, Gantt resize)
  app.put('/api/tables/:tableId/records/:recordId', async (req, res) => {
    try {
      const { tableId, recordId } = req.params;
      const record = req.body;
      if (!record || typeof record !== 'object' || typeof record.values !== 'object') {
        res.status(400).json({ error: '无效的记录格式' });
        return;
      }

      const gb = getActiveBackend();
      if (gb) {
        await gb.upsertRecord(tableId, { ...record, id: recordId });
        res.json({ ok: true, mode: 'goatbase' });
        return;
      }

      const base =
        typeof req.query.baseId === 'string' && readLocalBaseById(req.query.baseId)
          ? readLocalBaseById(req.query.baseId)!
          : readLocalBase();
      const tbl = base.tables.find((t) => t.id === tableId);
      if (!tbl) {
        res.status(404).json({ error: '数据表不存在' });
        return;
      }
      const idx = tbl.records.findIndex((r) => r.id === recordId);
      const nextRec = {
        ...record,
        id: recordId,
        comments: Array.isArray(record.comments) ? record.comments : [],
        updatedAt: new Date().toISOString(),
      };
      if (idx >= 0) tbl.records[idx] = nextRec;
      else tbl.records.push(nextRec);
      writeLocalBase(base);
      res.json({ ok: true, mode: 'local' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '保存记录失败',
      });
    }
  });

  // Real local file upload (base64 JSON, max 10MB, allowlisted extensions)
  app.post('/api/upload', (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const data = typeof req.body?.data === 'string' ? req.body.data : '';
      if (!name || !data) {
        res.status(400).json({ error: '缺少文件名或内容' });
        return;
      }
      const saved = saveUploadedFile(name, data);
      res.json({ ok: true, file: saved });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : '上传文件失败',
      });
    }
  });

  // Orphan attachment scanner & safe cleanup (must precede /api/uploads/:filename)
  app.get('/api/uploads/orphans', (_req, res) => {
    try {
      const orphans = listOrphanUploads();
      const totalBytes = orphans.reduce((acc, o) => acc + o.size, 0);
      res.json({ orphans, totalBytes });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '扫描孤儿附件失败',
      });
    }
  });

  app.post('/api/uploads/orphans/cleanup', (req, res) => {
    try {
      const filenames = Array.isArray(req.body?.filenames)
        ? req.body.filenames.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      const result = deleteOrphanUploads(filenames);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '清理孤儿附件失败',
      });
    }
  });

  // Serve uploaded files safely (inline for raster images, attachment for docs)
  app.get('/api/uploads/:filename', (req, res) => {
    const resolved = resolveUploadedFile(req.params.filename);
    if (!resolved) {
      res.status(404).json({ error: '文件不存在' });
      return;
    }
    res.setHeader('Content-Type', resolved.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!resolved.isImage) {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${path.basename(resolved.path)}"`
      );
    }
    res.sendFile(resolved.path);
  });

  // Automation Webhook dispatch proxy
  app.post('/api/automations/webhook', async (req, res) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      const payload =
        req.body?.payload && typeof req.body.payload === 'object'
          ? (req.body.payload as Record<string, unknown>)
          : { event: 'test', timestamp: new Date().toISOString() };
      if (!url) {
        res.status(400).json({ error: '缺少 Webhook 目标地址' });
        return;
      }
      const result = await dispatchWebhook({ url, payload });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        status: 0,
        message: err instanceof Error ? err.message : 'Webhook 发送失败',
      });
    }
  });

  // Delete records batch
  app.post('/api/records/batch-delete', async (req, res) => {
    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      if (ids.length === 0) {
        res.json({ ok: true });
        return;
      }

      const gb = getActiveBackend();
      if (gb) {
        await gb.deleteRecords(ids);
        res.json({ ok: true, mode: 'goatbase' });
        return;
      }

      const idSet = new Set(ids);
      const base = readLocalBase();
      for (const tbl of base.tables) {
        tbl.records = tbl.records.filter((r) => !idSet.has(r.id));
      }
      writeLocalBase(base);
      res.json({ ok: true, mode: 'local' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '删除记录失败',
      });
    }
  });

  // Add comment to record
  app.post('/api/records/:recordId/comments', async (req, res) => {
    try {
      const { recordId } = req.params;
      const comment = req.body;
      if (!comment || typeof comment.content !== 'string' || !comment.content.trim()) {
        res.status(400).json({ error: '评论内容不能为空' });
        return;
      }

      const gb = getActiveBackend();
      if (gb) {
        await gb.addComment(recordId, {
          id: String(comment.id),
          authorId: String(comment.authorId || 'u_lin'),
          content: comment.content.trim(),
          createdAt: String(comment.createdAt || new Date().toISOString()),
        });
        res.json({ ok: true, mode: 'goatbase' });
        return;
      }

      const base = readLocalBase();
      for (const tbl of base.tables) {
        const rec = tbl.records.find((r) => r.id === recordId);
        if (rec) {
          rec.comments.push({
            id: String(comment.id),
            authorId: String(comment.authorId || 'u_lin'),
            content: comment.content.trim(),
            createdAt: String(comment.createdAt || new Date().toISOString()),
          });
          break;
        }
      }
      writeLocalBase(base);
      res.json({ ok: true, mode: 'local' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '发送评论失败',
      });
    }
  });

  // Import JSON snapshot
  app.post('/api/import', async (req, res) => {
    try {
      const body = req.body as BitableBase;
      if (!body || !Array.isArray(body.tables) || body.tables.length === 0) {
        res.status(400).json({ error: '无效的导入 JSON 格式' });
        return;
      }

      const gb = getActiveBackend();
      if (gb) {
        await gb.replaceEntireBase(body);
        res.json({ ok: true, mode: 'goatbase', base: body });
        return;
      }
      writeLocalBase(body);
      res.json({ ok: true, mode: 'local', base: body });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '导入数据失败',
      });
    }
  });

  // Reset to initial seed data
  app.post('/api/reset', async (_req, res) => {
    try {
      const gb = getActiveBackend();
      if (gb) {
        const fresh = structuredClone(SEED_BASE);
        await gb.replaceEntireBase(fresh);
        res.json({ ok: true, mode: 'goatbase', base: fresh });
        return;
      }
      const fresh = resetLocalBase();
      res.json({ ok: true, mode: 'local', base: fresh });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : '重置失败',
      });
    }
  });

  // AI status (read-only metadata; never exposes API keys)
  app.get('/api/ai/status', (_req, res) => {
    res.json(getAIStatus());
  });

  // Single-row AI field generation
  app.post('/api/ai/generate', async (req, res) => {
    try {
      const mode = typeof req.body?.mode === 'string' ? req.body.mode : 'summary';
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const contextText = typeof req.body?.contextText === 'string' ? req.body.contextText : '';
      if (!prompt) {
        res.status(400).json({ error: '缺少 AI 指令提示词' });
        return;
      }
      const text = await generateCellText({ mode, prompt, contextText });
      res.json({ text });
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 生成失败',
      });
    }
  });

  // Natural language table creation
  app.post('/api/ai/create-table', async (req, res) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const members = Array.isArray(req.body?.members)
        ? req.body.members.filter(
            (m: unknown): m is { id: string; name: string } =>
              Boolean(m && typeof m === 'object' && 'id' in m && 'name' in m)
          )
        : [];
      if (!prompt || prompt.length < 2) {
        res.status(400).json({ error: '请输入想要创建的数据表需求描述' });
        return;
      }
      const table = await generateTableFromPrompt(prompt, members);
      res.json({ table });
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 建表失败',
      });
    }
  });

  // AI connectivity probe (server-side only, never exposes keys)
  app.post('/api/ai/test', async (_req, res) => {
    try {
      const result = await testAIConnection();
      res.json(result);
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : '连通性测试失败',
      });
    }
  });

  // AI natural language formula generator
  app.post('/api/ai/formula', async (req, res) => {
    try {
      const instruction =
        typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
      const fieldNames = Array.isArray(req.body?.fieldNames)
        ? req.body.fieldNames.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      if (!instruction) {
        res.status(400).json({ error: '请输入想要计算的公式描述' });
        return;
      }
      const formula = await generateFormulaFromPrompt({ instruction, fieldNames });
      res.json({ formula });
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : '公式生成失败',
      });
    }
  });

  // AI text-to-record extraction
  app.post('/api/ai/extract-record', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const fields = Array.isArray(req.body?.fields) ? (req.body.fields as FieldSchema[]) : [];
      if (!text || text.length < 2) {
        res.status(400).json({ error: '请粘贴需要识别提取的文本内容' });
        return;
      }
      if (fields.length === 0) {
        res.status(400).json({ error: '缺少目标数据表字段定义' });
        return;
      }
      const result = await extractRecordFromText({ text, fields });
      res.json(result);
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 提取记录失败',
      });
    }
  });

  // AI natural language query & filter builder
  app.post('/api/ai/query', async (req, res) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const fields = Array.isArray(req.body?.fields) ? (req.body.fields as FieldSchema[]) : [];
      const sampleRecords = Array.isArray(req.body?.sampleRecords)
        ? (req.body.sampleRecords as Array<Record<string, unknown>>)
        : [];
      if (!question) {
        res.status(400).json({ error: '请输入你想查询的问题或筛选条件' });
        return;
      }
      const result = await queryTableWithNaturalLanguage({
        question,
        fields,
        sampleRecords,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 查询失败',
      });
    }
  });

  // Rotate inbound webhook token for a base
  app.post('/api/bases/:baseId/inbound-token/rotate', (req, res) => {
    try {
      const nextToken = rotateLocalBaseInboundToken(req.params.baseId);
      if (!nextToken) {
        res.status(404).json({ error: '未找到目标多维表格' });
        return;
      }
      res.json({ ok: true, inboundToken: nextToken });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '重置令牌失败',
      });
    }
  });

  // Inbound webhook to append a record into a table (token-authenticated via timingSafeEqual)
  app.post('/api/inbound/:baseId/:tableId', async (req, res) => {
    try {
      const { baseId, tableId } = req.params;
      const base = readLocalBaseById(baseId);
      if (!base) {
        res.status(404).json({ error: '目标多维表格不存在' });
        return;
      }

      const authHeader = String(req.headers.authorization || '').trim();
      const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const headerToken = String(req.headers['x-webhook-token'] || '').trim();
      const providedToken = headerToken || bearerToken;

      if (!base.inboundToken || !safeTokenEqual(providedToken, base.inboundToken)) {
        res.status(401).json({ error: '入站 Webhook 令牌无效或缺失' });
        return;
      }

      const tbl = base.tables.find((t) => t.id === tableId);
      if (!tbl) {
        res.status(404).json({ error: '目标数据表不存在' });
        return;
      }

      const payload =
        req.body?.values && typeof req.body.values === 'object'
          ? (req.body.values as Record<string, unknown>)
          : req.body && typeof req.body === 'object'
            ? (req.body as Record<string, unknown>)
            : {};

      const values: Record<string, CellValue> = {};
      for (const field of tbl.fields) {
        const raw = payload[field.id] !== undefined ? payload[field.id] : payload[field.name];
        if (raw === undefined || raw === null) continue;
        if (field.type === 'select' && field.options?.length) {
          const s = String(raw).trim();
          const m = field.options.find((o) => o.id === s || o.label === s);
          if (m) values[field.id] = m.id;
        } else if (field.type === 'multiSelect' && field.options?.length) {
          const arr = Array.isArray(raw) ? raw : [raw];
          values[field.id] = arr
            .map((x) => field.options?.find((o) => o.id === String(x) || o.label === String(x))?.id)
            .filter((x): x is string => Boolean(x));
        } else if (field.type === 'number' || field.type === 'rating' || field.type === 'progress') {
          const n = Number(raw);
          if (Number.isFinite(n)) values[field.id] = n;
        } else if (field.type === 'checkbox') {
          values[field.id] = Boolean(raw);
        } else {
          values[field.id] = String(raw);
        }
      }

      const now = new Date().toISOString();
      const newRec = {
        id: `rec_${crypto.randomBytes(4).toString('hex')}`,
        values,
        comments: [],
        createdAt: now,
        updatedAt: now,
      };
      tbl.records.push(newRec);

      base.activityLogs = [
        {
          id: `log_${crypto.randomBytes(3).toString('hex')}`,
          timestamp: now,
          action: 'inbound_webhook',
          summary: `通过入站 Webhook 新增 1 条记录至「${tbl.name}」`,
          tableId: tbl.id,
        },
        ...(base.activityLogs ?? []),
      ].slice(0, 120);

      writeLocalBase(base);
      const gb = getActiveBackend();
      if (gb) {
        await gb.upsertRecord(tbl.id, newRec).catch(() => {});
      }

      res.json({ ok: true, recordId: newRec.id, tableId: tbl.id });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '入站 Webhook 处理失败',
      });
    }
  });

  // Snapshot backups (auto daily + manual create/restore/delete)
  app.get('/api/backups', (_req, res) => {
    try {
      res.json({ backups: listBackups() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '获取备份列表失败',
      });
    }
  });

  app.post('/api/backups', async (req, res) => {
    try {
      const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'manual';
      const baseId = typeof req.body?.baseId === 'string' ? req.body.baseId.trim() : '';
      const targetBase = (baseId && readLocalBaseById(baseId)) || readLocalBase();
      const summary = createBackupSnapshot(targetBase, reason);
      res.json({ ok: true, backup: summary });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '创建快照失败',
      });
    }
  });

  app.post('/api/backups/:filename/restore', async (req, res) => {
    try {
      const restored = readBackupSnapshot(req.params.filename);
      if (!restored) {
        res.status(404).json({ error: '快照不存在或文件名不合法' });
        return;
      }
      const normalized: BitableBase = {
        ...restored,
        updatedAt: new Date().toISOString(),
      };
      const gb = getActiveBackend();
      if (gb) {
        await gb.replaceEntireBase(normalized);
      }
      writeLocalBase(normalized);
      res.json({ ok: true, base: normalized });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '恢复快照失败',
      });
    }
  });

  app.delete('/api/backups/:filename', (req, res) => {
    try {
      const deleted = deleteBackupSnapshot(req.params.filename);
      if (!deleted) {
        res.status(404).json({ error: '快照不存在或文件名不合法' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '删除快照失败',
      });
    }
  });

  // Full ZIP backup export (all bases + uploads)
  app.get('/api/backups/export-zip', async (_req, res) => {
    try {
      const { buffer, filename } = await buildFullZipBuffer();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : '打包 ZIP 备份失败',
      });
    }
  });

  // WebDAV remote backup status & sync (credentials strictly server-side env)
  app.get('/api/backups/webdav-status', (_req, res) => {
    res.json(getWebDavStatus());
  });

  app.post('/api/backups/webdav-sync', async (_req, res) => {
    try {
      const result = await syncZipToWebDav();
      res.json(result);
    } catch (err) {
      res.status(err instanceof Error && err.message.includes('尚未配置') ? 503 : 502).json({
        error: err instanceof Error ? err.message : 'WebDAV 同步失败',
      });
    }
  });

  // Calendar .ics subscription feed (authenticated via timingSafeEqual inboundToken)
  const escapeIcsText = (raw: string): string =>
    raw
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');

  const compactDate = (iso: string): string => iso.slice(0, 10).replace(/-/g, '');

  const addOneDayIso = (iso: string): string => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
    return dt.toISOString().slice(0, 10);
  };

  app.get('/api/calendar/:baseId/:tableId.ics', (req, res) => {
    try {
      const { baseId, tableId } = req.params;
      const base = readLocalBaseById(baseId);
      if (!base) {
        res.status(404).send('Base not found');
        return;
      }
      const token = String(req.query.token || '').trim();
      if (!base.inboundToken || !safeTokenEqual(token, base.inboundToken)) {
        res.status(401).send('Invalid or missing subscription token');
        return;
      }
      const tbl = base.tables.find((t) => t.id === tableId);
      if (!tbl) {
        res.status(404).send('Table not found');
        return;
      }
      const reqFieldId = typeof req.query.fieldId === 'string' ? req.query.fieldId : '';
      const dateField =
        tbl.fields.find((f) => f.id === reqFieldId && (f.type === 'date' || f.type === 'dateRange')) ??
        tbl.fields.find((f) => f.type === 'date' || f.type === 'dateRange');
      if (!dateField) {
        res.status(400).send('No date field in table');
        return;
      }
      const primaryField = tbl.fields.find((f) => f.isPrimary) ?? tbl.fields[0];
      const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      const lines: string[] = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Personal Bitable//Calendar Feed//CN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:${escapeIcsText(`${base.title} - ${tbl.name}`)}`,
      ];

      for (const rec of tbl.records) {
        const raw = rec.values[dateField.id];
        let startIso = '';
        let endIso = '';
        if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
          startIso = raw.slice(0, 10);
          endIso = addOneDayIso(startIso);
        } else if (raw && typeof raw === 'object' && 'start' in raw) {
          const dr = raw as { start?: string; end?: string };
          if (dr.start && /^\d{4}-\d{2}-\d{2}/.test(dr.start)) {
            startIso = dr.start.slice(0, 10);
            const rawEnd = dr.end && /^\d{4}-\d{2}-\d{2}/.test(dr.end) ? dr.end.slice(0, 10) : startIso;
            endIso = addOneDayIso(rawEnd < startIso ? startIso : rawEnd);
          }
        }
        if (!startIso) continue;
        const summary = primaryField ? String(rec.values[primaryField.id] ?? '未命名记录') : rec.id;
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:${rec.id}@bitable.local`);
        lines.push(`DTSTAMP:${dtStamp}`);
        lines.push(`DTSTART;VALUE=DATE:${compactDate(startIso)}`);
        lines.push(`DTEND;VALUE=DATE:${compactDate(endIso)}`);
        lines.push(`SUMMARY:${escapeIcsText(summary)}`);
        lines.push('END:VEVENT');
      }
      lines.push('END:VCALENDAR');
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="${tableId}.ics"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(lines.join('\r\n'));
    } catch (err) {
      res.status(500).send(err instanceof Error ? err.message : 'Calendar export failed');
    }
  });

  // AI batch field cleaning / classification
  app.post('/api/ai/clean-field', async (req, res) => {
    try {
      const instruction =
        typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
      const field = req.body?.field as FieldSchema | undefined;
      const records = Array.isArray(req.body?.records)
        ? (req.body.records as Array<{ id: string; currentValue: string; contextText: string }>)
        : [];
      if (!instruction) {
        res.status(400).json({ error: '请输入清洗或分类规则描述' });
        return;
      }
      if (!field || !field.id || !field.name) {
        res.status(400).json({ error: '缺少目标字段定义' });
        return;
      }
      const result = await cleanFieldValuesWithAI({ instruction, field, records });
      res.json(result);
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 清洗失败',
      });
    }
  });

  // AI table digest report
  app.post('/api/ai/digest', async (req, res) => {
    try {
      const baseTitle = typeof req.body?.baseTitle === 'string' ? req.body.baseTitle : '多维表格';
      const tableName = typeof req.body?.tableName === 'string' ? req.body.tableName : '数据表';
      const statsText = typeof req.body?.statsText === 'string' ? req.body.statsText : '';
      const recentRows = Array.isArray(req.body?.recentRows)
        ? req.body.recentRows.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      const digest = await generateDigestWithAI({
        baseTitle,
        tableName,
        statsText,
        recentRows,
      });
      res.json({ digest });
    } catch (err) {
      if (err instanceof AIConfigError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI 生成简报失败',
      });
    }
  });

  // Mount Vite middleware in dev, or serve static dist in production (with optional APP_BASE_PATH e.g. /bitable)
  const rawBasePath = (process.env.APP_BASE_PATH || '/').trim();
  const basePath = rawBasePath.startsWith('/') ? rawBasePath.replace(/\/+$/, '') || '/' : `/${rawBasePath}`;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      if (basePath !== '/') {
        app.use(basePath, express.static(distDir));
        app.get(`${basePath}/*`, (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    startAutomationScheduler();
    console.log(`[server] 服务已启动: http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[server] 启动失败:', err);
  process.exit(1);
});
