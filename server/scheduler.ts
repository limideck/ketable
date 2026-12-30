import type { AutomationRule, BitableBase } from '../src/types';
import { generateDigestWithAI } from './aiClient';
import { dispatchWebhook } from './automationEngine';
import { listLocalBases, readLocalBaseById, writeLocalBase } from './localStore';

const lastFiredMap = new Map<string, string>();
let timerRef: NodeJS.Timeout | null = null;

function shouldFireRule(rule: AutomationRule, now: Date): boolean {
  if (!rule.enabled || rule.trigger !== 'schedule' || !rule.scheduleTime) return false;
  const p = (n: number) => String(n).padStart(2, '0');
  const currentHHMM = `${p(now.getHours())}:${p(now.getMinutes())}`;
  if (rule.scheduleTime !== currentHHMM) return false;

  if (rule.scheduleFreq === 'weekly') {
    const targetDay = typeof rule.scheduleDay === 'number' ? rule.scheduleDay : 1;
    if (now.getDay() !== targetDay) return false;
  }

  const minuteKey = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${currentHHMM}`;
  if (lastFiredMap.get(rule.id) === minuteKey) return false;
  lastFiredMap.set(rule.id, minuteKey);
  return true;
}

function buildTableStatsSummary(tbl: BitableBase['tables'][number]): {
  statsText: string;
  recentRows: string[];
} {
  const today = new Date().toISOString().slice(0, 10);
  let overdue = 0;
  let dueToday = 0;
  const dateField = tbl.fields.find((f) => f.type === 'date' || f.type === 'dateRange');
  const primaryField = tbl.fields.find((f) => f.isPrimary) ?? tbl.fields[0];

  const recentRows = tbl.records.slice(0, 25).map((r) => {
    const title = primaryField ? String(r.values[primaryField.id] ?? '(无标题)') : r.id;
    let dateStr = '';
    if (dateField) {
      const raw = r.values[dateField.id];
      if (typeof raw === 'string') dateStr = raw.slice(0, 10);
      else if (raw && typeof raw === 'object' && 'end' in raw) dateStr = String((raw as { end?: string }).end ?? '').slice(0, 10);
    }
    if (dateStr) {
      if (dateStr < today) overdue++;
      else if (dateStr === today) dueToday++;
    }
    return `- ${title}${dateStr ? ` (日期: ${dateStr})` : ''}`;
  });

  const statsText = `总记录 ${tbl.records.length} 条，今日到期 ${dueToday} 条，已逾期日期 ${overdue} 条`;
  return { statsText, recentRows };
}

async function runTick(): Promise<void> {
  const now = new Date();
  let bases;
  try {
    bases = listLocalBases();
  } catch {
    return;
  }

  for (const summary of bases) {
    const base: BitableBase | null = readLocalBaseById(summary.id);
    if (!base || !Array.isArray(base.automations) || base.automations.length === 0) continue;

    let mutated = false;
    for (const rule of base.automations) {
      if (!shouldFireRule(rule, now)) continue;
      const tbl = base.tables.find((t) => t.id === rule.tableId);
      if (!tbl) continue;

      if (rule.action === 'webhook' && rule.webhookUrl) {
        const { statsText, recentRows } = buildTableStatsSummary(tbl);
        let message = `定时提醒：「${tbl.name}」${statsText}。`;
        if (rule.autoDigest) {
          try {
            message = await generateDigestWithAI({
              baseTitle: base.title,
              tableName: tbl.name,
              statsText,
              recentRows,
            });
          } catch {
            // Fall back to deterministic stats summary if AI is unconfigured or unavailable
          }
        }
        const res = await dispatchWebhook({
          url: rule.webhookUrl,
          payload: {
            event: 'bitable.schedule',
            ruleName: rule.name,
            baseTitle: base.title,
            tableName: tbl.name,
            recordCount: tbl.records.length,
            timestamp: now.toISOString(),
            message,
          },
        });
        rule.lastRunAt = now.toISOString();
        rule.lastResult = res.ok
          ? `定时推送成功 (${res.status})`
          : `定时推送失败：${res.message}`;
        rule.runCount = (rule.runCount ?? 0) + 1;
        mutated = true;
      }
    }

    if (mutated) {
      try {
        writeLocalBase(base);
      } catch {
        // ignore transient write errors
      }
    }
  }
}

export function startAutomationScheduler(): void {
  if (timerRef) return;
  timerRef = setInterval(() => {
    void runTick();
  }, 60_000);
  timerRef.unref?.();
}
