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
  const [maskTablePii, setMaskTablePii] = useState(true);
  const [rowSearch, setRowSearch] = useState('');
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
    <div className="space-y-8">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[13px] text-[#B91C1C] dark:text-[#FF8A65] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#E84D1C] dark:text-[#FF5C28]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Deterministic $0 Pre-Compute Unboxed KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline">
        <div className="py-4 sm:pr-4">
          <div className="typo-label">Rows Parsed</div>
          <div className="typo-kpi mt-1">{summary.rowCount}</div>
          <div className="text-xs text-[#585B60] dark:text-[#989690] mt-1 truncate font-mono">
            {summary.sheetName} · $0 cost
          </div>
        </div>

        <div className="py-4 sm:px-4">
          <div className="typo-label">Cohort Mean</div>
          <div className="typo-kpi mt-1">{summary.overallMeanScore}%</div>
          <div className="text-xs text-[#585B60] dark:text-[#989690] mt-1 font-mono">
            {summary.scoreColumns.length} score columns
          </div>
        </div>

        <div className="py-4 sm:px-4">
          <div className="typo-label">Pass Rate</div>
          <div className="typo-kpi mt-1">{summary.overallPassRatePercent}%</div>
          <div className="text-xs text-[#585B60] dark:text-[#989690] mt-1 tabular-nums font-mono">
            Cutoff ≥ {summary.passThreshold}%
          </div>
        </div>

        <div className="py-4 sm:px-4">
          <div className="typo-label">At-Risk</div>
          <div className="typo-kpi text-[#E84D1C] dark:text-[#FF5C28] mt-1">
            {summary.atRiskCount}
          </div>
          <div className="text-xs text-[#585B60] dark:text-[#989690] mt-1 font-mono">
            Below {summary.passThreshold}% cutoff
          </div>
        </div>

        <div className="py-4 sm:pl-4 col-span-2 sm:col-span-1">
          <div className="typo-label">Sensitivity</div>
          <div className="text-sm font-semibold text-[#121417] dark:text-[#F3EFEA] mt-2 flex items-center gap-1.5 font-display">
            <ShieldCheck className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
            <span>{document.localLock ? 'Confidential PII' : 'Standard'}</span>
          </div>
          <div className="text-xs text-[#585B60] dark:text-[#989690] mt-1 tabular-nums truncate font-mono">
            {document.piiSummary.totalEntities} PII · {document.piiSummary.names} names
          </div>
        </div>
      </div>

      {/* Pass Threshold Slider & Privacy Mode Concrete Bar */}
      <div className="surface-concrete rounded-2xl border editorial-hairline px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#121417] dark:text-[#F3EFEA] font-mono">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
            <span>Pass Threshold:</span>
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
            className="w-36 accent-[#E84D1C] cursor-pointer"
          />
          {isRecomputing && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#585B60] dark:text-[#989690]" />}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap glisse-shell">
          <span className="typo-label">Privacy Posture:</span>
          <GlisseSegmented
            value={privacyMode}
            onValueChange={(val) => onChangePrivacyMode(val as StudioPrivacyMode)}
            items={[
              { value: 'auto', label: 'Auto Protect' },
              { value: 'strict_local', label: 'Local Only ($0)' },
              { value: 'anonymize_cloud', label: 'Anonymize + Cloud' },
            ]}
          />
        </div>
      </div>

      {/* Deterministic Charts — Hairline Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pb-8 border-b editorial-hairline">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="typo-h2">Cohort Score Distribution</h4>
              <p className="text-xs text-[#585B60] dark:text-[#989690] font-sans mt-0.5">
                Computed server-side before LLM dispatch
              </p>
            </div>
            <span className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {summary.rowCount} students
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.distributionBuckets}>
                <CartesianGrid strokeDasharray="3 3" stroke="#585B60" strokeOpacity={0.18} />
                <XAxis dataKey="range" tick={{ fontSize: 11, fill: '#585B60' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#585B60' }} />
                <Tooltip content={<SheetTooltip />} />
                <Bar dataKey="count" name="Students" fill="#E84D1C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:pl-8 lg:border-l editorial-hairline space-y-3">
          <div>
            <h4 className="typo-h2">Subject Mean &amp; Pass Rate</h4>
            <p className="text-xs text-[#585B60] dark:text-[#989690] font-sans mt-0.5">
              Identifies academic bottlenecks at $0 token cost
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.columnStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#585B60" strokeOpacity={0.18} />
                <XAxis dataKey="column" tick={{ fontSize: 11, fill: '#585B60' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#585B60' }} />
                <Tooltip content={<SheetTooltip />} />
                <Bar dataKey="mean" name="Mean %" fill="#585B60" radius={[6, 6, 0, 0]} />
                <Bar dataKey="passRatePercent" name="Pass Rate %" fill="#E84D1C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Spreadsheet Q&A Form (Routed through NexusRoute) */}
      <div className="pb-8 border-b editorial-hairline space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="typo-h2">Ask Plain-English Questions About This Spreadsheet</h4>
          <span className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690]">
            Sends computed statistics + safe rows · Logged in Routing Dashboard
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-2">
          {SAMPLE_EXCEL_PROMPTS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setQuestion(p)}
              className="tag-transparent text-left text-xs font-mono underline underline-offset-4 text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] transition-colors cursor-pointer"
            >
              {p}
            </button>
          ))}
        </div>

        <form onSubmit={handleAskSpreadsheet} className="flex flex-col sm:flex-row gap-2.5 glisse-shell">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about weak subjects, pass rates, or cohort trends..."
            className="flex-1 px-4 py-2.5 rounded-xl panel-input text-[13px] focus:outline-none focus:border-[#E84D1C] dark:focus:border-[#FF5C28]"
          />
          <GlisseButton
            type="submit"
            variant="filled"
            size="sm"
            tint="#E84D1C"
            disabled={isQuerying || !question.trim()}
            loading={isQuerying}
            className="tactile-press !min-h-[44px] !px-5 !py-2 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <span className="flex items-center gap-1.5">
              {!isQuerying && <Send className="w-3.5 h-3.5" />}
              <span>{isQuerying ? 'Analyzing...' : 'Analyze Sheet'}</span>
            </span>
          </GlisseButton>
        </form>

        {queryResult && (
          <div className="mt-4 obsidian-stage follow-through rounded-[24px] p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-3 border-b border-white/10">
              <div className="flex items-center gap-2 flex-wrap text-[#989690] font-mono">
                <span className="font-semibold text-[#F3EFEA]">
                  {queryResult.trace.selectedModelId}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  Complexity {queryResult.trace.routingAnalysis.overallComplexity}/100
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  Cost {formatUsd(queryResult.trace.totalCost)} ({queryResult.trace.costReductionPercent}% saved)
                </span>
                <span>·</span>
                <span className="tag-transparent text-[#FF5C28] font-medium">
                  {queryResult.privacyModeUsed === 'strict_local'
                    ? 'Zero-Egress Local Edge'
                    : queryResult.privacyModeUsed === 'anonymized_cloud'
                    ? `Anonymized Cloud (${queryResult.maskedTokenCount} PII masked)`
                    : 'Public Cloud'}
                </span>
              </div>
              <button
                onClick={() => onInspectTrace(queryResult.trace)}
                className="tag-transparent inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#FF5C28] hover:underline cursor-pointer"
              >
                <span>Inspect / Override Trace</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[#F3EFEA]">
              {queryResult.answer}
            </pre>
          </div>
        )}
      </div>

      {/* Filterable Data Preview Table */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="typo-h2">Parsed Records Preview</h4>
            <p className="text-xs text-[#585B60] dark:text-[#989690] font-sans mt-0.5">
              {maskTablePii
                ? 'Showing anonymized placeholder identifiers (cloud-safe view)'
                : 'Showing authorized local records (Zero-Egress local display)'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap glisse-shell">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder="Filter rows..."
                className="pl-8 pr-3 py-2 rounded-xl panel-input text-[13px] focus:outline-none focus:border-[#E84D1C]"
              />
            </div>

            <button
              type="button"
              onClick={() => setMaskTablePii(!maskTablePii)}
              className="tag-transparent tactile-press inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-mono underline underline-offset-4 text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer transition-colors whitespace-nowrap"
            >
              <span key={maskTablePii ? 'eye' : 'eyeoff'} className="icon-crossfade inline-flex">
                {maskTablePii ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </span>
              <span>{maskTablePii ? 'Reveal Local Names' : 'Mask PII Columns'}</span>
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
              className="tactile-press !min-h-[40px] !px-4 !py-2 !h-auto !text-xs !font-semibold !text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </span>
            </GlisseButton>
          </div>
        </div>

        <div className="overflow-x-auto max-h-80 border-y editorial-hairline">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="surface-concrete sticky top-0 border-b editorial-hairline">
              <tr>
                {summary.headers.map((h) => (
                  <th
                    key={h}
                    className="px-3.5 py-3 text-[11px] uppercase tracking-[0.12em] font-mono font-semibold text-[#585B60] dark:text-[#989690] whitespace-nowrap"
                  >
                    {h.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#121417]/10 dark:divide-[#F3EFEA]/10">
              {activeRows.slice(0, 50).map((row, idx) => (
                <tr key={idx} className="hover:bg-[#121417]/[0.03] dark:hover:bg-[#F3EFEA]/[0.04]">
                  {summary.headers.map((h) => {
                    const val = row[h];
                    const num = Number(val);
                    const isScore = summary.scoreColumns.includes(h) && !Number.isNaN(num);
                    const isFail = isScore && num < summary.passThreshold;
                    return (
                      <td
                        key={h}
                        className={`px-3.5 py-2.5 whitespace-nowrap ${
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
      </div>
    </div>
  );
};
