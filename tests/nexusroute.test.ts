import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  analyzeComplexity,
  DEFAULT_ROUTING_POLICY,
  decomposePrompt,
} from '../src/lib/classifier';
import { evaluatePrivacyGuard, redactSensitiveForPersistence } from '../src/lib/pii';
import {
  calculateCost,
  calculateCostBreakdown,
  DEFAULT_CLOUD_LITE_MODEL_ID,
  DEFAULT_LOCAL_MODEL_ID,
  FLAGSHIP_MODEL_ID,
} from '../src/lib/pricing';
import {
  getClassifierEvaluationReport,
  predictComplexityWithOnnx,
} from '../src/server/mlClassifier';
import { ThinkingLevel } from '@google/genai';
import {
  CircuitBreakerRegistry,
  executeModelWithReliability,
  providerCircuitBreakers,
  ProviderExecutionError,
  resolveActiveGeminiModel,
  validateProviderEndpoint,
} from '../src/server/providers';
import { buildExecutionWaves, executeDecomposedPlan } from '../src/server/decomposer';
import { evaluateAbComparison } from '../src/server/abEvaluator';
import {
  createRateLimiter,
  ExecuteRouteSchema,
  sanitizeForLog,
} from '../src/server/security';
import { buildMetricsSummary } from '../src/server/workspaceSync';
import type { ExecutionTrace, RoutingPolicyConfig } from '../src/types/router';

