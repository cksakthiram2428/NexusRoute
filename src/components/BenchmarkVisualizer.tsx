import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  CheckCircle2,
  TrendingDown,
  ShieldCheck,
  Zap,
  Play,
  Layers,
  Clock,
  Copy,
  Check,
  Sliders,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { ABComparisonResult, BenchmarkResult, BenchmarkSuiteSummary } from '../types/router';
import { formatUsd, SUPPORTED_MODELS } from '../lib/pricing';
import { ActiveTab } from './Header';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';

interface BenchmarkVisualizerProps {
  onNavigate?: (tab: ActiveTab) => void;
}

const COMPLEXITY_SCORED_PROMPT_BANK = [
  {
    tier: 'low',
    complexity: 18,
    category: 'text_extraction',
    title: 'Vendor Invoice Entity Extraction',
    prompt: `Extract all vendor emails, phone numbers, and net invoice totals from this string into a clean JSON structure: "Vendor: Apex Telemetry LLC. Billing: invoices@apextelemetry.com, support line: +1-800-555-0199. Subtotal: $1,420.00, VAT: $284.00, Net Due: $1,704.00 by 2026-11-15."`,
    groundTruth: `{"emails": ["invoices@apextelemetry.com"], "phone": "+1-800-555-0199", "netDue": 1704.00, "dueDate": "2026-11-15"}`,
    hypothesis:
      'Local model (amortized compute ~$0.015/1M) achieves extraction parity with Flagship ($1.25/1M) with zero cloud egress.',
  },
  {
    tier: 'low',
    complexity: 22,
    category: 'data_formatting',
    title: 'Customer Data Normalization to JSON',
    prompt: `Format the following comma-separated list of customer entries into a valid JSON array of objects with standardized keys (name, role, department):
1. Sarah Jenkins, Chief Architect, Infrastructure
2. Liam Chen, Security Lead, InfoSec
3. Maya Patel, Data Scientist, AI Lab`,
    groundTruth: `[{"name": "Sarah Jenkins", "role": "Chief Architect", "department": "Infrastructure"}, {"name": "Liam Chen", "role": "Security Lead", "department": "InfoSec"}, {"name": "Maya Patel", "role": "Data Scientist", "department": "AI Lab"}]`,
    hypothesis: 'Deterministic structural conversion. Local open-weights model preserves zero cloud egress at minimal compute cost.',
  },
  {
    tier: 'medium',
    complexity: 64,
    category: 'code_generation',
    title: 'TypeScript Exponential Backoff Retry Utility',
    prompt: `Write a TypeScript async retry utility function 'retryWithBackoff<T>' that executes an async function with customizable maxRetries (default 3), baseDelayMs (default 250), full jitter, and an optional 'shouldRetry' error predicate.`,
    groundTruth: `Implementation of exponential jitter backoff with TypeScript generics.`,
    hypothesis: 'Gemini 3.1 Flash-Lite ($0.075/1M) provides identical syntactic completeness at 94% cost reduction.',
  },
  {
    tier: 'medium',
    complexity: 58,
    category: 'factual_qa',
    title: 'Distributed Consensus vs Two-Phase Commit',
    prompt: `Explain the fundamental trade-off between Raft/Paxos consensus and Two-Phase Commit (2PC) in distributed transactional systems regarding fault tolerance, network partitions, and coordinator failure.`,
    groundTruth: `Raft/Paxos relies on quorum (progress with (N/2)+1 nodes) avoiding single coordinator blocking, whereas 2PC blocks indefinitely if the coordinator fails during commit phase.`,
    hypothesis: 'Flash-Lite/Standard captures all theoretical nuances without requiring flagship cognitive compute.',
  },
  {
    tier: 'high',
    complexity: 88,
    category: 'mathematical_reasoning',
    title: 'GSM8K Multi-Step Remainder & Inventory Word Problem',
    prompt: `A logistics warehouse starts Monday with 840 containers. On Tuesday, they dispatch 3/7 of the initial containers to retail stores. On Wednesday, 25% of the remaining containers are redirected to international freight, and 45 new emergency containers arrive. On Thursday, half of the current inventory is shipped out. How many containers remain on Friday morning? Show full deductive math derivation.`,
    groundTruth: `Tuesday dispatched: 840 * (3/7) = 360 -> Remaining: 840 - 360 = 480.
Wednesday redirected: 480 * 0.25 = 120 -> Remaining: 480 - 120 = 360. New arrivals: 360 + 45 = 405.
Thursday dispatched: 405 / 2 = 202.5. Remaining on Friday: 202.5 containers. Answer: 202.5`,
    hypothesis:
      'Flagship Gemini 3.1 Pro is required to preserve multi-step invariant tracking; smaller models risk arithmetic hallucination.',
  },
  {
    tier: 'high',
    complexity: 92,
    category: 'complex_synthesis',
    title: 'Database Concurrency Deadlock Proof & Lock Ordering',
    prompt: `Analyze a deadlock scenario where Transaction A updates Account 1 then Account 2, while Transaction B updates Account 2 then Account 1 concurrently under PostgreSQL Read Committed vs Serializable isolation. Provide a formal invariant proof of deadlock resolution via strict global lock acquisition ordering (e.g. ordered by account ID).`,
    groundTruth: `Formal graph acyclicity proof: Imposing a total ordering on resource acquisition prevents circular wait conditions in Coffman's deadlock criteria.`,
    hypothesis: 'High-order theoretical proof requiring deep frontier reasoning capabilities.',
  },
];

