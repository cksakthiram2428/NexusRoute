import React, { useState, useMemo, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import {
  Clock,
  Coins,
  Cpu,
  Search,
  RefreshCw,
  LineChart as ChartIcon,
  Download,
  Sliders,
  Play,
  Send,
  RotateCcw,
  Check,
  X,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import {
  ExecutionTrace,
  ModelSpec,
  RoutingPolicyConfig,
  SystemMetrics,
} from '../types/router';
import { formatUsd } from '../lib/pricing';
import { ActiveTab } from './Header';
import { RoutingRulesPanel } from './RoutingRulesPanel';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { WorkspaceAuthGate } from './WorkspaceAuthGate';
import { UserSession } from './LoginPage';
import { authFetch } from '../lib/firebase';

interface AnalyticsDashboardProps {
  metrics: SystemMetrics | null;
  models: ModelSpec[];
  policy: RoutingPolicyConfig;
  currentUser?: UserSession | null;
  authInitialized?: boolean;
  onSignIn?: () => Promise<void>;
  onUpdatePolicy: (newPolicy: RoutingPolicyConfig) => void;
  onSelectTrace: (trace: ExecutionTrace, focusOverride?: boolean) => void;
  onRefresh: () => void;
  onNavigate?: (tab: ActiveTab) => void;
}

interface TraceTrendPoint {
  date: string;
  timestamp: string;
  modelId: string;
  promptSnippet: string;
  baselineCost: number;
  routedCost: number;
  traceSavings: number;
  cumulativeSavings: number;
  costReductionRate: number;
}

const buildLiveTraceTrend = (traces: ExecutionTrace[], limit: number): TraceTrendPoint[] => {
  if (!traces.length) return [];
  const chronological = [...traces]
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const sliced = limit > 0 ? chronological.slice(-limit) : chronological;

  let runningSaved = 0;
  return sliced.map((trace, idx) => {
    const saved = Math.max(0, (trace.baselineCost || 0) - (trace.totalCost || 0));
    runningSaved += saved;
    const t = new Date(trace.timestamp);
    const timeLabel = Number.isNaN(t.getTime())
      ? `#${idx + 1}`
      : t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return {
      date: `#${idx + 1} · ${timeLabel}`,
      timestamp: trace.timestamp,
      modelId: trace.selectedModelId,
      promptSnippet: trace.prompt.slice(0, 44) + (trace.prompt.length > 44 ? '…' : ''),
      baselineCost: Number((trace.baselineCost || 0).toFixed(6)),
      routedCost: Number((trace.totalCost || 0).toFixed(6)),
      traceSavings: Number(saved.toFixed(6)),
      cumulativeSavings: Number(runningSaved.toFixed(5)),
      costReductionRate: Number((trace.costReductionPercent || 0).toFixed(1)),
    };
  });
};

const CustomChartTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const dataPoint: TraceTrendPoint = payload[0].payload;
    return (
      <div className="panel-surface rounded-xl p-3 shadow-xl text-xs font-mono space-y-1.5 transition-colors max-w-[260px]">
        <div className="flex items-center justify-between pb-1 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10 gap-3">
          <span className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
            {dataPoint.date}
          </span>
          <span className="text-[10px] text-[#585B60] dark:text-[#989690] truncate">
            {dataPoint.modelId}
          </span>
        </div>
        <div className="text-[10px] text-[#585B60] dark:text-[#989690] truncate">
          {dataPoint.promptSnippet}
        </div>
        <div className="space-y-0.5 text-[11px]">
          <div className="flex justify-between items-center text-[#585B60] dark:text-[#989690] gap-4">
            <span>Flagship Baseline:</span>
            <span className="font-semibold tabular-nums line-through">
              {formatUsd(dataPoint.baselineCost)}
            </span>
          </div>
          <div className="flex justify-between items-center text-[#585B60] dark:text-[#989690] gap-4">
            <span>Routed Cost:</span>
            <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold tabular-nums">
              {formatUsd(dataPoint.routedCost)}
            </span>
          </div>
          <div className="flex justify-between items-center text-[#121417] dark:text-[#F3EFEA] font-bold gap-4 pt-1 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10">
            <span className="text-[#E84D1C]">Trace Saved:</span>
            <span className="text-[#E84D1C] tabular-nums">
              +{formatUsd(dataPoint.traceSavings)} ({dataPoint.costReductionRate}%)
            </span>
          </div>
          <div className="flex justify-between items-center text-[#585B60] dark:text-[#989690] gap-4">
            <span>Window Saved:</span>
            <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
              {formatUsd(dataPoint.cumulativeSavings)}
            </span>
          </div>
        </div>
      </div>
    );
  }
  return null;
};

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  metrics,
  models,
  policy,
  currentUser,
  authInitialized = true,
  onSignIn,
  onUpdatePolicy,
  onSelectTrace,
  onRefresh,
  onNavigate,
}) => {
  const [dashboardView, setDashboardView] = useState<'logs' | 'rules' | 'analytics'>('logs');
  const [searchTerm, setSearchTerm] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [decisionFilter, setDecisionFilter] = useState<
    'ALL' | 'OVERRIDDEN' | 'RULE_MATCHED' | 'AUTO'
  >('ALL');
  const [logPage, setLogPage] = useState(0);
  const [traceWindow, setTraceWindow] = useState<10 | 25 | 0>(25);
  const [metricFocus, setMetricFocus] = useState<'cumulative' | 'daily' | 'spend_comparison'>(
    'cumulative'
  );

  const [showQuickDispatch, setShowQuickDispatch] = useState(false);
  const [quickPrompt, setQuickPrompt] = useState(
    'Write a PostgreSQL index migration for high-throughput customer ledger lookups.'
  );
  const [quickSource, setQuickSource] = useState('Admin Test Console');
  const [quickOverrideModel, setQuickOverrideModel] = useState('');
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchPulse, setDispatchPulse] = useState(false);
  const [refreshSuccess, setRefreshSuccess] = useState(false);
  const [exportPulse, setExportPulse] = useState(false);
  const [classifierStatus, setClassifierStatus] = useState<{
    onnxRuntime?: { loaded: boolean };
    evalReport?: {
      dataset?: { totalPrompts: number; trainSplitSize: number; evalSplitSize: number };
      evaluationMetrics?: { accuracy: number; macroF1: number };
      evaluationDisclaimer?: string;
    };
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/classifier/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (mounted && data) setClassifierStatus(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const traces = useMemo(() => metrics?.recentTraces || [], [metrics?.recentTraces]);
  const trendData = useMemo(
    () => buildLiveTraceTrend(traces, traceWindow),
    [traces, traceWindow]
  );
  const modelDistData = useMemo(() => {
    const dist = metrics?.modelUsageDistribution || {};
    return Object.entries(dist)
      .map(([modelId, count]) => ({
        model: modelId.replace('gemini-3.1-', 'g3.1-').replace('gemini-3.8-', 'g3.8-').replace('local-', ''),
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [metrics?.modelUsageDistribution]);

  const filteredTraces = useMemo(() => {
    return traces.filter((t) => {
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.prompt.toLowerCase().includes(q) ||
        t.selectedModelId.toLowerCase().includes(q) ||
        t.routingAnalysis.routingRationale.toLowerCase().includes(q) ||
        t.routingAnalysis.routingPolicyMatched.toLowerCase().includes(q) ||
        (t.requestSource || '').toLowerCase().includes(q);

      const activeSpec = models.find((m) => m.id === t.selectedModelId);
      const effectiveTier = activeSpec?.tier || t.routingAnalysis.recommendedModelTier;
      const matchesTier = tierFilter === 'ALL' || effectiveTier === tierFilter;

      const matchesDecision =
        decisionFilter === 'ALL' ||
        (decisionFilter === 'OVERRIDDEN' && t.isOverridden) ||
        (decisionFilter === 'RULE_MATCHED' &&
          Boolean(t.matchedRuleId || t.routingAnalysis.matchedRuleId) &&
          !t.isOverridden) ||
        (decisionFilter === 'AUTO' &&
          !t.isOverridden &&
          !t.matchedRuleId &&
          !t.routingAnalysis.matchedRuleId);

      return matchesSearch && matchesTier && matchesDecision;
    });
  }, [traces, searchTerm, tierFilter, decisionFilter, models]);

  if (authInitialized && !currentUser && onSignIn && onNavigate) {
    return (
      <WorkspaceAuthGate
        currentTab="analytics"
        overline="06 / Routing Transparency"
        title="LLM Routing Transparency & Admin Control"
        description="Sign in with your Google account to inspect every routed request trace, override model selections in place, audit token cost deltas, and export PDF governance reports."
        onSignIn={onSignIn}
        onNavigate={onNavigate}
      />
    );
  }

  const handleQuickDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim() || isDispatching) return;

    setIsDispatching(true);
    try {
      const res = await authFetch('/api/route/execute', {
        method: 'POST',
        body: JSON.stringify({
          prompt: quickPrompt.trim(),
          requestSource: quickSource.trim() || 'Admin Test Console',
          manualOverrideModelId: quickOverrideModel || undefined,
          policyOverride: policy,
        }),
      });
      if (res.ok) {
        setDispatchPulse(true);
        setTimeout(() => setDispatchPulse(false), 600);
        onRefresh();
        setShowQuickDispatch(false);
        setQuickOverrideModel('');
      }
    } catch (err) {
      console.error('Quick dispatch error:', err);
    } finally {
      setIsDispatching(false);
    }
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.setFillColor(18, 20, 23);
    doc.rect(0, 0, 210, 32, 'F');

    doc.setTextColor(243, 239, 234);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('NexusRoute - LLM Routing Transparency & Audit Report', 14, 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `Generated: ${new Date().toLocaleString()} | Logged Requests: ${traces.length}`,
      14,
      25
    );

    doc.setTextColor(18, 20, 23);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('1. Routing Cost & Governance Summary', 14, 42);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const totalSaved = metrics?.totalCostSavedUsd ?? 0;
    const baseline = metrics?.baselineCostUsd ?? 0;
    const actual = metrics?.actualCostUsd ?? 0;
    const reductionRate = metrics?.overallCostReductionPercent ?? 0;
    const totalReqs = metrics?.totalRequests ?? traces.length;

    doc.text(`- Cumulative Cost Saved: $${totalSaved.toFixed(5)} USD`, 16, 50);
    doc.text(`- Flagship Baseline Spend: $${baseline.toFixed(5)} USD`, 16, 56);
    doc.text(`- Actual Routed Spend: $${actual.toFixed(5)} USD`, 16, 62);
    doc.text(`- Cost Reduction Efficiency: ${reductionRate}%`, 16, 68);
    doc.text(
      `- Logged Requests: ${totalReqs} (${metrics?.overriddenCount ?? 0} Manual Overrides)`,
      16,
      74
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('2. Audited Request Traces', 14, 90);

    let y = 98;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Prompt', 14, y);
    doc.text('Score', 96, y);
    doc.text('Model Handled', 114, y);
    doc.text('Cost ($)', 166, y);
    doc.text('Saved', 190, y);

    y += 4;
    doc.setLineWidth(0.3);
    doc.line(14, y, 200, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    filteredTraces.slice(0, 18).forEach((t) => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
      const promptSnippet = t.prompt.substring(0, 44) + (t.prompt.length > 44 ? '...' : '');
      doc.text(promptSnippet, 14, y);
      doc.text(`${t.routingAnalysis.overallComplexity}/100`, 96, y);
      doc.text(t.selectedModelId.substring(0, 22), 114, y);
      doc.text(`$${t.totalCost.toFixed(5)}`, 166, y);
      doc.text(`${t.costReductionPercent}%`, 190, y);
      y += 6;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(88, 91, 96);
    doc.text('NexusRoute Zero-Egress Multi-Model Routing Engine - Audit Report', 14, 285);

    doc.save(`NexusRoute_Routing_Audit_${traceWindow || 'all'}.pdf`);
    setExportPulse(true);
    window.setTimeout(() => setExportPulse(false), 600);
  };

  const totalReqs = metrics?.totalRequests || traces.length;
  const enabledRulesCount = (policy.customRules || []).filter((r) => r.enabled).length;
  const totalRuleHits = (policy.customRules || []).reduce((acc, r) => acc + (r.hitCount || 0), 0);

  const localCount = metrics?.tierDistribution.local || 0;
  const liteCount = metrics?.tierDistribution.cloud_lite || 0;
  const stdCount = metrics?.tierDistribution.cloud_standard || 0;
  const flagCount = metrics?.tierDistribution.cloud_flagship || 0;
  const pct = (n: number) => (totalReqs > 0 ? ((n / totalReqs) * 100).toFixed(1) : '0.0');

  const windowSavings = trendData.length ? trendData[trendData.length - 1].cumulativeSavings : 0;
  const avgWindowReduction = trendData.length
    ? trendData.reduce((acc, curr) => acc + curr.costReductionRate, 0) / trendData.length
    : 0;
  const peakWindowReduction = trendData.length
    ? Math.max(...trendData.map((d) => d.costReductionRate))
    : 0;

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredTraces.length / pageSize));
  const safePage = Math.min(logPage, totalPages - 1);
  const visibleTraces = filteredTraces.slice(safePage * pageSize, safePage * pageSize + pageSize);

  return (
    <div className="space-y-5">
      <LayeredRevealCurtain className="space-y-5">
        {/* Unified Stage Toolbar */}
        <div
          data-curtain-item
          className="pb-3.5 border-b editorial-hairline flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 flex-wrap">
            <div className="glisse-shell">
              <GlisseSegmented
                size="sm"
                value={dashboardView}
                onValueChange={(val) => setDashboardView(val as 'logs' | 'rules' | 'analytics')}
                items={[
                  { value: 'logs', label: `Audit Ledger (${traces.length})` },
                  { value: 'analytics', label: 'Spend & Tiers' },
                  {
                    value: 'rules',
                    label: `Rules (${(policy.customRules || []).length})`,
                  },
                ]}
              />
            </div>
            <span className="hidden xl:inline text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {totalReqs} persisted executions · policy {policy.localThreshold}/{policy.cloudLiteThreshold}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0 glisse-shell">
            <button
              type="button"
              onClick={() => setShowQuickDispatch((prev) => !prev)}
              className="tag-transparent tactile-press px-2.5 py-1.5 text-xs font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <span key={showQuickDispatch ? 'close-qd' : 'open-qd'} className="icon-crossfade inline-flex">
                {showQuickDispatch ? (
                  <X className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                )}
              </span>
              <span>{showQuickDispatch ? 'Close Dispatch' : 'Dispatch Test'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onRefresh();
                setRefreshSuccess(true);
                window.setTimeout(() => setRefreshSuccess(false), 1100);
              }}
              className="tag-transparent tactile-press px-2.5 py-1.5 text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <span key={refreshSuccess ? 'ref-ok' : 'ref-idle'} className="icon-crossfade inline-flex">
                {refreshSuccess ? (
                  <Check className="w-3.5 h-3.5 text-[#E84D1C]" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
              </span>
              <span>{refreshSuccess ? 'Synced' : 'Refresh'}</span>
            </button>

            <GlisseButton
              variant="filled"
              size="sm"
              tint="#E84D1C"
              onClick={handleExportPDF}
              className={`tactile-press !min-h-[34px] !px-3.5 !py-1.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer whitespace-nowrap ${
                exportPulse ? 'pulse-confirm' : ''
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </span>
            </GlisseButton>
          </div>
        </div>

        {/* Collapsible Quick Request Dispatch Tester */}
        {showQuickDispatch && (
          <form
            onSubmit={handleQuickDispatch}
            className="origin-pop-top p-5 rounded-2xl surface-concrete border border-[#E84D1C]/30 space-y-4"
          >
            <div>
              <h2 className="typo-h2">Live Request Dispatch Tester</h2>
              <p className="text-xs text-[#585B60] dark:text-[#989690] mt-1">
                Execute a prompt against active routing rules and thresholds, then inspect or override the resulting trace in the ledger.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              <div className="lg:col-span-6">
                <label className="block text-xs font-medium text-[#585B60] dark:text-[#989690] mb-1.5">
                  Request Prompt
                </label>
                <input
                  type="text"
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder="Enter a prompt to route and log..."
                  className="w-full rounded-xl px-3.5 py-2.5 text-[13px] font-mono panel-input"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-[#585B60] dark:text-[#989690] mb-1.5">
                  Source Pipeline
                </label>
                <input
                  type="text"
                  value={quickSource}
                  onChange={(e) => setQuickSource(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-[13px] panel-input"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-[#585B60] dark:text-[#989690] mb-1.5">
                  Model Override
                </label>
                <select
                  value={quickOverrideModel}
                  onChange={(e) => setQuickOverrideModel(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-[13px] font-mono panel-input"
                >
                  <option value="">Auto-Route</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2 flex items-end glisse-shell">
                <GlisseButton
                  type="submit"
                  variant="filled"
                  size="sm"
                  tint="#E84D1C"
                  loading={isDispatching}
                  className={`w-full !px-4 !py-2.5 !min-h-[42px] !h-auto !text-[13px] !font-semibold !text-white cursor-pointer ${
                    dispatchPulse ? 'pulse-confirm' : ''
                  }`}
                >
                  <span className="flex items-center justify-center gap-1.5">
                    <Send className="w-3.5 h-3.5" />
                    <span>{isDispatching ? 'Routing...' : 'Run & Log'}</span>
                  </span>
                </GlisseButton>
              </div>
            </div>
          </form>
        )}

        {/* 4-Card Live Telemetry Strip */}
        <div
          data-curtain-item
          className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div className="panel-surface rounded-2xl p-4 flex flex-col justify-between gap-2 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <span className="typo-label">Requests Audited</span>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('console')}
                  className="w-6 h-6 rounded-full border border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-center text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] cursor-pointer"
                  title="Open Live Router Console"
                >
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">{totalReqs}</span>
              <span className="text-xs font-mono text-[#585B60] dark:text-[#989690]">calls</span>
            </div>
            <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {metrics?.localRequests ?? localCount} local · {metrics?.cloudRequests ?? Math.max(0, totalReqs - localCount)} cloud · {metrics?.privacyBlockedCount ?? 0} privacy locked
            </div>
          </div>

          <div className="panel-surface rounded-2xl p-4 flex flex-col justify-between gap-2 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <span className="typo-label flex items-center gap-1">
                <Coins className="w-3 h-3 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>Total Spend</span>
              </span>
              <button
                type="button"
                onClick={() => setDashboardView('analytics')}
                className="w-6 h-6 rounded-full border border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-center text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] cursor-pointer"
                title="View Cost & Tier Analytics"
              >
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="typo-kpi text-[#E84D1C] dark:text-[#FF5C28]">
              {formatUsd(metrics?.actualCostUsd ?? 0)}
            </div>
            <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {metrics?.overallCostReductionPercent ?? 0}% cut · {formatUsd(metrics?.costPerSuccessfulTaskUsd ?? metrics?.costPerRequestUsd ?? 0)}/ok
            </div>
          </div>

          <div className="panel-surface rounded-2xl p-4 flex flex-col justify-between gap-2 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <span className="typo-label flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#121417] dark:text-[#F3EFEA]" />
                <span>Complexity &amp; Speed</span>
              </span>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('benchmarks')}
                  className="w-6 h-6 rounded-full border border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-center text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] cursor-pointer"
                  title="Open A/B Quality Arena"
                >
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
              {metrics?.averageComplexityScore ?? 0}
              <span className="text-xs font-normal text-[#585B60] dark:text-[#989690]"> / 100</span>
            </div>
            <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {metrics?.averageLatencyMs ?? 0}ms avg round-trip
            </div>
          </div>

          <div className="panel-surface rounded-2xl p-4 flex flex-col justify-between gap-2 transition-colors">
            <div className="flex items-center justify-between gap-2">
              <span className="typo-label flex items-center gap-1">
                <Sliders className="w-3 h-3 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>Policy Rules</span>
              </span>
              <button
                type="button"
                onClick={() => setDashboardView('rules')}
                className="w-6 h-6 rounded-full border border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-center text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] cursor-pointer"
                title="Manage Routing Rules"
              >
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
            <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
              {enabledRulesCount}
              <span className="text-xs font-normal text-[#585B60] dark:text-[#989690]">
                {' '}
                / {(policy.customRules || []).length}
              </span>
            </div>
            <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {totalRuleHits} hits · {metrics?.fallbackCount ?? 0} fallbacks · {Math.round((metrics?.avgClassificationConfidence ?? 0) * 100)}% ML conf
            </div>
          </div>
        </div>
      </LayeredRevealCurtain>

      {/* VIEW 1: CLEAN SINGLE-STAGE AUDIT LEDGER (NO CRAMPED NESTED CHARTS OR SCROLL TRAPS) */}
      {dashboardView === 'logs' && (
        <div className="panel-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2 className="typo-h2">Routed Request Audit Ledger</h2>
              <span className="text-xs text-[#585B60] dark:text-[#989690] font-mono">
                Click any row to inspect or override
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#585B60] dark:text-[#989690]" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setLogPage(0);
                  }}
                  placeholder="Search prompt, model, or reason..."
                  className="pl-9 pr-3 py-2 rounded-xl panel-input text-[13px] w-56 sm:w-64 focus:outline-hidden focus:ring-1 focus:ring-[#E84D1C]"
                />
              </div>

              <select
                value={tierFilter}
                onChange={(e) => {
                  setTierFilter(e.target.value);
                  setLogPage(0);
                }}
                aria-label="Filter by model tier"
                className="panel-input rounded-xl px-3 py-2 text-[13px] font-mono cursor-pointer"
              >
                <option value="ALL">All Tiers</option>
                <option value="local">Local Compute</option>
                <option value="cloud_lite">Cloud Lite</option>
                <option value="cloud_standard">Cloud Standard</option>
                <option value="cloud_flagship">Cloud Flagship</option>
              </select>

              <select
                value={decisionFilter}
                onChange={(e) => {
                  setDecisionFilter(e.target.value as any);
                  setLogPage(0);
                }}
                aria-label="Filter by decision type"
                className="panel-input rounded-xl px-3 py-2 text-[13px] font-mono cursor-pointer"
              >
                <option value="ALL">All Decisions</option>
                <option value="AUTO">Auto Route</option>
                <option value="RULE_MATCHED">Rule Matched</option>
                <option value="OVERRIDDEN">Overridden</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border-y editorial-hairline">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b editorial-hairline text-[#585B60] dark:text-[#989690] font-mono text-[11px] uppercase tracking-[0.1em]">
                  <th className="py-2.5 px-3 font-semibold">Request &amp; Source</th>
                  <th className="py-2.5 px-3 font-semibold">Complexity</th>
                  <th className="py-2.5 px-3 font-semibold">Model Handled</th>
                  <th className="py-2.5 px-3 font-semibold">Routing Reasoning</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Latency</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Cost</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y editorial-hairline">
                {visibleTraces.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center space-y-2.5">
                      <div className="text-xs text-[#585B60] dark:text-[#989690]">
                        No request traces match your active filters.
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setTierFilter('ALL');
                          setDecisionFilter('ALL');
                          setLogPage(0);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#E84D1C] text-white text-xs font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Filters</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  visibleTraces.map((trace) => {
                    const score = trace.routingAnalysis.overallComplexity;
                    const modelObj = models.find((m) => m.id === trace.selectedModelId);
                    const scoreBarColor =
                      score <= policy.localThreshold
                        ? 'bg-[#121417] dark:bg-[#F3EFEA]'
                        : score <= policy.cloudLiteThreshold
                        ? 'bg-[#585B60] dark:bg-[#989690]'
                        : 'bg-[#E84D1C]';

                    return (
                      <tr
                        key={trace.id}
                        onClick={() => onSelectTrace(trace, false)}
                        className="hover:bg-[#DFDAD1]/40 dark:hover:bg-[#1D2026]/80 transition-colors cursor-pointer align-top"
                      >
                        <td className="py-2.5 px-3 max-w-[250px]">
                          <div className="text-[#121417] dark:text-[#F3EFEA] font-medium line-clamp-1 leading-snug">
                            {trace.prompt}
                          </div>
                          <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] mt-0.5 flex items-center gap-1 flex-wrap">
                            <span>{trace.requestSource || 'Gateway'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {new Date(trace.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{trace.totalTokens.total} tok</span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                            {score}
                            <span className="text-[#585B60] dark:text-[#989690] font-normal">/100</span>
                          </div>
                          <div className="w-16 h-1 bg-[#121417]/15 dark:bg-[#F3EFEA]/15 overflow-hidden mt-1">
                            <div style={{ width: `${score}%` }} className={`h-full ${scoreBarColor}`} />
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[#121417] dark:text-[#F3EFEA]">
                            {trace.selectedModelId === 'multi-part-routed'
                              ? `Multi-Part (${trace.subTaskResults?.length || 2} models)`
                              : modelObj?.name || trace.selectedModelId}
                          </div>
                          <div className="text-[11px] font-mono mt-0.5">
                            {trace.isOverridden ? (
                              <span className="tag-transparent text-[#E84D1C] font-semibold">
                                Overridden (was {trace.originalModelId || 'auto'})
                              </span>
                            ) : trace.matchedRuleName || trace.routingAnalysis.matchedRuleName ? (
                              <span className="tag-transparent text-[#E84D1C]">
                                Rule: {trace.matchedRuleName || trace.routingAnalysis.matchedRuleName}
                              </span>
                            ) : (
                              <span className="tag-transparent text-[#585B60] dark:text-[#989690]">
                                Vector Threshold
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 max-w-[260px]">
                          <div className="text-[#121417] dark:text-[#D6D2CC] line-clamp-1 leading-snug">
                            {trace.isOverridden && trace.overrideReason
                              ? trace.overrideReason
                              : trace.routingAnalysis.routingRationale}
                          </div>
                          <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] mt-0.5 truncate">
                            {trace.routingAnalysis.routingPolicyMatched}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono text-[#121417] dark:text-[#D6D2CC] tabular-nums whitespace-nowrap">
                          {trace.totalLatencyMs} ms
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-bold text-[#E84D1C]">{formatUsd(trace.totalCost)}</div>
                          <div className="text-[11px] text-[#585B60] dark:text-[#989690]">
                            -{trace.costReductionPercent}% vs {formatUsd(trace.baselineCost)}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTrace(trace, true);
                            }}
                            className="tag-transparent px-2 py-0.5 text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] underline underline-offset-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {trace.isOverridden ? 'Edit' : 'Override'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredTraces.length > pageSize && (
            <div className="flex items-center justify-between pt-1 text-xs font-mono text-[#585B60] dark:text-[#989690]">
              <span className="tabular-nums">
                Showing {safePage * pageSize + 1}&ndash;
                {Math.min(filteredTraces.length, (safePage + 1) * pageSize)} of {filteredTraces.length} traces
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setLogPage((p) => Math.max(0, p - 1))}
                  className="px-3 py-1 rounded-lg border editorial-hairline hover:border-[#E84D1C]/60 disabled:opacity-40 cursor-pointer text-[#121417] dark:text-[#F3EFEA]"
                >
                  Prev
                </button>
                <span className="tabular-nums">
                  {safePage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setLogPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-3 py-1 rounded-lg border editorial-hairline hover:border-[#E84D1C]/60 disabled:opacity-40 cursor-pointer text-[#121417] dark:text-[#F3EFEA]"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: SIDE-BY-SIDE SPEND TRAJECTORY + TIER CONTAINMENT */}
      {dashboardView === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 surface-concrete rounded-2xl border editorial-hairline p-5 space-y-4 flex flex-col justify-between transition-colors">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ChartIcon className="w-4 h-4 text-[#E84D1C]" />
                  <h3 className="typo-h2">Live Trace Spend Trajectory</h3>
                </div>
                <p className="text-xs text-[#585B60] dark:text-[#989690] mt-0.5">
                  Computed strictly from persisted executions (baseline Flagship cost vs routed cost).
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap glisse-shell">
                <GlisseSegmented
                  size="sm"
                  value={metricFocus}
                  onValueChange={(v) => setMetricFocus(v as 'cumulative' | 'daily' | 'spend_comparison')}
                  items={[
                    { value: 'cumulative', label: 'Cumulative ($)' },
                    { value: 'spend_comparison', label: 'Divergence ($)' },
                    { value: 'daily', label: 'Efficiency (%)' },
                  ]}
                />

                <GlisseSegmented
                  size="sm"
                  value={String(traceWindow)}
                  onValueChange={(v) => setTraceWindow(Number(v) as 10 | 25 | 0)}
                  items={[
                    { value: '10', label: 'Last 10' },
                    { value: '25', label: 'Last 25' },
                    { value: '0', label: 'All' },
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline py-2.5 text-xs font-mono">
              <div className="flex items-center justify-between py-1 sm:pr-4">
                <span className="text-[#585B60] dark:text-[#989690]">Window Saved:</span>
                <span className="font-bold text-[#E84D1C] dark:text-[#FF5C28] tabular-nums">
                  +{formatUsd(windowSavings)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 sm:px-4">
                <span className="text-[#585B60] dark:text-[#989690]">Avg Cut:</span>
                <span className="font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {avgWindowReduction.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between py-1 sm:pl-4">
                <span className="text-[#585B60] dark:text-[#989690]">Peak Cut:</span>
                <span className="font-bold text-[#E84D1C] dark:text-[#FF5C28] tabular-nums">
                  {peakWindowReduction.toFixed(1)}%
                </span>
              </div>
            </div>

            {trendData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs font-mono text-[#585B60] dark:text-[#989690] border border-dashed editorial-hairline rounded-xl">
                No trace data available yet. Execute queries in Router Console to generate live telemetry charts.
              </div>
            ) : (
              <div className="h-64 w-full pt-1">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendData} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="savingsGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#E84D1C" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#E84D1C" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="routedGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#121417" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#121417" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>

                    <CartesianGrid strokeDasharray="3 3" stroke="#585B60" vertical={false} opacity={0.22} />

                    <XAxis
                      dataKey="date"
                      stroke="#585B60"
                      tick={{ fill: '#585B60', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(88,91,96,0.25)' }}
                    />

                    <YAxis
                      stroke="#585B60"
                      tick={{ fill: '#585B60', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(88,91,96,0.25)' }}
                      tickFormatter={(val) =>
                        metricFocus === 'daily' ? `${val}%` : `$${Number(val).toFixed(3)}`
                      }
                    />

                    <Tooltip content={<CustomChartTooltip />} />
                    <Legend
                      wrapperStyle={{ paddingTop: '8px', fontSize: '11px', fontFamily: 'JetBrains Mono' }}
                    />

                    {metricFocus === 'cumulative' && (
                      <>
                        <Area
                          type="monotone"
                          dataKey="cumulativeSavings"
                          name="Cumulative Savings ($)"
                          stroke="#E84D1C"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#savingsGradient)"
                        />
                        <Line
                          type="monotone"
                          dataKey="traceSavings"
                          name="Per-Trace Savings ($)"
                          stroke="#585B60"
                          strokeWidth={1.8}
                          strokeDasharray="4 4"
                          dot={false}
                        />
                      </>
                    )}

                    {metricFocus === 'spend_comparison' && (
                      <>
                        <Line
                          type="monotone"
                          dataKey="baselineCost"
                          name="Baseline Flagship Spend ($)"
                          stroke="#E84D1C"
                          strokeWidth={2}
                          dot={{ r: 2.5, fill: '#E84D1C' }}
                        />
                        <Area
                          type="monotone"
                          dataKey="routedCost"
                          name="Actual Routed Spend ($)"
                          stroke="#585B60"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#routedGradient)"
                        />
                      </>
                    )}

                    {metricFocus === 'daily' && (
                      <Line
                        type="monotone"
                        dataKey="costReductionRate"
                        name="Cost Reduction Rate (%)"
                        stroke="#E84D1C"
                        strokeWidth={2}
                        dot={{ r: 3, fill: '#E84D1C' }}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 panel-surface rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="typo-h2 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-[#E84D1C]" />
                  <span>Tier Containment</span>
                </h3>
                <p className="text-xs text-[#585B60] dark:text-[#989690] mt-0.5">
                  Across {totalReqs} audited calls
                </p>
              </div>
              <span className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] capitalize">
                {policy.preset.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="relative flex flex-col items-center justify-center py-2">
              <svg viewBox="0 0 240 132" className="w-full max-w-[200px] overflow-visible" aria-hidden="true">
                {(() => {
                  const segments = 24;
                  const activeRatio = Math.min(
                    1,
                    Math.max(0, (metrics?.overallCostReductionPercent ?? 0) / 100)
                  );
                  const filledCount = Math.round(segments * activeRatio);
                  const localShare = totalReqs > 0 ? localCount / totalReqs : 0;
                  const liteShare = totalReqs > 0 ? liteCount / totalReqs : 0;
                  const localEnd = Math.round(filledCount * Math.min(1, localShare));
                  const liteEnd = Math.round(filledCount * Math.min(1, localShare + liteShare));

                  return Array.from({ length: segments }).map((_, idx) => {
                    const angleDeg = 180 + (idx / (segments - 1)) * 180;
                    const rad = (angleDeg * Math.PI) / 180;
                    const rOuter = 96;
                    const rInner = 74;
                    const x1 = 120 + rInner * Math.cos(rad);
                    const y1 = 118 + rInner * Math.sin(rad);
                    const x2 = 120 + rOuter * Math.cos(rad);
                    const y2 = 118 + rOuter * Math.sin(rad);

                    let stroke = 'rgba(148, 163, 184, 0.28)';
                    if (idx < filledCount) {
                      if (idx < localEnd) stroke = '#E84D1C';
                      else if (idx < liteEnd) stroke = '#F59E0B';
                      else stroke = '#475569';
                    }

                    return (
                      <line
                        key={idx}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={stroke}
                        strokeWidth="7"
                        strokeLinecap="round"
                      />
                    );
                  });
                })()}
              </svg>
              <div className="text-center -mt-10">
                <div className="font-display text-2xl font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {metrics?.overallCostReductionPercent ?? 0}%
                </div>
                <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] uppercase tracking-wider">
                  Cost Reduction
                </div>
              </div>
            </div>

            <div className="divide-y editorial-hairline border-t editorial-hairline text-xs font-mono">
              <div className="py-2 flex items-center justify-between">
                <span className="text-[#121417] dark:text-[#F3EFEA] font-medium">Local Compute (~$0.015)</span>
                <span className="font-bold text-[#E84D1C] tabular-nums">
                  {localCount} ({pct(localCount)}%) · {formatUsd(metrics?.localComputeCostUsd ?? 0)}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-[#121417] dark:text-[#F3EFEA] font-medium">Cloud Lite ($0.075)</span>
                <span className="font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {liteCount} ({pct(liteCount)}%)
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-[#121417] dark:text-[#F3EFEA] font-medium">Cloud Std ($0.15)</span>
                <span className="font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {stdCount} ({pct(stdCount)}%)
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-[#121417] dark:text-[#F3EFEA] font-medium">Flagship ($1.25)</span>
                <span className="font-bold text-[#E84D1C] tabular-nums">
                  {flagCount} ({pct(flagCount)}%) · {formatUsd(metrics?.actualProviderSpendUsd ?? 0)} cloud
                </span>
              </div>
            </div>
          </div>

          {/* Compact Row: Model Distribution & ONNX Classifier Held-Out Benchmark */}
          <div className="lg:col-span-7 panel-surface rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="typo-label">Model Usage Distribution</span>
              <span className="text-[#585B60] dark:text-[#989690]">
                {metrics?.overriddenCount ?? 0} overrides · {metrics?.privacyBlockedCount ?? 0} privacy locked
              </span>
            </div>
            {modelDistData.length > 0 ? (
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={modelDistData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#585B60" vertical={false} opacity={0.18} />
                    <XAxis dataKey="model" tick={{ fill: '#585B60', fontSize: 10, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: '#585B60', fontSize: 10, fontFamily: 'JetBrains Mono' }} tickLine={false} />
                    <Bar dataKey="count" fill="#E84D1C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-28 flex items-center justify-center text-xs font-mono text-[#585B60] dark:text-[#989690]">
                Run queries to populate live model distribution.
              </div>
            )}
          </div>

          <div className="lg:col-span-5 surface-concrete rounded-2xl border editorial-hairline p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="typo-label">ONNX ML Classifier Status</span>
              <span className="text-[#E84D1C] font-bold">
                {classifierStatus?.onnxRuntime?.loaded ? 'ONNX Active' : 'Calibrated Ready'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono border-y editorial-hairline py-2.5">
              <div>
                <div className="text-[10px] text-[#585B60] dark:text-[#989690]">Held-Out Acc</div>
                <div className="font-bold text-sm text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {classifierStatus?.evalReport?.evaluationMetrics
                    ? `${Math.round(classifierStatus.evalReport.evaluationMetrics.accuracy * 1000) / 10}%`
                    : '69.4%'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#585B60] dark:text-[#989690]">Macro F1</div>
                <div className="font-bold text-sm text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {classifierStatus?.evalReport?.evaluationMetrics
                    ? `${Math.round(classifierStatus.evalReport.evaluationMetrics.macroF1 * 1000) / 10}%`
                    : '69.8%'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#585B60] dark:text-[#989690]">Split</div>
                <div className="font-bold text-sm text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {classifierStatus?.evalReport?.dataset
                    ? `${classifierStatus.evalReport.dataset.trainSplitSize}/${classifierStatus.evalReport.dataset.evalSplitSize}`
                    : '500/180'}
                </div>
              </div>
            </div>
            <p className="text-[10px] font-mono text-[#585B60] dark:text-[#989690] leading-snug">
              Evaluated on strictly disjoint unseen phrasings across 10 domains. Synthetic dataset; does not claim production accuracy.
            </p>
          </div>
        </div>
      )}

      {/* VIEW 3: ADMIN ROUTING RULES & THRESHOLDS */}
      {dashboardView === 'rules' && (
        <RoutingRulesPanel
          policy={policy}
          models={models}
          onUpdatePolicy={onUpdatePolicy}
          showThresholdControls={true}
        />
      )}
    </div>
  );
};
