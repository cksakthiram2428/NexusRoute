import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  calculateCost,
  estimateTokenCount,
  FLAGSHIP_MODEL_ID,
  getModelSpec,
  SUPPORTED_MODELS,
} from '../lib/pricing';
import { evaluatePrivacyGuard, preprocessForCloudInference, rehydratePiiText } from '../lib/pii';
import type { ModelHealthStatus, RoutingPolicyConfig } from '../types/router';

export interface ProviderExecutionResult {
  text: string;
  modelId: string;
  latencyMs: number;
  tokens: { input: number; output: number; total: number };
  cost: number;
  localComputeCostUsd: number;
  cloudSpendUsd: number;
  usageSource: 'provider_reported' | 'estimated';
  fallbackUsed: boolean;
  fallbackReason?: string;
}

export class ProviderExecutionError extends Error {
  code:
    | 'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE'
    | 'PRIVACY_UNTRUSTED_LOCAL_ENDPOINT'
    | 'CIRCUIT_OPEN'
    | 'PROVIDER_UNAVAILABLE'
    | 'PROVIDER_TIMEOUT'
    | 'SSRF_BLOCKED';
  statusCode: number;
  details?: string;

  constructor(
    code: ProviderExecutionError['code'],
    message: string,
    statusCode = 503,
    details?: string
  ) {
    super(message);
    this.name = 'ProviderExecutionError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Strict URL validation preventing SSRF against metadata endpoints and unsafe schemes.
 * Allows loopback/LAN addresses ONLY when explicitly designated as a trusted local Ollama endpoint.
 */
export function validateProviderEndpoint(
  rawUrl: string,
  options: { allowLocalLoopback?: boolean } = {}
): { safe: boolean; reason?: string; normalizedUrl?: string } {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { safe: false, reason: 'Only HTTP/HTTPS schemes are permitted.' };
    }

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

    // Always block cloud metadata endpoints & 0.0.0.0
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata' ||
      host.startsWith('169.254.') ||
      host === '0.0.0.0'
    ) {
      return { safe: false, reason: `Blocked cloud metadata or wildcard address (${host}).` };
    }

    const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    const isPrivateLan =
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local');

    if (isLoopback || isPrivateLan) {
      if (!options.allowLocalLoopback) {
        return { safe: false, reason: `Private/loopback endpoint (${host}) blocked for remote cloud providers.` };
      }
    } else if (parsed.protocol !== 'https:') {
      return { safe: false, reason: 'External non-local provider endpoints must use HTTPS.' };
    }

    return {
      safe: true,
      normalizedUrl: `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/$/, '')}`,
    };
  } catch {
    return { safe: false, reason: 'Invalid URL format.' };
  }
}

export interface CircuitStateRecord {
  failures: number;
  state: 'closed' | 'open' | 'half_open';
  openedAt: number;
  lastError?: string;
  totalErrors: number;
}

export class CircuitBreakerRegistry {
  private states = new Map<string, CircuitStateRecord>();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(failureThreshold = 3, cooldownMs = 30_000) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
  }

  getState(providerKey: string): CircuitStateRecord {
    const rec = this.states.get(providerKey) || {
      failures: 0,
      state: 'closed',
      openedAt: 0,
      totalErrors: 0,
    };
    if (rec.state === 'open' && Date.now() - rec.openedAt >= this.cooldownMs) {
      rec.state = 'half_open';
      this.states.set(providerKey, rec);
    }
    return rec;
  }

  isOpen(providerKey: string): boolean {
    return this.getState(providerKey).state === 'open';
  }

  recordSuccess(providerKey: string) {
    const prev = this.getState(providerKey);
    this.states.set(providerKey, {
      failures: 0,
      state: 'closed',
      openedAt: 0,
      totalErrors: prev.totalErrors,
      lastError: prev.lastError,
    });
  }

  recordFailure(providerKey: string, errorMessage: string) {
    const prev = this.getState(providerKey);
    const failures = prev.failures + 1;
    const shouldOpen = failures >= this.failureThreshold;
    this.states.set(providerKey, {
      failures,
      state: shouldOpen ? 'open' : 'closed',
      openedAt: shouldOpen ? Date.now() : prev.openedAt,
      lastError: errorMessage.slice(0, 220),
      totalErrors: prev.totalErrors + 1,
    });
  }

  resetAll() {
    this.states.clear();
  }
}

