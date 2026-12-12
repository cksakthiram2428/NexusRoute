import React, { useState, useEffect } from 'react';
import {
  Cpu,
  GitMerge,
  Zap,
  GitBranch,
  Lock,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ModelSpec, RoutingPolicyConfig, SubTask } from '../types/router';
import { decomposePrompt } from '../lib/classifier';
import { formatUsd } from '../lib/pricing';
import { ActiveTab } from './Header';
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { UserSession } from './LoginPage';
import { authFetch } from '../lib/firebase';

interface MultiPartDecomposerProps {
  models: ModelSpec[];
  policy: RoutingPolicyConfig;
  currentUser?: UserSession | null;
  onSignIn?: () => Promise<void>;
  onNavigate?: (tab: ActiveTab) => void;
}

const MULTI_PART_PRESETS = [
  {
    name: 'Enterprise Workflow (Data Extraction + SQL Schema + Strategic Forecast)',
    prompt: `1. Extract all client accounts, contact emails, and contract values from this text: "Acme Holdings (contact: dev@acme.org, value: $140,000), Beta Corp (contact: ops@betacorp.io, value: $85,500), and Gamma Ltd (contact: legal@gamma.com, value: $210,000)."
2. Generate an optimized PostgreSQL schema with JSONB columns, foreign keys, and indexes for storing high-frequency contract revisions.
3. Provide an executive macro-economic risk analysis on how multi-currency contract volatility affects EBITDA over a 3-year inflation cycle.`,
  },
  {
    name: 'Cybersecurity Incident (Log Extraction + Bash Script + Legal Risk Memo)',
    prompt: `1. Extract all foreign IP addresses and failed port 22 access attempts from this firewall log: "2026-10-02 04:12:01 IP 198.51.100.43:22 FAIL auth, 2026-10-02 04:12:05 IP 203.0.113.19:22 FAIL auth, 2026-10-02 04:13:00 IP 198.51.100.43:22 FAIL auth."
2. Write a production-grade Bash iptables rate-limiting script that automatically drops IPs exceeding 5 failed SSH connections in 60 seconds.
3. Formulate a formal ISO 27001 / GDPR data breach notification assessment evaluating mandatory reporting timelines.`,
  },
];