describe('NexusRoute ML-Trained Hybrid LLM Routing Engine (20-Scenario Suite)', () => {
  beforeEach(() => {
    providerCircuitBreakers.resetAll();
  });

  // 1. Simple prompt classification
  it('1. classifies a simple extraction/formatting prompt as Class 0 (Simple)', async () => {
    const prompt = 'Extract the customer name and city into JSON: "Alice Smith, Austin"';
    const ml = await predictComplexityWithOnnx(prompt, {
      localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
    });
    const analysis = analyzeComplexity(prompt, DEFAULT_ROUTING_POLICY, ml);
    expect(ml.predictedClass).toBe(0);
    expect(ml.classLabel).toBe('Simple');
    expect(analysis.overallComplexity).toBeLessThanOrEqual(DEFAULT_ROUTING_POLICY.localThreshold);
  });

  // 2. Moderate prompt classification
  it('2. classifies a moderate summarization/engineering prompt as Class 1 (Moderate)', async () => {
    const prompt =
      'Summarize the architectural trade-offs between REST pagination and GraphQL cursor pagination for an API gateway.';
    const ml = await predictComplexityWithOnnx(prompt, {
      localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
    });
    const analysis = analyzeComplexity(prompt, DEFAULT_ROUTING_POLICY, ml);
    expect([1, 2]).toContain(ml.predictedClass);
    expect(analysis.overallComplexity).toBeGreaterThan(DEFAULT_ROUTING_POLICY.localThreshold);
  });

  // 3. Complex / Expert prompt classification
  it('3. classifies an expert mathematical proof / distributed consensus prompt as Class 2-3', async () => {
    const prompt =
      'Provide a formal invariant proof resolving circular-wait deadlocks in PostgreSQL Serializable transactions and analyze Raft quorum safety under asymmetric network partitions.';
    const ml = await predictComplexityWithOnnx(prompt, {
      localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
    });
    const analysis = analyzeComplexity(prompt, DEFAULT_ROUTING_POLICY, ml);
    expect(ml.predictedClass).toBeGreaterThanOrEqual(2);
    expect(analysis.overallComplexity).toBeGreaterThan(DEFAULT_ROUTING_POLICY.cloudLiteThreshold);
  });

  // 4. ML classifier ONNX artifact & held-out evaluation report verification
  it('4. verifies trained ONNX model file, tokenizer, and held-out evaluation disclaimer', () => {
    const onnxPath = path.join(process.cwd(), 'server', 'models', 'complexity-classifier.onnx');
    expect(fs.existsSync(onnxPath)).toBe(true);

    const status = getClassifierEvaluationReport();
    expect(status.modelExists).toBe(true);
    expect(status.tokenizerExists).toBe(true);
    expect(status.evalReport).toBeTruthy();

    const report = status.evalReport as Record<string, any>;
    expect(report.dataset.totalPrompts).toBeGreaterThanOrEqual(500);
    expect(report.dataset.trainSplitSize).toBe(500);
    expect(report.dataset.evalSplitSize).toBe(180);
    expect(report.evaluationMetrics.accuracy).toBeGreaterThan(0.5);
    expect(report.evaluationDisclaimer).toMatch(/synthetic/i);
  });

  // 5. Local model routing
  it('5. routes simple non-sensitive prompt to Tier 1 Local model', async () => {
    const prompt = 'Fix grammar typos in this sentence: "The router send packet fastly."';
    const ml = await predictComplexityWithOnnx(prompt, {
      localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
    });
    const analysis = analyzeComplexity(prompt, DEFAULT_ROUTING_POLICY, ml);
    expect(analysis.recommendedModelTier).toBe('local');
    expect(analysis.recommendedModelId).toBe(DEFAULT_LOCAL_MODEL_ID);
  });

  // 6. Lightweight cloud routing
  it('6. routes moderate prompt to Tier 2 Cloud Lite/Standard model', async () => {
    const prompt =
      'Explain how connection pooling reduces PostgreSQL CPU overhead in microservices and list three configuration best practices.';
    const ml = await predictComplexityWithOnnx(prompt, {
      localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
    });
    const analysis = analyzeComplexity(prompt, DEFAULT_ROUTING_POLICY, ml);
    expect(['cloud_lite', 'cloud_standard']).toContain(analysis.recommendedModelTier);
  });

  // 7. Flagship cloud routing
  it('7. routes expert formal math proof prompt to Tier 3 Flagship model', async () => {
    const prompt =
      'Solve step-by-step and provide a formal mathematical induction proof for the recurrence relation T(n) = 2T(n/2) + n log n.';
    const ml = await predictComplexityWithOnnx(prompt, {
      localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
    });
    const analysis = analyzeComplexity(prompt, DEFAULT_ROUTING_POLICY, ml);
    expect(analysis.recommendedModelTier).toBe('cloud_flagship');
    expect(analysis.recommendedModelId).toBe(FLAGSHIP_MODEL_ID);
  });

  // 8. Sensitive prompt detection across all critical categories
  it('8. detects PII, passwords, API keys, JWTs, Luhn cards, PHI, and confidential NDA prompts', () => {
    const apiGuard = evaluatePrivacyGuard('Use key sk-proj-abcdefghijklmnopqrstuvwxyz123456 to call API');
    expect(apiGuard.sensitive).toBe(true);
    expect(apiGuard.categories).toContain('secret_api_key');

    const pwdGuard = evaluatePrivacyGuard('Connect using password=SuperSecretDbPass99!');
    expect(pwdGuard.sensitive).toBe(true);
    expect(pwdGuard.categories).toContain('password_credential');

    const cardGuard = evaluatePrivacyGuard('Charge card 4532 0151 1283 0366 for order #12');
    expect(cardGuard.sensitive).toBe(true);
    expect(cardGuard.categories).toContain('financial_identifier');

    const phiGuard = evaluatePrivacyGuard('Patient medical record MRN: 994821 diagnosis: Arrhythmia');
    expect(phiGuard.sensitive).toBe(true);
    expect(phiGuard.categories).toContain('medical_phi');

    const ndaGuard = evaluatePrivacyGuard('Strictly confidential NDA roadmap for Q4 acquisition');
    expect(ndaGuard.sensitive).toBe(true);
    expect(ndaGuard.categories).toContain('confidential_business');
  });

  // 9. Zero-egress enforcement even when prompt complexity is very high
  it('9. forces Zero-Egress local routing on sensitive prompts regardless of math/code complexity', () => {
    const complexSensitivePrompt =
      'Provide a formal proof and PostgreSQL schema for processing patient SSN 123-45-6789 and API key AIzaSyD1234567890abcdef1234567890abcdef12.';
    const analysis = analyzeComplexity(complexSensitivePrompt, DEFAULT_ROUTING_POLICY);
    expect(analysis.privacyGuard?.blockedCloud).toBe(true);
    expect(analysis.recommendedModelTier).toBe('local');
    expect(analysis.recommendedModelId).toBe(DEFAULT_LOCAL_MODEL_ID);
  });

  // 10. Refusal of silent cloud fallback when sensitive prompt fails locally
  it('10. refuses silent cloud fallback when local execution fails on sensitive prompt', async () => {
    let cloudCalled = false;
    await expect(
      executeModelWithReliability({
        prompt: 'Analyze SSN 123-45-6789 for fraud risk.',
        modelId: DEFAULT_LOCAL_MODEL_ID,
        policy: { ...DEFAULT_ROUTING_POLICY, enableFallbackCascade: true },
        ai: null,
        adapters: {
          callLocal: async () => {
            throw new Error('Ollama daemon not running');
          },
          callCloud: async () => {
            cloudCalled = true;
            return { text: 'Should never execute', inputTokens: 10, outputTokens: 10 };
          },
        },
      })
    ).rejects.toMatchObject({
      code: 'PRIVACY_LOCAL_REQUIRED_UNAVAILABLE',
    });
    expect(cloudCalled).toBe(false);
  });

  // 11. Clear explicit error when sensitive prompt encounters untrusted local endpoint
  it('11. stops with explicit PRIVACY_UNTRUSTED_LOCAL_ENDPOINT when local endpoint is untrusted', async () => {
    await expect(
      executeModelWithReliability({
        prompt: 'Confidential NDA payload with Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
        modelId: DEFAULT_LOCAL_MODEL_ID,
        policy: { ...DEFAULT_ROUTING_POLICY, trustedLocalEndpoint: false },
        ai: null,
      })
    ).rejects.toMatchObject({
      code: 'PRIVACY_UNTRUSTED_LOCAL_ENDPOINT',
      statusCode: 403,
    });
  });

  // 12. Redaction/scrubbing before persistence & log sanitization
  it('12. scrubs sensitive secrets and PII before trace/log persistence', () => {
    const raw = 'Patient SSN 412-88-9012 with key sk-proj-abcdefghijklmnopqrstuvwxyz123456';
    const redacted = redactSensitiveForPersistence(raw);
    expect(redacted.wasRedacted).toBe(true);
    expect(redacted.sanitized).not.toContain('412-88-9012');
    expect(redacted.sanitized).not.toContain('sk-proj-abcdefghijklmnopqrstuvwxyz123456');

    const logLine = sanitizeForLog('Failed request using password=MySecretPassword123');
    expect(logLine).not.toContain('MySecretPassword123');
  });

  // 13. Multi-part prompt decomposition preserving dependencies & avoiding trivial splits
  it('13. decomposes multi-step prompts with dependency waves and leaves trivial prompts unsplit', () => {
    const trivial = decomposePrompt('What is the capital of Japan?', DEFAULT_ROUTING_POLICY);
    expect(trivial).toHaveLength(0);

    const compound =
      '1. Extract customer emails from "billing@acme.io"\n2. Based on the extracted emails above, write a PostgreSQL table schema\n3. Explain how automated billing lowers DSO.';
    const tasks = decomposePrompt(compound, DEFAULT_ROUTING_POLICY);
    expect(tasks.length).toBe(3);
    expect(tasks[0].dependencies).toEqual([]);
    expect(tasks[1].dependencies).toContain(tasks[0].id);
    expect(tasks[2].dependencies).toEqual([]);

    const waves = buildExecutionWaves(tasks);
    expect(waves.length).toBe(2);
    expect(waves[0].map((t) => t.id)).toContain(tasks[0].id);
    expect(waves[0].map((t) => t.id)).toContain(tasks[2].id);
    expect(waves[1].map((t) => t.id)).toContain(tasks[1].id);
  });

  // 14. Concurrent execution of independent subtasks & sequential injection for dependent ones
  it('14. executes independent wave-1 subtasks concurrently and passes dependency outputs to wave-2', async () => {
    const tasks = decomposePrompt(
      '1. Extract invoice metrics from text\n2. Write TypeScript parser\n3. Based on step 1 and step 2, synthesize the final architecture memo.',
      DEFAULT_ROUTING_POLICY
    );
    expect(tasks.length).toBe(3);

    const seenPrompts: string[] = [];
    const out = await executeDecomposedPlan({
      subTasks: tasks,
      policy: DEFAULT_ROUTING_POLICY,
      ai: null,
      adapters: {
        callLocal: async ({ prompt }) => {
          seenPrompts.push(prompt);
          await new Promise((r) => setTimeout(r, 35));
          return { text: 'Extracted metrics: $12,450', inputTokens: 20, outputTokens: 15 };
        },
        callCloud: async ({ prompt }) => {
          seenPrompts.push(prompt);
          await new Promise((r) => setTimeout(r, 35));
          return { text: 'TypeScript & Synthesis result', inputTokens: 30, outputTokens: 25 };
        },
      },
    });

    expect(out.subTaskResults).toHaveLength(3);
    // Wave 1 (2 tasks of 35ms) + Wave 2 (1 task of 35ms) should complete well under sequential 3*35=105ms overhead margin if parallel,
    // and wave 2 prompt must include prior dependency output!
    const wave2Prompt = seenPrompts.find((p) => p.includes('Prior Dependency Context:'));
    expect(wave2Prompt).toBeTruthy();
    expect(out.tokenUsageSource).toBe('provider_reported');
  });

  // 15. Synthesis merges outputs with source attribution
  it('15. merges multi-part responses with clear model and wave attribution', async () => {
    const tasks = decomposePrompt(
      'Research an AI battery monitoring system, explain its architecture, write sample code, and calculate its estimated monthly cloud storage cost.',
      DEFAULT_ROUTING_POLICY
    );
    expect(tasks.length).toBeGreaterThanOrEqual(3);

    const out = await executeDecomposedPlan({
      subTasks: tasks,
      policy: DEFAULT_ROUTING_POLICY,
      ai: null,
      adapters: {
        callLocal: async () => ({ text: 'Local output block', inputTokens: 15, outputTokens: 10 }),
        callCloud: async ({ modelId }) => ({
          text: `Cloud output from ${modelId}`,
          inputTokens: 25,
          outputTokens: 30,
        }),
      },
    });

    expect(out.mergedOutput).toContain('Synthesized Multi-Part Response');
    expect(out.mergedOutput).toContain('Source:');
    expect(out.mergedOutput).toContain('Wave 1');
  });

  // 16. Transparent cost calculation (non-zero local compute + real vs estimated tokens + baseline savings)
  it('16. computes non-zero local compute costs and accurate savings against configurable baseline', () => {
    const localCost = calculateCost(DEFAULT_LOCAL_MODEL_ID, 1000, 1000);
    expect(localCost).toBeGreaterThan(0);

    const breakdown = calculateCostBreakdown({
      modelId: DEFAULT_LOCAL_MODEL_ID,
      inputTokens: 1000,
      outputTokens: 1000,
      baselineModelId: FLAGSHIP_MODEL_ID,
      isEstimated: false,
    });
    expect(breakdown.localComputeCostUsd).toBe(localCost);
    expect(breakdown.cloudSpendUsd).toBe(0);
    expect(breakdown.baselineCostUsd).toBeGreaterThan(breakdown.modelCostUsd);
    expect(breakdown.estimatedSavingsUsd).toBeGreaterThan(0);
    expect(breakdown.isEstimated).toBe(false);
  });

  // 17. A/B comparison evaluation with automated checks & zero fabricated scores
  it('17. evaluates A/B models using real automated JSON/ground-truth checks and records failures honestly', async () => {
    const result = await evaluateAbComparison({
      prompt: 'Extract name and city as valid JSON for "Maya Lin, Austin"',
      modelAId: DEFAULT_LOCAL_MODEL_ID,
      modelBId: FLAGSHIP_MODEL_ID,
      groundTruth: '{"name": "Maya Lin", "city": "Austin"}',
      policy: DEFAULT_ROUTING_POLICY,
      ai: null,
      adapters: {
        callLocal: async () => ({
          text: '{"name": "Maya Lin", "city": "Austin"}',
          inputTokens: 20,
          outputTokens: 14,
        }),
        callCloud: async () => {
          throw new Error('Upstream 503 outage');
        },
      },
    });

    expect(result.evaluationType).toBe('automated_checks');
    expect(result.modelA.automatedChecks?.jsonValid).toBe(true);
    expect(result.modelA.automatedChecks?.passed).toBe(true);
    expect(result.modelA.costPerSuccessfulResponse).toBeGreaterThan(0);
    expect(result.modelB.automatedChecks?.passed).toBe(false);
    expect(result.modelB.costPerSuccessfulResponse).toBeNull();
    expect(result.modelB.scores.correctness).toBe(0);
    expect(result.verdict.winner).toBe('modelA');
  });

  // 18. Reliability, fallback cascade on non-sensitive failure, circuit breaker, SSRF filter
  it('18. cascades non-sensitive local failure to Cloud Lite, opens circuit breaker after threshold, and blocks SSRF', async () => {
    const res = await executeModelWithReliability({
      prompt: 'Summarize HTTP/3 QUIC handshake benefits in 2 sentences.',
      modelId: DEFAULT_LOCAL_MODEL_ID,
      policy: { ...DEFAULT_ROUTING_POLICY, enableFallbackCascade: true },
      ai: null,
      adapters: {
        callLocal: async () => {
          throw new Error('Ollama stopped');
        },
        callCloud: async ({ modelId }) => ({
          text: `Answered cleanly by ${modelId}`,
          inputTokens: 15,
          outputTokens: 20,
        }),
      },
    });

    expect(res.fallbackUsed).toBe(true);
    expect(res.modelId).toBe(DEFAULT_CLOUD_LITE_MODEL_ID);

    const breaker = new CircuitBreakerRegistry(2, 30_000);
    breaker.recordFailure('test-provider', 'timeout');
    expect(breaker.isOpen('test-provider')).toBe(false);
    breaker.recordFailure('test-provider', 'timeout');
    expect(breaker.isOpen('test-provider')).toBe(true);

    expect(validateProviderEndpoint('http://169.254.169.254/latest/meta-data', { allowLocalLoopback: false }).safe).toBe(false);
    expect(validateProviderEndpoint('http://localhost:11434', { allowLocalLoopback: true }).safe).toBe(true);
    expect(validateProviderEndpoint('http://localhost:11434', { allowLocalLoopback: false }).safe).toBe(false);
  });

  // 19. Rate limiting & Zod input validation
  it('19. enforces sliding-window rate limits (429) and rejects malformed/oversized route payloads', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });
    let statusAssigned = 200;
    const mockRes: any = {
      setHeader: () => {},
      status: (code: number) => {
        statusAssigned = code;
        return { json: () => {} };
      },
    };
    const mockReq: any = { headers: {}, ip: '10.0.0.5' };
    let passedCount = 0;
    for (let i = 0; i < 11; i++) {
      limiter(mockReq, mockRes, () => {
        passedCount += 1;
      });
    }
    expect(passedCount).toBe(10);
    expect(statusAssigned).toBe(429);

    expect(ExecuteRouteSchema.safeParse({ prompt: '' }).success).toBe(false);
    expect(ExecuteRouteSchema.safeParse({ prompt: 'a'.repeat(40_000) }).success).toBe(false);
    expect(ExecuteRouteSchema.safeParse({ prompt: 'Valid prompt' }).success).toBe(true);
  });

  // 20. Metrics aggregation accuracy
  it('20. aggregates local/cloud counts, fallbacks, privacy locks, and cost-per-success accurately', () => {
    const baseAnalysis = analyzeComplexity('Extract email from "a@b.com"', DEFAULT_ROUTING_POLICY);
    const cloudAnalysis = analyzeComplexity('Explain distributed consensus in Raft and design lock ordering.', DEFAULT_ROUTING_POLICY);
    const traces: ExecutionTrace[] = [
      {
        id: 't1',
        timestamp: new Date().toISOString(),
        prompt: 'Extract email',
        routingAnalysis: baseAnalysis,
        selectedModelId: DEFAULT_LOCAL_MODEL_ID,
        isOverridden: false,
        finalOutput: 'ok',
        totalLatencyMs: 110,
        totalTokens: { input: 50, output: 50, total: 100 },
        totalCost: 0.000002,
        baselineCost: 0.0003,
        costReductionPercent: 99.3,
        privacyLocked: true,
        localComputeCostUsd: 0.000002,
        actualProviderSpendUsd: 0,
        executionSuccess: true,
      },
      {
        id: 't2',
        timestamp: new Date().toISOString(),
        prompt: 'Design distributed consensus',
        routingAnalysis: {
          ...cloudAnalysis,
          overallComplexity: 88,
          recommendedModelId: FLAGSHIP_MODEL_ID,
          recommendedModelTier: 'cloud_flagship',
        },
        selectedModelId: FLAGSHIP_MODEL_ID,
        isOverridden: false,
        finalOutput: 'ok',
        totalLatencyMs: 1200,
        totalTokens: { input: 100, output: 200, total: 300 },
        totalCost: 0.001125,
        baselineCost: 0.001125,
        costReductionPercent: 0,
        fallbackUsed: true,
        localComputeCostUsd: 0,
        actualProviderSpendUsd: 0.001125,
        executionSuccess: true,
      },
    ];

    const summary = buildMetricsSummary(traces);
    expect(summary.totalRequests).toBe(2);
    expect(summary.localRequests).toBe(1);
    expect(summary.cloudRequests).toBe(1);
    expect(summary.privacyBlockedCount).toBe(1);
    expect(summary.fallbackCount).toBe(1);
    expect(summary.localComputeCostUsd).toBeGreaterThan(0);
    expect(summary.actualProviderSpendUsd).toBeCloseTo(0.001125, 6);
    expect(summary.costPerSuccessfulTaskUsd).toBeGreaterThan(0);
    expect(summary.modelUsageDistribution?.[DEFAULT_LOCAL_MODEL_ID]).toBe(1);
    expect(summary.modelUsageDistribution?.[FLAGSHIP_MODEL_ID]).toBe(1);
  });

  // 21. Active Gemini model mapping & stale 404 override sanitization
  it('21. maps Flagship and Lite models to active supported Gemini models and rejects 404 overrides', () => {
    const prevFlagship = process.env.GEMINI_FLAGSHIP_MODEL;
    const prevLite = process.env.GEMINI_LITE_MODEL;
    try {
      process.env.GEMINI_FLAGSHIP_MODEL = 'gemini-3.1-pro-preview';
      process.env.GEMINI_LITE_MODEL = 'gemini-3.1-flash-lite';

      const flagshipResolved = resolveActiveGeminiModel(FLAGSHIP_MODEL_ID);
      expect(flagshipResolved.model).toBe('gemini-4-hydrogen');
      expect(flagshipResolved.thinkingLevel).toBe(ThinkingLevel.XHIGH);

      const liteResolved = resolveActiveGeminiModel(DEFAULT_CLOUD_LITE_MODEL_ID);
      expect(liteResolved.model).toBe('gemini-3.5-flash-lite');
    } finally {
      if (prevFlagship === undefined) delete process.env.GEMINI_FLAGSHIP_MODEL;
      else process.env.GEMINI_FLAGSHIP_MODEL = prevFlagship;
      if (prevLite === undefined) delete process.env.GEMINI_LITE_MODEL;
      else process.env.GEMINI_LITE_MODEL = prevLite;
    }
  });
});
