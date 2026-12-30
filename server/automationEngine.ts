export async function dispatchWebhook(params: {
  url: string;
  payload: Record<string, unknown>;
}): Promise<{ ok: boolean; status: number; message: string }> {
  let parsed: URL;
  try {
    parsed = new URL(params.url.trim());
  } catch {
    throw new Error('Webhook 地址格式无效');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook 仅支持 http:// 或 https:// 协议');
  }

  const body = JSON.stringify(params.payload).slice(0, 64 * 1024);

  let resp: Response;
  try {
    resp = await fetch(parsed.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Bitable-SelfHosted-Automation/1.0',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Webhook 请求超时（10秒）'
        : `Webhook 发送失败: ${err instanceof Error ? err.message : '网络异常'}`;
    throw new Error(msg);
  }

  const text = await resp.text().catch(() => '');
  return {
    ok: resp.ok,
    status: resp.status,
    message: resp.ok
      ? `发送成功 (HTTP ${resp.status})`
      : `目标返回异常 (HTTP ${resp.status}): ${text.slice(0, 120)}`,
  };
}