export const providerCircuitBreakers = new CircuitBreakerRegistry(3, 30_000);

/**
 * Simple bounded concurrency semaphore so parallel subtask waves respect max concurrent provider calls.
 */
export class ConcurrencyLimiter {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(private readonly maxConcurrent = 6) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

export const globalProviderLimiter = new ConcurrencyLimiter(6);

export interface OllamaProbeResult {
  reachable: boolean;
  endpoint: string;
  latencyMs: number;
  installedModels: string[];
  errorMessage?: string;
}

export async function probeLocalOllama(
  ollamaUrl: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 60_000
): Promise<OllamaProbeResult> {
  const endpoint = ollamaUrl || process.env.LOCAL_OLLAMA_URL || 'http://localhost:11434';
  const validation = validateProviderEndpoint(endpoint, { allowLocalLoopback: true });
  if (!validation.safe || !validation.normalizedUrl) {
    return {
      reachable: false,
      endpoint,
      latencyMs: 0,
      installedModels: [],
      errorMessage: validation.reason || 'Blocked Ollama endpoint',
    };
  }

  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(`${validation.normalizedUrl}/api/tags`, {
      method: 'GET',
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return {
        reachable: false,
        endpoint: validation.normalizedUrl,
        latencyMs,
        installedModels: [],
        errorMessage: `Ollama HTTP ${res.status}`,
      };
    }
    const payload = (await res.json()) as { models?: Array<{ name?: string }> };
    const installedModels = (payload.models || [])
      .map((m) => m.name || '')
      .filter(Boolean);

    return {
      reachable: true,
      endpoint: validation.normalizedUrl,
      latencyMs,
      installedModels,
    };
  } catch (err: any) {
    return {
      reachable: false,
      endpoint: validation.normalizedUrl,
      latencyMs: Date.now() - started,
      installedModels: [],
      errorMessage:
        err?.name === 'AbortError'
          ? 'Ollama probe timed out (not running on configured endpoint)'
          : err?.message || 'Unable to connect to local Ollama runtime',
    };
  } finally {
    clearTimeout(timeout);
  }
}

function resolveOllamaTag(modelId: string, installedModels: string[]): string | null {
  const spec = getModelSpec(modelId);
  const preferred = (spec.providerModelName || modelId.replace(/^local-/, '').replace(/-(\d)/, ':$1')).toLowerCase();

  const exact = installedModels.find((m) => m.toLowerCase() === preferred);
  if (exact) return exact;

  const prefix = preferred.split(':')[0];
  const familyMatch = installedModels.find((m) => m.toLowerCase().startsWith(prefix));
  if (familyMatch) return familyMatch;

  return installedModels.length > 0 ? installedModels[0] : null;
}

export async function getFleetHealthStatus(params: {
  ollamaUrl: string;
  trustedLocalEndpoint?: boolean;
  ai: GoogleGenAI | null;
  fetchFn?: typeof fetch;
}): Promise<{
  fleetHealth: 'optimal' | 'degraded' | 'local_offline';
  activeCount: number;
  totalCount: number;
  ollamaProbe: OllamaProbeResult;
  statuses: ModelHealthStatus[];
}> {
  const ollamaProbe = await probeLocalOllama(params.ollamaUrl, params.fetchFn);
  const hasGemini = Boolean(params.ai && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const hasExternalFlagship = Boolean(
    process.env.FLAGSHIP_PROVIDER_URL && process.env.FLAGSHIP_PROVIDER_API_KEY
  );
  const now = new Date().toISOString();

  const statuses: ModelHealthStatus[] = SUPPORTED_MODELS.map((m) => {
    const breaker = providerCircuitBreakers.getState(m.isLocal ? 'local_ollama' : m.id);
    if (m.isLocal) {
      const matchedTag = ollamaProbe.reachable
        ? resolveOllamaTag(m.id, ollamaProbe.installedModels)
        : null;
      const modelExactAvailable =
        ollamaProbe.reachable &&
        Boolean(
          ollamaProbe.installedModels.find((t) =>
            t.toLowerCase().startsWith((m.providerModelName || '').split(':')[0])
          )
        );
      const online = ollamaProbe.reachable && Boolean(matchedTag) && breaker.state !== 'open';
      return {
        modelId: m.id,
        name: m.name,
        provider: m.provider,
        tier: m.tier,
        status: online ? (modelExactAvailable ? 'online' : 'degraded') : 'offline',
        available: online,
        latencyMs: ollamaProbe.latencyMs,
        throughputTokensPerSec: online ? 85 : 0,
        uptimePercent: online ? 100 : 0,
        lastChecked: now,
        egressMode: params.trustedLocalEndpoint !== false ? 'Local Edge (Trusted)' : 'Local Edge',
        isLocal: true,
        circuitState: breaker.state,
        detectedModels: ollamaProbe.installedModels,
        errorMessage: !ollamaProbe.reachable
          ? ollamaProbe.errorMessage
          : !modelExactAvailable
          ? `Model tag ${m.providerModelName || m.id} not pulled in Ollama`
          : undefined,
      };
    }

    const cloudAvailable = (hasGemini || (m.tier === 'cloud_flagship' && hasExternalFlagship)) && breaker.state !== 'open';
    return {
      modelId: m.id,
      name: m.name,
      provider: m.provider,
      tier: m.tier,
      status: breaker.state === 'open' ? 'degraded' : cloudAvailable ? 'online' : 'offline',
      available: cloudAvailable,
      latencyMs: m.latencyAvgMs,
      throughputTokensPerSec: m.tier === 'cloud_lite' ? 220 : m.tier === 'cloud_standard' ? 150 : 90,
      uptimePercent: breaker.state === 'open' ? 85 : cloudAvailable ? 99.9 : 0,
      lastChecked: now,
      egressMode: 'TLS 1.3 Cloud',
      isLocal: false,
      circuitState: breaker.state,
      errorMessage: !cloudAvailable
        ? breaker.state === 'open'
          ? `Circuit open: ${breaker.lastError || 'recent failures'}`
          : 'GEMINI_API_KEY not configured on server'
        : undefined,
    };
  });

  const activeCount = statuses.filter((s) => s.status === 'online' || s.status === 'degraded').length;
  const anyLocalOnline = statuses.some((s) => s.isLocal && s.available);
  const fleetHealth =
    activeCount === statuses.length
      ? 'optimal'
      : anyLocalOnline
      ? 'degraded'
      : 'local_offline';

  return {
    fleetHealth,
    activeCount,
    totalCount: statuses.length,
    ollamaProbe,
    statuses,
  };
}

export interface ProviderAdapters {
  callLocal?: (params: {
    prompt: string;
    modelId: string;
    ollamaUrl: string;
    systemInstruction?: string;
    timeoutMs: number;
  }) => Promise<{ text: string; inputTokens?: number; outputTokens?: number }>;
  callCloud?: (params: {
    prompt: string;
    modelId: string;
    systemInstruction?: string;
    timeoutMs: number;
  }) => Promise<{ text: string; inputTokens?: number; outputTokens?: number }>;
}

async function withTimeoutAndRetry<T>(
  fn: () => Promise<T>,
  retries: number,
  baseDelayMs = 250
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const jitter = Math.floor(Math.random() * 120);
        await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt) + jitter));
      }
    }
  }
  throw lastErr;
}

