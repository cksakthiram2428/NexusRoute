import {
  ClassifierPrediction,
  ComplexitySignal,
  ModelTier,
  RoutingAnalysis,
  RoutingPolicyConfig,
  RoutingRule,
  SubTask,
  TaskCategory,
} from '../types/router';
import {
  calculateCost,
  calculateCostBreakdown,
  DEFAULT_CLOUD_LITE_MODEL_ID,
  DEFAULT_CLOUD_STANDARD_MODEL_ID,
  DEFAULT_LOCAL_MODEL_ID,
  estimateTokenCount,
  FLAGSHIP_MODEL_ID,
  getModelSpec,
  SUPPORTED_MODELS,
} from './pricing';
import { evaluatePrivacyGuard } from './pii';
import {
  predictFromArtifact,
  probabilitiesToScore,
  TrainedClassifierArtifact,
} from './mlFeatures';
import trainedArtifactJson from './trainedClassifierArtifact.json';

const TRAINED_ARTIFACT = trainedArtifactJson as TrainedClassifierArtifact;

export const DEFAULT_ROUTING_RULES: RoutingRule[] = [
  {
    id: 'rule-pii-zero-egress',
    name: 'HIPAA / Zero-Egress PII Lock',
    description:
      'Confines any prompt containing SSN, API keys, passwords, patient records, financial IDs, or confidential data to local inference.',
    enabled: true,
    priority: 1,
    conditionType: 'pii_detected',
    conditionValue: 'ssn,pii,hipaa,gdpr,patient,confidential,credit card,api_key,password',
    targetModelId: DEFAULT_LOCAL_MODEL_ID,
    reasonTemplate:
      'Matched Zero-Egress Compliance Rule: sensitive payload confined to local model (zero external egress).',
    hitCount: 0,
    createdAt: '2026-11-01T09:00:00.000Z',
  },
  {
    id: 'rule-math-proofs',
    name: 'Formal Math & Deductive Proofs',
    description:
      'Escalates symbolic math, calculus, GSM8K word problems, and theorem proofs to Frontier reasoning.',
    enabled: true,
    priority: 2,
    conditionType: 'category',
    conditionValue: 'mathematical_reasoning',
    targetModelId: FLAGSHIP_MODEL_ID,
    reasonTemplate:
      'Matched Mathematical Deduction Rule: symbolic verification requires Flagship reasoning fidelity.',
    hitCount: 0,
    createdAt: '2026-11-02T11:30:00.000Z',
  },
  {
    id: 'rule-sql-schema',
    name: 'SQL & Distributed Systems Engineering',
    description:
      'Routes PostgreSQL schemas, TypeScript async pipelines, and concurrency bugs to balanced Cloud Standard.',
    enabled: true,
    priority: 3,
    conditionType: 'keyword_match',
    conditionValue: 'postgresql,sql,schema,typescript,concurrency,deadlock,kubernetes',
    targetModelId: DEFAULT_CLOUD_STANDARD_MODEL_ID,
    reasonTemplate:
      'Matched Systems Engineering Rule: production schema & code synthesis dispatched to Cloud Standard.',
    hitCount: 0,
    createdAt: '2026-11-03T14:15:00.000Z',
  },
  {
    id: 'rule-long-context-lite',
    name: 'Long-Context Indexing Cap (>500 Tokens)',
    description:
      'Caps high-volume document indexing and summarization payloads to Flash-Lite to prevent token cost spikes.',
    enabled: false,
    priority: 4,
    conditionType: 'token_length_gt',
    conditionValue: '500',
    targetModelId: DEFAULT_CLOUD_LITE_MODEL_ID,
    reasonTemplate:
      'Matched Long-Context Cap Rule: input exceeded 500 tokens, routed to Flash-Lite 1M context window.',
    hitCount: 0,
    createdAt: '2026-11-05T16:45:00.000Z',
  },
];

export const DEFAULT_ROUTING_POLICY: RoutingPolicyConfig = {
  preset: 'balanced',
  localThreshold: 35,
  cloudLiteThreshold: 72,
  enableAutoDecomposition: true,
  privacyStrictLocal: false,
  latencyBudgetMs: 60000,
  enableFallbackCascade: true,
  customOllamaUrl: 'http://localhost:11434',
  customRules: DEFAULT_ROUTING_RULES,
  localModelId: DEFAULT_LOCAL_MODEL_ID,
  cloudLiteModelId: DEFAULT_CLOUD_LITE_MODEL_ID,
  flagshipModelId: FLAGSHIP_MODEL_ID,
  baselineModelId: FLAGSHIP_MODEL_ID,
  trustedLocalEndpoint: true,
  mlConfidenceThreshold: 0.55,
  localComputeCostPer1M: 0.015,
};

