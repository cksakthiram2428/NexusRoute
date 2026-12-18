import { ModelSpec } from '../types/router';

export const DEFAULT_LOCAL_COMPUTE_INPUT_PER_1M = 0.015; // Amortized local GPU/electricity/infra ($0.015 / 1M tokens)
export const DEFAULT_LOCAL_COMPUTE_OUTPUT_PER_1M = 0.03;

export const SUPPORTED_MODELS: ModelSpec[] = [
  {
    id: 'local-qwen-2.5-3b',
    name: 'Qwen 2.5 3B (Ollama / Local)',
    provider: 'Local / Edge',
    tier: 'local',
    inputCostPer1M: DEFAULT_LOCAL_COMPUTE_INPUT_PER_1M,
    outputCostPer1M: DEFAULT_LOCAL_COMPUTE_OUTPUT_PER_1M,
    latencyAvgMs: 130,
    reasoningCapability: 64,
    maxContext: 32768,
    description:
      'Local Ollama open-weights 3B model. Zero external cloud egress with transparent local compute metering for simple extraction, formatting, classification, and sensitive prompts.',
    status: 'standby',
    isLocal: true,
    providerModelName: 'qwen2.5:3b',
    capabilities: ['extraction', 'formatting', 'classification', 'privacy_local'],
    supportsPrivacy: true,
  },
  {
    id: 'local-llama-3.2-3b',
    name: 'Llama 3.2 3B (Ollama / Local)',
    provider: 'Local / Edge',
    tier: 'local',
    inputCostPer1M: DEFAULT_LOCAL_COMPUTE_INPUT_PER_1M,
    outputCostPer1M: DEFAULT_LOCAL_COMPUTE_OUTPUT_PER_1M,
    latencyAvgMs: 120,
    reasoningCapability: 58,
    maxContext: 8192,
    description:
      'Compact local Ollama Llama 3.2 3B model. Zero external cloud egress, low amortized compute cost, suited for deterministic formatting, short QA, and strict PII isolation.',
    status: 'standby',
    isLocal: true,
    providerModelName: 'llama3.2:3b',
    capabilities: ['extraction', 'formatting', 'short_qa', 'privacy_local'],
    supportsPrivacy: true,
  },
  {
    id: 'local-qwen-2.5-7b',
    name: 'Qwen 2.5 7B (Local Heavy)',
    provider: 'Local / Edge',
    tier: 'local',
    inputCostPer1M: 0.025,
    outputCostPer1M: 0.05,
    latencyAvgMs: 240,
    reasoningCapability: 76,
    maxContext: 32768,
    description:
      'Higher-capacity local Ollama 7B model for moderate coding, structured JSON normalization, and sensitive multi-step analysis without cloud egress.',
    status: 'standby',
    isLocal: true,
    providerModelName: 'qwen2.5:7b',
    capabilities: ['extraction', 'code_basic', 'structured_json', 'privacy_local'],
    supportsPrivacy: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash-Lite',
    provider: 'Google Gemini',
    tier: 'cloud_lite',
    inputCostPer1M: 0.075,
    outputCostPer1M: 0.30,
    latencyAvgMs: 310,
    reasoningCapability: 82,
    maxContext: 1048576,
    description:
      'High-throughput economical Tier-2 cloud model. Ideal for moderate reasoning, summarization, document indexing, and lightweight programming.',
    status: 'online',
    isLocal: false,
    providerModelName: 'gemini-3.5-flash-lite',
    capabilities: ['summarization', 'moderate_reasoning', 'standard_code', 'long_context'],
    supportsPrivacy: false,
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'Google Gemini',
    tier: 'cloud_standard',
    inputCostPer1M: 0.15,
    outputCostPer1M: 0.60,
    latencyAvgMs: 420,
    reasoningCapability: 91,
    maxContext: 1048576,
    description:
      'Balanced Tier-2/Standard cloud workhorse for production engineering schemas, multi-turn analysis, and structured tool pipelines.',
    status: 'online',
    isLocal: false,
    providerModelName: 'gemini-4-hydrogen',
    capabilities: ['code_generation', 'structured_reasoning', 'long_context'],
    supportsPrivacy: false,
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro (Flagship)',
    provider: 'Google Gemini',
    tier: 'cloud_flagship',
    inputCostPer1M: 1.25,
    outputCostPer1M: 5.00,
    latencyAvgMs: 1450,
    reasoningCapability: 99,
    maxContext: 2097152,
    description:
      'Flagship Tier-3 frontier reasoning model (Gemini 4 Hydrogen · XHIGH Thinking) for formal proofs, deep architecture design, research synthesis, and expert multi-step tasks.',
    status: 'online',
    isLocal: false,
    providerModelName: 'gemini-4-hydrogen',
    capabilities: ['expert_reasoning', 'formal_math', 'architecture', 'research_synthesis'],
    supportsPrivacy: false,
  },
];

