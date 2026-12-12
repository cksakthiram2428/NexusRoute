import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Send,
  ShieldCheck,
  Eye,
  EyeOff,
  Search,
  ExternalLink,
  AlertTriangle,
  SlidersHorizontal,
  Loader2,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { authFetch } from '../lib/firebase';
import {
  ExcelQueryResult,
  ExecutionTrace,
  StudioDocument,
  StudioPrivacyMode,
} from '../types/router';
import { formatUsd } from '../lib/pricing';

interface StudioSpreadsheetViewProps {
  document: StudioDocument | null;
  privacyMode: StudioPrivacyMode;
  onChangePrivacyMode: (mode: StudioPrivacyMode) => void;
  onDocumentUpdated: (doc: StudioDocument) => void;
  onInspectTrace: (trace: ExecutionTrace) => void;
  onSystemRefresh: () => void;
  onLoadSamples: () => Promise<void>;
}

const SAMPLE_EXCEL_PROMPTS = [
  'Which subject has the lowest pass rate and which students need remedial labs?',
  'Summarize attendance correlation with midterm failures across sections.',
  'List the top 3 performers and suggest peer mentor pairings.',
];

const SheetTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="panel-surface rounded-xl px-3 py-2 shadow-lg text-xs font-mono space-y-1">
      <div className="font-semibold text-[#121417] dark:text-[#F3EFEA]">{label}</div>
      {payload.map((entry: any) => (
        <div
          key={entry.dataKey}
          className="flex items-center justify-between gap-4 text-[11px] text-[#585B60] dark:text-[#989690]"
        >
          <span>{entry.name}:</span>
          <span className="font-semibold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
            {entry.value}
          </span>
        </div>
      ))}
    </div>
  );
};

