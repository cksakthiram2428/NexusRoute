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
        const msg =
          trace.code === 'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE'
            ? `${trace.error} Start local Ollama or pull qwen2.5:3b to process sensitive subtasks with zero egress.`
            : trace.error || 'Failed to dispatch split pipeline.';
        setExecError(msg);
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
    <div className="space-y-5">
      <LayeredRevealCurtain className="space-y-5">
        {/* Unified Stage Toolbar */}
        <div
          data-curtain-item
          className="pb-3.5 border-b editorial-hairline flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 flex-wrap text-xs font-mono">
            <span className="flex items-center gap-2 font-semibold text-[#121417] dark:text-[#F3EFEA]">
              <GitBranch className="w-4 h-4 text-[#E84D1C]" />
              <span>{subTasks.length} Dispatched Nodes</span>
            </span>
            <span className="text-[#585B60] dark:text-[#989690]">·</span>
            <span className="text-[#585B60] dark:text-[#989690] tabular-nums">
              Baseline <span className="line-through">{formatUsd(totalFlagshipCost)}</span> →{' '}
              <strong className="text-[#E84D1C]">{formatUsd(totalDecomposedCost)}</strong>
            </span>
            <span className="text-[#E84D1C] font-bold tabular-nums">
              ({overallSavingsPercent}% Net Savings)
            </span>
          </div>

          <div className="flex items-center gap-3 flex-wrap glisse-shell shrink-0">
            <button
              type="button"
              onClick={() => handleDecompose()}
              className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#E84D1C] cursor-pointer"
            >
              Re-Decompose
            </button>
            <GlisseButton
              variant="filled"
              size="sm"
              tint="#E84D1C"
              loading={isProcessing}
              onClick={handleRunPipeline}
              className={`tactile-press group !min-h-[36px] !px-4 !py-1.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer ${
                runPulse ? 'pulse-confirm' : ''
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>{isProcessing ? 'Dispatching...' : 'Execute Split & Merge'}</span>
              </span>
            </GlisseButton>
          </div>
        </div>
      </LayeredRevealCurtain>

      {needsAuth && (
        <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#E84D1C] shrink-0" />
            <span className="text-[#121417] dark:text-[#F3EFEA]">
              Sign in with Google to run parallel model nodes.
            </span>
          </div>
          {onSignIn && (
            <button
              type="button"
              onClick={() => onSignIn()}
              className="px-3 py-1 rounded-lg bg-[#E84D1C] text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              Sign in
            </button>
          )}
        </div>
      )}

      {execError && (
        <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-xs text-[#E84D1C]">
          {execError}
        </div>
      )}

      {/* Single-Stage 12-Col Split: Composer & Dispatched Nodes (Left) | DAG & Output Stage (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Composite Prompt + Presets + Sub-Task Breakdown */}
        <div className="lg:col-span-6 surface-concrete rounded-2xl border editorial-hairline p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="typo-label">Composite Multi-Part Prompt</label>
              <div className="flex items-center gap-3 flex-wrap">
                {MULTI_PART_PRESETS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setPrompt(preset.prompt);
                      handleDecompose(preset.prompt);
                    }}
                    className={`tag-transparent underline underline-offset-4 transition-colors font-mono text-[11px] cursor-pointer ${
                      prompt === preset.prompt
                        ? 'text-[#E84D1C] font-semibold'
                        : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                    }`}
                  >
                    Preset {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                handleDecompose(e.target.value);
              }}
              rows={5}
              className="w-full panel-input rounded-xl p-3.5 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#E84D1C]"
            />
          </div>

          <div className="space-y-2.5 pt-3 border-t editorial-hairline">
            <div className="typo-label flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#E84D1C]" />
                <span>Decomposed Sub-Tasks ({subTasks.length})</span>
              </span>
              {subTasks.length > 0 && (
                <span className="text-[11px] font-mono normal-case text-[#585B60] dark:text-[#989690]">
                  {Math.max(...subTasks.map((t) => t.executionWave || 1))} wave(s)
                </span>
              )}
            </div>

            {subTasks.length === 0 ? (
              <div className="py-4 px-3 rounded-xl panel-well text-xs font-mono text-[#585B60] dark:text-[#989690]">
                Single-part prompt — no decomposition required; executes directly via primary ML route.
              </div>
            ) : (
              <div className="divide-y editorial-hairline border-t editorial-hairline">
                {subTasks.map((task, idx) => (
                  <div key={task.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-display font-bold text-[#121417] dark:text-[#F3EFEA]">
                        0{idx + 1}. {task.title}
                      </span>
                      <span className="font-mono text-[11px] text-[#E84D1C] font-bold tabular-nums shrink-0">
                        {task.recommendedModelId} · {formatUsd(task.estimatedCost)}
                      </span>
                    </div>
                    <p className="text-xs text-[#585B60] dark:text-[#989690] line-clamp-2 font-mono leading-snug">
                      {task.prompt}
                    </p>
                    <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums flex flex-wrap items-center gap-x-2">
                      <span>Wave {task.executionWave || 1}</span>
                      <span>·</span>
                      <span>
                        {task.dependencies?.length
                          ? `Depends on ${task.dependencies.join(', ')}`
                          : 'Parallel'}
                      </span>
                      <span>·</span>
                      <span>Score {task.complexityScore}/100</span>
                      {task.privacySensitive && (
                        <span className="text-[#E84D1C] font-semibold">· Zero-Egress</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Live DAG Topology & Synthesized Output */}
        <div className="lg:col-span-6 flex">
          <div className="obsidian-stage rounded-2xl p-6 w-full flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-white/10 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <GitMerge className="w-4 h-4 text-[#FF5C28]" />
                  <h3 className="text-sm font-bold text-white font-display">
                    {executionResult
                      ? 'Merged & Synthesized Multi-Model Output'
                      : 'Parallel Dispatch Topology'}
                  </h3>
                </div>
                {executionResult && (
                  <div className="flex items-center gap-3 text-xs font-mono text-[#D6D2CC]">
                    <span>{executionResult.totalLatencyMs}ms</span>
                    <span className="text-[#FF5C28] font-bold">
                      {executionResult.costReductionPercent}% Saved
                    </span>
                  </div>
                )}
              </div>

              {/* Compact Visual Pipeline Header */}
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5">
                <span className="text-[#D6D2CC]">Composite Input</span>
                <span className="text-[#FF5C28]">
                  → {subTasks.length > 0 ? `${subTasks.length} DAG Nodes (${Math.max(...subTasks.map((t) => t.executionWave || 1))} wave)` : 'Direct Route'} →
                </span>
                <span className="text-white font-semibold">Synthesized Result</span>
              </div>
            </div>

            {executionResult ? (
              <div className="flex-1 font-mono text-[13px] text-[#F3EFEA] leading-relaxed whitespace-pre-wrap break-words overflow-y-auto max-h-[420px]">
                {executionResult.finalOutput}
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center space-y-3 py-4">
                {subTasks.length === 0 ? (
                  <p className="text-xs text-[#989690] text-center py-4">
                    Single-part prompt detected. Enter multi-step instructions or select a preset to run parallel DAG nodes.
                  </p>
                ) : (
                  <>
                    {subTasks.map((task, idx) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono"
                      >
                        <div className="min-w-0">
                          <div className="text-white font-semibold truncate">
                            Wave {task.executionWave || 1} · Node 0{idx + 1}: {task.title}
                          </div>
                          <div className="text-[11px] text-[#989690]">
                            Complexity {task.complexityScore}/100 ·{' '}
                            {task.dependencies?.length
                              ? `After ${task.dependencies.join(', ')}`
                              : 'Concurrent Wave'}
                          </div>
                        </div>
                        <span className="text-[#FF5C28] font-bold shrink-0">
                          {task.recommendedModelId}
                        </span>
                      </div>
                    ))}
                    <p className="text-xs text-[#989690] text-center pt-2">
                      Click Execute Split &amp; Merge above to dispatch independent waves concurrently.
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