const MATH_REASONING_PATTERNS = [
  /solve\s+(for|equation|integral|derivative|differential|matrix)/i,
  /calculate|probability|combinatorics|theorem|proof|algorithm complexity/i,
  /gsm8k|quadratic|geometry|trigonometry|logarithm|calculus|recurrence|eigenvalue/i,
  /\b(if and only if|let x =|deduce|q\.e\.d|mathematical induction)\b/i,
  /[0-9]+\s*[\+\-\*\/\^]\s*[0-9]+/,
];

const CODE_PATTERNS = [
  /write (?:a |sample )?(function|script|class|module|api endpoint|hook|regex|sql query|code)/i,
  /implement|refactor|debug|unit test|react|typescript|python|rust|docker|golang/i,
  /```|\bconst\b|\bdef\b|\bclass\b|\binterface\b|\bfunction\b|\bimport\b/,
  /memory leak|asynchronous|concurrency|race condition|deadlock|architecture/i,
];

const EXTRACTION_FORMATTING_PATTERNS = [
  /extract\s+(all\s+)?(emails?|names?|dates?|urls?|entities|phone numbers?|prices?|keys?)/i,
  /convert\s+(this|the following)\s+to\s+(json|csv|yaml|markdown table|bullet points)/i,
  /format\s+(as|into)\s+(json|markdown|table|numbered list|clean text)/i,
  /clean up|lowercase|strip whitespace|remove duplicates|parse timestamp/i,
  /classify this (sentiment|category|ticket|review|intent)/i,
  /fix (spelling|typos|grammar|punctuation)/i,
];

const NUMBERED_LINE_REGEX = /^(?:(?:[0-9]+[\.\)]|part\s*[0-9]+|step\s*[0-9]+|phase\s*[0-9]+)[:\s])\s*(.*)/i;

const MULTI_PART_PATTERNS = [
  /(?:^|\n)\s*(?:1[\.\)]|first(?:ly)?|part\s*1|step\s*1|phase\s*1)[:\s]/im,
  /(?:^|\n)\s*(?:2[\.\)]|second(?:ly)?|part\s*2|step\s*2|phase\s*2)[:\s]/im,
  /(?:and then|furthermore|after that|lastly),?\s+(?:extract|write|analyze|calculate|explain|summarize|design|research)/i,
  /(?:,\s*and\s+|,\s+)(?:explain|write|calculate|implement|design|summarize|evaluate)\b/i,
];

export function evaluateRoutingRule(
  rule: RoutingRule,
  cleanPrompt: string,
  overallComplexity: number,
  detectedCategory: TaskCategory,
  inputTokens: number,
  hasPrivacySensitive: boolean
): boolean {
  if (!rule.enabled) return false;
  const val = (rule.conditionValue || '').trim();

  switch (rule.conditionType) {
    case 'pii_detected': {
      if (hasPrivacySensitive) return true;
      if (!val) return false;
      const keywords = val.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
      const lower = cleanPrompt.toLowerCase();
      return keywords.some((k) => lower.includes(k));
    }
    case 'keyword_match': {
      if (!val) return false;
      const keywords = val.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
      const lower = cleanPrompt.toLowerCase();
      return keywords.some((k) => lower.includes(k));
    }
    case 'regex': {
      if (!val) return false;
      try {
        const re = new RegExp(val, 'i');
        return re.test(cleanPrompt);
      } catch {
        return false;
      }
    }
    case 'category':
      return detectedCategory === val;
    case 'complexity_gte': {
      const num = Number(val);
      return !Number.isNaN(num) && overallComplexity >= num;
    }
    case 'complexity_lte': {
      const num = Number(val);
      return !Number.isNaN(num) && overallComplexity <= num;
    }
    case 'token_length_gt': {
      const num = Number(val);
      return !Number.isNaN(num) && inputTokens > num;
    }
    default:
      return false;
  }
}

export function analyzeComplexity(
  prompt: string,
  policy: RoutingPolicyConfig = DEFAULT_ROUTING_POLICY,
  mlPredictionOverride?: ClassifierPrediction
): RoutingAnalysis {
  const cleanPrompt = (prompt || '').trim();
  const inputTokens = estimateTokenCount(cleanPrompt);
  const mlPrediction =
    mlPredictionOverride ||
    predictFromArtifact(cleanPrompt, TRAINED_ARTIFACT, {
      localThreshold: policy.localThreshold,
      cloudLiteThreshold: policy.cloudLiteThreshold,
    });

  const estimatedOutputTokens = Math.max(
    60,
    Math.min(1800, mlPrediction.features.expectedOutputLength || Math.round(inputTokens * 1.4))
  );

  const signals: ComplexitySignal[] = [];

  // ML Classifier base score from calibrated class probabilities
  let mlScore = probabilitiesToScore(mlPrediction.probabilities);
  signals.push({
    name: `ML Classifier: ${mlPrediction.classLabel} (Class ${mlPrediction.predictedClass})`,
    weight: mlScore - 20,
    description: `ONNX MLP probabilities [S:${(mlPrediction.probabilities[0] * 100).toFixed(0)}% M:${(mlPrediction.probabilities[1] * 100).toFixed(0)}% C:${(mlPrediction.probabilities[2] * 100).toFixed(0)}% E:${(mlPrediction.probabilities[3] * 100).toFixed(0)}%] via ${mlPrediction.modelSource}.`,
    triggered: true,
  });

  // Domain & structural modifiers anchored to explicit measurable prompt properties
  let adjustment = 0;

  if (inputTokens > 800) {
    signals.push({
      name: 'High Token Density / Long Context',
      weight: 10,
      description: `Input is ${inputTokens} tokens, requiring extended context window.`,
      triggered: true,
    });
    adjustment += 10;
  } else if (inputTokens > 300) {
    signals.push({
      name: 'Medium Context Window',
      weight: 4,
      description: `Input is ${inputTokens} tokens.`,
      triggered: true,
    });
    adjustment += 4;
  }

  // Zero-Egress Privacy Guard scan
  const privacyGuard = evaluatePrivacyGuard(cleanPrompt, {
    privacyStrictLocal: policy.privacyStrictLocal,
  });

  if (privacyGuard.sensitive) {
    signals.push({
      name: `Zero-Egress Privacy Guard (${privacyGuard.riskLevel.toUpperCase()})`,
      weight: -100,
      description: privacyGuard.reasons.join('; ') || 'Sensitive payload restricted to local inference.',
      triggered: true,
    });
  }

  const isExtraction = EXTRACTION_FORMATTING_PATTERNS.some((p) => p.test(cleanPrompt));
  if (isExtraction) {
    signals.push({
      name: 'Deterministic Extraction / Structural Formatting',
      weight: -10,
      description: 'Pattern matching, text formatting, or structured entity extraction.',
      triggered: true,
    });
    adjustment -= 10;
  }

  const isMath =
    MATH_REASONING_PATTERNS.some((p) => p.test(cleanPrompt)) ||
    mlPrediction.features.mathIntensity >= 0.45;
  if (isMath) {
    signals.push({
      name: 'Symbolic / Mathematical Derivation',
      weight: 12,
      description: 'Contains quantitative/symbolic derivation or multi-step math cues.',
      triggered: true,
    });
    adjustment += 12;
  }

  const isCode =
    CODE_PATTERNS.some((p) => p.test(cleanPrompt)) ||
    mlPrediction.features.codeComplexity >= 0.45;
  if (isCode) {
    const isDeepCode = /architect|concurrency|distributed|security audit|optimize algorithm|raft|lock-free/i.test(
      cleanPrompt
    );
    const codeWeight = isDeepCode ? 14 : 6;
    signals.push({
      name: isDeepCode ? 'Complex Architectural / Systems Code' : 'Structured Code Generation',
      weight: codeWeight,
      description: isDeepCode
        ? 'Systems architecture, concurrency, or security engineering constraints.'
        : 'Implementation or helper script task.',
      triggered: true,
    });
    adjustment += codeWeight;
  }

  const isSynthesis =
    /compare and contrast|in-depth strategic|synthesize trade-offs|research.*architecture|nuanced philosophical/i.test(
      cleanPrompt
    ) || mlPrediction.features.reasoningDepth >= 0.6;
  if (isSynthesis) {
    signals.push({
      name: 'Multi-Step Analytical Synthesis',
      weight: 10,
      description: 'Requires nuanced trade-off evaluation and cross-domain reasoning.',
      triggered: true,
    });
    adjustment += 10;
  }

  let overallComplexity = Math.max(5, Math.min(98, Math.round(mlScore + adjustment)));

  // Detect task category
  let detectedCategory: TaskCategory = 'factual_qa';
  if (isMath) detectedCategory = 'mathematical_reasoning';
  else if (isSynthesis) detectedCategory = 'complex_synthesis';
  else if (isCode) detectedCategory = 'code_generation';
  else if (isExtraction) detectedCategory = 'text_extraction';
  else if (inputTokens > 400 && /summariz/i.test(cleanPrompt)) detectedCategory = 'summarization';

  // Genuine multi-part detection (only when multiple distinct subtasks exist)
  const subTasks =
    policy.enableAutoDecomposition && cleanPrompt.length > 45
      ? decomposePrompt(cleanPrompt, policy)
      : [];
  const isMultiPart = subTasks.length > 1;
  if (isMultiPart) {
    detectedCategory = 'multi_part_composite';
  }

  // Configurable tier target IDs
  const localTargetId = policy.localModelId || DEFAULT_LOCAL_MODEL_ID;
  const liteTargetId = policy.cloudLiteModelId || DEFAULT_CLOUD_LITE_MODEL_ID;
  const standardTargetId = DEFAULT_CLOUD_STANDARD_MODEL_ID;
  const flagshipTargetId = policy.flagshipModelId || FLAGSHIP_MODEL_ID;
  const baselineTargetId = policy.baselineModelId || FLAGSHIP_MODEL_ID;

  // Evaluate priority-ordered custom admin rules (when NOT blocked by Privacy Guard)
  const activeRules = [...(policy.customRules || [])]
    .filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority);

  const matchedRule = privacyGuard.sensitive
    ? undefined
    : activeRules.find((rule) =>
        evaluateRoutingRule(
          rule,
          cleanPrompt,
          overallComplexity,
          detectedCategory,
          inputTokens,
          privacyGuard.sensitive
        )
      );

  let recommendedModelTier: ModelTier = 'cloud_flagship';
  let recommendedModelId = flagshipTargetId;
  let routingPolicyMatched = 'Standard Quality Guarantee';
  let routingRationale = '';
  let matchedRuleId: string | undefined;
  let matchedRuleName: string | undefined;

  // Candidate evaluation summary for explainability
  const candidateModelsEvaluated: RoutingAnalysis['candidateModelsEvaluated'] = [];

  // ML confidence threshold: if ML confidence is below threshold and not privacy-locked, avoid aggressive down-routing to local
  const confThreshold = policy.mlConfidenceThreshold ?? 0.55;
  const lowConfidenceEscalation =
    !privacyGuard.sensitive &&
    mlPrediction.confidence < confThreshold &&
    mlPrediction.predictedClass === 0 &&
    overallComplexity <= policy.localThreshold;

  if (privacyGuard.sensitive) {
    recommendedModelTier = 'local';
    recommendedModelId = localTargetId;
    overallComplexity = Math.min(overallComplexity, policy.localThreshold);
    routingPolicyMatched = `Zero-Egress Privacy Guard (${privacyGuard.categories.join(', ') || 'strict_local'})`;
    routingRationale = `${privacyGuard.reasons.join('. ')}. Cloud tiers blocked; confined strictly to local model ${localTargetId} (zero external egress).`;

    candidateModelsEvaluated.push(
      { modelId: localTargetId, tier: 'local', eligible: true, reason: 'Permitted: Zero-Egress local execution' },
      { modelId: liteTargetId, tier: 'cloud_lite', eligible: false, reason: 'Blocked by Zero-Egress Privacy Guard' },
      { modelId: flagshipTargetId, tier: 'cloud_flagship', eligible: false, reason: 'Blocked by Zero-Egress Privacy Guard' }
    );
  } else if (matchedRule) {
    const targetSpec = getModelSpec(matchedRule.targetModelId);
    recommendedModelId = targetSpec.id;
    recommendedModelTier = targetSpec.tier;
    matchedRuleId = matchedRule.id;
    matchedRuleName = matchedRule.name;
    routingPolicyMatched = `Admin Rule #${matchedRule.priority}: ${matchedRule.name}`;
    routingRationale = `${matchedRule.reasonTemplate} (ML Class ${mlPrediction.predictedClass}:${mlPrediction.classLabel} @ ${(mlPrediction.confidence * 100).toFixed(0)}% conf, Score ${overallComplexity}/100).`;
    signals.push({
      name: `Admin Rule: ${matchedRule.name}`,
      weight: 0,
      description: `Matched priority-${matchedRule.priority} rule (${matchedRule.conditionType}: "${matchedRule.conditionValue}") -> ${recommendedModelId}.`,
      triggered: true,
    });
  } else if (lowConfidenceEscalation) {
    recommendedModelTier = 'cloud_lite';
    recommendedModelId = liteTargetId;
    routingPolicyMatched = `Low ML Confidence Escalation (${(mlPrediction.confidence * 100).toFixed(0)}% < ${(confThreshold * 100).toFixed(0)}%)`;
    routingRationale = `ML classifier confidence (${(mlPrediction.confidence * 100).toFixed(0)}%) fell below configured local threshold (${(confThreshold * 100).toFixed(0)}%); safely routed to Tier 2 ${liteTargetId}.`;
  } else if (
    overallComplexity <= policy.localThreshold &&
    mlPrediction.predictedClass <= 1
  ) {
    recommendedModelTier = 'local';
    recommendedModelId = localTargetId;
    routingPolicyMatched = `ML Class ${mlPrediction.classLabel} & Score (${overallComplexity}) <= Local Threshold (${policy.localThreshold})`;
    routingRationale = `Low-complexity ${detectedCategory.replace(/_/g, ' ')} task (ML ${mlPrediction.classLabel}, ${(mlPrediction.confidence * 100).toFixed(0)}% conf). Routed to Tier 1 local ${localTargetId} with metered local compute cost.`;
  } else if (overallComplexity <= Math.min(policy.cloudLiteThreshold, 58)) {
    recommendedModelTier = 'cloud_lite';
    recommendedModelId = liteTargetId;
    routingPolicyMatched = `ML Class ${mlPrediction.classLabel} & Score (${overallComplexity}) <= Cloud Lite Cutoff (${Math.min(policy.cloudLiteThreshold, 58)})`;
    routingRationale = `Moderate task (ML ${mlPrediction.classLabel}, ${(mlPrediction.confidence * 100).toFixed(0)}% conf) routed to Tier 2 ${liteTargetId} balancing quality, latency, and cost savings vs ${baselineTargetId}.`;
  } else if (overallComplexity <= policy.cloudLiteThreshold) {
    recommendedModelTier = 'cloud_standard';
    recommendedModelId = standardTargetId;
    routingPolicyMatched = `Score (${overallComplexity}) <= Tier-2 Standard Cutoff (${policy.cloudLiteThreshold})`;
    routingRationale = `Structured technical task (ML ${mlPrediction.classLabel}, ${(mlPrediction.confidence * 100).toFixed(0)}% conf) routed to ${standardTargetId}.`;
  } else {
    recommendedModelTier = 'cloud_flagship';
    recommendedModelId = flagshipTargetId;
    routingPolicyMatched = `ML Class ${mlPrediction.classLabel} & Score (${overallComplexity}) > ${policy.cloudLiteThreshold}`;
    routingRationale = `High-complexity ${detectedCategory.replace(/_/g, ' ')} task (ML ${mlPrediction.classLabel}, ${(mlPrediction.confidence * 100).toFixed(0)}% conf). Escalated to Tier 3 Flagship ${flagshipTargetId}.`;
  }

  if (candidateModelsEvaluated.length === 0) {
    for (const m of SUPPORTED_MODELS) {
      if (m.id === recommendedModelId) {
        candidateModelsEvaluated.push({
          modelId: m.id,
          tier: m.tier,
          eligible: true,
          reason: `Selected (${routingPolicyMatched})`,
        });
      } else {
        candidateModelsEvaluated.push({
          modelId: m.id,
          tier: m.tier,
          eligible: inputTokens <= m.maxContext,
          reason:
            inputTokens > m.maxContext
              ? `Exceeded max context (${m.maxContext})`
              : m.tier === 'local' && overallComplexity > policy.localThreshold
              ? `Complexity (${overallComplexity}) above local cutoff (${policy.localThreshold})`
              : `Not selected over ${recommendedModelId}`,
        });
      }
    }
  }

  const singleCostBreakdown = calculateCostBreakdown({
    modelId: recommendedModelId,
    inputTokens,
    outputTokens: estimatedOutputTokens,
    baselineModelId: baselineTargetId,
    localComputeCostPer1M: policy.localComputeCostPer1M,
    isEstimated: true,
  });

  let estimatedCost = singleCostBreakdown.modelCostUsd;
  let localComputeCostUsd = singleCostBreakdown.localComputeCostUsd;
  let cloudSpendUsd = singleCostBreakdown.cloudSpendUsd;
  const baselineFlagshipCost = singleCostBreakdown.baselineCostUsd;

  if (isMultiPart) {
    estimatedCost = Number(
      subTasks.reduce((acc, st) => acc + st.estimatedCost, 0).toFixed(7)
    );
    localComputeCostUsd = Number(
      subTasks
        .filter((st) => getModelSpec(st.recommendedModelId).isLocal)
        .reduce((acc, st) => acc + st.estimatedCost, 0)
        .toFixed(7)
    );
    cloudSpendUsd = Number(Math.max(0, estimatedCost - localComputeCostUsd).toFixed(7));
  }

  const projectedSavingsPercent =
    baselineFlagshipCost > 0
      ? Number(
          (
            ((baselineFlagshipCost - estimatedCost) / baselineFlagshipCost) *
            100
          ).toFixed(1)
        )
      : 0;

  return {
    overallComplexity,
    isMultiPart,
    detectedCategory,
    complexitySignals: signals,
    subTasks,
    recommendedModelId,
    recommendedModelTier,
    routingPolicyMatched,
    routingRationale,
    matchedRuleId,
    matchedRuleName,
    confidenceScore: mlPrediction.confidence,
    estimatedInputTokens: inputTokens,
    estimatedOutputTokens,
    estimatedCost,
    baselineFlagshipCost,
    projectedSavingsPercent: Math.max(0, projectedSavingsPercent),
    mlPrediction,
    privacyGuard: {
      sensitive: privacyGuard.sensitive,
      riskLevel: privacyGuard.riskLevel,
      categories: privacyGuard.categories,
      reasons: privacyGuard.reasons,
      blockedCloud: privacyGuard.blockedCloud,
      detectedCount: privacyGuard.detectedCount,
    },
    costBreakdown: {
      modelCostUsd: estimatedCost,
      localComputeCostUsd,
      cloudSpendUsd,
      baselineCostUsd: baselineFlagshipCost,
      estimatedSavingsUsd: Math.max(
        0,
        Number((baselineFlagshipCost - estimatedCost).toFixed(7))
      ),
      isEstimated: true,
      baselineModelId: baselineTargetId,
    },
    candidateModelsEvaluated,
  };
}

