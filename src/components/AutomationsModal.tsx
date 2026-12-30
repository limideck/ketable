import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
import type {
  AutomationActionType,
  AutomationRule,
  AutomationTriggerType,
  DataTable,
} from '../types';
import { formatDateTime, uid } from '../utils/tableEngine';
import {
  generateAIDigestApi,
  rotateInboundTokenApi,
  triggerWebhookApi,
} from '../services/api';

interface AutomationsModalProps {
  baseId: string;
  inboundToken?: string;
  tables: DataTable[];
  activeTableId: string;
  automations: AutomationRule[];
  onChangeAutomations: (next: AutomationRule[]) => void;
  onInboundTokenRotated?: (token: string) => void;
  onClose: () => void;
}

const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  recordCreated: '当新增记录时',
  fieldChanged: '当指定字段变更时',
  schedule: '按定时周期执行',
};

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const ACTION_LABELS: Record<AutomationActionType, string> = {
  updateField: '自动修改字段值',
  aiFill: '触发 AI 字段填充',
  webhook: '发送 Webhook 通知',
};

export function AutomationsModal({
  baseId,
  inboundToken,
  tables,
  activeTableId,
  automations,
  onChangeAutomations,
  onInboundTokenRotated,
  onClose,
}: AutomationsModalProps) {
  const [testingId, setTestingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftTableId, setDraftTableId] = useState(activeTableId);
  const [draftTrigger, setDraftTrigger] = useState<AutomationTriggerType>('recordCreated');
  const [draftTriggerFieldId, setDraftTriggerFieldId] = useState('');
  const [draftTriggerValue, setDraftTriggerValue] = useState('');
  const [draftScheduleFreq, setDraftScheduleFreq] = useState<'daily' | 'weekly'>('daily');
  const [draftScheduleTime, setDraftScheduleTime] = useState('09:00');
  const [draftScheduleDay, setDraftScheduleDay] = useState(1);
  const [draftAction, setDraftAction] = useState<AutomationActionType>('updateField');
  const [draftActionFieldId, setDraftActionFieldId] = useState('');
  const [draftActionValue, setDraftActionValue] = useState('');
  const [draftWebhookUrl, setDraftWebhookUrl] = useState('');
  const [draftAutoDigest, setDraftAutoDigest] = useState(false);
  const [digestPreview, setDigestPreview] = useState<string | null>(null);
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState('');
  const [formError, setFormError] = useState('');
  const [rotatingToken, setRotatingToken] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [tokenHint, setTokenHint] = useState('');

  const selectedTable = tables.find((t) => t.id === draftTableId) ?? tables[0];
  const tableFields = selectedTable?.fields ?? [];
  const aiFields = tableFields.filter((f) => f.type === 'ai');

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!selectedTable) return;
    if (draftAction === 'webhook') {
      if (!/^https?:\/\//i.test(draftWebhookUrl.trim())) {
        setFormError('请输入有效的 http:// 或 https:// Webhook 地址');
        return;
      }
    } else if (draftAction === 'updateField' && !draftActionFieldId) {
      setFormError('请选择要自动更新的目标字段');
      return;
    } else if (draftAction === 'aiFill' && !draftActionFieldId) {
      setFormError(
        aiFields.length === 0 ? '该数据表暂无 AI 智能字段' : '请选择要触发的 AI 字段'
      );
      return;
    }

    const rule: AutomationRule = {
      id: uid('auto'),
      name:
        draftName.trim() ||
        `${TRIGGER_LABELS[draftTrigger]} → ${ACTION_LABELS[draftAction]}`,
      enabled: true,
      tableId: selectedTable.id,
      trigger: draftTrigger,
      triggerFieldId: draftTrigger === 'fieldChanged' ? draftTriggerFieldId || tableFields[0]?.id : undefined,
      triggerValue: draftTrigger === 'fieldChanged' ? draftTriggerValue.trim() || undefined : undefined,
      scheduleFreq: draftTrigger === 'schedule' ? draftScheduleFreq : undefined,
      scheduleTime: draftTrigger === 'schedule' ? draftScheduleTime : undefined,
      scheduleDay: draftTrigger === 'schedule' && draftScheduleFreq === 'weekly' ? draftScheduleDay : undefined,
      action: draftAction,
      actionFieldId: draftAction !== 'webhook' ? draftActionFieldId : undefined,
      actionValue: draftAction === 'updateField' ? draftActionValue : undefined,
      webhookUrl: draftAction === 'webhook' ? draftWebhookUrl.trim() : undefined,
      autoDigest:
        draftTrigger === 'schedule' && draftAction === 'webhook' ? draftAutoDigest : undefined,
      runCount: 0,
    };
    onChangeAutomations([rule, ...automations]);
    setDraftName('');
    setDraftTriggerValue('');
    setDraftActionValue('');
    setDraftWebhookUrl('');
    setDraftAutoDigest(false);
  };

  const handleTestWebhook = async (rule: AutomationRule) => {
    if (!rule.webhookUrl) return;
    setTestingId(rule.id);
    try {
      const tbl = tables.find((t) => t.id === rule.tableId);
      const res = await triggerWebhookApi(rule.webhookUrl, {
        event: 'bitable.automation.test',
        ruleName: rule.name,
        tableName: tbl?.name ?? '',
        timestamp: new Date().toISOString(),
        message: '这是一条来自多维表格自动化的测试通知。',
      });
      onChangeAutomations(
        automations.map((a) =>
          a.id === rule.id
            ? {
                ...a,
                lastRunAt: new Date().toISOString(),
                lastResult: res.ok
                  ? `测试成功 (${res.status})`
                  : `测试失败：${res.message}`,
                runCount: (a.runCount ?? 0) + 1,
              }
            : a
        )
      );
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale flex flex-col max-h-[86vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0] shrink-0">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-[15px] font-semibold text-[#1F2329]">
              自动化工作流（{automations.length}）
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Create Form */}
          <form
            onSubmit={handleAddRule}
            className="p-4 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-3"
          >
            <div className="text-[13px] font-semibold text-[#1F2329]">新建自动化规则</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="规则名称（可选）"
                className="px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
              />
              <select
                value={draftTableId}
                onChange={(e) => {
                  setDraftTableId(e.target.value);
                  setDraftTriggerFieldId('');
                  setDraftActionFieldId('');
                }}
                className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    数据表：{t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={draftTrigger}
                onChange={(e) => {
                  const next = e.target.value as AutomationTriggerType;
                  setDraftTrigger(next);
                  if (next === 'schedule') setDraftAction('webhook');
                }}
                className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
              >
                <option value="recordCreated">当新增记录时</option>
                <option value="fieldChanged">当指定字段变更时</option>
                <option value="schedule">按定时周期（推送摘要）</option>
              </select>

              {draftTrigger === 'fieldChanged' && (
                <>
                  <select
                    value={draftTriggerFieldId || tableFields[0]?.id || ''}
                    onChange={(e) => setDraftTriggerFieldId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                  >
                    {tableFields.map((f) => (
                      <option key={f.id} value={f.id}>
                        字段：{f.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={draftTriggerValue}
                    onChange={(e) => setDraftTriggerValue(e.target.value)}
                    placeholder="仅匹配该值（留空=任意）"
                    className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                  />
                </>
              )}

              {draftTrigger === 'schedule' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={draftScheduleFreq}
                      onChange={(e) =>
                        setDraftScheduleFreq(e.target.value as 'daily' | 'weekly')
                      }
                      className="flex-1 px-2 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                    >
                      <option value="daily">每天</option>
                      <option value="weekly">每周</option>
                    </select>
                    {draftScheduleFreq === 'weekly' && (
                      <select
                        value={draftScheduleDay}
                        onChange={(e) => setDraftScheduleDay(Number(e.target.value))}
                        className="px-2 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                      >
                        {WEEKDAYS.map((w, idx) => (
                          <option key={w} value={idx}>
                            {w}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <input
                    type="time"
                    value={draftScheduleTime}
                    onChange={(e) => setDraftScheduleTime(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                  />
                </>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={draftAction}
                onChange={(e) => {
                  setDraftAction(e.target.value as AutomationActionType);
                  setDraftActionFieldId('');
                }}
                className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
              >
                <option value="updateField">动作：自动修改字段值</option>
                <option value="aiFill">动作：触发 AI 字段填充</option>
                <option value="webhook">动作：发送 Webhook</option>
              </select>

              {draftAction === 'webhook' ? (
                <input
                  type="url"
                  value={draftWebhookUrl}
                  onChange={(e) => setDraftWebhookUrl(e.target.value)}
                  placeholder="https://...（飞书机器人 / Bark / HTTP）"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                />
              ) : draftAction === 'aiFill' ? (
                <select
                  value={draftActionFieldId}
                  onChange={(e) => setDraftActionFieldId(e.target.value)}
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                >
                  <option value="">选择 AI 目标字段…</option>
                  {aiFields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <select
                    value={draftActionFieldId}
                    onChange={(e) => setDraftActionFieldId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                  >
                    <option value="">目标字段…</option>
                    {tableFields
                      .filter(
                        (f) =>
                          f.type !== 'formula' &&
                          f.type !== 'lookup' &&
                          f.type !== 'autoNumber' &&
                          f.type !== 'createdAt' &&
                          f.type !== 'updatedAt'
                      )
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={draftActionValue}
                    onChange={(e) => setDraftActionValue(e.target.value)}
                    placeholder="写入的值（单选可填标签名）"
                    className="px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[12.5px] outline-none focus:border-[#3370FF]"
                  />
                </>
              )}
            </div>

            {draftTrigger === 'schedule' && draftAction === 'webhook' && (
              <label className="flex items-center gap-2 text-[12px] text-[#4E5969] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftAutoDigest}
                  onChange={(e) => setDraftAutoDigest(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#3370FF]"
                />
                <span>推送时由 AI 自动生成简报摘要（未配置 AI 时自动回退为统计汇总）</span>
              </label>
            )}

            {formError && <p className="text-[12px] text-[#C02E2E]">{formError}</p>}

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#3370FF] text-white text-[12.5px] font-medium hover:bg-[#245BDB]"
              >
                <Plus className="w-3.5 h-3.5" />
                添加规则
              </button>
            </div>
          </form>

          {/* AI Digest Preview */}
          <div className="p-4 rounded-lg bg-[#F5F8FF] border border-[#D6E4FF] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1F2329]">
                <Sparkles className="w-4 h-4 text-[#3370FF]" />
                AI 日报 / 周报简报预览
              </div>
              <button
                type="button"
                disabled={digestLoading || !selectedTable}
                onClick={async () => {
                  if (!selectedTable) return;
                  setDigestLoading(true);
                  setDigestError('');
                  try {
                    const primary = selectedTable.fields.find((f) => f.isPrimary) ?? selectedTable.fields[0];
                    const recentRows = selectedTable.records.slice(0, 12).map((r) => {
                      const val = primary ? r.values[primary.id] : '';
                      return typeof val === 'string' && val.trim() ? val.trim() : r.id;
                    });
                    const statsText = `数据表「${selectedTable.name}」共 ${selectedTable.records.length} 条记录，${selectedTable.fields.length} 个字段。`;
                    const text = await generateAIDigestApi({
                      baseTitle: selectedTable.name,
                      tableName: selectedTable.name,
                      statsText,
                      recentRows,
                    });
                    setDigestPreview(text);
                  } catch (err) {
                    setDigestError(err instanceof Error ? err.message : '生成简报失败');
                  } finally {
                    setDigestLoading(false);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#B3CCFF] bg-white hover:bg-[#EBF2FF] text-[12px] text-[#245BDB] disabled:opacity-50"
              >
                {digestLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                立即生成预览
              </button>
            </div>
            {digestError && <p className="text-[12px] text-[#C02E2E]">{digestError}</p>}
            {digestPreview && (
              <pre className="p-3 rounded-md bg-white border border-[#DEE0E3] text-[12px] text-[#1F2329] whitespace-pre-wrap leading-relaxed font-sans">
                {digestPreview}
              </pre>
            )}
          </div>

          {/* Existing Rules */}
          <div className="space-y-2">
            <div className="text-[13px] font-semibold text-[#1F2329]">已配置规则</div>
            {automations.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-[#8F959E] border border-dashed border-[#DEE0E3] rounded-lg">
                暂无自动化规则，可在上方创建触发器与动作。
              </div>
            ) : (
              automations.map((rule) => {
                const tbl = tables.find((t) => t.id === rule.tableId);
                const triggerField = tbl?.fields.find((f) => f.id === rule.triggerFieldId);
                const actionField = tbl?.fields.find((f) => f.id === rule.actionFieldId);
                return (
                  <div
                    key={rule.id}
                    className="p-3.5 rounded-lg border border-[#EBEDF0] bg-white flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={() =>
                            onChangeAutomations(
                              automations.map((a) =>
                                a.id === rule.id ? { ...a, enabled: !a.enabled } : a
                              )
                            )
                          }
                          className="w-4 h-4 accent-[#3370FF] cursor-pointer shrink-0"
                        />
                        <span
                          className={`text-[13.5px] font-medium truncate ${
                            rule.enabled ? 'text-[#1F2329]' : 'text-[#8F959E] line-through'
                          }`}
                        >
                          {rule.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {rule.action === 'webhook' && rule.webhookUrl && (
                          <button
                            type="button"
                            disabled={testingId === rule.id}
                            onClick={() => handleTestWebhook(rule)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DEE0E3] text-[11.5px] text-[#245BDB] hover:bg-[#EBF2FF] disabled:opacity-50"
                          >
                            {testingId === rule.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                            测试发送
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onChangeAutomations(automations.filter((a) => a.id !== rule.id))
                          }
                          className="p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-[12px] text-[#646A73] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>表：{tbl?.name ?? rule.tableId}</span>
                      <span className="inline-flex items-center gap-1">
                        {rule.trigger === 'schedule' && <Clock className="w-3 h-3" />}
                        触发：{TRIGGER_LABELS[rule.trigger]}
                        {rule.trigger === 'schedule'
                          ? `（${rule.scheduleFreq === 'weekly' ? `每${WEEKDAYS[rule.scheduleDay ?? 1]}` : '每天'} ${rule.scheduleTime ?? '09:00'}）`
                          : ''}
                        {triggerField ? `（${triggerField.name}` : ''}
                        {triggerField && rule.triggerValue ? `=${rule.triggerValue}）` : triggerField ? '）' : ''}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {rule.action === 'webhook' && <Webhook className="w-3 h-3" />}
                        动作：{ACTION_LABELS[rule.action]}
                        {actionField ? `（${actionField.name}）` : ''}
                        {rule.autoDigest ? ' · 含 AI 简报' : ''}
                      </span>
                    </div>

                    {(rule.lastRunAt || (rule.runCount ?? 0) > 0) && (
                      <div className="text-[11.5px] text-[#8F959E] font-mono">
                        累计执行 {rule.runCount ?? 0} 次
                        {rule.lastRunAt ? ` · 最近：${formatDateTime(rule.lastRunAt)}` : ''}
                        {rule.lastResult ? ` · ${rule.lastResult}` : ''}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Inbound Webhook Card */}
          <div className="p-4 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1F2329]">
                <Webhook className="w-4 h-4 text-[#3370FF]" />
                入站 Webhook 自动录表
              </div>
              <button
                type="button"
                disabled={rotatingToken}
                onClick={async () => {
                  setRotatingToken(true);
                  setTokenHint('');
                  try {
                    const nextToken = await rotateInboundTokenApi(baseId);
                    onInboundTokenRotated?.(nextToken);
                    setTokenHint('已生成新令牌，旧令牌立即失效');
                  } catch (err) {
                    setTokenHint(err instanceof Error ? err.message : '重置失败');
                  } finally {
                    setRotatingToken(false);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DEE0E3] bg-white hover:bg-[#F5F6F7] text-[11.5px] text-[#1F2329] disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${rotatingToken ? 'animate-spin' : ''}`} />
                重置令牌
              </button>
            </div>
            <p className="text-[12px] text-[#646A73] leading-relaxed">
              外部系统（表单工具、脚本、快捷指令）可通过 POST 请求向当前数据表「{selectedTable?.name}」自动写入记录。
            </p>
            {(() => {
              const origin =
                typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
              const endpoint = `${origin}/api/inbound/${baseId}/${selectedTable?.id ?? activeTableId}`;
              const primaryName = selectedTable?.fields[0]?.name ?? '标题';
              const tokenStr = inboundToken || '<未生成>';
              const curlSnippet = `curl -X POST "${endpoint}" \\\n  -H "Content-Type: application/json" \\\n  -H "x-webhook-token: ${tokenStr}" \\\n  -d '{"${primaryName}": "来自外部 Webhook 的新记录"}'`;
              return (
                <div className="space-y-2">
                  <div className="relative">
                    <pre className="p-2.5 pr-16 rounded-md bg-white border border-[#DEE0E3] text-[11px] font-mono text-[#1F2329] overflow-x-auto leading-relaxed">
                      {curlSnippet}
                    </pre>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(curlSnippet).catch(() => {});
                        setCopiedCurl(true);
                        setTimeout(() => setCopiedCurl(false), 1600);
                      }}
                      className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F5F6F7] hover:bg-[#EBF2FF] hover:text-[#245BDB] text-[11px] text-[#4E5969]"
                    >
                      {copiedCurl ? <Check className="w-3 h-3 text-[#1FA862]" /> : <Copy className="w-3 h-3" />}
                      {copiedCurl ? '已复制' : '复制'}
                    </button>
                  </div>
                  {tokenHint && <p className="text-[11.5px] text-[#157B48]">{tokenHint}</p>}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