async function defaultCallLocalOllama(params: {
  prompt: string;
  modelId: string;
  ollamaUrl: string;
  systemInstruction?: string;
  timeoutMs: number;
}): Promise<{ text: string; inputTokens?: number; outputTokens?: number }> {
  const probe = await probeLocalOllama(params.ollamaUrl, fetch, Math.max(60_000, params.timeoutMs));
  if (!probe.reachable) {
    throw new ProviderExecutionError(
      'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE',
      `Local Ollama runtime unreachable at ${probe.endpoint}: ${probe.errorMessage || 'connection refused'}.`,
      503
    );
  }

  const targetTag = resolveOllamaTag(params.modelId, probe.installedModels);
  if (!targetTag) {
    throw new ProviderExecutionError(
      'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE',
      `Local Ollama is online at ${probe.endpoint}, but no local models are installed. Run "ollama pull qwen2.5:3b" or "ollama pull llama3.2:3b".`,
      503
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const res = await fetch(`${probe.endpoint}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: targetTag,
        prompt: params.systemInstruction
          ? `${params.systemInstruction}\n\n${params.prompt}`
          : params.prompt,
        stream: false,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Ollama generate HTTP ${res.status}: ${errBody.slice(0, 160)}`);
    }

    const data = (await res.json()) as {
      response?: string;
      prompt_eval_count?: number;
      eval_count?: number;
    };

    return {
      text: (data.response || '').trim(),
      inputTokens: typeof data.prompt_eval_count === 'number' ? data.prompt_eval_count : undefined,
      outputTokens: typeof data.eval_count === 'number' ? data.eval_count : undefined,
    };
  } catch (err: any) {
    if (err instanceof ProviderExecutionError) throw err;
    if (err?.name === 'AbortError') {
      throw new ProviderExecutionError(
        'PROVIDER_TIMEOUT',
        `Local Ollama timed out after ${params.timeoutMs}ms.`,
        504
      );
    }
    throw new ProviderExecutionError(
      'PROVIDER_UNAVAILABLE',
      err?.message || 'Local Ollama execution failed.',
      503
    );
  } finally {
    clearTimeout(timer);
  }
}