/**
 * Splits a multi-clause sentence into distinct actionable tasks when no explicit numbered lines exist.
 */
function splitCompoundSentenceClauses(prompt: string): string[] {
  const actionVerbStart =
    /^(?:research|explain|write|calculate|compute|implement|design|extract|summarize|analyze|compare|audit|create|build|verify|format|list)\b/i;

  // Try splitting on explicit transitions first
  const transitionParts = prompt
    .split(/\s*(?:;\s*|\band\s+then\b|\bafter\s+that,?\b|\bfurthermore,?\b|\badditionally,?\b|\blastly,?\b)/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 8);

  if (transitionParts.length >= 2) {
    return transitionParts;
  }

  // Handle comma + ", and <action verb>" lists like:
  // "Research an AI battery monitoring system, explain its architecture, write sample code, and calculate its estimated monthly cloud storage cost"
  const commaAndSplit = prompt
    .split(/,\s*(?:and\s+)?(?=(?:research|explain|write|calculate|compute|implement|design|extract|summarize|analyze|compare|audit|create|build|verify|format)\b)/i)
    .map((p) => p.trim().replace(/^and\s+/i, '').trim())
    .filter((p) => p.length > 8);

  if (
    commaAndSplit.length >= 2 &&
    commaAndSplit.filter((p) => actionVerbStart.test(p)).length >= 2
  ) {
    return commaAndSplit;
  }

  return [];
}

