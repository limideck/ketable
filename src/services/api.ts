import type { BaseSummary, BitableBase, DataTable, RecordComment, TableRecord, TeamMember } from '../types';

export type BackendMode = 'goatbase' | 'local';

export interface BackendHealth {
  ok: boolean;
  mode: BackendMode;
  goatbaseConfigured: boolean;
  goatbaseOrigin: string | null;
  goatbaseConnected: boolean;
}

export async function fetchHealth(): Promise<BackendHealth | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    return (await res.json()) as BackendHealth;
  } catch {
    return null;
  }
}

export async function fetchBase(): Promise<{ mode: BackendMode; base: BitableBase }> {
  const res = await fetch('/api/base');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return (await res.json()) as { mode: BackendMode; base: BitableBase };
}

export async function saveFullBase(base: BitableBase): Promise<BackendMode> {
  const res = await fetch('/api/base', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(base),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '同步到后端失败');
  }
  const data = await res.json();
  return data.mode as BackendMode;
}

export async function listBasesApi(): Promise<{ mode: BackendMode; bases: BaseSummary[] }> {
  const res = await fetch('/api/bases');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '加载空间列表失败');
  }
  return (await res.json()) as { mode: BackendMode; bases: BaseSummary[] };
}

export async function createBaseApi(title: string): Promise<BitableBase> {
  const res = await fetch('/api/bases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '创建多维表格失败');
  }
  const data = (await res.json()) as { base: BitableBase };
  return data.base;
}

export async function fetchBaseByIdApi(baseId: string): Promise<{ mode: BackendMode; base: BitableBase }> {
  const res = await fetch(`/api/bases/${encodeURIComponent(baseId)}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '加载多维表格失败');
  }
  return (await res.json()) as { mode: BackendMode; base: BitableBase };
}

export async function saveBaseByIdApi(base: BitableBase): Promise<BackendMode> {
  const res = await fetch(`/api/bases/${encodeURIComponent(base.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(base),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '同步到后端失败');
  }
  const data = await res.json();
  return data.mode as BackendMode;
}

export async function deleteBaseApi(baseId: string): Promise<void> {
  const res = await fetch(`/api/bases/${encodeURIComponent(baseId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '删除多维表格失败');
  }
}

export async function upsertRecordApi(
  tableId: string,
  record: TableRecord,
  baseId?: string
): Promise<void> {
  const qs = baseId ? `?baseId=${encodeURIComponent(baseId)}` : '';
  const res = await fetch(
    `/api/tables/${encodeURIComponent(tableId)}/records/${encodeURIComponent(record.id)}${qs}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    }
  );
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '保存记录失败');
  }
}

export async function uploadFileApi(file: File): Promise<{
  id: string;
  name: string;
  url: string;
  type: 'image' | 'file';
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });

  const res = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: file.name, data: dataUrl }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '上传失败');
  }
  const json = (await res.json()) as {
    file: { id: string; name: string; url: string; type: 'image' | 'file' };
  };
  return json.file;
}

export async function triggerWebhookApi(
  url: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; message: string }> {
  const res = await fetch('/api/automations/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, payload }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: number;
    message?: string;
    error?: string;
  };
  return {
    ok: Boolean(data.ok),
    status: data.status ?? res.status,
    message: data.message || data.error || 'Webhook 执行结束',
  };
}

export async function addCommentApi(recordId: string, comment: RecordComment): Promise<void> {
  const res = await fetch(`/api/records/${encodeURIComponent(recordId)}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(comment),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '保存评论失败');
  }
}

export async function importBaseApi(base: BitableBase): Promise<{ mode: BackendMode; base: BitableBase }> {
  const res = await fetch('/api/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(base),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '导入数据失败');
  }
  return (await res.json()) as { mode: BackendMode; base: BitableBase };
}

export async function resetBaseApi(): Promise<{ mode: BackendMode; base: BitableBase }> {
  const res = await fetch('/api/reset', {
    method: 'POST',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '重置数据失败');
  }
  return (await res.json()) as { mode: BackendMode; base: BitableBase };
}

export interface AIStatus {
  configured: boolean;
  baseUrlOrigin: string | null;
  model: string | null;
  hasApiKey: boolean;
  providerHint: string;
}

export async function fetchAIStatus(): Promise<AIStatus | null> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) return null;
    return (await res.json()) as AIStatus;
  } catch {
    return null;
  }
}

export async function generateAICellApi(params: {
  mode: string;
  prompt: string;
  contextText: string;
  signal?: AbortSignal;
}): Promise<string> {
  const res = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      mode: params.mode,
      prompt: params.prompt,
      contextText: params.contextText,
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `AI 生成失败 (${res.status})`);
  }
  const data = (await res.json()) as { text: string };
  return data.text;
}

export async function createTableWithAIApi(
  prompt: string,
  members: TeamMember[]
): Promise<DataTable> {
  const res = await fetch('/api/ai/create-table', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      members: members.map((m) => ({ id: m.id, name: m.name })),
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `AI 建表失败 (${res.status})`);
  }
  const data = (await res.json()) as { table: DataTable };
  return data.table;
}

export async function testAIConnectionApi(): Promise<{
  ok: boolean;
  latencyMs: number;
  model: string | null;
  reply: string;
}> {
  const res = await fetch('/api/ai/test', { method: 'POST' });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    latencyMs?: number;
    model?: string | null;
    reply?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `连通性测试失败 (${res.status})`);
  }
  return {
    ok: Boolean(data.ok),
    latencyMs: data.latencyMs ?? 0,
    model: data.model ?? null,
    reply: data.reply ?? '',
  };
}

export async function generateAIFormulaApi(
  instruction: string,
  fieldNames: string[]
): Promise<string> {
  const res = await fetch('/api/ai/formula', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instruction, fieldNames }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    formula?: string;
    error?: string;
  };
  if (!res.ok || !data.formula) {
    throw new Error(data.error || 'AI 生成公式失败');
  }
  return data.formula;
}