export const FLAGSHIP_MODEL_ID = 'gemini-3.1-pro-preview';
export const DEFAULT_LOCAL_MODEL_ID = 'local-qwen-2.5-3b';
export const FALLBACK_LOCAL_MODEL_ID = 'local-llama-3.2-3b';
export const DEFAULT_CLOUD_LITE_MODEL_ID = 'gemini-3.1-flash-lite';
export const DEFAULT_CLOUD_STANDARD_MODEL_ID = 'gemini-3.8-flash';

export function getModelSpec(modelId: string, overrides?: Partial<ModelSpec>[]): ModelSpec {
  const override = overrides?.find((m) => m.id === modelId);
  const base =
    SUPPORTED_MODELS.find((m) => m.id === modelId) ||
    SUPPORTED_MODELS.find((m) => m.id === FLAGSHIP_MODEL_ID)!;
  return override ? { ...base, ...override } : base;
}

export function calculateCost(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  localComputeInputPer1M?: number
): number {
  const model = getModelSpec(modelId);
  const effectiveInputRate =
    model.isLocal && typeof localComputeInputPer1M === 'number'
      ? Math.max(0.001, localComputeInputPer1M)
      : model.inputCostPer1M;
  const effectiveOutputRate =
    model.isLocal && typeof localComputeInputPer1M === 'number'
      ? Math.max(0.002, localComputeInputPer1M * 2)
      : model.outputCostPer1M;

  const inCost = (Math.max(0, inputTokens) / 1_000_000) * effectiveInputRate;
  const outCost = (Math.max(0, outputTokens) / 1_000_000) * effectiveOutputRate;
  return Number((inCost + outCost).toFixed(7));
}

export function calculateCostBreakdown(params: {
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  baselineModelId?: string;
  localComputeCostPer1M?: number;
  isEstimated: boolean;
}) {
  const model = getModelSpec(params.modelId);
  const baselineId = params.baselineModelId || FLAGSHIP_MODEL_ID;
  const modelCostUsd = calculateCost(
    params.modelId,
    params.inputTokens,
    params.outputTokens,
    params.localComputeCostPer1M
  );
  const localComputeCostUsd = model.isLocal ? modelCostUsd : 0;
  const cloudSpendUsd = model.isLocal ? 0 : modelCostUsd;
  const baselineCostUsd = calculateCost(baselineId, params.inputTokens, params.outputTokens);
  const estimatedSavingsUsd = Math.max(0, Number((baselineCostUsd - modelCostUsd).toFixed(7)));

  return {
    modelCostUsd,
    localComputeCostUsd,
    cloudSpendUsd,
    baselineCostUsd,
    estimatedSavingsUsd,
    isEstimated: params.isEstimated,
    baselineModelId: baselineId,
  };
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.8));
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '$0.0000';
  if (amount < 0.0001) return `$${amount.toFixed(6)}`;
  if (amount < 0.01) return `$${amount.toFixed(4)}`;
  return `$${amount.toFixed(3)}`;
}