export const StudioSpreadsheetView: React.FC<StudioSpreadsheetViewProps> = ({
  document,
  privacyMode,
  onChangePrivacyMode,
  onDocumentUpdated,
  onInspectTrace,
  onSystemRefresh,
  onLoadSamples,
}) => {
  const [subView, setSubView] = useState<'overview' | 'query' | 'records'>('overview');
  const [maskTablePii, setMaskTablePii] = useState(true);
  const [rowSearch, setRowSearch] = useState('');
  const [recordPage, setRecordPage] = useState(0);
  const [question, setQuestion] = useState(SAMPLE_EXCEL_PROMPTS[0]);
  const [isRecomputing, setIsRecomputing] = useState(false);
  const [isQuerying, setIsQuerying] = useState(false);
  const [queryResult, setQueryResult] = useState<ExcelQueryResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const summary = document?.sheetSummary;
  const [thresholdDraft, setThresholdDraft] = useState<number>(summary?.passThreshold || 50);

  useEffect(() => {
    setThresholdDraft(document?.sheetSummary?.passThreshold || 50);
    setQueryResult(null);
    setErrorMsg(null);
    setRecordPage(0);
  }, [document?.id]);

  const activeRows = useMemo(() => {
    if (!summary) return [];
    const base = maskTablePii ? summary.anonymizedRows : summary.rawRows;
    if (!rowSearch.trim()) return base;
    const q = rowSearch.trim().toLowerCase();
    return base.filter((row) =>
      Object.values(row).some((val) => String(val).toLowerCase().includes(q))
    );
  }, [summary, maskTablePii, rowSearch]);

  useEffect(() => {
    setRecordPage(0);
  }, [rowSearch, maskTablePii]);

  const pageSize = 12;
  const totalRecordPages = Math.max(1, Math.ceil(activeRows.length / pageSize));
  const safeRecordPage = Math.min(recordPage, totalRecordPages - 1);
  const paginatedRows = activeRows.slice(
    safeRecordPage * pageSize,
    safeRecordPage * pageSize + pageSize
  );

  if (!document || !summary) {
    return (
      <div className="py-12 px-6 border-y editorial-hairline text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#121417] dark:bg-[#F3EFEA] text-[#F3EFEA] dark:text-[#121417] flex items-center justify-center mx-auto">
          <FileSpreadsheet className="w-6 h-6" />
        </div>
        <div className="max-w-md mx-auto space-y-2">
          <h3 className="typo-h2">No Spreadsheet Selected</h3>
          <p className="text-[13px] text-[#585B60] dark:text-[#989690] leading-relaxed font-sans">
            Upload an Excel (.xlsx / .csv) file in the Document Vault or load the bundled sample student marks workbook to inspect deterministic $0 statistics and ask questions.
          </p>
        </div>
        <div className="glisse-shell inline-flex">
          <GlisseButton
            variant="filled"
            size="sm"
            tint="#E84D1C"
            onClick={onLoadSamples}
            className="!px-5 !py-2.5 !min-h-[42px] !h-auto !text-[13px] !font-semibold !text-white cursor-pointer"
          >
            Load Sample Marks Workbook
          </GlisseButton>
        </div>
      </div>
    );
  }

  const handleRecompute = async (newThreshold: number) => {
    setThresholdDraft(newThreshold);
    setIsRecomputing(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/studio/excel/recompute', {
        method: 'POST',
        body: JSON.stringify({ documentId: document.id, passThreshold: newThreshold }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Recompute failed');
      onDocumentUpdated(data.document);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsRecomputing(false);
    }
  };

  const handleAskSpreadsheet = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim()) return;
    setIsQuerying(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/studio/excel/query', {
        method: 'POST',
        body: JSON.stringify({
          documentId: document.id,
          question: question.trim(),
          privacyMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Spreadsheet query failed');
      setQueryResult(data);
      onSystemRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsQuerying(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[12px] text-[#B91C1C] dark:text-[#FF8A65] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#E84D1C] dark:text-[#FF5C28]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sub-stage Navigation + Pass Threshold & Privacy Control Bar */}
      <div className="surface-concrete rounded-2xl border editorial-hairline px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="glisse-shell">
          <GlisseSegmented
            size="sm"
            value={subView}
            onValueChange={(val) => setSubView(val as 'overview' | 'query' | 'records')}
            items={[
              { value: 'overview', label: 'Overview & Charts' },
              { value: 'query', label: 'Ask Sheet' },
              { value: 'records', label: `Records (${activeRows.length})` },
            ]}
          />
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] font-mono">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
              <span>Cutoff:</span>
              <span className="font-mono tabular-nums font-bold text-[#E84D1C] dark:text-[#FF5C28]">
                {thresholdDraft}%
              </span>
            </div>
            <input
              type="range"
              min={35}
              max={75}
              step={5}
              value={thresholdDraft}
              onChange={(e) => handleRecompute(Number(e.target.value))}
              disabled={isRecomputing}
              className="w-24 accent-[#E84D1C] cursor-pointer"
            />
            {isRecomputing && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#585B60] dark:text-[#989690]" />}
          </div>

          <div className="flex items-center gap-2 glisse-shell">
            <span className="typo-label">Privacy:</span>
            <GlisseSegmented
              size="sm"
              value={privacyMode}
              onValueChange={(val) => onChangePrivacyMode(val as StudioPrivacyMode)}
              items={[
                { value: 'auto', label: 'Auto' },
                { value: 'strict_local', label: 'Local ($0)' },
                { value: 'anonymize_cloud', label: 'Anonymize' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* SUB-VIEW 1: OVERVIEW & DETERMINISTIC CHARTS */}
      {subView === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline">
            <div className="py-3 sm:pr-3 space-y-0.5">
              <div className="typo-label">Rows Parsed</div>
              <div className="typo-kpi">{summary.rowCount}</div>
              <div className="text-[11px] text-[#585B60] dark:text-[#989690] truncate font-mono">
                {summary.sheetName} &middot; $0
              </div>
            </div>

            <div className="py-3 sm:px-3 space-y-0.5">
              <div className="typo-label">Cohort Mean</div>
              <div className="typo-kpi">{summary.overallMeanScore}%</div>
              <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono">
                {summary.scoreColumns.length} cols
              </div>
            </div>

            <div className="py-3 sm:px-3 space-y-0.5">
              <div className="typo-label">Pass Rate</div>
              <div className="typo-kpi">{summary.overallPassRatePercent}%</div>
              <div className="text-[11px] text-[#585B60] dark:text-[#989690] tabular-nums font-mono">
                &ge; {summary.passThreshold}%
              </div>
            </div>

            <div className="py-3 sm:px-3 space-y-0.5">
              <div className="typo-label">At-Risk</div>
              <div className="typo-kpi text-[#E84D1C] dark:text-[#FF5C28]">
                {summary.atRiskCount}
              </div>
              <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono">
                &lt; {summary.passThreshold}%
              </div>
            </div>

            <div className="py-3 sm:pl-3 col-span-2 sm:col-span-1 space-y-0.5">
              <div className="typo-label">Sensitivity</div>
              <div className="text-[13px] font-semibold text-[#121417] dark:text-[#F3EFEA] mt-1 flex items-center gap-1 font-display">
                <ShieldCheck className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
                <span>{document.localLock ? 'PII Locked' : 'Standard'}</span>
              </div>
              <div className="text-[11px] text-[#585B60] dark:text-[#989690] tabular-nums truncate font-mono">
                {document.piiSummary.totalEntities} PII &middot; {document.piiSummary.names} names
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="panel-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="typo-h2">Score Distribution</h4>
                <span className="tag-transparent text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
                  {summary.rowCount} records
                </span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.distributionBuckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#585B60" strokeOpacity={0.18} />
                    <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#585B60' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#585B60' }} />
                    <Tooltip content={<SheetTooltip />} />
                    <Bar dataKey="count" name="Students" fill="#E84D1C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="typo-h2">Subject Mean &amp; Pass Rate</h4>
                <span className="tag-transparent text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
                  $0 pre-compute
                </span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.columnStats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#585B60" strokeOpacity={0.18} />
                    <XAxis dataKey="column" tick={{ fontSize: 10, fill: '#585B60' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#585B60' }} />
                    <Tooltip content={<SheetTooltip />} />
                    <Bar dataKey="mean" name="Mean %" fill="#585B60" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="passRatePercent" name="Pass Rate %" fill="#E84D1C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: SPREADSHEET Q&A WORKSPACE */}
      {subView === 'query' && (
        <div className="space-y-4">
          <div className="panel-surface rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="typo-h2">Query Spreadsheet</h4>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {SAMPLE_EXCEL_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setQuestion(p)}
                    className="tag-transparent text-left text-[11px] font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] transition-colors cursor-pointer"
                  >
                    Sample {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleAskSpreadsheet} className="flex flex-col sm:flex-row gap-2.5 glisse-shell">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about weak subjects, pass rates, or cohort trends..."
                className="flex-1 px-3.5 py-2.5 rounded-xl panel-input text-[12px] focus:outline-none focus:border-[#E84D1C] dark:focus:border-[#FF5C28]"
              />
              <GlisseButton
                type="submit"
                variant="filled"
                size="sm"
                tint="#E84D1C"
                disabled={isQuerying || !question.trim()}
                loading={isQuerying}
                className="tactile-press !min-h-[38px] !px-4 !py-1.5 !h-auto !text-[12px] !font-semibold !text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="flex items-center gap-1.5">
                  {!isQuerying && <Send className="w-3.5 h-3.5" />}
                  <span>{isQuerying ? 'Analyzing...' : 'Analyze Sheet'}</span>
                </span>
              </GlisseButton>
            </form>
          </div>

          {queryResult ? (
            <div className="obsidian-stage follow-through rounded-[18px] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pb-2.5 border-b border-white/10">
                <div className="flex items-center gap-2 flex-wrap text-[#989690] font-mono tabular-nums">
                  <span className="font-semibold text-[#F3EFEA]">
                    {queryResult.trace.selectedModelId}
                  </span>
                  <span>&middot;</span>
                  <span>Score {queryResult.trace.routingAnalysis.overallComplexity}/100</span>
                  <span>&middot;</span>
                  <span>
                    {formatUsd(queryResult.trace.totalCost)} ({queryResult.trace.costReductionPercent}% saved)
                  </span>
                  <span>&middot;</span>
                  <span className="tag-transparent text-[#FF5C28] font-medium">
                    {queryResult.privacyModeUsed === 'strict_local'
                      ? 'Zero-Egress Local'
                      : queryResult.privacyModeUsed === 'anonymized_cloud'
                      ? `Masked (${queryResult.maskedTokenCount} PII)`
                      : 'Cloud'}
                  </span>
                </div>
                <button
                  onClick={() => onInspectTrace(queryResult.trace)}
                  className="tag-transparent inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#FF5C28] hover:underline cursor-pointer"
                >
                  <span>Inspect Trace</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[#F3EFEA]">
                {queryResult.answer}
              </pre>
            </div>
          ) : (
            <div className="surface-concrete rounded-2xl border editorial-hairline p-8 text-center text-xs font-mono text-[#585B60] dark:text-[#989690]">
              Submit a prompt above to generate governed $0 local or masked cloud analysis over {summary.rowCount} rows.
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 3: PAGINATED RECORDS TABLE */}
      {subView === 'records' && (
        <div className="panel-surface rounded-2xl p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="typo-h2">Parsed Records</h4>
              <p className="text-[11px] text-[#585B60] dark:text-[#989690] font-sans">
                {maskTablePii
                  ? 'Anonymized placeholder identifiers (cloud-safe)'
                  : 'Authorized local records (Zero-Egress view)'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap glisse-shell">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rowSearch}
                  onChange={(e) => setRowSearch(e.target.value)}
                  placeholder="Filter rows..."
                  className="pl-7 pr-2.5 py-1.5 rounded-xl panel-input text-[12px] w-40 focus:outline-none focus:border-[#E84D1C]"
                />
              </div>

              <button
                type="button"
                onClick={() => setMaskTablePii(!maskTablePii)}
                className="tag-transparent tactile-press inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-[11px] font-mono underline underline-offset-4 text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer transition-colors whitespace-nowrap"
              >
                <span key={maskTablePii ? 'eye' : 'eyeoff'} className="icon-crossfade inline-flex">
                  {maskTablePii ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </span>
                <span>{maskTablePii ? 'Reveal Local' : 'Mask PII'}</span>
              </button>

              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={() => {
                  const escapeCsv = (val: unknown) => {
                    let str = String(val ?? '');
                    if (/^[=+\-@]/.test(str)) {
                      str = `'${str}`;
                    }
                    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
                  };
                  const csvLines = [
                    summary.headers.map(escapeCsv).join(','),
                    ...activeRows.map((row) => summary.headers.map((h) => escapeCsv(row[h])).join(',')),
                  ];
                  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = window.document.createElement('a');
                  a.href = url;
                  a.download = `${maskTablePii ? 'anonymized' : 'local'}-${document.name.replace(/\.[^.]+$/, '')}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="tactile-press !min-h-[32px] !px-3 !py-1 !h-auto !text-[11px] !font-semibold !text-white cursor-pointer"
              >
                <span className="flex items-center gap-1">
                  <Download className="w-3 h-3" />
                  <span>CSV</span>
                </span>
              </GlisseButton>
            </div>
          </div>

          <div className="overflow-x-auto border-y editorial-hairline">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="surface-concrete border-b editorial-hairline">
                <tr>
                  {summary.headers.map((h) => (
                    <th
                      key={h}
                      className="px-2.5 py-2.5 text-[10px] uppercase tracking-[0.12em] font-mono font-semibold text-[#585B60] dark:text-[#989690] whitespace-nowrap"
                    >
                      {h.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#121417]/10 dark:divide-[#F3EFEA]/10">
                {paginatedRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#121417]/[0.03] dark:hover:bg-[#F3EFEA]/[0.04]">
                    {summary.headers.map((h) => {
                      const val = row[h];
                      const num = Number(val);
                      const isScore = summary.scoreColumns.includes(h) && !Number.isNaN(num);
                      const isFail = isScore && num < summary.passThreshold;
                      return (
                        <td
                          key={h}
                          className={`px-2.5 py-2 whitespace-nowrap ${
                            isScore ? 'font-mono tabular-nums text-right' : ''
                          } ${
                            isFail
                              ? 'text-[#E84D1C] dark:text-[#FF5C28] font-semibold'
                              : 'text-[#121417] dark:text-[#F3EFEA]'
                          }`}
                        >
                          {String(val ?? '')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#585B60] dark:text-[#989690] pt-1">
            <span className="tabular-nums">
              Showing {activeRows.length === 0 ? 0 : safeRecordPage * pageSize + 1}–
              {Math.min(activeRows.length, (safeRecordPage + 1) * pageSize)} of {activeRows.length} rows
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeRecordPage === 0}
                onClick={() => setRecordPage((p) => Math.max(0, p - 1))}
                className="px-2.5 py-1 rounded-lg panel-well disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="tabular-nums">
                Page {safeRecordPage + 1} / {totalRecordPages}
              </span>
              <button
                type="button"
                disabled={safeRecordPage >= totalRecordPages - 1}
                onClick={() => setRecordPage((p) => Math.min(totalRecordPages - 1, p + 1))}
                className="px-2.5 py-1 rounded-lg panel-well disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