async function callConfiguredExternalFlagship(params: {
  prompt: string;
  systemInstruction?: string;
  timeoutMs: number;
}): Promise<{ text: string; inputTokens?: number; outputTokens?: number } | null> {
  const endpoint = process.env.FLAGSHIP_PROVIDER_URL;
  const apiKey = process.env.FLAGSHIP_PROVIDER_API_KEY;
  const modelName = process.env.FLAGSHIP_MODEL_ID;
  if (!endpoint || !apiKey || !modelName) return null;

  const urlCheck = validateProviderEndpoint(endpoint, { allowLocalLoopback: false });
  if (!urlCheck.safe || !urlCheck.normalizedUrl) {
    throw new ProviderExecutionError(
      'SSRF_BLOCKED',
      `Configured FLAGSHIP_PROVIDER_URL rejected: ${urlCheck.reason}`,
      400
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const res = await fetch(urlCheck.normalizedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelName,
        messages: [
          ...(params.systemInstruction ? [{ role: 'system', content: params.systemInstruction }] : []),
          { role: 'user', content: params.prompt },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`External Flagship HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    return {
      text: data.choices?.[0]?.message?.content?.trim() || '',
      inputTokens: data.usage?.prompt_tokens,
      outputTokens: data.usage?.completion_tokens,
    };
  } finally {
    clearTimeout(timer);
  }
}

const UNSUPPORTED_OR_DEPRECATED_MODELS = new Set([
  'gemini-3.1-pro-preview',
  'gemini-3.1-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export function resolveActiveGeminiModel(modelId: string): {
  model: string;
  thinkingLevel?: ThinkingLevel;
} {
  const cleanOverride = (raw: string | undefined, fallback: string): string => {
    const trimmed = (raw || '').trim();
    if (!trimmed || UNSUPPORTED_OR_DEPRECATED_MODELS.has(trimmed)) {
      return fallback;
    }
    return trimmed;
  };

  if (modelId === FLAGSHIP_MODEL_ID) {
    const model = cleanOverride(process.env.GEMINI_FLAGSHIP_MODEL, 'gemini-4-hydrogen');
    const supportsXHigh = model === 'gemini-4-hydrogen' || model === 'gemini-4-neon';
    return {
      model,
      thinkingLevel: supportsXHigh ? ThinkingLevel.XHIGH : undefined,
    };
  }

  if (modelId === 'gemini-3.1-flash-lite') {
    return {
      model: cleanOverride(process.env.GEMINI_LITE_MODEL, 'gemini-3.5-flash-lite'),
    };
  }

  return {
    model: cleanOverride(process.env.GEMINI_STANDARD_MODEL, 'gemini-4-hydrogen'),
  };
}

async function defaultCallCloud(
  ai: GoogleGenAI | null,
  params: {
    prompt: string;
    modelId: string;
    systemInstruction?: string;
    timeoutMs: number;
  }
): Promise<{ text: string; inputTokens?: number; outputTokens?: number }> {
  if (params.modelId === FLAGSHIP_MODEL_ID && process.env.FLAGSHIP_PROVIDER_URL && process.env.FLAGSHIP_PROVIDER_API_KEY) {
    const ext = await callConfiguredExternalFlagship(params);
    if (ext) return ext;
  }

  if (!ai) {
    throw new ProviderExecutionError(
      'PROVIDER_UNAVAILABLE',
      'Cloud provider is not configured: GEMINI_API_KEY is missing.',
      503
    );
  }

  const resolved = resolveActiveGeminiModel(params.modelId);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const response = await ai.models.generateContent({
      model: resolved.model,
      contents: params.prompt,
      config: {
        abortSignal: controller.signal,
        ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
        ...(resolved.thinkingLevel
          ? { thinkingConfig: { thinkingLevel: resolved.thinkingLevel } }
          : {}),
      },
    });

    const meta = (response as any).usageMetadata;
    return {
      text: (response.text || '').trim(),
      inputTokens: typeof meta?.promptTokenCount === 'number' ? meta.promptTokenCount : undefined,
      outputTokens:
        typeof meta?.candidatesTokenCount === 'number' ? meta.candidatesTokenCount : undefined,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ProviderExecutionError(
        'PROVIDER_TIMEOUT',
        `Cloud model ${params.modelId} timed out after ${params.timeoutMs}ms.`,
        504
      );
    }
    throw new ProviderExecutionError(
      'PROVIDER_UNAVAILABLE',
      err?.message || `Cloud model ${params.modelId} request failed.`,
      502
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executes a prompt against the chosen local or cloud model with:
 * - Zero-Egress Privacy Guard enforcement (NEVER routes sensitive payloads to cloud or falls back to cloud)
 * - Timeouts, exponential retries, circuit breakers, concurrency limiter
 * - Real provider token metering when available
 */
export async function executeModelWithReliability(params: {
  prompt: string;
  modelId: string;
  policy: RoutingPolicyConfig;
  ai: GoogleGenAI | null;
  systemInstruction?: string;
  adapters?: ProviderAdapters;
}): Promise<ProviderExecutionResult> {
  const { prompt, policy, ai, systemInstruction, adapters } = params;
  let targetModelId = params.modelId;
  let targetSpec = getModelSpec(targetModelId);

  const privacyGuard = evaluatePrivacyGuard(prompt, {
    privacyStrictLocal: policy.privacyStrictLocal,
  });

  // Strict privacy enforcement: block any cloud execution & verify trusted local endpoint
  if (privacyGuard.sensitive && !targetSpec.isLocal) {
    targetModelId = policy.localModelId || 'local-qwen-2.5-3b';
    targetSpec = getModelSpec(targetModelId);
  }

  if (privacyGuard.sensitive && policy.trustedLocalEndpoint === false) {
    throw new ProviderExecutionError(
      'PRIVACY_UNTRUSTED_LOCAL_ENDPOINT',
      'Sensitive data detected, but the configured local endpoint is not marked trusted. Cloud fallback is blocked by Zero-Egress Privacy Guard.',
      403,
      privacyGuard.reasons.join('; ')
    );
  }

  const timeoutMs = Math.max(60_000, Math.min(120_000, policy.latencyBudgetMs || 60_000));
  const started = Date.now();

  const runLocal = async (mid: string) => {
    if (providerCircuitBreakers.isOpen('local_ollama') && !adapters?.callLocal) {
      throw new ProviderExecutionError(
        'CIRCUIT_OPEN',
        'Local Ollama circuit breaker is temporarily open due to repeated failures.',
        503
      );
    }
    const localFn = adapters?.callLocal || defaultCallLocalOllama;
    try {
      const res = await globalProviderLimiter.run(() =>
        withTimeoutAndRetry(
          () =>
            localFn({
              prompt,
              modelId: mid,
              ollamaUrl: policy.customOllamaUrl || process.env.LOCAL_OLLAMA_URL || 'http://localhost:11434',
              systemInstruction,
              timeoutMs: Math.max(60_000, timeoutMs),
            }),
          1
        )
      );
      providerCircuitBreakers.recordSuccess('local_ollama');
      return res;
    } catch (err: any) {
      providerCircuitBreakers.recordFailure('local_ollama', err?.message || 'Local failure');
      throw err;
    }
  };

  const runCloud = async (mid: string) => {
    if (privacyGuard.sensitive) {
      throw new ProviderExecutionError(
        'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE',
        'Cloud execution blocked by Zero-Egress Privacy Guard.',
        403
      );
    }
    if (providerCircuitBreakers.isOpen(mid) && !adapters?.callCloud) {
      throw new ProviderExecutionError(
        'CIRCUIT_OPEN',
        `Circuit breaker open for ${mid}.`,
        503
      );
    }

    // Mandatory pre-cloud anonymization for residual email/phone if prompt wasn't locked
    const scrubbed = preprocessForCloudInference(prompt);
    const scrubbedSys = systemInstruction
      ? preprocessForCloudInference(systemInstruction).sanitizedText
      : undefined;

    const cloudFn =
      adapters?.callCloud ||
      ((p: { prompt: string; modelId: string; systemInstruction?: string; timeoutMs: number }) =>
        defaultCallCloud(ai, p));

    try {
      const res = await globalProviderLimiter.run(() =>
        withTimeoutAndRetry(
          () =>
            cloudFn({
              prompt: scrubbed.sanitizedText,
              modelId: mid,
              systemInstruction: scrubbedSys,
              timeoutMs,
            }),
          1
        )
      );
      providerCircuitBreakers.recordSuccess(mid);
      const restored = scrubbed.wasRedacted
        ? rehydratePiiText(res.text, scrubbed.tokenMap)
        : res.text;
      return {
        ...res,
        text: restored,
      };
    } catch (err: any) {
      providerCircuitBreakers.recordFailure(mid, err?.message || 'Cloud failure');
      throw err;
    }
  };

  try {
    const raw = targetSpec.isLocal
      ? await runLocal(targetModelId)
      : await runCloud(targetModelId);

    const inputTokens = raw.inputTokens ?? estimateTokenCount(prompt);
    const outputTokens = raw.outputTokens ?? estimateTokenCount(raw.text);
    const usageSource: 'provider_reported' | 'estimated' =
      typeof raw.inputTokens === 'number' && typeof raw.outputTokens === 'number'
        ? 'provider_reported'
        : 'estimated';

    const cost = calculateCost(
      targetModelId,
      inputTokens,
      outputTokens,
      policy.localComputeCostPer1M
    );

    return {
      text: raw.text,
      modelId: targetModelId,
      latencyMs: Date.now() - started,
      tokens: { input: inputTokens, output: outputTokens, total: inputTokens + outputTokens },
      cost,
      localComputeCostUsd: targetSpec.isLocal ? cost : 0,
      cloudSpendUsd: targetSpec.isLocal ? 0 : cost,
      usageSource,
      fallbackUsed: false,
    };
  } catch (primaryErr: any) {
    // CRITICAL PRIVACY RULE: NEVER silently fall back to cloud if prompt is sensitive!
    if (privacyGuard.sensitive) {
      throw new ProviderExecutionError(
        'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE',
        `Sensitive data detected (${privacyGuard.categories.join(', ') || 'strict local policy'}). Local inference failed (${primaryErr?.message || 'unavailable'}), and cloud fallback was refused to prevent data egress.`,
        503,
        privacyGuard.reasons.join('; ')
      );
    }

    if (!policy.enableFallbackCascade) {
      throw primaryErr;
    }

    // Non-sensitive fallback chain: Local -> Cloud Lite, or Cloud Lite -> Cloud Standard -> Flagship
    const fallbackTargetId = targetSpec.isLocal
      ? policy.cloudLiteModelId || 'gemini-3.1-flash-lite'
      : targetModelId !== FLAGSHIP_MODEL_ID
      ? FLAGSHIP_MODEL_ID
      : null;

    if (!fallbackTargetId) {
      throw primaryErr;
    }

    const fbRaw = await runCloud(fallbackTargetId);
    const fbSpec = getModelSpec(fallbackTargetId);
    const inputTokens = fbRaw.inputTokens ?? estimateTokenCount(prompt);
    const outputTokens = fbRaw.outputTokens ?? estimateTokenCount(fbRaw.text);
    const usageSource: 'provider_reported' | 'estimated' =
      typeof fbRaw.inputTokens === 'number' && typeof fbRaw.outputTokens === 'number'
        ? 'provider_reported'
        : 'estimated';
    const cost = calculateCost(
      fallbackTargetId,
      inputTokens,
      outputTokens,
      policy.localComputeCostPer1M
    );

    return {
      text: fbRaw.text,
      modelId: fallbackTargetId,
      latencyMs: Date.now() - started,
      tokens: { input: inputTokens, output: outputTokens, total: inputTokens + outputTokens },
      cost,
      localComputeCostUsd: fbSpec.isLocal ? cost : 0,
      cloudSpendUsd: fbSpec.isLocal ? 0 : cost,
      usageSource,
      fallbackUsed: true,
      fallbackReason: `${targetModelId} failed (${primaryErr?.message || 'unavailable'}); cascaded to ${fallbackTargetId}.`,
    };
  }
}
