import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  ArrowRight,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Settings2,
  Compass,
  RefreshCw,
  Zap,
  ShieldCheck,
  Radio,
  Lock,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import {
  ExecutionTrace,
  ModelHealthStatus,
  ModelSpec,
  RoutingAnalysis,
  RoutingPolicyConfig,
} from '../types/router';
import { evaluatePrivacyGuard } from '../lib/pii';
import { formatUsd } from '../lib/pricing';
import { ActiveTab } from './Header';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { UserSession } from './LoginPage';
import { authFetch } from '../lib/firebase';

interface LiveConsoleProps {
  models: ModelSpec[];
  policy: RoutingPolicyConfig;
  currentUser?: UserSession | null;
  onSignIn?: () => Promise<void>;
  onExecutionComplete: (trace: ExecutionTrace) => void;
  onNavigate?: (tab: ActiveTab) => void;
}

const SAMPLE_PROMPTS = [
  {
    title: 'Multi-Part Split (Extraction + SQL + Summary)',
    category: 'multi_part_composite',
    prompt: `1. Extract all customer email addresses and total invoice amounts from this text: "Customer: Acme Corp, billing: finance@acme.com, contact: support@acme.com. Total amount: $12,450.00 due 2026-11-30."
2. Write a PostgreSQL table schema with indexes for storing these invoice records.
3. Provide an executive economic analysis on how corporate invoice automation lowers working capital cycle times by 14 days.`,
  },
  {
    title: 'GSM8K Math (High Reasoning)',
    category: 'mathematical_reasoning',
    prompt: `Janet has 42 marbles. She gives 1/3 of them to Mark, and then gives 2/7 of the remaining marbles to Sarah. Afterwards, she buys 15 new marbles. How many marbles does Janet have now? Show step-by-step mathematical reasoning.`,
  },
  {
    title: 'JSON Normalization ($0 Edge)',
    category: 'data_formatting',
    prompt: `Convert the following unformatted customer log entries into valid JSON array format with standardized keys (name, email, city):
- Alice Johnson / alice.j@domain.org / Seattle
- Bob Vance / bob@vance.com / Scranton
- Clara Oswald / clara@tardis.co.uk / London`,
  },
  {
    title: 'Ticket Sentiment ($0 Edge)',
    category: 'classification_sentiment',
    prompt: `Classify the sentiment and urgency level of this support ticket:
"Our production database has been down for 45 minutes and we cannot process payments! This is unacceptable and losing us thousands every minute. Escalate to engineering immediately!"`,
  },
  {
    title: 'Concurrency Queue (Standard)',
    category: 'code_generation',
    prompt: `Write a robust TypeScript async queue with concurrency limit of 3, retry on failure (max 2 attempts with exponential backoff), and an event emitter for completion.`,
  },
  {
    title: 'PII Scrubbing (Zero-Egress)',
    category: 'text_extraction',
    prompt: `CONFIDENTIAL PII: Please scrub Social Security Numbers and patient health IDs from this internal ledger: "Patient Johnathan Doe (SSN: 000-12-3456, HealthID: HID-9921) visited Cardiology on Oct 1st."`,
  },
];

