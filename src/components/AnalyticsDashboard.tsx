import React, { useState, useMemo } from 'react';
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
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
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
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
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

const generateDailyTrendData = (daysCount: number) => {
  const data = [];
  const today = new Date(2026, 10, 14);
  let cumulativeSavings = 0;

  for (let i = daysCount - 1; i >= 0; i--) {
    const dateObj = new Date(today);
    dateObj.setDate(today.getDate() - i);
    const dateStr = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    const dayOfWeek = dateObj.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const baseVolume = isWeekend ? 45 : 120 + (daysCount - i) * 8;
    const volumeMultiplier = 0.9 + Math.sin(i * 0.4) * 0.15;
    const requestCount = Math.round(baseVolume * volumeMultiplier);

    const baselineDailyCost = Number((requestCount * 0.0034).toFixed(3));
    const routingEfficiency = Math.min(
      0.78,
      0.62 + ((daysCount - i) / daysCount) * 0.14 + Math.sin(i * 0.7) * 0.03
    );
    const actualDailyCost = Number((baselineDailyCost * (1 - routingEfficiency)).toFixed(3));
    const dailySavings = Number((baselineDailyCost - actualDailyCost).toFixed(3));
    cumulativeSavings += dailySavings;

    data.push({
      date: dateStr,
      timestamp: dateObj.toISOString(),
      requests: requestCount,
      baselineCost: baselineDailyCost,
      routedCost: actualDailyCost,
      dailySavings,
      cumulativeSavings: Number(cumulativeSavings.toFixed(2)),
      costReductionRate: Number((routingEfficiency * 100).toFixed(1)),
    });
  }

  return data;
};

const CustomChartTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const dataPoint = payload[0].payload;
    return (
      <div className="panel-surface rounded-2xl p-4 shadow-xl text-xs font-mono space-y-2 transition-colors">
        <div className="flex items-center justify-between pb-1.5 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10 gap-4">
          <span className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
            {dataPoint.date}, 2026
          </span>
          <span className="text-[11px] text-[#585B60] dark:text-[#989690]">
            {dataPoint.requests} queries
          </span>
        </div>

        <div className="space-y-1 text-[11px]">
          <div className="flex justify-between items-center text-[#585B60] dark:text-[#989690] gap-4">
            <span>Flagship Baseline Spend:</span>
            <span className="text-[#585B60] dark:text-[#989690] font-semibold tabular-nums line-through">
              ${dataPoint.baselineCost.toFixed(3)}
            </span>
          </div>

          <div className="flex justify-between items-center text-[#585B60] dark:text-[#989690] gap-4">
            <span>Actual Routed Spend:</span>
            <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold tabular-nums">
              ${dataPoint.routedCost.toFixed(3)}
            </span>
          </div>

          <div className="flex justify-between items-center text-[#121417] dark:text-[#F3EFEA] font-bold gap-4 pt-1 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10">
            <span className="text-[#E84D1C]">Daily Savings:</span>
            <span className="text-[#E84D1C] tabular-nums">
              +${dataPoint.dailySavings.toFixed(3)} ({dataPoint.costReductionRate}%)
            </span>
          </div>

          <div className="flex justify-between items-center text-[#585B60] dark:text-[#989690] gap-4 pt-0.5">
            <span>Cumulative Saved:</span>
            <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
              ${dataPoint.cumulativeSavings.toFixed(2)}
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
  const [timeRange, setTimeRange] = useState<7 | 14 | 30>(14);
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

  const trendData = useMemo(() => generateDailyTrendData(timeRange), [timeRange]);
  const traces = metrics?.recentTraces || [];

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

    doc.save(`NexusRoute_Routing_Audit_${timeRange}d.pdf`);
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

  const periodSavings = trendData[trendData.length - 1]?.cumulativeSavings || 0;
  const avgDailyReduction =
    trendData.reduce((acc, curr) => acc + curr.costReductionRate, 0) / trendData.length;

  return (
    <div className="space-y-8">
      {onNavigate && <TopPanelBar currentTab="analytics" onNavigate={onNavigate} />}

      <LayeredRevealCurtain className="space-y-8">
        {/* Editorial Header */}
        <div
          data-curtain-item
          className="pb-6 border-b editorial-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-6"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline">06 / Routing Transparency</div>
            <h1 className="typo-h1">LLM Routing Transparency & Admin Control</h1>
            <p className="typo-lead">
              Inspect every routed request, model assignment, complexity score, decision reasoning, and token cost — with per-request manual overrides and live routing rule administration.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap shrink-0 glisse-shell">
            <button
              type="button"
              onClick={() => setShowQuickDispatch((prev) => !prev)}
              className="tag-transparent tactile-press px-3 py-2 min-h-[40px] text-[13px] font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] dark:hover:text-[#FF5C28] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <span key={showQuickDispatch ? 'close-qd' : 'open-qd'} className="icon-crossfade inline-flex">
                {showQuickDispatch ? (
                  <X className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                ) : (
                  <Play className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                )}
              </span>
              <span>{showQuickDispatch ? 'Close Test Dispatch' : 'Dispatch Test Request'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onRefresh();
                setRefreshSuccess(true);
                window.setTimeout(() => setRefreshSuccess(false), 1100);
              }}
              className="tag-transparent tactile-press px-3 py-2 min-h-[40px] text-[13px] font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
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
              className={`tactile-press !min-h-[42px] !px-4 !py-2 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer whitespace-nowrap ${
                exportPulse ? 'pulse-confirm' : ''
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                <span>Export Audit PDF</span>
              </span>
            </GlisseButton>
          </div>
        </div>

        {/* Collapsible Quick Request Dispatch Tester */}
        {showQuickDispatch && (
          <form
            onSubmit={handleQuickDispatch}
            className="origin-pop-top p-6 rounded-[28px] surface-concrete border border-[#E84D1C]/30 space-y-4"
          >
            <div>
              <h2 className="typo-h2">Live Request Dispatch Tester</h2>
              <p className="text-[13px] text-[#585B60] dark:text-[#989690] mt-1">
                Execute a prompt against your active routing rules and thresholds, then inspect or override the resulting trace in the audit log below.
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
                  Model Override (Optional)
                </label>
                <select
                  value={quickOverrideModel}
                  onChange={(e) => setQuickOverrideModel(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-[13px] font-mono panel-input"
                >
                  <option value="">Auto-Route (Rules + Score)</option>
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

        {/* Unboxed 4-Column Hairline Telemetry Strip */}
        <div
          data-curtain-item
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline"
        >
          <div className="py-5 sm:pr-6 space-y-1.5">
            <div className="typo-label">Requests Audited</div>
            <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">{totalReqs}</div>
            <div className="text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {metrics?.overriddenCount ?? 0} overridden · {metrics?.ruleMatchedCount ?? 0} rule-matched
            </div>
          </div>

          <div className="py-5 sm:px-6 space-y-1.5">
            <div className="typo-label flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
              <span>Total Spend vs Baseline</span>
            </div>
            <div className="typo-kpi text-[#E84D1C] dark:text-[#FF5C28]">
              {formatUsd(metrics?.actualCostUsd ?? 0)}
            </div>
            <div className="text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              Baseline {formatUsd(metrics?.baselineCostUsd ?? 0)} ({metrics?.overallCostReductionPercent ?? 0}% saved)
            </div>
          </div>

          <div className="py-5 sm:px-6 space-y-1.5">
            <div className="typo-label flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#121417] dark:text-[#F3EFEA]" />
              <span>Avg Complexity & Latency</span>
            </div>
            <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
              {metrics?.averageComplexityScore ?? 0}
              <span className="text-base font-normal text-[#585B60] dark:text-[#989690]"> / 100</span>
            </div>
            <div className="text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {metrics?.averageLatencyMs ?? 0}ms average round-trip
            </div>
          </div>

          <div className="py-5 sm:pl-6 space-y-1.5">
            <div className="typo-label flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
              <span>Active Routing Rules</span>
            </div>
            <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
              {enabledRulesCount}
              <span className="text-base font-normal text-[#585B60] dark:text-[#989690]">
                {' '}
                / {(policy.customRules || []).length}
              </span>
            </div>
            <div className="text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              {totalRuleHits} rule triggers recorded
            </div>
          </div>
        </div>

        {/* Segmented Dashboard Workspace Tabs */}
        <div data-curtain-item className="flex items-center justify-between flex-wrap gap-3">
          <div className="glisse-shell">
            <GlisseSegmented
              value={dashboardView}
              onValueChange={(val) => setDashboardView(val as 'logs' | 'rules' | 'analytics')}
              items={[
                { value: 'logs', label: `Request Audit Log (${traces.length})` },
                {
                  value: 'rules',
                  label: `Routing Rules & Thresholds (${(policy.customRules || []).length})`,
                },
                { value: 'analytics', label: 'Cost & Tier Analytics' },
              ]}
            />
          </div>

          {dashboardView === 'logs' && (
            <div className="tag-transparent text-xs text-[#585B60] dark:text-[#989690] font-mono">
              Click any row to inspect reasoning signals or override model assignment
            </div>
          )}
        </div>
      </LayeredRevealCurtain>

      {/* VIEW 1: FULL REQUEST LOG & MANUAL OVERRIDE TABLE */}
      {dashboardView === 'logs' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="typo-h2">Routed Request Log & Decision Reasoning</h2>

            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-[#585B60] dark:text-[#989690]" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search prompt, model, or reason..."
                  className="pl-9 pr-3 py-2 rounded-xl panel-input text-[13px] w-56 sm:w-64 focus:outline-hidden focus:ring-1 focus:ring-[#E84D1C]"
                />
              </div>

              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                aria-label="Filter by model tier"
                className="panel-input rounded-xl px-3 py-2 text-[13px] font-mono cursor-pointer"
              >
                <option value="ALL">All Model Tiers</option>
                <option value="local">Local Edge ($0)</option>
                <option value="cloud_lite">Cloud Lite</option>
                <option value="cloud_standard">Cloud Standard</option>
                <option value="cloud_flagship">Cloud Flagship</option>
              </select>

              <select
                value={decisionFilter}
                onChange={(e) => setDecisionFilter(e.target.value as any)}
                aria-label="Filter by decision type"
                className="panel-input rounded-xl px-3 py-2 text-[13px] font-mono cursor-pointer"
              >
                <option value="ALL">All Decisions</option>
                <option value="AUTO">Auto Complexity Route</option>
                <option value="RULE_MATCHED">Admin Rule Matched</option>
                <option value="OVERRIDDEN">Manually Overridden</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border-y editorial-hairline">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b editorial-hairline text-[#585B60] dark:text-[#989690] font-mono text-[11px] uppercase tracking-[0.12em]">
                  <th className="py-3.5 px-3.5 font-semibold">Request & Source</th>
                  <th className="py-3.5 px-3.5 font-semibold">Complexity</th>
                  <th className="py-3.5 px-3.5 font-semibold">Model Handled</th>
                  <th className="py-3.5 px-3.5 font-semibold">Routing Reasoning & Policy</th>
                  <th className="py-3.5 px-3.5 font-semibold text-right">Latency</th>
                  <th className="py-3.5 px-3.5 font-semibold text-right">Cost</th>
                  <th className="py-3.5 px-3.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y editorial-hairline">
                {filteredTraces.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center space-y-3">
                      <div className="text-sm text-[#585B60] dark:text-[#989690]">
                        No request traces match your active filters.
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          setTierFilter('ALL');
                          setDecisionFilter('ALL');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E84D1C] text-white text-xs font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Filters</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredTraces.map((trace) => {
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
                        <td className="py-3.5 px-3.5 max-w-[260px]">
                          <div className="text-[#121417] dark:text-[#F3EFEA] font-medium line-clamp-2 leading-snug">
                            {trace.prompt}
                          </div>
                          <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] mt-1 flex items-center gap-1.5 flex-wrap">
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

                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                            {score}
                            <span className="text-[#585B60] dark:text-[#989690] font-normal">
                              /100
                            </span>
                          </div>
                          <div className="w-20 h-1.5 bg-[#121417]/15 dark:bg-[#F3EFEA]/15 overflow-hidden mt-1.5">
                            <div style={{ width: `${score}%` }} className={`h-full ${scoreBarColor}`} />
                          </div>
                          <div className="text-[11px] text-[#585B60] dark:text-[#989690] mt-1 capitalize">
                            {trace.routingAnalysis.detectedCategory.replace(/_/g, ' ')}
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[#121417] dark:text-[#F3EFEA]">
                            {trace.selectedModelId === 'multi-part-routed'
                              ? `Multi-Part (${trace.subTaskResults?.length || 2} models)`
                              : modelObj?.name || trace.selectedModelId}
                          </div>
                          <div className="text-[11px] font-mono mt-1">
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

                        <td className="py-3.5 px-3.5 max-w-[300px]">
                          <div className="text-[#121417] dark:text-[#D6D2CC] line-clamp-2 leading-snug">
                            {trace.isOverridden && trace.overrideReason
                              ? trace.overrideReason
                              : trace.routingAnalysis.routingRationale}
                          </div>
                          <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] mt-1 truncate">
                            {trace.routingAnalysis.routingPolicyMatched}
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 text-right font-mono text-[#121417] dark:text-[#D6D2CC] tabular-nums whitespace-nowrap">
                          {trace.totalLatencyMs} ms
                        </td>

                        <td className="py-3.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-bold text-[#E84D1C]">{formatUsd(trace.totalCost)}</div>
                          <div className="text-[11px] text-[#585B60] dark:text-[#989690] mt-0.5">
                            -{trace.costReductionPercent}% vs {formatUsd(trace.baselineCost)}
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTrace(trace, true);
                            }}
                            className="tag-transparent px-2.5 py-1 text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] underline underline-offset-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {trace.isOverridden ? 'Edit Override' : 'Override'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: ADMIN ROUTING RULES & THRESHOLDS */}
      {dashboardView === 'rules' && (
        <RoutingRulesPanel
          policy={policy}
          models={models}
          onUpdatePolicy={onUpdatePolicy}
          showThresholdControls={true}
        />
      )}

      {/* VIEW 3: COST TRAJECTORY & LIVE TIER CONSUMPTION */}
      {dashboardView === 'analytics' && (
        <div className="space-y-8">
          <div className="surface-concrete rounded-[28px] border editorial-hairline p-6 sm:p-8 space-y-5 transition-colors">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ChartIcon className="w-4 h-4 text-[#E84D1C]" />
                  <h3 className="typo-h2">Daily Cost Reduction & Cumulative Savings Trajectory</h3>
                </div>
                <p className="typo-body text-[13px] text-[#585B60] dark:text-[#989690]">
                  Tracks spend divergence between monolithic Flagship inference versus NexusRoute multi-tier routing.
                </p>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap glisse-shell">
                <GlisseSegmented
                  value={metricFocus}
                  onValueChange={(v) => setMetricFocus(v as 'cumulative' | 'daily' | 'spend_comparison')}
                  items={[
                    { value: 'cumulative', label: 'Cumulative ($)' },
                    { value: 'spend_comparison', label: 'Divergence ($)' },
                    { value: 'daily', label: 'Efficiency (%)' },
                  ]}
                />

                <GlisseSegmented
                  value={String(timeRange)}
                  onValueChange={(v) => setTimeRange(Number(v) as 7 | 14 | 30)}
                  items={[
                    { value: '7', label: '7D' },
                    { value: '14', label: '14D' },
                    { value: '30', label: '30D' },
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline py-3.5 text-[13px] font-mono">
              <div className="flex items-center justify-between py-1 sm:pr-4">
                <span className="text-[#585B60] dark:text-[#989690]">Period Net Saved:</span>
                <span className="font-bold text-[#E84D1C] dark:text-[#FF5C28] tabular-nums">
                  +${periodSavings.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 sm:px-4">
                <span className="text-[#585B60] dark:text-[#989690]">Avg Daily Reduction:</span>
                <span className="font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  {avgDailyReduction.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between py-1 sm:pl-4">
                <span className="text-[#585B60] dark:text-[#989690]">Peak Efficiency:</span>
                <span className="font-bold text-[#E84D1C] dark:text-[#FF5C28] tabular-nums">
                  {Math.max(...trendData.map((d) => d.costReductionRate)).toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="h-80 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trendData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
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
                    tick={{ fill: '#585B60', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(88,91,96,0.25)' }}
                  />

                  <YAxis
                    stroke="#585B60"
                    tick={{ fill: '#585B60', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(88,91,96,0.25)' }}
                    tickFormatter={(val) => (metricFocus === 'daily' ? `${val}%` : `$${val.toFixed(1)}`)}
                  />

                  <Tooltip content={<CustomChartTooltip />} />
                  <Legend
                    wrapperStyle={{ paddingTop: '16px', fontSize: '12px', fontFamily: 'JetBrains Mono' }}
                  />

                  {metricFocus === 'cumulative' && (
                    <>
                      <Area
                        type="monotone"
                        dataKey="cumulativeSavings"
                        name="Cumulative Dollar Savings ($)"
                        stroke="#E84D1C"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#savingsGradient)"
                      />
                      <Line
                        type="monotone"
                        dataKey="dailySavings"
                        name="Daily Savings ($)"
                        stroke="#585B60"
                        strokeWidth={2}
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
                        dot={{ r: 3, fill: '#E84D1C' }}
                      />
                      <Area
                        type="monotone"
                        dataKey="routedCost"
                        name="Actual Routed Spend ($)"
                        stroke="#585B60"
                        strokeWidth={2.5}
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
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#E84D1C' }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Live Model Tier Utilization Distribution */}
          <div className="space-y-4">
            <div className="typo-label flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
              <span>Live Model Tier Distribution (Across {totalReqs} Audited Requests)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline py-4">
              <div className="py-2 sm:pr-5 space-y-1.5">
                <div className="flex justify-between text-[13px] font-mono">
                  <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold">
                    Local Edge ($0)
                  </span>
                  <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold tabular-nums">
                    {localCount} calls
                  </span>
                </div>
                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  {pct(localCount)}% of logged requests
                </div>
              </div>

              <div className="py-2 sm:px-5 space-y-1.5">
                <div className="flex justify-between text-[13px] font-mono">
                  <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold">
                    Cloud Lite ($0.075)
                  </span>
                  <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
                    {liteCount} calls
                  </span>
                </div>
                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  {pct(liteCount)}% of logged requests
                </div>
              </div>

              <div className="py-2 sm:px-5 space-y-1.5">
                <div className="flex justify-between text-[13px] font-mono">
                  <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold">
                    Cloud Standard ($0.15)
                  </span>
                  <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
                    {stdCount} calls
                  </span>
                </div>
                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  {pct(stdCount)}% of logged requests
                </div>
              </div>

              <div className="py-2 sm:pl-5 space-y-1.5">
                <div className="flex justify-between text-[13px] font-mono">
                  <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold">
                    Flagship ($1.25)
                  </span>
                  <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold tabular-nums">
                    {flagCount} calls
                  </span>
                </div>
                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  {pct(flagCount)}% of logged requests
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {onNavigate && <BottomNextStep currentTab="analytics" onNavigate={onNavigate} />}
    </div>
  );
};
