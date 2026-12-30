import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Server,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type {
  BackupSummary,
  BitableBase,
  CellValue,
  DataTable,
  FieldSchema,
  FieldType,
  OptionColorKey,
  TableRecord,
} from '../types';
import { FIELD_TYPE_META, OPTION_COLOR_KEYS } from '../types';
import {
  cleanupOrphanUploadsApi,
  createBackupApi,
  deleteBackupApi,
  fetchWebDavStatusApi,
  listBackupsApi,
  restoreBackupApi,
  scanOrphanUploadsApi,
  syncWebDavBackupApi,
  testAIConnectionApi,
  type AIStatus,
  type BackendHealth,
  type OrphanUploadItem,
  type WebDavStatus,
} from '../services/api';
import { formatDateTime, inferColumnType, parseDelimitedText, tableToCSV, uid } from '../utils/tableEngine';
import { exportBaseToXlsx, exportTableToXlsx, parseXlsxFile, type ParsedExcelSheet } from '../utils/excelUtils';
import { Archive, CloudUpload, FolderSearch } from 'lucide-react';

interface JsonModalProps {
  base: BitableBase;
  activeTable: DataTable;
  backendHealth: BackendHealth | null;
  aiStatus?: AIStatus | null;
  onImportBase: (nextBase: BitableBase) => void;
  onImportCSVAsTable?: (newTable: DataTable) => void;
  onAppendCSVRecords?: (records: TableRecord[]) => void;
  onResetDemo: () => void;
  onClose: () => void;
}

const CSV_TYPES: FieldType[] = ['text', 'longText', 'number', 'select', 'date', 'checkbox', 'url', 'email', 'phone'];