export const MultiPartDecomposer: React.FC<MultiPartDecomposerProps> = ({
  policy,
  currentUser,
  onSignIn,
  onNavigate,
}) => {
  const [prompt, setPrompt] = useState(MULTI_PART_PRESETS[0].prompt);
  const [subTasks, setSubTasks] = useState<SubTask[]>(() =>
    decomposePrompt(MULTI_PART_PRESETS[0].prompt, policy)
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [executionResult, setExecutionResult] = useState<any | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [runPulse, setRunPulse] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setNeedsAuth(false);
      setExecError(null);
    }
  }, [currentUser]);

  const handleDecompose = (customPrompt?: string) => {
    const text = customPrompt || prompt;
    const tasks = decomposePrompt(text, policy);
    setSubTasks(tasks);
    setExecutionResult(null);
  };

  const handleRunPipeline = async () => {
    if (!currentUser) {
      setNeedsAuth(true);
      return;
    }

    setIsProcessing(true);
    setExecError(null);
    setNeedsAuth(false);
    try {
      const res = await authFetch('/api/route/execute', {
        method: 'POST',
        body: JSON.stringify({ prompt, policyOverride: policy }),
      });
      if (res.status === 401) {
        setNeedsAuth(true);
        return;
      }
      const trace = await res.json();
      if (!res.ok) {
        setExecError(trace.error || 'Failed to dispatch split pipeline.');
        return;
      }
      setExecutionResult(trace);
      setRunPulse(true);
      setTimeout(() => setRunPulse(false), 600);
    } catch (err: any) {
      setExecError(err?.message || 'Multi-part execution failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const totalDecomposedCost = subTasks.reduce((acc, t) => acc + t.estimatedCost, 0);
  const totalFlagshipCost = subTasks.reduce((acc, t) => acc + t.flagshipCost, 0);
  const overallSavingsPercent =
    totalFlagshipCost > 0
      ? Math.round(((totalFlagshipCost - totalDecomposedCost) / totalFlagshipCost) * 100)
      : 0;

  return (
    <div className="space-y-8">
      {onNavigate && <TopPanelBar currentTab="decomposer" onNavigate={onNavigate} />}

      <LayeredRevealCurtain className="space-y-8">
        {/* Editorial Header */}
        <div
          data-curtain-item
          className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b editorial-hairline"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline">
              03 / Parallel Query Splitter · {subTasks.length} Dispatched Nodes
            </div>
            <h1 className="typo-h1">Multi-Part Request Decomposition & Synthesis</h1>
            <p className="typo-lead">
              Partitions compound queries into discrete sub-tasks, routes each lane to the lightest capable tier, and synthesizes one unified answer.
            </p>
          </div>

          <div className="flex items-center gap-3 glisse-shell shrink-0">
            <GlisseButton
              variant="filled"
              size="md"
              tint="#E84D1C"
              loading={isProcessing}
              onClick={handleRunPipeline}
              className={`tactile-press group !min-h-[44px] !px-6 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer ${
                runPulse ? 'pulse-confirm' : ''
              }`}
            >
              <span className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 fill-current transition-transform duration-150 group-hover:scale-110" />
                <span>{isProcessing ? 'Dispatching Sub-Tasks...' : 'Execute Split & Merge Pipeline'}</span>
              </span>
            </GlisseButton>
          </div>
        </div>

        {needsAuth && (
          <div className="p-4 rounded-2xl surface-concrete border border-[#E84D1C]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[13px]">
              <Lock className="w-4 h-4 text-[#E84D1C] shrink-0" />
              <span className="text-[#121417] dark:text-[#F3EFEA]">
                Sign in with Google to execute parallel model nodes and synthesize responses.
              </span>
            </div>
            {onSignIn && (
              <button
                type="button"
                onClick={() => onSignIn()}
                className="px-4 py-2 rounded-xl bg-[#E84D1C] text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                Sign in with Google
              </button>
            )}
          </div>
        )}

        {execError && (
          <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[13px] text-[#E84D1C]">
            {execError}
          </div>
        )}

        {/* Architectural DAG Parallel Split Stage */}
        <div
          data-curtain-item
          className="surface-concrete rounded-[28px] border editorial-hairline p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center justify-between text-xs font-mono text-[#585B60] dark:text-[#989690] flex-wrap gap-2 pb-3 border-b editorial-hairline">
            <span className="flex items-center gap-2 font-semibold text-[#121417] dark:text-[#F3EFEA]">
              <GitBranch className="w-4 h-4 text-[#E84D1C] shrink-0" />
              <span>Directed Acyclic Graph (DAG) Split Topology</span>
            </span>
            <span className="tag-transparent text-[#E84D1C] font-bold shrink-0">
              Composite Net Reduction: ~{overallSavingsPercent}%
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-2">
            <div className="px-5 py-3.5 rounded-2xl obsidian-stage text-center font-mono shrink-0 w-full sm:w-auto">
              <div className="text-[11px] uppercase tracking-wider text-[#989690]">Incoming</div>
              <div className="font-bold text-sm text-white">Prompt</div>
            </div>

            <div className="flex-1 px-1 sm:px-4 w-full space-y-3">
              <div className="flex items-center justify-between text-xs font-mono border-b border-dashed editorial-hairline pb-2 gap-2">
                <span className="text-[#585B60] dark:text-[#989690] truncate">
                  Part 1 (Deterministic Parse)
                </span>
                <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold shrink-0">
                  → Edge Llama 3.2 ($0.00)
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-mono border-b border-dashed editorial-hairline pb-2 gap-2">
                <span className="text-[#585B60] dark:text-[#989690] truncate">
                  Part 2 (Code / Schema)
                </span>
                <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold shrink-0">
                  → Flash-Lite ($0.075)
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-mono gap-2">
                <span className="text-[#585B60] dark:text-[#989690] truncate">
                  Part 3 (Deductive Reason)
                </span>
                <span className="text-[#E84D1C] font-bold shrink-0">→ Pro Flagship ($1.25)</span>
              </div>
            </div>

            <div className="px-5 py-3.5 rounded-2xl bg-[#E84D1C] text-white text-center font-mono shrink-0 w-full sm:w-auto">
              <div className="text-[11px] uppercase tracking-wider opacity-90">Synthesized</div>
              <div className="font-bold text-sm">Output</div>
            </div>
          </div>

          <div className="pt-3 border-t editorial-hairline flex items-center gap-5 flex-wrap text-xs">
            <span className="typo-label">Scenarios:</span>
            {MULTI_PART_PRESETS.map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setPrompt(preset.prompt);
                  handleDecompose(preset.prompt);
                }}
                className={`tag-transparent underline underline-offset-4 transition-colors font-mono text-[13px] cursor-pointer ${
                  prompt === preset.prompt
                    ? 'text-[#E84D1C] font-semibold'
                    : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        {/* Unboxed Composite Input Section */}
        <div data-curtain-item className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="typo-label">Composite Multi-Part Prompt</label>
            <button
              type="button"
              onClick={() => handleDecompose()}
              className="tag-transparent text-xs text-[#E84D1C] hover:underline font-mono font-semibold cursor-pointer"
            >
              Re-Decompose Parts →
            </button>
          </div>

          <textarea
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              handleDecompose(e.target.value);
            }}
            rows={5}
            className="w-full panel-input rounded-2xl p-4 text-[13px] sm:text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#E84D1C]"
          />
        </div>

        {/* Sub-Task Routing Matrix — Flat Hairline Columns */}
        <div data-curtain-item className="space-y-5 pt-2 border-t editorial-hairline">
          <div className="flex items-center justify-between flex-wrap gap-3 pt-4">
            <div className="typo-label flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#E84D1C]" />
              <span>Sub-Task Routing Matrix ({subTasks.length} Dispatched Nodes)</span>
            </div>

            <div className="flex items-center gap-5 text-[13px] font-mono flex-wrap">
              <span className="text-[#585B60] dark:text-[#989690]">
                Baseline: <span className="line-through">{formatUsd(totalFlagshipCost)}</span>
              </span>
              <span className="tag-transparent text-[#E84D1C] font-bold">
                Decomposed: {formatUsd(totalDecomposedCost)} ({overallSavingsPercent}% Saved)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 border-y editorial-hairline divide-y md:divide-y-0 md:divide-x editorial-hairline">
            {subTasks.map((task, idx) => (
              <div
                key={task.id}
                className="py-6 md:px-6 first:md:pl-0 last:md:pr-0 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="tag-transparent text-xs font-mono font-semibold text-[#E84D1C]">
                      0{idx + 1} / Node
                    </span>
                    <span className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690]">
                      {task.recommendedModelTier === 'local'
                        ? 'Local Edge ($0)'
                        : task.recommendedModelTier.replace('_', ' ')}
                    </span>
                  </div>

                  <h3 className="typo-h2">{task.title}</h3>

                  <div className="pt-2 border-t editorial-hairline text-[#585B60] dark:text-[#D6D2CC] font-mono text-xs leading-relaxed max-h-28 overflow-y-auto">
                    {task.prompt}
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t editorial-hairline text-xs font-mono">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#585B60] dark:text-[#989690] shrink-0">Model</span>
                    <span className="text-[#121417] dark:text-[#F3EFEA] font-bold truncate">
                      {task.recommendedModelId}
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#585B60] dark:text-[#989690] shrink-0">Complexity</span>
                    <span className="text-[#121417] dark:text-[#F3EFEA] font-bold tabular-nums">
                      {task.complexityScore} / 100
                    </span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[#585B60] dark:text-[#989690] shrink-0">Savings</span>
                    <span className="text-[#E84D1C] font-bold tabular-nums">
                      {task.estimatedSavingsPercent}% vs {formatUsd(task.flagshipCost)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </LayeredRevealCurtain>

      {/* Merged Synthesis Output — Obsidian Focal Stage */}
      {executionResult && (
        <div className="obsidian-stage follow-through rounded-[28px] p-7 sm:p-8 space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-white/10 flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-[#FF5C28]" />
              <h3 className="text-lg font-bold text-white font-display">
                Merged & Synthesized Multi-Model Output
              </h3>
            </div>

            <div className="flex items-center gap-5 text-[13px] font-mono text-[#D6D2CC] flex-wrap">
              <span>
                Latency: <strong className="text-white">{executionResult.totalLatencyMs}ms</strong>
              </span>
              <span>
                Cost: <strong className="text-white">{formatUsd(executionResult.totalCost)}</strong>
              </span>
              <span className="tag-transparent text-[#FF5C28] font-bold shrink-0">
                {executionResult.costReductionPercent}% Net Savings
              </span>
            </div>
          </div>

          <div className="font-mono text-[13px] text-[#F3EFEA] leading-relaxed whitespace-pre-wrap break-words max-h-96 overflow-y-auto">
            {executionResult.finalOutput}
          </div>
        </div>
      )}

      {onNavigate && <BottomNextStep currentTab="decomposer" onNavigate={onNavigate} />}
    </div>
  );
};
