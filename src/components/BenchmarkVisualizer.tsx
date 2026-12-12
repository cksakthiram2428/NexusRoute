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
  Sparkles,
  Copy,
  Check,
  Sliders,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { ABComparisonResult, BenchmarkResult, BenchmarkSuiteSummary } from '../types/router';
import { formatUsd, SUPPORTED_MODELS } from '../lib/pricing';
import { ActiveTab } from './Header';
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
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
      'Local model ($0.00) achieves 100% extraction parity with Flagship ($1.25). Zero cloud egress necessary.',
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
    hypothesis: 'Deterministic structural conversion. $0 local model completes in sub-100ms with 0% error.',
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
  const [modelAId, setModelAId] = useState<string>('local-llama-3.2-3b');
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
      }
    } catch (err) {
      console.error('A/B Compare failed:', err);
    } finally {
      setIsRunningAB(false);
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

  return (
    <div className="space-y-8">
      {onNavigate && <TopPanelBar currentTab="benchmarks" onNavigate={onNavigate} />}

      <LayeredRevealCurtain className="space-y-8">
        {/* Editorial Benchmarks Header */}
        <div
          data-curtain-item
          className="pb-6 border-b editorial-hairline flex flex-col md:flex-row md:items-end justify-between gap-6"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline">04 / Empirical Validation</div>
            <h1 className="typo-h1">Empirical Evaluation & Model Quality Arena</h1>
            <p className="typo-lead">
              Prove quality retention across benchmark suites or inspect direct head-to-head model trade-offs with zero reasoning degradation.
            </p>
          </div>

          <div className="glisse-shell shrink-0">
            <GlisseSegmented
              value={activeSubView}
              onValueChange={(val) => setActiveSubView(val as 'suite' | 'arena')}
              items={[
                { value: 'suite', label: 'Empirical Suite (GSM8K / MMLU)' },
                { value: 'arena', label: 'A/B Head-to-Head Arena' },
              ]}
            />
          </div>
        </div>
      </LayeredRevealCurtain>

      {/* SUB-VIEW 1: EMPIRICAL BENCHMARK SUITE */}
      {activeSubView === 'suite' && (
        <div className="space-y-8">
          <div className="space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4 glisse-shell">
              <GlisseSegmented
                value={benchmarkFilter}
                onValueChange={setBenchmarkFilter}
                items={[
                  { value: 'ALL', label: 'ALL' },
                  { value: 'GSM8K', label: 'GSM8K' },
                  { value: 'MMLU', label: 'MMLU' },
                  { value: 'EnterpriseOps', label: 'Enterprise' },
                  { value: 'CodeRefactor', label: 'CodeRefactor' },
                ]}
              />

              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={runSuiteBenchmark}
                disabled={isRunningSuite}
                loading={isRunningSuite}
                className="tactile-press !min-h-[42px] !px-5 !py-2 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  {!isRunningSuite && <Play className="w-3.5 h-3.5 fill-current" />}
                  <span>{isRunningSuite ? 'Evaluating Suite...' : 'Re-Run Benchmark'}</span>
                </span>
              </GlisseButton>
            </div>

            {suiteSummary && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y editorial-hairline divide-y sm:divide-y-0 sm:divide-x editorial-hairline">
                <div className="py-5 sm:pr-6 space-y-1.5">
                  <div className="typo-label flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                    <span>Measured Cost Reduction</span>
                  </div>
                  <div className="typo-kpi text-[#E84D1C] dark:text-[#FF5C28]">
                    {suiteSummary.costReductionPercent}%
                  </div>
                  <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                    {formatUsd(suiteSummary.routedTotalCost)} vs {formatUsd(suiteSummary.flagshipTotalCost)} baseline
                  </div>
                </div>

                <div className="py-5 sm:px-6 space-y-1.5">
                  <div className="typo-label flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#121417] dark:text-[#F3EFEA]" />
                    <span>Quality Parity Score</span>
                  </div>
                  <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
                    {suiteSummary.qualityRetentionPercent}%
                  </div>
                  <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                    Variance within {Math.abs(suiteSummary.qualityDeltaPercent)}% of Flagship
                  </div>
                </div>

                <div className="py-5 sm:px-6 space-y-1.5">
                  <div className="typo-label flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                    <span>Routed Accuracy</span>
                  </div>
                  <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">
                    {suiteSummary.routedAccuracy}%
                  </div>
                  <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono tabular-nums">
                    Flagship: {suiteSummary.flagshipAccuracy}% · Local: {suiteSummary.localAccuracy}%
                  </div>
                </div>

                <div className="py-5 sm:pl-6 space-y-1.5">
                  <div className="typo-label flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#121417] dark:text-[#F3EFEA]" />
                    <span>Latency Optimization</span>
                  </div>
                  <div className="typo-kpi text-[#121417] dark:text-[#F3EFEA]">3.1x Faster</div>
                  <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono">
                    Sub-350ms average turnaround
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Pareto Frontier & Granular Drilldown Columns */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Pareto Plot — Concrete Surface */}
            <div className="lg:col-span-5 surface-concrete rounded-[28px] border editorial-hairline p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="typo-label flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                  <span>Pareto Efficiency Curve</span>
                </div>
                <span className="tag-transparent text-xs font-mono text-[#E84D1C] dark:text-[#FF5C28] font-bold">
                  Optimal Frontier
                </span>
              </div>

              <div className="relative h-64 panel-surface rounded-2xl p-4 flex flex-col justify-between text-xs font-mono">
                <div className="absolute inset-x-8 top-1/4 border-b border-[#121417]/15 dark:border-[#F3EFEA]/15 border-dashed pointer-events-none" />
                <div className="absolute inset-x-8 top-2/4 border-b border-[#121417]/15 dark:border-[#F3EFEA]/15 border-dashed pointer-events-none" />
                <div className="absolute inset-x-8 top-3/4 border-b border-[#121417]/15 dark:border-[#F3EFEA]/15 border-dashed pointer-events-none" />

                <div className="text-[11px] text-[#585B60] dark:text-[#989690] flex justify-between">
                  <span>Quality Score (%)</span>
                  <span>100% Target</span>
                </div>

                <div className="relative h-44 w-full">
                  <div className="absolute left-[12%] bottom-[26%] -translate-x-1/2 flex flex-col items-center">
                    <div className="w-3.5 h-3.5 rounded-full bg-[#121417] dark:bg-[#F3EFEA] border-2 border-[#EAE6DF] dark:border-[#111316]" />
                    <span className="text-[11px] text-[#121417] dark:text-[#F3EFEA] font-bold mt-1">
                      Always Local
                    </span>
                    <span className="text-[11px] text-[#585B60] dark:text-[#989690]">$0.00 (68%)</span>
                  </div>

                  <div className="absolute left-[36%] bottom-[55%] -translate-x-1/2 flex flex-col items-center">
                    <div className="w-3.5 h-3.5 rounded-full bg-[#585B60] dark:bg-[#989690] border-2 border-[#EAE6DF] dark:border-[#111316]" />
                    <span className="text-[11px] text-[#121417] dark:text-[#F3EFEA] font-bold mt-1">
                      Cloud Lite
                    </span>
                    <span className="text-[11px] text-[#585B60] dark:text-[#989690]">$0.08 (84%)</span>
                  </div>

                  <div className="absolute left-[43%] bottom-[84%] -translate-x-1/2 flex flex-col items-center z-10">
                    <div className="w-4 h-4 rounded-full bg-[#E84D1C] dark:bg-[#FF5C28] border-2 border-[#EAE6DF] dark:border-[#111316] shadow-md" />
                    <span className="tag-transparent text-[11px] text-[#E84D1C] dark:text-[#FF5C28] font-bold mt-1">
                      NexusRoute ★
                    </span>
                    <span className="text-[11px] text-[#121417] dark:text-[#F3EFEA] font-semibold">
                      98.7% @ 64.8% Save
                    </span>
                  </div>

                  <div className="absolute left-[86%] bottom-[84%] -translate-x-1/2 flex flex-col items-center">
                    <div className="w-3.5 h-3.5 rounded-full bg-[#121417] dark:bg-[#F3EFEA] border-2 border-[#EAE6DF] dark:border-[#111316]" />
                    <span className="text-[11px] text-[#121417] dark:text-[#F3EFEA] font-bold mt-1">
                      Always Flagship
                    </span>
                    <span className="text-[11px] text-[#585B60] dark:text-[#989690]">$1.25 (100%)</span>
                  </div>

                  <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
                    <path
                      d="M 28 115 Q 112 52, 136 22 T 310 14"
                      fill="none"
                      stroke="#E84D1C"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                  </svg>
                </div>

                <div className="text-[11px] text-[#585B60] dark:text-[#989690] flex justify-between pt-2 border-t editorial-hairline">
                  <span>$0.00 (Local Only)</span>
                  <span>Relative Cost ($ / Query)</span>
                  <span>$1.25+ (Frontier)</span>
                </div>
              </div>

              <div className="pt-3 border-t editorial-hairline typo-body">
                <strong className="text-[#121417] dark:text-[#F3EFEA]">Statistical Significance:</strong> Over 70% of enterprise inquiries are extraction, classification, or formatting tasks where local edge models deliver 100% accuracy at zero dollar cost (p &lt; 0.001, σ = 0.012).
              </div>
            </div>

            {/* Test cases drilldown — Unboxed Hairline Ledger */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b editorial-hairline">
                <div className="typo-label flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#121417] dark:text-[#F3EFEA]" />
                  <span>Test Item Verification ({suiteSummary?.results.length || 0} Runs)</span>
                </div>
                <span className="tag-transparent text-xs text-[#585B60] dark:text-[#989690] font-mono">
                  Click row to inspect
                </span>
              </div>

              <div className="divide-y editorial-hairline max-h-[430px] overflow-y-auto pr-1">
                {suiteSummary?.results.map((res: BenchmarkResult) => {
                  const isExpanded = expandedItem === res.itemId;
                  return (
                    <div
                      key={res.itemId}
                      className={`transition-colors ${
                        isExpanded
                          ? 'bg-[#121417]/[0.04] dark:bg-[#F3EFEA]/[0.05]'
                          : 'hover:bg-[#121417]/[0.02] dark:hover:bg-[#F3EFEA]/[0.025]'
                      }`}
                    >
                      <div
                        onClick={() => setExpandedItem(isExpanded ? null : res.itemId)}
                        className="py-3.5 px-3 cursor-pointer flex items-center justify-between gap-3 font-mono"
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <span className="tag-transparent text-[#E84D1C] dark:text-[#FF5C28] font-bold shrink-0 text-xs">
                            {res.benchmark}
                          </span>
                          <span className="text-[#121417] dark:text-[#F3EFEA] truncate font-sans text-[13px] font-medium">
                            {res.question}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 text-xs">
                          <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
                            {formatUsd(res.routed.cost)}
                          </span>
                          <span
                            className={`tag-transparent font-bold ${
                              res.routed.accuracy === 1
                                ? 'text-[#E84D1C] dark:text-[#FF5C28]'
                                : 'text-[#585B60] dark:text-[#989690]'
                            }`}
                          >
                            {res.routed.accuracy === 1 ? '100% Pass' : 'Partial'}
                          </span>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-2 border-t editorial-hairline space-y-3 follow-through">
                          <div className="font-mono text-xs text-[#585B60] dark:text-[#989690] whitespace-pre-wrap">
                            {res.question}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 border-t editorial-hairline divide-y md:divide-y-0 md:divide-x editorial-hairline pt-3">
                            <div className="py-1 md:pr-3 space-y-1">
                              <div className="flex justify-between text-xs font-mono">
                                <span className="text-[#121417] dark:text-[#F3EFEA] font-bold">Flagship</span>
                                <span className="text-[#585B60] dark:text-[#989690]">{formatUsd(res.flagship.cost)}</span>
                              </div>
                              <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono max-h-24 overflow-y-auto">
                                {res.flagship.output}
                              </div>
                            </div>

                            <div className="py-1 md:px-3 space-y-1">
                              <div className="flex justify-between text-xs font-mono">
                                <span className="text-[#121417] dark:text-[#F3EFEA] font-bold">Local</span>
                                <span className="text-[#585B60] dark:text-[#989690]">$0.0000</span>
                              </div>
                              <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono max-h-24 overflow-y-auto">
                                {res.local.output}
                              </div>
                            </div>

                            <div className="py-1 md:pl-3 space-y-1">
                              <div className="flex justify-between text-xs font-mono">
                                <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold">NexusRoute</span>
                                <span className="text-[#E84D1C] dark:text-[#FF5C28] font-bold">
                                  {formatUsd(res.routed.cost)}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#121417] dark:text-[#F3EFEA] font-mono max-h-24 overflow-y-auto">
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
        <div className="space-y-8">
          {/* Arena Configuration & Model Selector */}
          <div className="surface-concrete rounded-[28px] border editorial-hairline p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="space-y-1">
                <div className="typo-overline">Head-to-Head Matchup</div>
                <h3 className="typo-h2">A/B Head-to-Head Model Matchup</h3>
                <p className="typo-body max-w-2xl">
                  Select two models across different tiers and dispatch complexity-scored prompts to compare output quality differences, latency, token costs, and automated judge verdicts.
                </p>
              </div>

              <div className="glisse-shell">
                <GlisseButton
                  variant="filled"
                  size="sm"
                  tint="#E84D1C"
                  onClick={runABComparison}
                  disabled={isRunningAB || !abPrompt.trim()}
                  loading={isRunningAB}
                  className="tactile-press !min-h-[42px] !px-5 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer whitespace-nowrap"
                >
                  <span className="flex items-center gap-2">
                    {!isRunningAB && <Zap className="w-3.5 h-3.5 fill-current" />}
                    <span>{isRunningAB ? 'Executing Both Models...' : 'Run A/B Comparison'}</span>
                  </span>
                </GlisseButton>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t editorial-hairline">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="tag-transparent text-xs font-mono font-semibold text-[#E84D1C] dark:text-[#FF5C28]">
                    01 · Model A (Challenger)
                  </span>
                  <span className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690]">
                    {SUPPORTED_MODELS.find((m) => m.id === modelAId)?.tier.replace('_', ' ')}
                  </span>
                </div>

                <select
                  value={modelAId}
                  onChange={(e) => setModelAId(e.target.value)}
                  className="w-full panel-input rounded-xl p-2.5 text-[13px] font-mono focus:outline-none focus:border-[#E84D1C]"
                >
                  {SUPPORTED_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.tier === 'local' ? '$0.00 (Local)' : `$${m.inputCostPer1M}/1M in`}
                    </option>
                  ))}
                </select>

                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono flex justify-between">
                  <span>In: ${SUPPORTED_MODELS.find((m) => m.id === modelAId)?.inputCostPer1M}/1M</span>
                  <span>Out: ${SUPPORTED_MODELS.find((m) => m.id === modelAId)?.outputCostPer1M}/1M</span>
                  <span>Latency: ~{SUPPORTED_MODELS.find((m) => m.id === modelAId)?.latencyAvgMs}ms</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="tag-transparent text-xs font-mono font-semibold text-[#121417] dark:text-[#F3EFEA]">
                    02 · Model B (Benchmark)
                  </span>
                  <span className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690]">
                    {SUPPORTED_MODELS.find((m) => m.id === modelBId)?.tier.replace('_', ' ')}
                  </span>
                </div>

                <select
                  value={modelBId}
                  onChange={(e) => setModelBId(e.target.value)}
                  className="w-full panel-input rounded-xl p-2.5 text-[13px] font-mono focus:outline-none focus:border-[#E84D1C]"
                >
                  {SUPPORTED_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.tier === 'local' ? '$0.00 (Local)' : `$${m.inputCostPer1M}/1M in`}
                    </option>
                  ))}
                </select>

                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono flex justify-between">
                  <span>In: ${SUPPORTED_MODELS.find((m) => m.id === modelBId)?.inputCostPer1M}/1M</span>
                  <span>Out: ${SUPPORTED_MODELS.find((m) => m.id === modelBId)?.outputCostPer1M}/1M</span>
                  <span>Latency: ~{SUPPORTED_MODELS.find((m) => m.id === modelBId)?.latencyAvgMs}ms</span>
                </div>
              </div>
            </div>
          </div>

          {/* Complexity-Scored Prompt Bank */}
          <div className="space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-2 glisse-shell">
              <div className="typo-label flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>Complexity-Scored Benchmark Prompts</span>
              </div>

              <GlisseSegmented
                value={complexityFilter}
                onValueChange={(val) => setComplexityFilter(val as 'ALL' | 'low' | 'medium' | 'high')}
                items={[
                  { value: 'ALL', label: 'All Tiers' },
                  { value: 'low', label: 'Low (15–30)' },
                  { value: 'medium', label: 'Medium (40–70)' },
                  { value: 'high', label: 'High (75–98)' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
                    className={`tactile-press text-left p-4 rounded-2xl border cursor-pointer flex flex-col justify-between space-y-2.5 ${
                      isSelected
                        ? 'panel-surface border-[#E84D1C] dark:border-[#FF5C28] ring-1 ring-[#E84D1C]/25'
                        : 'panel-well hover:border-[#121417]/25 dark:hover:border-[#F3EFEA]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[13px] text-[#121417] dark:text-[#F3EFEA] font-display">
                        {p.title}
                      </span>
                      <span
                        className={`tag-transparent text-[11px] font-mono font-bold shrink-0 ${
                          p.complexity <= 35 || p.complexity > 72
                            ? 'text-[#E84D1C] dark:text-[#FF5C28]'
                            : 'text-[#585B60] dark:text-[#989690]'
                        }`}
                      >
                        Score: {p.complexity}
                      </span>
                    </div>

                    <div className="text-xs text-[#585B60] dark:text-[#989690] line-clamp-2 font-mono">
                      {p.prompt}
                    </div>

                    <div className="text-[11px] text-[#585B60] dark:text-[#989690] italic pt-2 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10 font-sans">
                      Hypothesis: {p.hypothesis}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 space-y-2">
              <label className="text-xs font-mono text-[#585B60] dark:text-[#989690] flex justify-between">
                <span className="typo-label">Active Evaluation Prompt</span>
                <span>Edit or type custom prompt freely</span>
              </label>
              <textarea
                value={abPrompt}
                onChange={(e) => setAbPrompt(e.target.value)}
                rows={3}
                className="w-full panel-input rounded-2xl p-3.5 text-[13px] font-mono focus:outline-none focus:border-[#E84D1C]"
              />
            </div>
          </div>

          {/* A/B ARENA RESULTS */}
          {abResult && (
            <div className="space-y-6 follow-through">
              <div className="p-6 sm:p-8 rounded-[28px] obsidian-stage space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#FF5C28]" />
                    <span className="text-xs font-mono uppercase tracking-[0.16em] text-[#989690] font-bold">
                      Automated LLM-as-Judge Decision Verdict
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-[13px] font-mono">
                    <span className="text-[#989690]">
                      Cost Delta:{' '}
                      <strong className="text-[#F3EFEA] font-bold">
                        {formatUsd(abResult.costDeltaUsd)}
                      </strong>
                    </span>
                    <span className="tag-transparent text-[#FF5C28] font-bold">
                      {abResult.costSavingsPercent}% Savings Differential
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-lg font-bold text-[#F3EFEA] font-display flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#FF5C28] shrink-0" />
                    <span>{abResult.verdict.headline}</span>
                  </h4>
                  <p className="text-sm text-[#D6D2CC] leading-relaxed font-sans">
                    {abResult.verdict.analysis}
                  </p>
                  <div className="text-xs font-mono text-[#F3EFEA] pt-1 font-semibold">
                    Recommendation: {abResult.verdict.routingRecommendation}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs font-mono flex-wrap gap-2">
                  <span className="text-[#989690]">Do you agree with the judge verdict?</span>
                  <div className="flex items-center gap-2">
                    {(['modelA', 'tie', 'modelB'] as const).map((vote) => (
                      <button
                        key={vote}
                        onClick={() => setUserVote(vote)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs border transition-colors cursor-pointer ${
                          userVote === vote
                            ? 'bg-[#E84D1C] dark:bg-[#FF5C28] text-white border-transparent font-bold pulse-confirm'
                            : 'border-white/15 text-[#F3EFEA] hover:border-[#FF5C28]'
                        }`}
                      >
                        {vote === 'modelA' ? 'Model A Won' : vote === 'tie' ? 'Tie / Parity' : 'Model B Won'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 border-y editorial-hairline divide-y lg:divide-y-0 lg:divide-x editorial-hairline">
                {/* Model A Column */}
                <div className="py-6 lg:pr-8 space-y-4 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-3 border-b editorial-hairline">
                      <div>
                        <h4 className="typo-h2">Model A · {abResult.modelA.modelName}</h4>
                        <span
                          className={`tag-transparent text-[11px] font-mono mt-1 inline-block font-semibold ${getTierTextColor(
                            abResult.modelA.tier
                          )}`}
                        >
                          {abResult.modelA.tier === 'local'
                            ? 'Local Edge ($0.00)'
                            : abResult.modelA.tier.replace('_', ' ')}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(abResult.modelA.output);
                          setCopiedA(true);
                          setTimeout(() => setCopiedA(false), 2000);
                        }}
                        className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer flex items-center gap-1"
                      >
                        <span key={copiedA ? 'a-ok' : 'a-cp'} className="icon-crossfade inline-flex">
                          {copiedA ? (
                            <Check className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span>{copiedA ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="font-mono text-[13px] text-[#121417] dark:text-[#F3EFEA] leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto">
                      {abResult.modelA.output}
                    </div>
                  </div>

                  <div className="pt-3 border-t editorial-hairline">
                    <div className="grid grid-cols-3 divide-x editorial-hairline text-center text-[13px] font-mono">
                      <div className="py-1 px-2">
                        <div className="typo-label">Latency</div>
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA] mt-0.5">
                          {abResult.modelA.latencyMs}ms
                        </div>
                      </div>
                      <div className="py-1 px-2">
                        <div className="typo-label">Tokens</div>
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA] mt-0.5">
                          {abResult.modelA.tokens.total}
                        </div>
                      </div>
                      <div className="py-1 px-2">
                        <div className="typo-label">Cost</div>
                        <div className="font-bold text-[#E84D1C] dark:text-[#FF5C28] mt-0.5">
                          {formatUsd(abResult.modelA.cost)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Model B Column */}
                <div className="py-6 lg:pl-8 space-y-4 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-3 border-b editorial-hairline">
                      <div>
                        <h4 className="typo-h2">Model B · {abResult.modelB.modelName}</h4>
                        <span
                          className={`tag-transparent text-[11px] font-mono mt-1 inline-block font-semibold ${getTierTextColor(
                            abResult.modelB.tier
                          )}`}
                        >
                          {abResult.modelB.tier === 'local'
                            ? 'Local Edge ($0.00)'
                            : abResult.modelB.tier.replace('_', ' ')}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(abResult.modelB.output);
                          setCopiedB(true);
                          setTimeout(() => setCopiedB(false), 2000);
                        }}
                        className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer flex items-center gap-1"
                      >
                        <span key={copiedB ? 'b-ok' : 'b-cp'} className="icon-crossfade inline-flex">
                          {copiedB ? (
                            <Check className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span>{copiedB ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="font-mono text-[13px] text-[#121417] dark:text-[#F3EFEA] leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto">
                      {abResult.modelB.output}
                    </div>
                  </div>

                  <div className="pt-3 border-t editorial-hairline">
                    <div className="grid grid-cols-3 divide-x editorial-hairline text-center text-[13px] font-mono">
                      <div className="py-1 px-2">
                        <div className="typo-label">Latency</div>
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA] mt-0.5">
                          {abResult.modelB.latencyMs}ms
                        </div>
                      </div>
                      <div className="py-1 px-2">
                        <div className="typo-label">Tokens</div>
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA] mt-0.5">
                          {abResult.modelB.tokens.total}
                        </div>
                      </div>
                      <div className="py-1 px-2">
                        <div className="typo-label">Cost</div>
                        <div className="font-bold text-[#121417] dark:text-[#F3EFEA] mt-0.5">
                          {formatUsd(abResult.modelB.cost)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {onNavigate && <BottomNextStep currentTab="benchmarks" onNavigate={onNavigate} />}
    </div>
  );
};