function detectsDependencyOnPrior(text: string): boolean {
  return /\b(based on|using (?:that|those|the above|its|these)|from (?:step|part|the above)|combine|synthesize the above|integrate the|using the extracted|referencing)\b/i.test(
    text
  );
}

/**
 * Dependency-aware multi-part decomposition.
 * Returns [] for single-part requests (never creates unnecessary artificial splits).
 */
export function decomposePrompt(
  prompt: string,
  policy: RoutingPolicyConfig = DEFAULT_ROUTING_POLICY
): SubTask[] {
  const clean = (prompt || '').trim();
  if (!clean) return [];

  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const rawParts: { title: string; text: string }[] = [];

  let currentTitle = '';
  let currentBuffer: string[] = [];

  for (const line of lines) {
    const numMatch = line.match(NUMBERED_LINE_REGEX);
    if (numMatch) {
      if (currentBuffer.length > 0) {
        rawParts.push({
          title: currentTitle || `Part ${rawParts.length + 1}`,
          text: currentBuffer.join('\n'),
        });
        currentBuffer = [];
      }
      currentTitle = (numMatch[1] || line).replace(/[:.]+$/, '').slice(0, 48) || `Sub-Task ${rawParts.length + 1}`;
      currentBuffer.push(line);
    } else if (rawParts.length > 0 || currentBuffer.length > 0) {
      currentBuffer.push(line);
    }
  }

  if (currentBuffer.length > 0 && rawParts.length > 0) {
    rawParts.push({
      title: currentTitle || `Part ${rawParts.length + 1}`,
      text: currentBuffer.join('\n'),
    });
  } else if (currentBuffer.length > 0 && lines.some((l) => NUMBERED_LINE_REGEX.test(l))) {
    // Handles single numbered block flush if matched once
    rawParts.push({
      title: currentTitle || 'Part 1',
      text: currentBuffer.join('\n'),
    });
  }

  // If <= 1 explicit numbered parts, try genuine compound multi-action clause splitting
  if (rawParts.length <= 1) {
    rawParts.length = 0;
    const clauses = splitCompoundSentenceClauses(clean);
    if (clauses.length >= 2) {
      clauses.forEach((clause, i) => {
        rawParts.push({
          title: `${clause.slice(0, 44)}${clause.length > 44 ? '...' : ''}` || `Task ${i + 1}`,
          text: clause,
        });
      });
    }
  }

  // Never split single-part prompts unnecessarily
  if (rawParts.length <= 1) {
    return [];
  }

  // Analyze each subtask independently WITHOUT re-recursing into decomposePrompt
  const nonRecursivePolicy: RoutingPolicyConfig = {
    ...policy,
    enableAutoDecomposition: false,
  };

  const baselineId = policy.baselineModelId || FLAGSHIP_MODEL_ID;
  const subTasks: SubTask[] = [];

  rawParts.forEach((part, index) => {
    const id = `subtask-${index + 1}`;
    const partAnalysis = analyzeComplexity(part.text, nonRecursivePolicy);
    const inputTokens = estimateTokenCount(part.text);
    const outputTokens = Math.max(80, Math.round(inputTokens * 1.4));

    const estCost = calculateCost(
      partAnalysis.recommendedModelId,
      inputTokens,
      outputTokens,
      policy.localComputeCostPer1M
    );
    const fCost = calculateCost(baselineId, inputTokens, outputTokens);
    const savings = fCost > 0 ? ((fCost - estCost) / fCost) * 100 : 0;

    // Infer real dependency DAG: independent tasks stay wave 1 ([]), dependent tasks wait on immediate predecessor(s)
    const dependsOnPrior =
      index > 0 &&
      (detectsDependencyOnPrior(part.text) ||
        /\b(synthesize|final summary|combine all)\b/i.test(part.text));

    const dependencies = dependsOnPrior ? [subTasks[index - 1].id] : [];
    const executionWave = dependsOnPrior
      ? (subTasks[index - 1].executionWave || 1) + 1
      : 1;

    subTasks.push({
      id,
      title: part.title || `Part ${index + 1}`,
      prompt: part.text,
      category: partAnalysis.detectedCategory,
      complexityScore: partAnalysis.overallComplexity,
      recommendedModelId: partAnalysis.recommendedModelId,
      recommendedModelTier: partAnalysis.recommendedModelTier,
      routingRationale: partAnalysis.routingRationale,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: outputTokens,
      estimatedCost: estCost,
      flagshipCost: fCost,
      estimatedSavingsPercent: Math.max(0, Math.round(savings)),
      dependencies,
      executionWave,
      mlClass: partAnalysis.mlPrediction?.predictedClass,
      mlConfidence: partAnalysis.mlPrediction?.confidence,
      privacySensitive: partAnalysis.privacyGuard?.sensitive,
      privacyCategories: partAnalysis.privacyGuard?.categories,
    });
  });

  return subTasks;
}
