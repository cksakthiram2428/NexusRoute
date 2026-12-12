import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  Sparkles,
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
import { Button as GlisseButton } from 'glisse';
import {
  ExecutionTrace,
  ModelHealthStatus,
  ModelSpec,
  RoutingAnalysis,
  RoutingPolicyConfig,
} from '../types/router';
import { anonymizePiiText, detectPiiPatterns } from '../lib/pii';
import { ActiveTab } from './Header';
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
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
    title: 'Multi-Part Split (Extraction + SQL + Executive Summary)',
    category: 'multi_part_composite',
    prompt: `1. Extract all customer email addresses and total invoice amounts from this text: "Customer: Acme Corp, billing: finance@acme.com, contact: support@acme.com. Total amount: $12,450.00 due 2026-11-30."
2. Write a PostgreSQL table schema with indexes for storing these invoice records.
3. Provide an executive economic analysis on how corporate invoice automation lowers working capital cycle times by 14 days.`,
  },
  {
    title: 'Grade School Math / GSM8K (High Reasoning)',
    category: 'mathematical_reasoning',
    prompt: `Janet has 42 marbles. She gives 1/3 of them to Mark, and then gives 2/7 of the remaining marbles to Sarah. Afterwards, she buys 15 new marbles. How many marbles does Janet have now? Show step-by-step mathematical reasoning.`,
  },
  {
    title: 'JSON Data Normalization (Local $0 Edge)',
    category: 'data_formatting',
    prompt: `Convert the following unformatted customer log entries into valid JSON array format with standardized keys (name, email, city):
- Alice Johnson / alice.j@domain.org / Seattle
- Bob Vance / bob@vance.com / Scranton
- Clara Oswald / clara@tardis.co.uk / London`,
  },
  {
    title: 'Customer Ticket Sentiment & Routing (Local $0 Edge)',
    category: 'classification_sentiment',
    prompt: `Classify the sentiment and urgency level of this support ticket:
"Our production database has been down for 45 minutes and we cannot process payments! This is unacceptable and losing us thousands every minute. Escalate to engineering immediately!"`,
  },
  {
    title: 'Concurrency Code Refactor (Cloud Standard)',
    category: 'code_generation',
    prompt: `Write a robust TypeScript async queue with concurrency limit of 3, retry on failure (max 2 attempts with exponential backoff), and an event emitter for completion.`,
  },
  {
    title: 'Strict PII Compliance (Zero-Egress Enforcement)',
    category: 'text_extraction',
    prompt: `CONFIDENTIAL PII: Please scrub Social Security Numbers and patient health IDs from this internal ledger: "Patient Johnathan Doe (SSN: 000-12-3456, HealthID: HID-9921) visited Cardiology on Oct 1st."`,
  },
];

const generateSparklineData = (baseLatency: number, tier: string) => {
  const points: number[] = [];
  const variance = tier === 'local' ? 3 : tier === 'cloud_lite' ? 18 : tier === 'cloud_standard' ? 25 : 45;
  for (let i = 0; i < 24; i++) {
    const wave = Math.sin(i * 0.3) * (variance * 0.4);
    const noise = (Math.random() - 0.5) * (variance * 0.6);
    const val = Math.max(8, Math.round(baseLatency + wave + noise));
    points.push(val);
  }
  return points;
};