export const BenchmarkVisualizer: React.FC<BenchmarkVisualizerProps> = ({ onNavigate }) => {
  const [activeSubView, setActiveSubView] = useState<'suite' | 'arena'>('suite');

  // Suite state
  const [benchmarkFilter, setBenchmarkFilter] = useState<string>('ALL');
  const [sampleSize] = useState<number>(6);
  const [isRunningSuite, setIsRunningSuite] = useState<boolean>(false);
  const [suiteSummary, setSuiteSummary] = useState<BenchmarkSuiteSummary | null>(null);
  const [expandedItem, setExpandedItem] = useState<string | null>(null);

  // A/B Arena state
  const [modelAId, setModelAId] = useState<string>('local-qwen-2.5-3b');
  const [modelBId, setModelBId] = useState<string>('gemini-3.1-pro-preview');
  const [selectedPresetIndex, setSelectedPresetIndex] = useState<number>(0);
  const [abPrompt, setAbPrompt] = useState<string>(COMPLEXITY_SCORED_PROMPT_BANK[0].prompt);
  const [abGroundTruth, setAbGroundTruth] = useState<string>(
    COMPLEXITY_SCORED_PROMPT_BANK[0].groundTruth
  );
  const [complexityFilter, setComplexityFilter] = useState<'ALL' | 'low' | 'medium' | 'high'>('ALL');
  const [isRunningAB, setIsRunningAB] = useState<boolean>(false);
  const [abResult, setAbResult] = useState<ABComparisonResult | null>(null);
  const [userVote, setUserVote] = useState<'modelA' | 'modelB' | 'tie' | null>(null);
  const [voteSavedNotice, setVoteSavedNotice] = useState<boolean>(false);
  const [copiedA, setCopiedA] = useState(false);
  const [copiedB, setCopiedB] = useState(false);

  const runSuiteBenchmark = async () => {
    setIsRunningSuite(true);
    try {
      const res = await fetch('/api/benchmark/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          benchmarkType: benchmarkFilter,
          sampleSize,
        }),
      });

      if (res.ok) {
        const data: BenchmarkSuiteSummary = await res.json();
        setSuiteSummary(data);
        if (data.results.length > 0) {
          setExpandedItem(data.results[0].itemId);
        }
      }
    } catch (err) {
      console.error('Benchmark run failed:', err);
    } finally {
      setIsRunningSuite(false);
    }
  };

  const runABComparison = async () => {
    if (!abPrompt.trim() || isRunningAB) return;
    setIsRunningAB(true);
    setUserVote(null);

    try {
      const res = await fetch('/api/benchmark/ab-compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelAId,
          modelBId,
          prompt: abPrompt,
          groundTruth: abGroundTruth,
        }),
      });

      if (res.ok) {
        const data: ABComparisonResult = await res.json();
        setAbResult(data);
        setVoteSavedNotice(false);
      }
    } catch (err) {
      console.error('A/B Compare failed:', err);
    } finally {
      setIsRunningAB(false);
    }
  };

  const handleSubmitHumanVote = async (vote: 'modelA' | 'modelB' | 'tie') => {
    setUserVote(vote);
    if (!abResult?.id) return;
    try {
      const res = await fetch('/api/benchmark/ab-vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comparisonId: abResult.id, vote }),
      });
      if (res.ok) {
        setVoteSavedNotice(true);
      }
    } catch {
      // keep optimistic selection
    }
  };

  useEffect(() => {
    runSuiteBenchmark();
  }, [benchmarkFilter]);

  const handleSelectPreset = (idx: number) => {
    const item = COMPLEXITY_SCORED_PROMPT_BANK[idx];
    setSelectedPresetIndex(idx);
    setAbPrompt(item.prompt);
    setAbGroundTruth(item.groundTruth);
    setAbResult(null);
  };

  const getTierTextColor = (tier: string) => {
    switch (tier) {
      case 'local':
        return 'text-[#E84D1C] dark:text-[#FF5C28]';
      case 'cloud_flagship':
        return 'text-[#121417] dark:text-[#F3EFEA]';
      default:
        return 'text-[#585B60] dark:text-[#989690]';
    }
  };

  const avgFlagshipMs = suiteSummary?.results.length
    ? Math.round(
        suiteSummary.results.reduce((acc, r) => acc + r.flagship.latencyMs, 0) /
          suiteSummary.results.length
      )
    : 0;
  const avgRoutedMs = suiteSummary?.results.length
    ? Math.round(
        suiteSummary.results.reduce((acc, r) => acc + r.routed.latencyMs, 0) /
          suiteSummary.results.length
      )
    : 0;
  const latencyRatio =
    avgRoutedMs > 0 && avgFlagshipMs > 0 ? (avgFlagshipMs / avgRoutedMs).toFixed(1) : '1.0';

  const paretoPoints = (() => {
    if (!suiteSummary) return null;
    const maxCost = Math.max(0.000001, suiteSummary.flagshipTotalCost);
    const mapX = (cost: number) => 28 + Math.min(1, Math.max(0, cost / maxCost)) * 264;
    const mapY = (acc: number) => 126 - Math.min(100, Math.max(0, acc)) * 1.04;
    const localPt = {
      x: mapX(suiteSummary.localTotalCost),
      y: mapY(suiteSummary.localAccuracy),
      cost: suiteSummary.localTotalCost,
      acc: suiteSummary.localAccuracy,
    };
    const routedPt = {
      x: mapX(suiteSummary.routedTotalCost),
      y: mapY(suiteSummary.routedAccuracy),
      cost: suiteSummary.routedTotalCost,
      acc: suiteSummary.routedAccuracy,
    };
    const flagPt = {
      x: mapX(suiteSummary.flagshipTotalCost),
      y: mapY(suiteSummary.flagshipAccuracy),
      cost: suiteSummary.flagshipTotalCost,
      acc: suiteSummary.flagshipAccuracy,
    };
    return { localPt, routedPt, flagPt };
  })();

  return (
    <div className="space-y-4">
      <LayeredRevealCurtain className="space-y-4">
        {/* Compact Switcher & Actions Bar */}
        <div
          data-curtain-item
          className="pb-3.5 border-b editorial-hairline flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 flex-wrap glisse-shell">
            <GlisseSegmented
              size="sm"
              value={activeSubView}
              onValueChange={(val) => setActiveSubView(val as 'suite' | 'arena')}
              items={[
                { value: 'suite', label: 'Empirical Suite' },
                { value: 'arena', label: 'A/B Arena' },
              ]}
            />

            {activeSubView === 'suite' && (
              <GlisseSegmented
                size="sm"
                value={benchmarkFilter}
                onValueChange={setBenchmarkFilter}
                items={[
                  { value: 'ALL', label: 'ALL' },
                  { value: 'GSM8K', label: 'GSM8K' },
                  { value: 'MMLU', label: 'MMLU' },
                  { value: 'EnterpriseOps', label: 'Enterprise' },
                  { value: 'CodeRefactor', label: 'Code' },
                ]}
              />
            )}
          </div>

          {activeSubView === 'suite' ? (
            <GlisseButton
              variant="filled"
              size="sm"
              tint="#E84D1C"
              onClick={runSuiteBenchmark}
              disabled={isRunningSuite}
              loading={isRunningSuite}
              className="tactile-press !min-h-[34px] !px-4 !py-1.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer whitespace-nowrap"
            >
              <span className="flex items-center gap-1.5">
                {!isRunningSuite && <Play className="w-3 h-3 fill-current" />}
                <span>{isRunningSuite ? 'Running...' : 'Re-Run Suite'}</span>
              </span>
            </GlisseButton>
          ) : (
            <div className="glisse-shell">
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={runABComparison}
                disabled={isRunningAB || !abPrompt.trim()}
                loading={isRunningAB}
                className="tactile-press !min-h-[34px] !px-4 !py-1.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer whitespace-nowrap"
              >
                <span className="flex items-center gap-1.5">
                  {!isRunningAB && <Zap className="w-3 h-3 fill-current" />}
                  <span>{isRunningAB ? 'Executing...' : 'Run A/B Match'}</span>
                </span>
              </GlisseButton>
            </div>
          )}
        </div>
      </LayeredRevealCurtain>

      {/* SUB-VIEW 1: EMPIRICAL BENCHMARK SUITE */}
      {activeSubView === 'suite' && (
        <div className="space-y-5">
          {suiteSummary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline">
              <div className="py-3.5 sm:pr-4 space-y-1">
                <div className="typo-label flex items-center gap-1">
                  <TrendingDown className="w-3 h-3 text-[#E84D1C] dark:text-[#FF5C28]" />
                  <span>Cost Reduction</span>
                </div>
                <div className="typo-kpi text-[#E84D1C] dark:text-[#FF5C28]">
                  {suiteSummary.costReductionPercent}%
                </div>
                <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  {formatUsd(suiteSummary.routedTotalCost)} vs {formatUsd(suiteSummary.flagshipTotalCost)}
                </div>
              </div>

              <div className="py-3.5 sm:px-4 space-y-1">
                <div className="typo-label flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-[#121417] dark:text-[#F3EFEA]" />
                  <span>Quality Retention</span>
                </div>
                <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
                  {suiteSummary.qualityRetentionPercent}%
                </div>
                <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  Delta {suiteSummary.qualityDeltaPercent >= 0 ? '+' : ''}{suiteSummary.qualityDeltaPercent}% vs Flagship
                </div>
              </div>

              <div className="py-3.5 sm:px-4 space-y-1">
                <div className="typo-label flex items-center gap-1">
                  <BarChart3 className="w-3 h-3 text-[#E84D1C] dark:text-[#FF5C28]" />
                  <span>Routed Accuracy</span>
                </div>
                <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
                  {suiteSummary.routedAccuracy}%
                </div>
                <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  Flagship: {suiteSummary.flagshipAccuracy}% &middot; Local: {suiteSummary.localAccuracy}%
                </div>
              </div>

              <div className="py-3.5 sm:pl-4 space-y-1">
                <div className="typo-label flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#121417] dark:text-[#F3EFEA]" />
                  <span>Measured Latency</span>
                </div>
                <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
                  {latencyRatio}x Faster
                </div>
                <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                  {avgRoutedMs}ms vs {avgFlagshipMs}ms flagship
                </div>
              </div>
            </div>
          )}

          {/* Live Empirical Pareto Frontier & Test Item Ledger */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 surface-concrete rounded-2xl border editorial-hairline p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="typo-label flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                  <span>Live Suite Cost–Accuracy Curve</span>
                </div>
                <span className="text-[11px] font-mono text-[#E84D1C] dark:text-[#FF5C28] font-bold">
                  {suiteSummary ? `${suiteSummary.totalItems} items` : 'Running...'}
                </span>
              </div>

              <div className="panel-surface rounded-xl p-3.5 font-mono text-[11px] space-y-1.5">
                <div className="text-[10px] text-[#585B60] dark:text-[#989690] flex justify-between">
                  <span>Accuracy (%)</span>
                  <span>100%</span>
                </div>

                {paretoPoints ? (
                  <svg viewBox="0 0 320 144" className="w-full h-44 overflow-visible">
                    <line x1="20" y1="22" x2="305" y2="22" stroke="currentColor" strokeOpacity="0.12" strokeDasharray="3 3" />
                    <line x1="20" y1="74" x2="305" y2="74" stroke="currentColor" strokeOpacity="0.12" strokeDasharray="3 3" />
                    <line x1="20" y1="126" x2="305" y2="126" stroke="currentColor" strokeOpacity="0.18" />

                    <polyline
                      fill="none"
                      stroke="#E84D1C"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                      points={`${paretoPoints.localPt.x},${paretoPoints.localPt.y} ${paretoPoints.routedPt.x},${paretoPoints.routedPt.y} ${paretoPoints.flagPt.x},${paretoPoints.flagPt.y}`}
                    />

                    {/* Local Point */}
                    <circle cx={paretoPoints.localPt.x} cy={paretoPoints.localPt.y} r="5" fill="#585B60" />
                    <text
                      x={paretoPoints.localPt.x}
                      y={Math.min(138, paretoPoints.localPt.y + 16)}
                      textAnchor="start"
                      className="fill-[#585B60] dark:fill-[#989690] text-[10px]"
                    >
                      Local ({paretoPoints.localPt.acc}%)
                    </text>

                    {/* NexusRoute Point */}
                    <circle cx={paretoPoints.routedPt.x} cy={paretoPoints.routedPt.y} r="6.5" fill="#E84D1C" />
                    <text
                      x={paretoPoints.routedPt.x}
                      y={Math.max(12, paretoPoints.routedPt.y - 10)}
                      textAnchor="middle"
                      className="fill-[#E84D1C] font-bold text-[10px]"
                    >
                      Routed {formatUsd(paretoPoints.routedPt.cost)} ({paretoPoints.routedPt.acc}%)
                    </text>

                    {/* Flagship Point */}
                    <circle cx={paretoPoints.flagPt.x} cy={paretoPoints.flagPt.y} r="5" className="fill-[#121417] dark:fill-[#F3EFEA]" />
                    <text
                      x={paretoPoints.flagPt.x}
                      y={Math.max(14, paretoPoints.flagPt.y + 16)}
                      textAnchor="end"
                      className="fill-[#121417] dark:fill-[#F3EFEA] text-[10px]"
                    >
                      Flagship ({paretoPoints.flagPt.acc}%)
                    </text>
                  </svg>
                ) : (
                  <div className="h-44 flex items-center justify-center text-[#585B60] dark:text-[#989690]">
                    Evaluating dataset...
                  </div>
                )}

                <div className="text-[10px] text-[#585B60] dark:text-[#989690] flex justify-between pt-1.5 border-t editorial-hairline">
                  <span>{formatUsd(suiteSummary?.localTotalCost ?? 0)} (Local compute)</span>
                  <span>Suite Total Spend ($)</span>
                  <span>{formatUsd(suiteSummary?.flagshipTotalCost ?? 0)}</span>
                </div>
              </div>

              {suiteSummary && (
                <p className="pt-2.5 border-t editorial-hairline text-xs text-[#585B60] dark:text-[#989690] leading-relaxed">
                  <strong className="text-[#121417] dark:text-[#F3EFEA]">Run Result:</strong>{' '}
                  Across {suiteSummary.totalItems} {benchmarkFilter === 'ALL' ? 'cross-domain' : benchmarkFilter} tasks, policy routing achieved{' '}
                  <strong className="text-[#E84D1C]">{suiteSummary.routedAccuracy}% accuracy</strong> while reducing spend by{' '}
                  <strong className="text-[#E84D1C]">{suiteSummary.costReductionPercent}%</strong>.
                </p>
              )}
            </div>

            {/* Test cases drilldown — Single unified stage flow */}
            <div className="lg:col-span-7 panel-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b editorial-hairline">
                <div className="typo-label flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#121417] dark:text-[#F3EFEA]" />
                  <span>Test Item Verification ({suiteSummary?.results.length || 0} Runs)</span>
                </div>
                <span className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono">
                  Select row to compare outputs
                </span>
              </div>

              <div className="divide-y editorial-hairline">
                {suiteSummary?.results.map((res: BenchmarkResult) => {
                  const isExpanded = expandedItem === res.itemId;
                  return (
                    <div
                      key={res.itemId}
                      className={`transition-colors ${
                        isExpanded
                          ? 'bg-[#121417]/[0.04] dark:bg-[#F3EFEA]/[0.05] rounded-xl'
                          : 'hover:bg-[#121417]/[0.02] dark:hover:bg-[#F3EFEA]/[0.025]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedItem(isExpanded ? null : res.itemId)}
                        className="w-full py-2.5 px-3 cursor-pointer flex items-center justify-between gap-2 font-mono text-left"
                      >
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold shrink-0 text-[11px]">
                            {res.benchmark}
                          </span>
                          <span className="text-[#121417] dark:text-[#F3EFEA] truncate font-sans text-xs font-medium">
                            {res.question}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 text-[11px]">
                          <span className="text-[#585B60] dark:text-[#989690] tabular-nums">{res.routed.latencyMs}ms</span>
                          <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
                            {formatUsd(res.routed.cost)}
                          </span>
                          <span
                            className={`font-bold tabular-nums ${
                              res.routed.accuracy === 1
                                ? 'text-[#E84D1C] dark:text-[#FF5C28]'
                                : 'text-[#585B60] dark:text-[#989690]'
                            }`}
                          >
                            {res.routed.accuracy === 1 ? 'Pass' : `${Math.round(res.routed.accuracy * 100)}%`}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-3 pb-3.5 pt-2.5 border-t editorial-hairline space-y-2.5 follow-through">
                          <div className="font-mono text-[11px] text-[#585B60] dark:text-[#989690] whitespace-pre-wrap leading-relaxed">
                            {res.question}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 border-t editorial-hairline divide-y md:divide-y-0 md:divide-x editorial-hairline pt-2.5 gap-y-2">
                            <div className="py-1 md:pr-3 space-y-1">
                              <div className="flex justify-between text-[11px] font-mono">
                                <span className="text-[#121417] dark:text-[#F3EFEA] font-bold">Flagship</span>
                                <span className="text-[#585B60] dark:text-[#989690]">{formatUsd(res.flagship.cost)}</span>
                              </div>
                              <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono whitespace-pre-wrap leading-snug">
                                {res.flagship.output}
                              </div>
                            </div>

                            <div className="py-1 md:px-3 space-y-1">
                              <div className="flex justify-between text-[11px] font-mono">
                                <span className="text-[#121417] dark:text-[#F3EFEA] font-bold">Local Compute</span>
                                <span className="text-[#585B60] dark:text-[#989690]">{formatUsd(res.local.cost)}</span>
                              </div>
                              <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono whitespace-pre-wrap leading-snug">
                                {res.local.output}
                              </div>
                            </div>

                            <div className="py-1 md:pl-3 space-y-1">
                              <div className="flex justify-between text-[11px] font-mono">
                                <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold">NexusRoute</span>
                                <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold">
                                  {formatUsd(res.routed.cost)}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#121417] dark:text-[#F3EFEA] font-mono whitespace-pre-wrap leading-snug">
                                {res.routed.output}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: A/B HEAD-TO-HEAD MODEL COMPARISON ARENA */}
      {activeSubView === 'arena' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Model Matchup & Prompt Input */}
            <div className="lg:col-span-5 surface-concrete rounded-2xl border editorial-hairline p-5 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="typo-h2">Head-to-Head Matchup</h3>
                  <p className="text-xs text-[#585B60] dark:text-[#989690] mt-0.5">
                    Compare models on automated checks, real latency, and cost per success.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono">
                  {[
                    { label: 'Local vs Lite', a: 'local-qwen-2.5-3b', b: 'gemini-3.1-flash-lite' },
                    { label: 'Lite vs Flagship', a: 'gemini-3.1-flash-lite', b: 'gemini-3.1-pro-preview' },
                    { label: 'Local vs Flagship', a: 'local-qwen-2.5-3b', b: 'gemini-3.1-pro-preview' },
                  ].map((pair) => (
                    <button
                      key={pair.label}
                      type="button"
                      onClick={() => {
                        setModelAId(pair.a);
                        setModelBId(pair.b);
                      }}
                      className={`px-2 py-1 rounded border text-[10px] cursor-pointer transition-colors ${
                        modelAId === pair.a && modelBId === pair.b
                          ? 'border-[#E84D1C] text-[#E84D1C] font-semibold'
                          : 'editorial-hairline text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                      }`}
                    >
                      {pair.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t editorial-hairline">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-semibold text-[#E84D1C] dark:text-[#FF5C28]">
                      01 &middot; Model A (Challenger)
                    </span>
                    <span className="text-[11px] text-[#585B60] dark:text-[#989690]">
                      {SUPPORTED_MODELS.find((m) => m.id === modelAId)?.tier.replace('_', ' ')}
                    </span>
                  </div>
                  <select
                    value={modelAId}
                    onChange={(e) => setModelAId(e.target.value)}
                    className="w-full panel-input rounded-lg p-2.5 text-xs font-mono focus:outline-none focus:border-[#E84D1C]"
                  >
                    {SUPPORTED_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} &middot; {m.tier === 'local' ? `$${m.inputCostPer1M}/1M local` : `$${m.inputCostPer1M}/1M`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                      02 &middot; Model B (Benchmark)
                    </span>
                    <span className="text-[11px] text-[#585B60] dark:text-[#989690]">
                      {SUPPORTED_MODELS.find((m) => m.id === modelBId)?.tier.replace('_', ' ')}
                    </span>
                  </div>
                  <select
                    value={modelBId}
                    onChange={(e) => setModelBId(e.target.value)}
                    className="w-full panel-input rounded-lg p-2.5 text-xs font-mono focus:outline-none focus:border-[#E84D1C]"
                  >
                    {SUPPORTED_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} &middot; {m.tier === 'local' ? `$${m.inputCostPer1M}/1M local` : `$${m.inputCostPer1M}/1M`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 pt-2 border-t editorial-hairline">
                  <label className="typo-label block">Evaluation Prompt</label>
                  <textarea
                    value={abPrompt}
                    onChange={(e) => setAbPrompt(e.target.value)}
                    rows={4}
                    className="w-full panel-input rounded-xl p-3 text-xs font-mono leading-relaxed focus:outline-none focus:border-[#E84D1C]"
                  />
                </div>
              </div>
            </div>

            {/* Right: Complexity-Scored Prompt Bank */}
            <div className="lg:col-span-7 panel-surface rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2 glisse-shell pb-2.5 border-b editorial-hairline">
                <div className="typo-label flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                  <span>Scored Prompt Bank</span>
                </div>

                <GlisseSegmented
                  size="sm"
                  value={complexityFilter}
                  onValueChange={(val) => setComplexityFilter(val as 'ALL' | 'low' | 'medium' | 'high')}
                  items={[
                    { value: 'ALL', label: 'All' },
                    { value: 'low', label: 'Low' },
                    { value: 'medium', label: 'Med' },
                    { value: 'high', label: 'High' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {COMPLEXITY_SCORED_PROMPT_BANK.filter(
                  (p) => complexityFilter === 'ALL' || p.tier === complexityFilter
                ).map((p, idx) => {
                  const globalIdx = COMPLEXITY_SCORED_PROMPT_BANK.findIndex(
                    (item) => item.title === p.title
                  );
                  const isSelected = selectedPresetIndex === globalIdx;

                  return (
                    <button
                      key={idx}
                      onClick={() => handleSelectPreset(globalIdx)}
                      className={`tactile-press text-left p-3.5 rounded-xl border cursor-pointer flex flex-col justify-between space-y-1.5 ${
                        isSelected
                          ? 'panel-surface border-[#E84D1C] dark:border-[#FF5C28] ring-1 ring-[#E84D1C]/25'
                          : 'panel-well hover:border-[#121417]/25 dark:hover:border-[#F3EFEA]/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-[#121417] dark:text-[#F3EFEA] font-display truncate">
                          {p.title}
                        </span>
                        <span
                          className={`text-[11px] font-mono font-bold shrink-0 tabular-nums ${
                            p.complexity <= 35 || p.complexity > 72
                              ? 'text-[#E84D1C] dark:text-[#FF5C28]'
                              : 'text-[#585B60] dark:text-[#989690]'
                          }`}
                        >
                          {p.complexity}/100
                        </span>
                      </div>

                      <div className="text-[11px] text-[#585B60] dark:text-[#989690] line-clamp-2 font-mono leading-snug">
                        {p.prompt}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {abResult && (
            <div className="space-y-4 follow-through">
              <div className="p-5 rounded-2xl obsidian-stage space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#FF5C28]" />
                    <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#989690] font-bold">
                      Automated Checks Verdict (Non-Fabricated)
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-mono">
                    <span className="text-[#989690]">
                      Delta: <strong className="text-[#F3EFEA]">{formatUsd(abResult.costDeltaUsd)}</strong>
                    </span>
                    <span className="text-[#FF5C28] font-bold">
                      {abResult.costSavingsPercent}% Differential
                    </span>
                  </div>
                </div>

                <h4 className="text-sm font-bold text-[#F3EFEA] font-display">
                  {abResult.verdict.headline}
                </h4>
                <p className="text-xs text-[#D6D2CC] leading-relaxed">{abResult.verdict.analysis}</p>
                <div className="flex items-center justify-between pt-2.5 border-t border-white/10 text-[11px] font-mono flex-wrap gap-2">
                  <span className="text-[#F3EFEA] font-semibold">
                    {abResult.verdict.routingRecommendation}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#989690] mr-1">
                      Human Evaluation{voteSavedNotice ? ' (Saved)' : ''}:
                    </span>
                    {(['modelA', 'tie', 'modelB'] as const).map((vote) => (
                      <button
                        key={vote}
                        type="button"
                        onClick={() => handleSubmitHumanVote(vote)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                          userVote === vote
                            ? 'bg-[#E84D1C] text-white border-transparent font-bold'
                            : 'border-white/15 text-[#F3EFEA] hover:border-[#FF5C28]'
                        }`}
                      >
                        {vote === 'modelA' ? 'Model A' : vote === 'tie' ? 'Tie' : 'Model B'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 border-y editorial-hairline divide-y lg:divide-y-0 lg:divide-x editorial-hairline">
                {[
                  { res: abResult.modelA, label: 'Model A', cp: copiedA, setCp: setCopiedA, pad: 'lg:pr-5' },
                  { res: abResult.modelB, label: 'Model B', cp: copiedB, setCp: setCopiedB, pad: 'lg:pl-5' },
                ].map(({ res, label, cp, setCp, pad }) => (
                  <div key={label} className={`py-4 ${pad} space-y-3 flex flex-col justify-between`}>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between pb-2 border-b editorial-hairline">
                        <div>
                          <h4 className="text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                            {label} &middot; {res.modelName}
                          </h4>
                          <span className={`text-[11px] font-mono font-semibold ${getTierTextColor(res.tier)}`}>
                            {res.tier === 'local' ? 'Local Compute (Zero Egress)' : res.tier.replace('_', ' ')} ·{' '}
                            {res.automatedChecks?.passed ? 'Checks Passed' : 'Checks Failed'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(res.output);
                            setCp(true);
                            setTimeout(() => setCp(false), 1800);
                          }}
                          className="text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer flex items-center gap-1"
                        >
                          {cp ? <Check className="w-3 h-3 text-[#E84D1C]" /> : <Copy className="w-3 h-3" />}
                          <span>{cp ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      {res.automatedChecks && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
                          <span>Format: {res.automatedChecks.formatCompliance}%</span>
                          {typeof res.automatedChecks.jsonValid === 'boolean' && (
                            <span>JSON: {res.automatedChecks.jsonValid ? 'Valid' : 'Invalid'}</span>
                          )}
                          {typeof res.automatedChecks.groundTruthScore === 'number' && (
                            <span>GT Match: {res.automatedChecks.groundTruthScore}%</span>
                          )}
                          <span>
                            Cost/Success: {res.costPerSuccessfulResponse !== null && res.costPerSuccessfulResponse !== undefined ? formatUsd(res.costPerSuccessfulResponse) : 'N/A'}
                          </span>
                        </div>
                      )}

                      <div className="font-mono text-xs text-[#121417] dark:text-[#F3EFEA] leading-relaxed whitespace-pre-wrap">
                        {res.output}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t editorial-hairline grid grid-cols-3 divide-x editorial-hairline text-center text-xs font-mono">
                      <div>
                        <div className="typo-label">Latency</div>
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA]">{res.latencyMs}ms</div>
                      </div>
                      <div>
                        <div className="typo-label">Tokens</div>
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                          {res.tokens.total} ({res.usageSource === 'provider_reported' ? 'real' : 'est'})
                        </div>
                      </div>
                      <div>
                        <div className="typo-label">Cost</div>
                        <div className="font-bold text-[#E84D1C] dark:text-[#FF5C28]">{formatUsd(res.cost)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