export function JsonModal({
  base,
  activeTable,
  backendHealth,
  aiStatus,
  onImportBase,
  onImportCSVAsTable,
  onAppendCSVRecords,
  onResetDemo,
  onClose,
}: JsonModalProps) {
  const [tab, setTab] = useState<'export' | 'import' | 'csv' | 'backups' | 'backend'>('export');
  const [importText, setImportText] = useState('');
  const [csvText, setCsvText] = useState('');
  const [csvDelimiter, setCsvDelimiter] = useState<',' | '\t'>(',');
  const [csvTableName, setCsvTableName] = useState('导入的数据表');
  const [csvTypeOverrides, setCsvTypeOverrides] = useState<Record<number, FieldType>>({});
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [backups, setBackups] = useState<BackupSummary[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringFile, setRestoringFile] = useState<string | null>(null);
  const [confirmRestoreFile, setConfirmRestoreFile] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [excelSheets, setExcelSheets] = useState<ParsedExcelSheet[]>([]);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [webDavStatus, setWebDavStatus] = useState<WebDavStatus | null>(null);
  const [syncingWebDav, setSyncingWebDav] = useState(false);
  const [orphans, setOrphans] = useState<OrphanUploadItem[] | null>(null);
  const [orphansBytes, setOrphansBytes] = useState(0);
  const [scanningOrphans, setScanningOrphans] = useState(false);
  const [cleaningOrphans, setCleaningOrphans] = useState(false);

  const loadBackups = async () => {
    setBackupsLoading(true);
    try {
      const [list, wd] = await Promise.all([listBackupsApi(), fetchWebDavStatusApi()]);
      setBackups(list);
      setWebDavStatus(wd);
    } catch (err) {
      setBackupMsg({ ok: false, text: err instanceof Error ? err.message : '加载快照失败' });
    } finally {
      setBackupsLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'backups') {
      void loadBackups();
    }
  }, [tab]);

  const jsonPreview = JSON.stringify(base, null, 2);

  const csvPreview = useMemo(() => {
    if (!csvText.trim()) return { headers: [] as string[], rows: [] as string[][], inferred: [] as FieldType[] };
    const parsed = parseDelimitedText(csvText, csvDelimiter);
    const inferred = parsed.headers.map((_, colIdx) => {
      const colSamples = parsed.rows.slice(0, 40).map((r) => r[colIdx] ?? '');
      return csvTypeOverrides[colIdx] ?? inferColumnType(colSamples);
    });
    return { ...parsed, inferred };
  }, [csvText, csvDelimiter, csvTypeOverrides]);

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonPreview);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('当前环境无法自动复制，请使用下载功能');
    }
  };

  const handleImportSubmit = () => {
    setError('');
    try {
      const parsed = JSON.parse(importText) as BitableBase;
      if (!parsed || !Array.isArray(parsed.tables) || parsed.tables.length === 0) {
        setError('JSON 格式不符合要求：缺少有效的 tables 数组');
        return;
      }
      onImportBase(parsed);
      onClose();
    } catch {
      setError('JSON 解析失败，请检查语法是否正确');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result ?? ''));
      setError('');
    };
    reader.readAsText(file);
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      try {
        const sheets = await parseXlsxFile(file);
        if (sheets.length === 0) {
          setError('未在 Excel 文件中读取到有效数据');
          return;
        }
        setExcelSheets(sheets);
        setSelectedSheetIdx(0);
        const first = sheets[0];
        setCsvTableName(first.name || file.name.replace(/\.(xlsx|xls)$/i, '').trim() || 'Excel 导入');
        setCsvDelimiter('\t');
        const tsv = [first.headers.join('\t'), ...first.rows.map((r) => r.join('\t'))].join('\n');
        setCsvText(tsv);
        setCsvTypeOverrides({});
        setError('');
      } catch (err) {
        setError(err instanceof Error ? err.message : '解析 Excel 文件失败');
      }
      return;
    }
    setExcelSheets([]);
    if (lower.endsWith('.tsv')) setCsvDelimiter('\t');
    else setCsvDelimiter(',');
    const baseName = file.name.replace(/\.(csv|tsv|txt)$/i, '').trim();
    if (baseName) setCsvTableName(baseName);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
      setCsvTypeOverrides({});
      setError('');
    };
    reader.readAsText(file);
  };

  const convertCellValue = (raw: string, type: FieldType, optionMap?: Map<string, string>): CellValue => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (type === 'number') {
      const num = Number(trimmed.replace(/[¥,% ]/g, ''));
      return Number.isNaN(num) ? null : num;
    }
    if (type === 'checkbox') {
      return /^(true|是|1|yes|y)$/i.test(trimmed);
    }
    if (type === 'date') {
      return trimmed.replace(/\//g, '-');
    }
    if (type === 'select' && optionMap) {
      return optionMap.get(trimmed) ?? null;
    }
    return trimmed;
  };

  const handleImportCsvAsNewTable = () => {
    if (!onImportCSVAsTable || csvPreview.headers.length === 0) return;
    const optionMaps: Array<Map<string, string> | undefined> = [];
    const fields: FieldSchema[] = csvPreview.headers.map((header, idx) => {
      const type = csvPreview.inferred[idx];
      let options: FieldSchema['options'];
      let optMap: Map<string, string> | undefined;
      if (type === 'select') {
        const distinct = Array.from(
          new Set(csvPreview.rows.map((r) => (r[idx] ?? '').trim()).filter(Boolean))
        ).slice(0, 20);
        optMap = new Map();
        options = distinct.map((label, oi) => {
          const id = uid('opt');
          optMap!.set(label, id);
          return {
            id,
            label,
            color: OPTION_COLOR_KEYS[oi % OPTION_COLOR_KEYS.length] as OptionColorKey,
          };
        });
      }
      optionMaps.push(optMap);
      return {
        id: uid('f'),
        name: header,
        type,
        width: idx === 0 ? 220 : type === 'longText' ? 240 : 140,
        isPrimary: idx === 0,
        options,
      };
    });

    const now = new Date().toISOString();
    const records: TableRecord[] = csvPreview.rows.map((row) => {
      const values: Record<string, CellValue> = {};
      fields.forEach((f, idx) => {
        values[f.id] = convertCellValue(row[idx] ?? '', f.type, optionMaps[idx]);
      });
      return { id: uid('rec'), values, comments: [], createdAt: now, updatedAt: now };
    });

    const viewId = uid('v');
    const newTable: DataTable = {
      id: uid('tbl'),
      name: csvTableName.trim() || '导入的数据表',
      icon: 'table',
      description: `由 CSV/TSV 导入（共 ${records.length} 条记录）`,
      fields,
      records,
      activeViewId: viewId,
      views: [
        {
          id: viewId,
          name: '表格视图',
          type: 'grid',
          hiddenFieldIds: [],
          fieldOrder: fields.map((f) => f.id),
          filters: [],
          filterConjunction: 'and',
          sorts: [],
          groupByFieldId: null,
          rowHeight: 'medium',
          freezeFirstCol: true,
          aggregations: fields[0] ? { [fields[0].id]: 'count' } : {},
        },
      ],
    };
    onImportCSVAsTable(newTable);
    onClose();
  };

  const handleAppendCsvToCurrent = () => {
    if (!onAppendCSVRecords || csvPreview.headers.length === 0) return;
    const now = new Date().toISOString();
    const records: TableRecord[] = csvPreview.rows.map((row) => {
      const values: Record<string, CellValue> = {};
      csvPreview.headers.forEach((header, idx) => {
        const matchedField =
          activeTable.fields.find((f) => f.name.trim() === header.trim()) ??
          activeTable.fields[idx];
        if (!matchedField) return;
        const optMap =
          matchedField.type === 'select' && matchedField.options
            ? new Map(matchedField.options.map((o) => [o.label, o.id]))
            : undefined;
        values[matchedField.id] = convertCellValue(row[idx] ?? '', matchedField.type, optMap);
      });
      return { id: uid('rec'), values, comments: [], createdAt: now, updatedAt: now };
    });
    onAppendCSVRecords(records);
    onClose();
  };

  const handleTestAI = async () => {
    setAiTesting(true);
    setAiTestMsg(null);
    try {
      const res = await testAIConnectionApi();
      setAiTestMsg({
        ok: true,
        text: `连接成功（${res.latencyMs}ms）· 模型 ${res.model ?? '-'} · 响应：${res.reply}`,
      });
    } catch (err) {
      setAiTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'AI 连通性测试失败',
      });
    } finally {
      setAiTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-xl border border-[#DEE0E3] shadow-[0_12px_36px_rgba(31,35,41,0.16)] overflow-hidden animate-fade-in-scale">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EBEDF0]">
          <h3 className="text-[15px] font-semibold text-[#1F2329]">
            数据管理（Excel / JSON / CSV / 备份）
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#646A73] hover:bg-[#F5F6F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 flex items-center gap-1 border-b border-[#EBEDF0] overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('export')}
            className={`px-3 py-2 text-[13px] font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === 'export'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            导出 / 预览
          </button>
          <button
            type="button"
            onClick={() => setTab('csv')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === 'csv'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`px-3 py-2 text-[13px] font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === 'import'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            导入 JSON
          </button>
          <button
            type="button"
            onClick={() => setTab('backups')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === 'backups'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            快照备份
          </button>
          <button
            type="button"
            onClick={() => setTab('backend')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border-b-2 whitespace-nowrap transition-colors ${
              tab === 'backend'
                ? 'border-[#3370FF] text-[#3370FF]'
                : 'border-transparent text-[#646A73] hover:text-[#1F2329]'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            后端与 AI
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          {tab === 'backups' ? (
            <div className="space-y-3 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12.5px] text-[#646A73]">
                  系统每天首次保存时自动生成一份快照，最多保留最近 16 份历史版本。
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href="/api/backups/export-zip"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[12.5px] font-medium hover:bg-[#F5F6F7]"
                  >
                    <Archive className="w-3.5 h-3.5 text-[#3370FF]" />
                    下载全库 ZIP
                  </a>
                  <button
                    type="button"
                    disabled={syncingWebDav}
                    title={
                      webDavStatus?.configured
                        ? `同步至 ${webDavStatus.targetOrigin}`
                        : '请在服务端 .env 配置 WEBDAV_URL'
                    }
                    onClick={async () => {
                      setSyncingWebDav(true);
                      setBackupMsg(null);
                      try {
                        const res = await syncWebDavBackupApi();
                        setBackupMsg({
                          ok: true,
                          text: `已同步 ${res.filename}（${(res.size / 1024).toFixed(1)} KB）到 WebDAV`,
                        });
                      } catch (err) {
                        setBackupMsg({
                          ok: false,
                          text: err instanceof Error ? err.message : 'WebDAV 同步失败',
                        });
                      } finally {
                        setSyncingWebDav(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[12.5px] font-medium hover:bg-[#F5F6F7] disabled:opacity-50"
                  >
                    {syncingWebDav ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3370FF]" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-[#3370FF]" />
                    )}
                    WebDAV 备份
                  </button>
                  <button
                    type="button"
                    disabled={creatingBackup}
                    onClick={async () => {
                      setCreatingBackup(true);
                      setBackupMsg(null);
                      try {
                        await createBackupApi(base.id, 'manual');
                        await loadBackups();
                        setBackupMsg({ ok: true, text: '已创建最新手动快照' });
                      } catch (err) {
                        setBackupMsg({
                          ok: false,
                          text: err instanceof Error ? err.message : '创建快照失败',
                        });
                      } finally {
                        setCreatingBackup(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#3370FF] text-white text-[12.5px] font-medium hover:bg-[#245BDB] disabled:opacity-50"
                  >
                    {creatingBackup ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    立即创建快照
                  </button>
                </div>
              </div>
              <div className="text-[11.5px] text-[#8F959E]">
                WebDAV 状态：
                {webDavStatus?.configured
                  ? `已配置 (${webDavStatus.targetOrigin})`
                  : '未配置（如需远端备份，请在服务端 .env 设置 WEBDAV_URL / WEBDAV_USERNAME / WEBDAV_PASSWORD）'}
              </div>

              {backupMsg && (
                <div
                  className={`px-3 py-2 rounded-md text-[12px] ${
                    backupMsg.ok
                      ? 'bg-[#E8F8F0] text-[#157B48]'
                      : 'bg-[#FEECEC] text-[#C02E2E]'
                  }`}
                >
                  {backupMsg.text}
                </div>
              )}

              {backupsLoading ? (
                <div className="py-10 flex items-center justify-center text-[#8F959E] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在加载快照列表...
                </div>
              ) : backups.length === 0 ? (
                <div className="py-10 text-center text-[#8F959E] border border-dashed border-[#DEE0E3] rounded-lg">
                  暂无快照记录，可点击上方按钮立即创建。
                </div>
              ) : (
                <div className="space-y-2">
                  {backups.map((b) => (
                    <div
                      key={b.filename}
                      className="p-3 rounded-lg border border-[#EBEDF0] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#1F2329] truncate">
                            {b.baseTitle}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                              b.reason === 'daily-auto'
                                ? 'bg-[#EBF2FF] text-[#245BDB]'
                                : 'bg-[#EFF0F1] text-[#4E5969]'
                            }`}
                          >
                            {b.reason === 'daily-auto' ? '每日自动' : '手动快照'}
                          </span>
                        </div>
                        <div className="text-[11.5px] font-mono text-[#8F959E] mt-0.5">
                          {formatDateTime(b.createdAt)} · {(b.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirmRestoreFile === b.filename ? (
                          <>
                            <button
                              type="button"
                              disabled={restoringFile === b.filename}
                              onClick={async () => {
                                setRestoringFile(b.filename);
                                setBackupMsg(null);
                                try {
                                  const restored = await restoreBackupApi(b.filename);
                                  onImportBase(restored);
                                  setConfirmRestoreFile(null);
                                  onClose();
                                } catch (err) {
                                  setBackupMsg({
                                    ok: false,
                                    text: err instanceof Error ? err.message : '恢复失败',
                                  });
                                } finally {
                                  setRestoringFile(null);
                                }
                              }}
                              className="px-2.5 py-1 rounded bg-[#E5484D] text-white text-[12px] font-medium hover:bg-[#C02E2E]"
                            >
                              确认覆盖恢复
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreFile(null)}
                              className="px-2 py-1 rounded text-[12px] text-[#646A73] hover:bg-[#EBEDF0]"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreFile(b.filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#DEE0E3] bg-white hover:bg-[#EBF2FF] hover:text-[#245BDB] text-[12px]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            恢复
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteBackupApi(b.filename);
                              await loadBackups();
                            } catch (err) {
                              setBackupMsg({
                                ok: false,
                                text: err instanceof Error ? err.message : '删除失败',
                              });
                            }
                          }}
                          className="p-1.5 rounded text-[#8F959E] hover:text-[#C02E2E] hover:bg-[#FEECEC]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Orphan uploads scanner & cleanup */}
              <div className="mt-4 pt-4 border-t border-[#EBEDF0] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-medium text-[#1F2329]">孤儿附件清理</div>
                    <div className="text-[11.5px] text-[#8F959E]">
                      扫描 data/uploads/ 中不再被任何多维表格引用的历史附件，释放磁盘空间。
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={scanningOrphans}
                      onClick={async () => {
                        setScanningOrphans(true);
                        try {
                          const res = await scanOrphanUploadsApi();
                          setOrphans(res.orphans);
                          setOrphansBytes(res.totalBytes);
                        } catch (err) {
                          setBackupMsg({
                            ok: false,
                            text: err instanceof Error ? err.message : '扫描失败',
                          });
                        } finally {
                          setScanningOrphans(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white hover:bg-[#F5F6F7] text-[12px]"
                    >
                      {scanningOrphans ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FolderSearch className="w-3.5 h-3.5 text-[#3370FF]" />
                      )}
                      扫描未引用附件
                    </button>
                    {orphans && orphans.length > 0 && (
                      <button
                        type="button"
                        disabled={cleaningOrphans}
                        onClick={async () => {
                          setCleaningOrphans(true);
                          try {
                            const res = await cleanupOrphanUploadsApi(
                              orphans.map((o) => o.filename)
                            );
                            setBackupMsg({
                              ok: true,
                              text: `已清理 ${res.deleted} 个孤儿附件，释放 ${(res.freedBytes / 1024).toFixed(1)} KB`,
                            });
                            setOrphans([]);
                            setOrphansBytes(0);
                          } catch (err) {
                            setBackupMsg({
                              ok: false,
                              text: err instanceof Error ? err.message : '清理失败',
                            });
                          } finally {
                            setCleaningOrphans(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#E5484D] text-white text-[12px] hover:bg-[#C02E2E] disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        一键清理 ({orphans.length})
                      </button>
                    )}
                  </div>
                </div>
                {orphans !== null && (
                  <div className="text-[12px] text-[#646A73] bg-[#F7F8FA] rounded-md px-3 py-2 border border-[#EBEDF0]">
                    {orphans.length === 0
                      ? '扫描完成：未发现未引用的孤儿附件，存储非常整洁。'
                      : `发现 ${orphans.length} 个未引用文件，共 ${(orphansBytes / 1024).toFixed(1)} KB：${orphans
                          .slice(0, 5)
                          .map((o) => o.filename)
                          .join('、')}${orphans.length > 5 ? '…' : ''}`}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'backend' ? (
            <div className="space-y-4 text-[13px] text-[#1F2329]">
              <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium">当前存储后端</span>
                  <span className="text-[12.5px] font-medium text-[#245BDB]">
                    {backendHealth?.mode === 'goatbase'
                      ? 'GoatBase 已连接'
                      : '本地服务端多库存储（data/bases/）'}
                  </span>
                </div>
                <p className="text-[12px] text-[#646A73] leading-relaxed">
                  {backendHealth?.mode === 'goatbase'
                    ? `所有数据读写均通过 Express 代理同步至 ${backendHealth.goatbaseOrigin ?? 'GoatBase'} 的 /rest/v1 接口，密钥仅保存在服务端。`
                    : '尚未检测到可用的 GOATBASE_URL 与 GOATBASE_SERVICE_ROLE_KEY，当前变更自动持久化到服务端 data/bases/<id>.json，附件存储在 data/uploads/。'}
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">AI 模型接口（OpenAI 兼容 / Ollama）</div>
                    <div className="text-[12px] text-[#646A73] mt-0.5">
                      {aiStatus?.configured
                        ? `模型 ${aiStatus.model} · ${aiStatus.baseUrlOrigin}（${aiStatus.providerHint}）`
                        : '未配置：请在服务端 .env 中设置 AI_BASE_URL 与 AI_MODEL（Ollama 可留空 API_KEY）'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={aiTesting}
                    onClick={handleTestAI}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white hover:bg-[#F5F6F7] text-[12px] font-medium text-[#1F2329] shrink-0 disabled:opacity-50"
                  >
                    {aiTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3370FF]" />
                    ) : (
                      <Wifi className="w-3.5 h-3.5 text-[#3370FF]" />
                    )}
                    测试连通性
                  </button>
                </div>
                {aiTestMsg && (
                  <div
                    className={`px-3 py-2 rounded-md text-[12px] ${
                      aiTestMsg.ok
                        ? 'bg-[#E8F8F0] text-[#157B48]'
                        : 'bg-[#FEECEC] text-[#C02E2E]'
                    }`}
                  >
                    {aiTestMsg.text}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-medium text-[#1F2329]">接入 GoatBase（SQLite / PostgreSQL）</div>
                <pre className="p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] text-[12px] font-mono text-[#1F2329] overflow-x-auto leading-relaxed">
{`# 1. 下载并初始化 GoatBase
sh goatbase/setup.sh

# 2. 在服务端环境变量 (.env 或 Secrets) 中配置
GOATBASE_URL="http://localhost:8000"
GOATBASE_SERVICE_ROLE_KEY="<service_role_or_sb_secret>"

# 3. 挂到 GoatBase 子路径时可设置：
VITE_BASE_PATH="/bitable/"
APP_BASE_PATH="/bitable"`}
                </pre>
              </div>
            </div>
          ) : tab === 'csv' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12.5px]">
                  <span className="text-[#646A73]">分隔符：</span>
                  <button
                    type="button"
                    onClick={() => setCsvDelimiter(',')}
                    className={`px-2 py-0.5 rounded border text-[12px] ${
                      csvDelimiter === ','
                        ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB]'
                        : 'border-[#DEE0E3] text-[#646A73]'
                    }`}
                  >
                    逗号 (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCsvDelimiter('\t')}
                    className={`px-2 py-0.5 rounded border text-[12px] ${
                      csvDelimiter === '\t'
                        ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB]'
                        : 'border-[#DEE0E3] text-[#646A73]'
                    }`}
                  >
                    Tab (TSV/Excel)
                  </button>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[12.5px] font-medium hover:bg-[#F5F6F7] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  上传 Excel / CSV / TSV
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/tab-separated-values"
                    className="hidden"
                    onChange={handleCsvFileUpload}
                  />
                </label>
              </div>
              {excelSheets.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                  <span className="text-[#646A73]">选择工作表：</span>
                  {excelSheets.map((sh, idx) => (
                    <button
                      key={sh.name}
                      type="button"
                      onClick={() => {
                        setSelectedSheetIdx(idx);
                        setCsvTableName(sh.name);
                        setCsvDelimiter('\t');
                        setCsvText(
                          [sh.headers.join('\t'), ...sh.rows.map((r) => r.join('\t'))].join('\n')
                        );
                        setCsvTypeOverrides({});
                      }}
                      className={`px-2 py-0.5 rounded border ${
                        selectedSheetIdx === idx
                          ? 'border-[#3370FF] bg-[#EBF2FF] text-[#245BDB] font-medium'
                          : 'border-[#DEE0E3] bg-white text-[#646A73]'
                      }`}
                    >
                      {sh.name}（{sh.rows.length}行）
                    </button>
                  ))}
                </div>
              )}
              {error && <p className="text-[12px] text-[#C02E2E]">{error}</p>}

              <textarea
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setCsvTypeOverrides({});
                }}
                placeholder={'标题,状态,预算,截止日期\n官网改版,进行中,12000,2026-12-30\n宣传视频,待开始,8000,2027-01-10'}
                className="w-full h-32 p-3 rounded-lg bg-[#F7F8FA] focus:bg-white border border-[#DEE0E3] focus:border-[#3370FF] text-[12px] font-mono text-[#1F2329] outline-none resize-y"
              />

              {csvPreview.headers.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="font-medium text-[#1F2329]">
                      字段识别预览（{csvPreview.headers.length} 列 · {csvPreview.rows.length} 行）
                    </span>
                    <input
                      type="text"
                      value={csvTableName}
                      onChange={(e) => setCsvTableName(e.target.value)}
                      placeholder="新建数据表名称"
                      className="w-44 px-2 py-1 rounded border border-[#DEE0E3] text-[12px] outline-none focus:border-[#3370FF]"
                    />
                  </div>
                  <div className="overflow-x-auto border border-[#EBEDF0] rounded-lg">
                    <table className="w-full text-[12px]">
                      <thead className="bg-[#F7F8FA] border-b border-[#EBEDF0]">
                        <tr>
                          {csvPreview.headers.map((h, i) => (
                            <th key={i} className="px-2.5 py-2 text-left font-medium text-[#1F2329] whitespace-nowrap">
                              <div className="mb-1">{h}</div>
                              <select
                                value={csvPreview.inferred[i]}
                                onChange={(e) =>
                                  setCsvTypeOverrides((prev) => ({
                                    ...prev,
                                    [i]: e.target.value as FieldType,
                                  }))
                                }
                                className="px-1 py-0.5 rounded border border-[#DEE0E3] bg-white text-[11px] font-normal text-[#646A73]"
                              >
                                {CSV_TYPES.map((t) => (
                                  <option key={t} value={t}>
                                    {FIELD_TYPE_META[t].label}
                                  </option>
                                ))}
                              </select>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csvPreview.rows.slice(0, 4).map((r, ri) => (
                          <tr key={ri} className="border-b border-[#F2F3F5] last:border-b-0">
                            {csvPreview.headers.map((_, ci) => (
                              <td key={ci} className="px-2.5 py-1.5 text-[#646A73] whitespace-nowrap max-w-[160px] truncate">
                                {r[ci] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {onAppendCSVRecords && (
                  <button
                    type="button"
                    disabled={csvPreview.rows.length === 0}
                    onClick={handleAppendCsvToCurrent}
                    className="px-3.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[13px] font-medium hover:bg-[#F5F6F7] disabled:opacity-40"
                  >
                    追加到当前表
                  </button>
                )}
                {onImportCSVAsTable && (
                  <button
                    type="button"
                    disabled={csvPreview.headers.length === 0}
                    onClick={handleImportCsvAsNewTable}
                    className="px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-40"
                  >
                    新建为数据表
                  </button>
                )}
              </div>
            </div>
          ) : tab === 'export' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      jsonPreview,
                      `${base.title}.json`,
                      'application/json;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  下载完整 JSON
                </button>
                <button
                  type="button"
                  onClick={() => exportTableToXlsx(activeTable, base.members)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#1FA862] text-white text-[13px] font-medium hover:bg-[#188B50] transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  导出当前表 Excel
                </button>
                <button
                  type="button"
                  onClick={() => exportBaseToXlsx(base)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[#1FA862]/40 bg-[#E8F8F0] text-[#157B48] text-[13px] font-medium hover:bg-[#D5F2E2] transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  导出整库多表 Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      tableToCSV(
                        activeTable.records,
                        activeTable.fields,
                        base.members,
                        base.tables
                      ),
                      `${activeTable.name}.csv`,
                      'text/csv;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[13px] font-medium hover:bg-[#F5F6F7] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  导出 CSV
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[13px] font-medium hover:bg-[#F5F6F7] transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#1FA862]" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      复制 JSON
                    </>
                  )}
                </button>
              </div>
              <pre className="w-full h-64 overflow-auto p-3 rounded-lg bg-[#F7F8FA] border border-[#EBEDF0] text-[11.5px] font-mono text-[#1F2329] leading-relaxed">
                {jsonPreview}
              </pre>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-[12.5px] text-[#646A73]">
                  粘贴之前导出的多维表格 JSON 或上传 `.json` 文件即可恢复数据结构与记录。
                </p>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DEE0E3] bg-white text-[#1F2329] text-[12.5px] font-medium hover:bg-[#F5F6F7] cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  选择文件
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </label>
              </div>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='{ "id": "...", "title": "...", "tables": [...] }'
                className="w-full h-56 p-3 rounded-lg bg-[#F7F8FA] focus:bg-white border border-[#DEE0E3] focus:border-[#3370FF] text-[12px] font-mono text-[#1F2329] outline-none resize-none"
              />
              {error && <p className="text-[12.5px] text-[#C02E2E]">{error}</p>}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleImportSubmit}
                  disabled={!importText.trim()}
                  className="px-4 py-1.5 rounded-md bg-[#3370FF] text-white text-[13px] font-medium hover:bg-[#245BDB] disabled:opacity-40 transition-colors"
                >
                  应用导入数据
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-3 bg-[#F7F8FA] border-t border-[#EBEDF0]">
          {confirmReset ? (
            <div className="flex items-center gap-2 text-[12.5px]">
              <span className="text-[#C02E2E] font-medium">确认重置为初始示例数据？</span>
              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setConfirmReset(false);
                  onClose();
                }}
                className="px-2.5 py-1 rounded bg-[#E5484D] text-white text-[12px] font-medium hover:bg-[#C02E2E]"
              >
                确认重置
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1 rounded text-[#646A73] hover:bg-[#EBEDF0] text-[12px]"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 text-[12.5px] text-[#646A73] hover:text-[#C02E2E] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              恢复初始示例数据
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md text-[13px] font-medium text-[#646A73] hover:bg-[#EBEDF0] transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
