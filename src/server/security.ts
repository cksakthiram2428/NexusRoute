import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { redactSensitiveForPersistence } from '../lib/pii';
import { validateProviderEndpoint } from './providers';

/**
 * Sliding-window per-client rate limiter middleware.
 */
export function createRateLimiter(options: { windowMs?: number; maxRequests?: number } = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const maxRequests =
    options.maxRequests ??
    Math.max(10, Number(process.env.RATE_LIMIT_MAX_RPM || 120) || 120);
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';

    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      const oldest = recent[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded (${maxRequests} requests/minute). Please retry in ${retryAfterSec}s.`,
      });
    }

    recent.push(now);
    hits.set(key, recent);

    // Occasional cleanup to bound memory
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) hits.delete(k);
      }
    }

    next();
  };
}

/**
 * Security headers compatible with iframe embedding in AI Studio preview.
 */
export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

/**
 * Strips secrets, API keys, passwords, tokens, and PII before emitting server logs.
 */
export function sanitizeForLog(message: string): string {
  return redactSensitiveForPersistence(message).sanitized.slice(0, 600);
}

// Strict Zod Request Schemas
export const AnalyzeRouteSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt must not be empty').max(32_000, 'Prompt exceeds 32,000 char limit'),
  policyOverride: z.record(z.string(), z.unknown()).optional(),
});

export const ExecuteRouteSchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt must not be empty').max(32_000, 'Prompt exceeds 32,000 char limit'),
  requestSource: z.string().trim().max(80).optional(),
  overrideModelId: z.string().trim().max(80).optional(),
  overrideReason: z.string().trim().max(300).optional(),
  policyOverride: z.record(z.string(), z.unknown()).optional(),
});

export const AbCompareSchema = z.object({
  modelAId: z.string().trim().min(1).max(80),
  modelBId: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(20_000),
  groundTruth: z.string().max(10_000).optional(),
});

export const AbVoteSchema = z.object({
  comparisonId: z.string().trim().min(1).max(120),
  vote: z.enum(['modelA', 'modelB', 'tie']),
});

export const RoutingPolicySchema = z
  .object({
    preset: z.enum(['max_savings', 'balanced', 'quality_first', 'custom']).optional(),
    localThreshold: z.number().min(5).max(85).optional(),
    cloudLiteThreshold: z.number().min(15).max(95).optional(),
    enableAutoDecomposition: z.boolean().optional(),
    privacyStrictLocal: z.boolean().optional(),
    latencyBudgetMs: z.number().min(1000).max(120000).optional(),
    enableFallbackCascade: z.boolean().optional(),
    customOllamaUrl: z
      .string()
      .trim()
      .max(300)
      .refine(
        (url) => !url || validateProviderEndpoint(url, { allowLocalLoopback: true }).safe,
        'Invalid or unsafe Ollama endpoint URL'
      )
      .optional(),
    localModelId: z.string().trim().max(80).optional(),
    cloudLiteModelId: z.string().trim().max(80).optional(),
    flagshipModelId: z.string().trim().max(80).optional(),
    baselineModelId: z.string().trim().max(80).optional(),
    trustedLocalEndpoint: z.boolean().optional(),
    mlConfidenceThreshold: z.number().min(0.1).max(0.99).optional(),
    localComputeCostPer1M: z.number().min(0.001).max(2).optional(),
    customRules: z.array(z.any()).optional(),
  })
  .passthrough();

export const CreateRuleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).optional(),
  conditionType: z.enum([
    'keyword_match',
    'regex',
    'category',
    'complexity_gte',
    'complexity_lte',
    'token_length_gt',
    'pii_detected',
  ]),
  conditionValue: z.string().max(400).optional(),
  targetModelId: z.string().trim().min(1).max(80),
  reasonTemplate: z.string().trim().max(400).optional(),
  priority: z.number().int().min(1).max(999).optional(),
  enabled: z.boolean().optional(),
});

export const TraceFeedbackSchema = z.object({
  userFeedback: z.enum(['optimal', 'underpowered', 'overpowered']).optional(),
  qualityRating: z.number().int().min(1).max(5).optional(),
});