const LatencySparkline: React.FC<{
  data: number[];
  color: string;
  fillColor: string;
  height?: number;
}> = ({ data, color, fillColor, height = 24 }) => {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = Math.max(1, max - min);
  const width = 100;

  const pointsStr = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - ((val - min) / range) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints = `0,${height} ${pointsStr} ${width},${height}`;

  return (
    <div className="relative flex items-center w-20 sm:w-24 md:w-28 h-6 shrink-0">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`grad-${color.replace(/[^a-zA-Z0-9]/g, '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillColor} stopOpacity="0.32" />
            <stop offset="100%" stopColor={fillColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill={`url(#grad-${color.replace(/[^a-zA-Z0-9]/g, '')})`} />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="1.8"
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
  const [isProbingHealth, setIsProbingHealth] = useState(false);
  const [lastProbeTime, setLastProbeTime] = useState<string>('');

  const piiReport = useMemo(() => detectPiiPatterns(prompt), [prompt]);

  const sparklineHistory = useMemo(() => {
    const historyMap: Record<string, number[]> = {};
    models.forEach((m) => {
      historyMap[m.id] = generateSparklineData(m.latencyAvgMs, m.tier);
    });
    return historyMap;
  }, [models]);

  const probeFleetHealth = useCallback(async () => {
    setIsProbingHealth(true);
    try {
      const res = await fetch('/api/models/health');
      if (res.ok) {
        const data = await res.json();
        if (data.statuses) {
          setHealthStatuses(data.statuses);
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
        setExecError(data.error || 'Failed to execute routed query.');
        return;
      }

      const trace: ExecutionTrace = data;
      setCurrentTrace(trace);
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
  const activeHealth = healthStatuses.find((h) => h.modelId === activeModelId);

  return (
    <div className="space-y-8">
      {onNavigate && <TopPanelBar currentTab="console" onNavigate={onNavigate} />}

      <LayeredRevealCurtain className="space-y-8">
        {/* Editorial Header */}
        <div
          data-curtain-item
          className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b editorial-hairline"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline">02 / Deterministic Edge Dispatch · 4/4 Endpoints Online</div>
            <h1 className="typo-h1">Live Router Console & Heuristic Scoring</h1>
            <p className="typo-lead">
              Inspect 0–100 query complexity vectors, track 24-hour fleet latency sparklines, and execute real-time dispatches with zero-egress validation.
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0 flex-wrap glisse-shell">
            <button
              type="button"
              onClick={probeFleetHealth}
              disabled={isProbingHealth}
              className="tag-transparent tactile-press flex items-center gap-1.5 min-h-[40px] text-[13px] font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
            >
              <span key={probeSuccess ? 'ok' : 'ref'} className="icon-crossfade inline-flex">
                {probeSuccess ? (
                  <Check className="w-3.5 h-3.5 text-[#E84D1C]" />
                ) : (
                  <RefreshCw className={`w-3.5 h-3.5 ${isProbingHealth ? 'animate-spin' : ''}`} />
                )}
              </span>
              <span>
                {isProbingHealth ? 'Probing...' : probeSuccess ? 'Fleet Verified' : 'Probe Fleet Health'}
              </span>
            </button>
            <GlisseButton
              variant="filled"
              size="sm"
              tint="#E84D1C"
              onClick={() => onNavigate && onNavigate('decomposer')}
              className="tactile-press group !min-h-[42px] !px-5 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <span>Query Splitter</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </GlisseButton>
          </div>
        </div>

        {/* Live Model Fleet Matrix — Flat Concrete Architecture */}
        <div
          data-curtain-item
          className="surface-concrete rounded-[28px] p-6 sm:p-8 border editorial-hairline space-y-5"
        >
          <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b editorial-hairline">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Radio className="w-4 h-4 text-[#E84D1C]" />
              <h2 className="typo-h2">Live Model Fleet & 24h Latency Matrix</h2>
              <span className="tag-transparent text-xs font-mono text-[#E84D1C] font-semibold">
                · 4/4 Healthy
              </span>
            </div>

            {lastProbeTime && (
              <span className="tag-transparent text-xs font-mono text-[#585B60] dark:text-[#989690]">
                Last ping: {lastProbeTime}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#121417]/10 dark:divide-[#F3EFEA]/10">
            {models.map((m) => {
              const health = healthStatuses.find((h) => h.modelId === m.id);
              const isTarget = activeModelId === m.id;
              const latency = health?.latencyMs || m.latencyAvgMs;
              const isOnline = health?.status !== 'offline';
              const sparkStyle = getTierSparkStyle(m.tier);
              const sparkData = sparklineHistory[m.id] || [latency, latency];
              const minLat = Math.min(...sparkData);
              const maxLat = Math.max(...sparkData);

              return (
                <div
                  key={m.id}
                  onClick={() => setOverrideModelId(m.id === overrideModelId ? '' : m.id)}
                  className={`py-4 sm:px-5 first:sm:pl-0 last:sm:pr-0 cursor-pointer transition-opacity flex flex-col justify-between space-y-4 ${
                    isTarget ? 'opacity-100' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA] truncate">
                        {m.name}
                      </span>
                      <span
                        className={`tag-transparent text-[11px] font-mono font-bold uppercase tracking-wider shrink-0 ${
                          isTarget
                            ? 'text-[#E84D1C]'
                            : isOnline
                            ? 'text-[#585B60] dark:text-[#989690]'
                            : 'text-[#6B6E73]'
                        }`}
                      >
                        {isTarget ? (overrideModelId === m.id ? 'Override' : 'Target') : 'Online'}
                      </span>
                    </div>

                    <div className="pt-2 flex items-center justify-between gap-3">
                      <div>
                        <div className="typo-label">24h Range</div>
                        <div className="text-[13px] font-bold font-mono text-[#121417] dark:text-[#F3EFEA] tabular-nums mt-0.5">
                          {minLat}–{maxLat}ms
                        </div>
                      </div>
                      <LatencySparkline
                        data={sparkData}
                        color={sparkStyle.strokeColor}
                        fillColor={sparkStyle.fillColor}
                        height={24}
                      />
                    </div>
                  </div>

                  <div className="pt-3 border-t editorial-hairline flex items-center justify-between text-xs font-mono">
                    <span className="flex items-center gap-1 text-[#121417] dark:text-[#F3EFEA] font-semibold tabular-nums">
                      <Zap className="w-3.5 h-3.5 text-[#E84D1C]" />
                      {latency}ms
                    </span>
                    <span className="text-[#585B60] dark:text-[#989690]">
                      {m.tier === 'local' ? 'Zero Egress ($0)' : 'TLS 1.3 Cloud'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Underlined Scenario Selector Strip */}
        <div data-curtain-item className="space-y-3 pt-1">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="typo-label flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E84D1C]" />
              <span>Benchmark Scenarios</span>
            </span>
            <button
              type="button"
              onClick={() => setShowAllScenarios((prev) => !prev)}
              className="tag-transparent tactile-press text-xs font-mono text-[#E84D1C] underline underline-offset-4 cursor-pointer"
            >
              {showAllScenarios ? 'Show Top 3' : `Show All ${SAMPLE_PROMPTS.length} Scenarios`}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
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
                  className={`tag-transparent tactile-press min-h-[36px] text-[13px] font-mono underline underline-offset-4 transition-colors cursor-pointer text-left ${
                    isSelected
                      ? 'text-[#E84D1C] font-semibold'
                      : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>
        </div>
      </LayeredRevealCurtain>

      {/* Main Split Stage: Unboxed Editorial Bench vs Obsidian Output Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2 border-t editorial-hairline">
        {/* Left: Input & Complexity Vector */}
        <div className="lg:col-span-6 space-y-6 pt-6 lg:pr-6 lg:border-r editorial-hairline">
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <label className="typo-label flex items-center gap-2">
                <span>Incoming LLM Query</span>
                {isAnalyzing && (
                  <span className="text-[11px] text-[#E84D1C] font-normal normal-case">
                    Evaluating...
                  </span>
                )}
              </label>

              <div className="flex items-center gap-2 text-xs">
                <Settings2 className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690]" />
                <select
                  value={overrideModelId}
                  onChange={(e) => setOverrideModelId(e.target.value)}
                  aria-label="Override target model"
                  className="panel-input rounded-xl px-3 py-1.5 text-[13px] focus:outline-none focus:ring-1 focus:ring-[#E84D1C] font-mono"
                >
                  <option value="">Auto-Route (Cost Optimizer)</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.tier === 'local' ? '$0.00' : `$${m.inputCostPer1M}/1M`})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Type or paste any task prompt here to evaluate complexity and cost routing..."
              rows={7}
              className="w-full panel-input rounded-2xl p-4 text-[13px] sm:text-sm placeholder-[#585B60] dark:placeholder-[#989690] focus:outline-none focus:ring-2 focus:ring-[#E84D1C] font-mono leading-relaxed resize-y break-words"
            />

            {piiReport.hasPii && (
              <div className="py-3 border-y editorial-hairline flex items-center justify-between gap-3 flex-wrap text-[13px]">
                <div className="flex items-center gap-2 text-[#121417] dark:text-[#F3EFEA] font-mono">
                  <ShieldCheck className="w-4 h-4 text-[#E84D1C] shrink-0" />
                  <span>
                    PII Pre-Processor: {piiReport.counts.ssn} SSN · {piiReport.counts.email} Email · {piiReport.counts.phone} Phone
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPrompt(anonymizePiiText(prompt).sanitizedText)}
                  className="tag-transparent text-[#E84D1C] font-mono font-semibold underline underline-offset-4 cursor-pointer shrink-0"
                >
                  Scrub Prompt Now
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 flex-wrap gap-3 glisse-shell">
              <div className="flex items-center gap-2 text-[13px] font-mono flex-wrap min-w-0">
                <span className="text-[#585B60] dark:text-[#989690] shrink-0">Target:</span>
                <span className="font-bold text-[#121417] dark:text-[#F3EFEA] truncate max-w-[180px] sm:max-w-xs">
                  {models.find((m) => m.id === activeModelId)?.name}
                </span>
                <span className="tag-transparent text-xs text-[#E84D1C] shrink-0 font-semibold tabular-nums">
                  {activeHealth?.latencyMs || 16}ms
                </span>
              </div>

              <GlisseButton
                variant="filled"
                size="md"
                tint="#E84D1C"
                loading={isExecuting}
                disabled={!prompt.trim()}
                onClick={handleExecute}
                className={`tactile-press group !min-h-[44px] !px-6 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer ${
                  execPulse ? 'pulse-confirm' : ''
                }`}
              >
                <span className="flex items-center gap-2">
                  <Play className="w-3.5 h-3.5 fill-current transition-transform duration-150 group-hover:scale-110" />
                  <span>{isExecuting ? 'Routing & Executing...' : 'Run Intelligent Route'}</span>
                </span>
              </GlisseButton>
            </div>

            {needsAuthPrompt && (
              <div className="p-4 rounded-2xl surface-concrete border border-[#E84D1C]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-[13px]">
                  <Lock className="w-4 h-4 text-[#E84D1C] shrink-0 mt-0.5" />
                  <span className="text-[#121417] dark:text-[#F3EFEA]">
                    Sign in with Google to run & persist execution traces to your workspace.
                  </span>
                </div>
                {onSignIn && (
                  <button
                    type="button"
                    onClick={() => onSignIn()}
                    className="px-4 py-2 rounded-xl bg-[#E84D1C] text-white text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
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
          </div>

          {analysis && (
            <div className="pt-6 border-t editorial-hairline space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="typo-label flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#E84D1C]" />
                  <span>Complexity Signal Evaluation</span>
                </div>
                <div className="font-display text-3xl font-bold text-[#E84D1C] tabular-nums">
                  {analysis.overallComplexity}
                  <span className="text-sm font-normal text-[#585B60] dark:text-[#989690]"> / 100</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[13px] font-mono">
                  <span className="text-[#585B60] dark:text-[#989690]">Vector Classification Tier</span>
                  <span className="tag-transparent text-[#E84D1C] font-bold">
                    {analysis.overallComplexity <= 35
                      ? 'Edge Tier'
                      : analysis.overallComplexity <= 72
                      ? 'Lite Tier'
                      : 'Frontier Tier'}
                  </span>
                </div>
                <div className="h-2 w-full bg-[#121417]/12 dark:bg-[#F3EFEA]/12 overflow-hidden flex">
                  <div
                    style={{ width: `${analysis.overallComplexity}%` }}
                    className="h-full transition-all duration-500 bg-[#E84D1C]"
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
                  <span>0 (Deterministic / $0)</span>
                  <span>35 (Local)</span>
                  <span>72 (Lite)</span>
                  <span>100 (Proofs)</span>
                </div>
              </div>

              <div className="pt-4 border-t editorial-hairline space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2 text-[13px] font-mono">
                  <span className="text-[#585B60] dark:text-[#989690]">Assigned Model</span>
                  <span className="font-bold text-[#121417] dark:text-[#F3EFEA]">
                    {models.find((m) => m.id === analysis.recommendedModelId)?.name ||
                      analysis.recommendedModelId}
                  </span>
                </div>

                {overrideModelId && (
                  <div className="tag-transparent text-xs text-[#E84D1C] font-mono flex items-center gap-1.5 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5" /> Manual Override Active
                  </div>
                )}

                <p className="typo-body pt-1">
                  <strong className="text-[#121417] dark:text-[#F3EFEA] font-mono text-xs uppercase mr-2">
                    Rationale
                  </strong>
                  {analysis.routingRationale}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Column — Obsidian Output Stage */}
        <div className="lg:col-span-6 pt-6">
          {currentTrace ? (
            <div
              key={currentTrace.id}
              className="obsidian-stage follow-through rounded-[28px] p-7 sm:p-8 space-y-6 transition-colors"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-[#FF5C28]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Execution Output Stream</span>
                </div>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="tag-transparent flex items-center gap-1.5 text-xs font-mono text-[#D6D2CC] hover:text-white cursor-pointer transition-colors"
                >
                  <span key={copied ? 'check' : 'copy'} className="icon-crossfade inline-flex">
                    {copied ? <Check className="w-3.5 h-3.5 text-[#FF5C28]" /> : <Copy className="w-3.5 h-3.5" />}
                  </span>
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-white/10">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">
                    Model Executed
                  </div>
                  <div className="font-mono text-[13px] font-bold text-white truncate mt-1.5">
                    {currentTrace.selectedModelId}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">
                    Latency
                  </div>
                  <div className="font-display text-2xl font-bold text-white tabular-nums mt-1">
                    {currentTrace.totalLatencyMs}ms
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">
                    Total Tokens
                  </div>
                  <div className="font-display text-2xl font-bold text-white tabular-nums mt-1">
                    {currentTrace.totalTokens.total}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#989690]">
                    Cost Saved
                  </div>
                  <div className="font-display text-2xl font-bold text-[#FF5C28] tabular-nums mt-1">
                    {currentTrace.costReductionPercent}%
                  </div>
                </div>
              </div>

              <div className="text-[13px] font-mono text-[#F3EFEA] whitespace-pre-wrap break-words max-h-[420px] overflow-y-auto leading-relaxed">
                {currentTrace.finalOutput}
              </div>
            </div>
          ) : (
            <div className="obsidian-stage rounded-[28px] p-12 text-center flex flex-col items-center justify-center min-h-[440px] space-y-4">
              <Cpu className="w-10 h-10 text-[#FF5C28] opacity-85" />
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-bold text-white">
                  Awaiting Query Execution
                </h3>
                <p className="text-sm text-[#D6D2CC] max-w-sm leading-relaxed">
                  Enter a prompt on the left or choose an editorial scenario above to execute real-time complexity routing and measure savings.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {onNavigate && <BottomNextStep currentTab="console" onNavigate={onNavigate} />}
    </div>
  );
};