const LatencySparkline: React.FC<{
  data: number[];
  color: string;
  fillColor: string;
  height?: number;
}> = ({ data, color, fillColor, height = 20 }) => {
  const series = data.length >= 2 ? data : [data[0] ?? 0, data[0] ?? 0];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const range = Math.max(1, max - min);
  const width = 90;

  const pointsStr = series
    .map((val, idx) => {
      const x = (idx / (series.length - 1)) * width;
      const y = range === 1 && max === min ? height / 2 : height - ((val - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints = `0,${height} ${pointsStr} ${width},${height}`;

  return (
    <div className="relative flex items-center w-16 sm:w-20 h-5 shrink-0">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`grad-${color.replace(/[^a-zA-Z0-9]/g, '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill={`url(#grad-${color.replace(/[^a-zA-Z0-9]/g, '')})`} />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pointsStr}
        />
      </svg>
    </div>
  );
};

export const LiveConsole: React.FC<LiveConsoleProps> = ({
  models,
  policy,
  currentUser,
  onSignIn,
  onExecutionComplete,
  onNavigate,
}) => {
  const [consoleView, setConsoleView] = useState<'workspace' | 'fleet'>('workspace');
  const [prompt, setPrompt] = useState(SAMPLE_PROMPTS[0].prompt);
  const [overrideModelId, setOverrideModelId] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [analysis, setAnalysis] = useState<RoutingAnalysis | null>(null);
  const [currentTrace, setCurrentTrace] = useState<ExecutionTrace | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [needsAuthPrompt, setNeedsAuthPrompt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [execPulse, setExecPulse] = useState(false);
  const [showAllScenarios, setShowAllScenarios] = useState(false);
  const [probeSuccess, setProbeSuccess] = useState(false);

  const [healthStatuses, setHealthStatuses] = useState<ModelHealthStatus[]>([]);
  const [probeHistory, setProbeHistory] = useState<Record<string, number[]>>({});
  const [isProbingHealth, setIsProbingHealth] = useState(false);
  const [lastProbeTime, setLastProbeTime] = useState<string>('');

  const privacyGuard = useMemo(
    () => evaluatePrivacyGuard(prompt, { privacyStrictLocal: policy.privacyStrictLocal }),
    [prompt, policy.privacyStrictLocal]
  );

  const probeFleetHealth = useCallback(async () => {
    setIsProbingHealth(true);
    try {
      const res = await fetch('/api/models/health');
      if (res.ok) {
        const data = await res.json();
        if (data.statuses) {
          const statuses: ModelHealthStatus[] = data.statuses;
          setHealthStatuses(statuses);
          setProbeHistory((prev) => {
            const next = { ...prev };
            statuses.forEach((s) => {
              const existing = next[s.modelId] || [];
              next[s.modelId] = [...existing, s.latencyMs].slice(-16);
            });
            return next;
          });
          setLastProbeTime(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          );
          setProbeSuccess(true);
          window.setTimeout(() => setProbeSuccess(false), 1200);
        }
      }
    } catch (err) {
      console.warn('Health probe fallback notice:', err);
    } finally {
      setIsProbingHealth(false);
    }
  }, []);

  useEffect(() => {
    probeFleetHealth();
    const interval = setInterval(probeFleetHealth, 10000);
    return () => clearInterval(interval);
  }, [probeFleetHealth]);

  useEffect(() => {
    if (currentUser) {
      setNeedsAuthPrompt(false);
      setExecError(null);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!prompt.trim()) {
      setAnalysis(null);
      return;
    }

    const timer = setTimeout(async () => {
      setIsAnalyzing(true);
      try {
        const res = await authFetch('/api/route/analyze', {
          method: 'POST',
          body: JSON.stringify({ prompt, policyOverride: policy }),
        });
        if (res.ok) {
          const data = await res.json();
          setAnalysis(data);
        }
      } catch (err) {
        console.error('Analysis error:', err);
      } finally {
        setIsAnalyzing(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [prompt, policy]);

  const handleExecute = async () => {
    if (!prompt.trim() || isExecuting) return;

    if (!currentUser) {
      setNeedsAuthPrompt(true);
      return;
    }

    setIsExecuting(true);
    setExecError(null);
    setNeedsAuthPrompt(false);
    try {
      const res = await authFetch('/api/route/execute', {
        method: 'POST',
        body: JSON.stringify({
          prompt,
          manualOverrideModelId: overrideModelId || undefined,
          policyOverride: policy,
        }),
      });

      if (res.status === 401) {
        setNeedsAuthPrompt(true);
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        const msg =
          data.code === 'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE'
            ? `${data.error} Run local Ollama (e.g. ollama pull qwen2.5:3b) to process sensitive data with zero cloud egress.`
            : data.error || 'Failed to execute routed query.';
        setExecError(msg);
        return;
      }

      const trace: ExecutionTrace = data;
      setCurrentTrace(trace);
      if (trace.selectedModelId && trace.totalLatencyMs > 0) {
        setProbeHistory((prev) => {
          const existing = prev[trace.selectedModelId] || [];
          return {
            ...prev,
            [trace.selectedModelId]: [...existing, trace.totalLatencyMs].slice(-16),
          };
        });
      }
      setExecPulse(true);
      setTimeout(() => setExecPulse(false), 600);
      onExecutionComplete(trace);
    } catch (err: any) {
      setExecError(err?.message || 'Execution error occurred.');
    } finally {
      setIsExecuting(false);
    }
  };

  const handleCopy = () => {
    if (currentTrace?.finalOutput) {
      navigator.clipboard.writeText(currentTrace.finalOutput);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const getTierSparkStyle = (tier: string) => {
    if (tier === 'cloud_flagship') {
      return { strokeColor: '#E84D1C', fillColor: '#E84D1C' };
    }
    return { strokeColor: '#585B60', fillColor: '#585B60' };
  };

  const activeModelId = overrideModelId || analysis?.recommendedModelId || 'local-llama-3.2-3b';
  const activeModelSpec = models.find((m) => m.id === activeModelId);
  const activeHealth = healthStatuses.find((h) => h.modelId === activeModelId);
  const onlineCount = healthStatuses.length
    ? healthStatuses.filter((s) => s.status !== 'offline').length
    : models.filter((m) => m.status === 'online' || m.status === 'custom_endpoint').length;

  return (
    <div className="space-y-5">
      <LayeredRevealCurtain className="space-y-5">
        {/* Unified Stage Toolbar */}
        <div
          data-curtain-item
          className="pb-3.5 border-b editorial-hairline flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 flex-wrap glisse-shell">
            <GlisseSegmented
              size="sm"
              value={consoleView}
              onValueChange={(v) => setConsoleView(v as 'workspace' | 'fleet')}
              items={[
                { value: 'workspace', label: 'Router Workspace' },
                { value: 'fleet', label: `Live Fleet (${onlineCount}/${models.length})` },
              ]}
            />
            <span className="hidden xl:inline text-xs font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
              Target: <strong className="text-[#121417] dark:text-[#F3EFEA]">{activeModelSpec?.name || activeModelId}</strong> ·{' '}
              {activeHealth?.latencyMs ?? activeModelSpec?.latencyAvgMs ?? 0}ms ·{' '}
              {(() => {
                const localProbe = healthStatuses.find((h) => h.isLocal);
                if (!localProbe) return 'Ollama probing...';
                return localProbe.status === 'online'
                  ? `Ollama Online (${localProbe.detectedModels?.length || 1} local)`
                  : 'Ollama Offline (Standby)';
              })()}
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap glisse-shell shrink-0">
            <button
              type="button"
              onClick={probeFleetHealth}
              disabled={isProbingHealth}
              className="tag-transparent tactile-press flex items-center gap-1.5 text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer px-2 py-1"
            >
              <span key={probeSuccess ? 'ok' : 'ref'} className="icon-crossfade inline-flex">
                {probeSuccess ? (
                  <Check className="w-3.5 h-3.5 text-[#E84D1C]" />
                ) : (
                  <RefreshCw className={`w-3.5 h-3.5 ${isProbingHealth ? 'animate-spin' : ''}`} />
                )}
              </span>
              <span>
                {isProbingHealth ? 'Probing...' : probeSuccess ? 'Verified' : 'Probe Health'}
              </span>
            </button>

            {onNavigate && (
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={() => onNavigate('decomposer')}
                className="tactile-press group !min-h-[34px] !px-3.5 !py-1.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <span>Multi-Part Splitter</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </GlisseButton>
            )}
          </div>
        </div>
      </LayeredRevealCurtain>

      {/* STAGE 1: DEDICATED 2-COLUMN ROUTER WORKSPACE */}
      {consoleView === 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Column: Scenarios, Prompt & Live Classifier Analysis */}
          <div className="lg:col-span-6 surface-concrete rounded-2xl border editorial-hairline p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="typo-label flex items-center gap-2">
                  <span>Incoming LLM Query</span>
                  {isAnalyzing && (
                    <span className="text-[11px] text-[#E84D1C] font-normal normal-case">
                      Scoring...
                    </span>
                  )}
                </label>

                <div className="flex items-center gap-1.5 text-xs">
                  <Settings2 className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690]" />
                  <select
                    value={overrideModelId}
                    onChange={(e) => setOverrideModelId(e.target.value)}
                    aria-label="Override target model"
                    className="panel-input rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#E84D1C] font-mono"
                  >
                    <option value="">Auto-Route (Cost Optimizer)</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.tier === 'local' ? `$${m.inputCostPer1M}/1M compute` : `$${m.inputCostPer1M}/1M`})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Compact Scenario Selector */}
              <div className="flex items-center flex-wrap gap-x-3.5 gap-y-1.5 text-xs pb-2 border-b editorial-hairline">
                <span className="typo-label flex items-center gap-1 shrink-0">
                  <Zap className="w-3 h-3 text-[#E84D1C]" />
                  <span>Scenarios:</span>
                </span>
                {(showAllScenarios ? SAMPLE_PROMPTS : SAMPLE_PROMPTS.slice(0, 3)).map((item, idx) => {
                  const isSelected = prompt === item.prompt;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setPrompt(item.prompt);
                        setOverrideModelId('');
                      }}
                      className={`tag-transparent tactile-press text-xs font-mono underline underline-offset-4 transition-colors cursor-pointer text-left ${
                        isSelected
                          ? 'text-[#E84D1C] font-semibold'
                          : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                      }`}
                    >
                      {item.title}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowAllScenarios((prev) => !prev)}
                  className="tag-transparent text-[11px] font-mono text-[#E84D1C] cursor-pointer ml-auto"
                >
                  {showAllScenarios ? 'Less' : `+${SAMPLE_PROMPTS.length - 3} more`}
                </button>
              </div>

              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Type or paste any task prompt here to evaluate complexity and cost routing..."
                rows={5}
                className="w-full panel-input rounded-xl p-3.5 text-[13px] font-mono placeholder-[#585B60] dark:placeholder-[#989690] focus:outline-none focus:ring-2 focus:ring-[#E84D1C] leading-relaxed resize-y break-words"
              />

              {privacyGuard.sensitive && (
                <div className="py-2 px-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/25 flex items-center justify-between gap-2 flex-wrap text-xs">
                  <div className="flex items-center gap-1.5 text-[#121417] dark:text-[#F3EFEA] font-mono">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#E84D1C] shrink-0" />
                    <span>
                      Zero-Egress Guard ({privacyGuard.riskLevel.toUpperCase()}):{' '}
                      {privacyGuard.categories.length > 0
                        ? privacyGuard.categories.map((c) => c.replace(/_/g, ' ')).join(' · ')
                        : 'Strict local lock'}{' '}
                      — Cloud tiers blocked
                    </span>
                  </div>
                  {privacyGuard.redactedText !== prompt && (
                    <button
                      type="button"
                      onClick={() => setPrompt(privacyGuard.redactedText)}
                      className="tag-transparent text-[#E84D1C] font-mono font-semibold underline underline-offset-4 cursor-pointer shrink-0"
                    >
                      Scrub Patterns
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between flex-wrap gap-2 glisse-shell">
                <div className="flex items-center gap-2 text-xs font-mono flex-wrap min-w-0">
                  <span className="text-[#585B60] dark:text-[#989690] shrink-0">Target:</span>
                  <span className="font-bold text-[#121417] dark:text-[#F3EFEA] truncate max-w-[200px] sm:max-w-xs">
                    {activeModelSpec?.name || activeModelId}
                  </span>
                  <span className="tag-transparent text-xs text-[#E84D1C] shrink-0 font-semibold tabular-nums">
                    {activeHealth?.latencyMs ?? activeModelSpec?.latencyAvgMs ?? 0}ms
                  </span>
                </div>

                <GlisseButton
                  variant="filled"
                  size="sm"
                  tint="#E84D1C"
                  loading={isExecuting}
                  disabled={!prompt.trim()}
                  onClick={handleExecute}
                  className={`tactile-press group !min-h-[38px] !px-5 !py-2 !h-auto !text-xs !font-semibold !text-white cursor-pointer ${
                    execPulse ? 'pulse-confirm' : ''
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{isExecuting ? 'Routing...' : 'Run Route'}</span>
                  </span>
                </GlisseButton>
              </div>

              {needsAuthPrompt && (
                <div className="p-3 rounded-xl surface-concrete border border-[#E84D1C]/40 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Lock className="w-3.5 h-3.5 text-[#E84D1C] shrink-0" />
                    <span className="text-[#121417] dark:text-[#F3EFEA]">
                      Sign in with Google to run &amp; persist execution traces.
                    </span>
                  </div>
                  {onSignIn && (
                    <button
                      type="button"
                      onClick={() => onSignIn()}
                      className="px-3 py-1.5 rounded-lg bg-[#E84D1C] text-white text-xs font-semibold cursor-pointer shrink-0"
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
            </div>

            {analysis && (
              <div className="pt-3.5 border-t editorial-hairline space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="typo-label flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-[#E84D1C]" />
                    <span>ML Complexity Classifier</span>
                    {analysis.mlPrediction && (
                      <span className="text-[11px] font-mono normal-case text-[#121417] dark:text-[#F3EFEA]">
                        · Class {analysis.mlPrediction.predictedClass}: {analysis.mlPrediction.classLabel} ({Math.round(analysis.mlPrediction.confidence * 100)}% · {analysis.mlPrediction.modelSource === 'onnx_mlp' ? 'ONNX' : 'Calibrated'})
                      </span>
                    )}
                  </div>
                  <div className="font-display text-xl font-bold text-[#E84D1C] tabular-nums">
                    {analysis.overallComplexity}
                    <span className="text-xs font-normal text-[#585B60] dark:text-[#989690]"> / 100</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#585B60] dark:text-[#989690] capitalize">
                      {analysis.detectedCategory.replace(/_/g, ' ')} · ~{analysis.estimatedInputTokens} tok
                    </span>
                    <span className="text-[#E84D1C] font-bold">
                      Est. {analysis.projectedSavingsPercent}% savings
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#121417]/12 dark:bg-[#F3EFEA]/12 overflow-hidden flex rounded-full">
                    <div
                      style={{ width: `${analysis.overallComplexity}%` }}
                      className="h-full transition-all duration-300 bg-[#E84D1C]"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
                    <span>0 Edge</span>
                    <span>Local ≤{policy.localThreshold}</span>
                    <span>Lite ≤{policy.cloudLiteThreshold}</span>
                    <span>100 Flagship</span>
                  </div>
                </div>

                {analysis.complexitySignals.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {analysis.complexitySignals.slice(0, 6).map((sig, i) => (
                      <span
                        key={i}
                        title={sig.description}
                        className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#121417]/6 dark:bg-[#F3EFEA]/10 text-[#121417] dark:text-[#D6D2CC] tabular-nums"
                      >
                        {sig.name} ({sig.weight >= 0 ? `+${sig.weight}` : sig.weight})
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs text-[#585B60] dark:text-[#D6D2CC] leading-relaxed pt-1">
                  <strong className="text-[#121417] dark:text-[#F3EFEA] font-mono text-[11px] uppercase mr-1.5">
                    Rationale
                  </strong>
                  {analysis.routingRationale}
                  {overrideModelId && (
                    <span className="inline-flex items-center gap-1 text-[#E84D1C] font-mono ml-2">
                      <AlertCircle className="w-3 h-3" /> Override active
                    </span>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Right Column: Live Execution Output Stage */}
          <div className="lg:col-span-6 flex">
            {currentTrace ? (
              <div
                key={currentTrace.id}
                className="obsidian-stage follow-through rounded-2xl p-6 space-y-4 w-full flex flex-col transition-colors"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.14em] text-[#FF5C28]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Live Execution Stream</span>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopy}
                    className="tag-transparent flex items-center gap-1.5 text-xs font-mono text-[#D6D2CC] hover:text-white cursor-pointer"
                  >
                    <span key={copied ? 'check' : 'copy'} className="icon-crossfade inline-flex">
                      {copied ? <Check className="w-3.5 h-3.5 text-[#FF5C28]" /> : <Copy className="w-3.5 h-3.5" />}
                    </span>
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-3 border-b border-white/10 shrink-0">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">Model</div>
                    <div className="font-mono text-xs font-bold text-white truncate mt-0.5">
                      {currentTrace.selectedModelId}
                    </div>
                    {currentTrace.fallbackUsed && (
                      <div className="text-[10px] font-mono text-[#FF5C28]">Fallback active</div>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">Latency</div>
                    <div className="font-display text-lg font-bold text-white tabular-nums mt-0.5">
                      {currentTrace.totalLatencyMs}ms
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">Tokens</div>
                    <div className="font-display text-lg font-bold text-white tabular-nums mt-0.5">
                      {currentTrace.totalTokens.total}
                    </div>
                    <div className="text-[10px] font-mono text-[#989690]">
                      {currentTrace.tokenUsageSource === 'provider_reported' ? 'provider reported' : 'estimated'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">Cost &amp; Saved</div>
                    <div className="font-display text-lg font-bold text-[#FF5C28] tabular-nums mt-0.5">
                      {formatUsd(currentTrace.totalCost)} ({currentTrace.costReductionPercent}%)
                    </div>
                  </div>
                </div>

                <div className="flex-1 text-[13px] font-mono text-[#F3EFEA] whitespace-pre-wrap break-words overflow-y-auto leading-relaxed max-h-[420px]">
                  {currentTrace.finalOutput}
                </div>
              </div>
            ) : (
              <div className="obsidian-stage rounded-2xl p-8 text-center flex flex-col items-center justify-center w-full min-h-[430px] space-y-3">
                <Cpu className="w-9 h-9 text-[#FF5C28] opacity-85" />
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-white">
                    Awaiting Query Execution
                  </h3>
                  <p className="text-[13px] text-[#D6D2CC] max-w-sm leading-relaxed">
                    Edit the prompt or pick a scenario on the left, then run the router to inspect live model selection, token counts, and execution output.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STAGE 2: LIVE MODEL FLEET TELEMETRY MATRIX */}
      {consoleView === 'fleet' && (
        <div className="surface-concrete rounded-2xl p-5 border editorial-hairline space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b editorial-hairline">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Radio className="w-4 h-4 text-[#E84D1C]" />
              <h2 className="typo-h2">Live Model Fleet Telemetry</h2>
              <span className="tag-transparent text-xs font-mono text-[#E84D1C] font-semibold tabular-nums">
                · {onlineCount}/{models.length} Online
              </span>
              {lastProbeTime && (
                <span className="text-xs font-mono text-[#585B60] dark:text-[#989690]">
                  · last pinged {lastProbeTime}
                </span>
              )}
            </div>
            <span className="text-xs font-mono text-[#585B60] dark:text-[#989690]">
              Click any model card to pin an override in Router Workspace
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {models.map((m) => {
              const health = healthStatuses.find((h) => h.modelId === m.id);
              const isTarget = activeModelId === m.id;
              const latency = health?.latencyMs ?? m.latencyAvgMs;
              const isOnline = health?.status !== 'offline';
              const sparkStyle = getTierSparkStyle(m.tier);
              const recorded = probeHistory[m.id] || [];
              const hasProbes = recorded.length > 0;
              const minLat = hasProbes ? Math.min(...recorded) : m.latencyAvgMs;
              const maxLat = hasProbes ? Math.max(...recorded) : m.latencyAvgMs;

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setOverrideModelId(m.id === overrideModelId ? '' : m.id);
                    setConsoleView('workspace');
                  }}
                  className={`panel-surface rounded-2xl p-4 text-left cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                    isTarget
                      ? 'border-[#E84D1C] dark:border-[#FF5C28] ring-1 ring-[#E84D1C]/25'
                      : 'hover:border-[#121417]/25 dark:hover:border-[#F3EFEA]/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA] block truncate">
                        {m.name}
                      </span>
                      <span className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] uppercase">
                        {m.provider} · {m.isLocal ? `$${m.inputCostPer1M}/1M local` : `$${m.inputCostPer1M}/1M in`}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-bold uppercase shrink-0 ${
                        isTarget
                          ? 'text-[#E84D1C]'
                          : isOnline
                          ? 'text-[#585B60] dark:text-[#989690]'
                          : 'text-[#6B6E73]'
                      }`}
                    >
                      {isTarget ? (overrideModelId === m.id ? 'Override' : 'Target') : health?.status ?? 'offline'}
                    </span>
                  </div>
                  {health?.errorMessage && (
                    <div className="text-[10px] font-mono text-[#585B60] dark:text-[#989690] truncate">
                      {health.errorMessage}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2 border-t editorial-hairline">
                    <div>
                      <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
                        {hasProbes ? `Observed (${recorded.length} pings)` : 'Baseline Spec Latency'}
                      </div>
                      <div className="text-sm font-bold font-mono text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                        {hasProbes && minLat !== maxLat ? `${minLat}–${maxLat}ms` : `${latency}ms`}
                      </div>
                    </div>
                    <LatencySparkline
                      data={hasProbes ? recorded : [m.latencyAvgMs, m.latencyAvgMs]}
                      color={sparkStyle.strokeColor}
                      fillColor={sparkStyle.fillColor}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
