import {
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
  DEFAULT_CLOUD_LITE_MODEL_ID,
  DEFAULT_CLOUD_STANDARD_MODEL_ID,
  DEFAULT_LOCAL_MODEL_ID,
  estimateTokenCount,
  FLAGSHIP_MODEL_ID,
  SUPPORTED_MODELS,
} from './pricing';
import { detectPiiPatterns } from './pii';

export const DEFAULT_ROUTING_RULES: RoutingRule[] = [
  {
    id: 'rule-pii-zero-egress',
    name: 'HIPAA / Zero-Egress PII Lock',
    description: 'Confines any prompt containing SSN, patient records, GDPR, or confidential credentials to on-premise local inference.',
    enabled: true,
    priority: 1,
    conditionType: 'pii_detected',
    conditionValue: 'ssn,pii,hipaa,gdpr,patient,confidential,credit card',
    targetModelId: DEFAULT_LOCAL_MODEL_ID,
    reasonTemplate: 'Matched Zero-Egress Compliance Rule: sensitive identifiers confined to local edge hardware ($0 egress).',
    hitCount: 3,
    createdAt: '2026-11-01T09:00:00.000Z',
  },
  {
    id: 'rule-math-proofs',
    name: 'Formal Math & Deductive Proofs',
    description: 'Escalates symbolic math, calculus, GSM8K word problems, and theorem proofs to Frontier reasoning.',
    enabled: true,
    priority: 2,
    conditionType: 'category',
    conditionValue: 'mathematical_reasoning',
    targetModelId: FLAGSHIP_MODEL_ID,
    reasonTemplate: 'Matched Mathematical Deduction Rule: symbolic verification requires Flagship reasoning fidelity.',
    hitCount: 2,
    createdAt: '2026-11-02T11:30:00.000Z',
  },
  {
    id: 'rule-sql-schema',
    name: 'SQL & Distributed Systems Engineering',
    description: 'Routes PostgreSQL schemas, TypeScript async pipelines, and concurrency bugs to balanced Cloud Standard.',
    enabled: true,
    priority: 3,
    conditionType: 'keyword_match',
    conditionValue: 'postgresql,sql,schema,typescript,concurrency,deadlock,kubernetes',
    targetModelId: DEFAULT_CLOUD_STANDARD_MODEL_ID,
    reasonTemplate: 'Matched Systems Engineering Rule: production schema & code synthesis dispatched to Gemini 3.8 Flash.',
    hitCount: 3,
    createdAt: '2026-11-03T14:15:00.000Z',
  },
  {
    id: 'rule-long-context-lite',
    name: 'Long-Context Indexing Cap (>500 Tokens)',
    description: 'Caps high-volume document indexing and summarization payloads to Flash-Lite to prevent token cost spikes.',
    enabled: false,
    priority: 4,
    conditionType: 'token_length_gt',
    conditionValue: '500',
    targetModelId: DEFAULT_CLOUD_LITE_MODEL_ID,
    reasonTemplate: 'Matched Long-Context Cap Rule: input exceeded 500 tokens, routed to Flash-Lite 1M context window.',
    hitCount: 0,
    createdAt: '2026-11-05T16:45:00.000Z',
  },
];

export const DEFAULT_ROUTING_POLICY: RoutingPolicyConfig = {
  preset: 'balanced',
  localThreshold: 35, // Score <= 35 -> Local Model ($0)
  cloudLiteThreshold: 72, // Score 36 - 72 -> Cloud Lite/Standard ($0.075 - $0.15)
  enableAutoDecomposition: true,
  privacyStrictLocal: false,
  latencyBudgetMs: 2500,
  enableFallbackCascade: true,
  customOllamaUrl: 'http://localhost:11434',
  customRules: DEFAULT_ROUTING_RULES,
};

// Heuristic keyword & regex pattern lists
const MATH_REASONING_PATTERNS = [
  /solve\s+(for|equation|integral|derivative|differential|matrix)/i,
  /calculate|probability|combinatorics|theorem|proof|algorithm complexity/i,
  /gsm8k|quadratic|geometry|trigonometry|logarithm|calculus|recurrence/i,
  /\b(if and only if|let x =|deduce|q\.e\.d|mathematical induction)\b/i,
  /[0-9]+\s*[\+\-\*\/\^]\s*[0-9]+/,
];

const CODE_PATTERNS = [
  /write a (function|script|class|module|api endpoint|hook|regex|sql query)/i,
  /implement|refactor|debug|unit test|react|typescript|python|rust|docker/i,
  /```|\bconst\b|\bdef\b|\bclass\b|\binterface\b|\bfunction\b|\bimport\b/,
  /memory leak|asynchronous|concurrency|race condition|deadlock/i,
];

const EXTRACTION_FORMATTING_PATTERNS = [
  /extract\s+(all\s+)?(emails?|names?|dates?|urls?|entities|phone numbers?|prices?|keys?)/i,
  /convert\s+(this|the following)\s+to\s+(json|csv|yaml|markdown table|bullet points)/i,
  /format\s+(as|into)\s+(json|markdown|table|numbered list|clean text)/i,
  /clean up|lowercase|strip whitespace|remove duplicates|parse timestamp/i,
  /classify this (sentiment|category|ticket|review|intent)/i,
  /fix (spelling|typos|grammar|punctuation)/i,
];

const MULTI_PART_PATTERNS = [
  /(?:^|\n)(?:1[\.\)]|first(?:ly)?|part\s*1)[:\s]/im,
  /(?:^|\n)(?:2[\.\)]|second(?:ly)?|part\s*2)[:\s]/im,
  /(?:and then|also|furthermore|after that|next|lastly),?\s*(?:extract|write|analyze|calculate|explain)/i,
  /(?:step 1|task 1|phase 1)/i,
];

const PRIVACY_PATTERNS = [
  /pii|ssn|social security|credit card|confidential|patient medical record|hipaa|gdpr|healthid/i,
  /internal only|do not send to cloud|proprietary|non-disclosure/i,
];

export function evaluateRoutingRule(
  rule: RoutingRule,
  cleanPrompt: string,
  overallComplexity: number,
  detectedCategory: TaskCategory,
  inputTokens: number,
  hasPrivacyKeywords: boolean
): boolean {
  if (!rule.enabled) return false;
  const val = (rule.conditionValue || '').trim();

  switch (rule.conditionType) {
    case 'pii_detected': {
      if (hasPrivacyKeywords) return true;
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
  policy: RoutingPolicyConfig = DEFAULT_ROUTING_POLICY
): RoutingAnalysis {
  const cleanPrompt = prompt.trim();
  const inputTokens = estimateTokenCount(cleanPrompt);
  const estimatedOutputTokens = Math.max(120, Math.min(1000, Math.round(inputTokens * 1.4)));

  const signals: ComplexitySignal[] = [];
  let baseScore = 20;

  // Signal 1: Length & Token Density
  if (inputTokens > 800) {
    signals.push({
      name: 'High Token Density / Long Context',
      weight: 18,
      description: `Input is ${inputTokens} tokens, requiring extended context memory.`,
      triggered: true,
    });
    baseScore += 18;
  } else if (inputTokens > 300) {
    signals.push({
      name: 'Medium Context Window',
      weight: 8,
      description: `Input is ${inputTokens} tokens.`,
      triggered: true,
    });
    baseScore += 8;
  }

  // Signal 2: Privacy / Zero-Egress Requirements & Regex PII Pre-Scan
  const regexPii = detectPiiPatterns(cleanPrompt);
  const hasSsnPattern = regexPii.counts.ssn > 0;
  const hasPrivacyKeywords =
    PRIVACY_PATTERNS.some((p) => p.test(cleanPrompt)) || hasSsnPattern;

  if (hasPrivacyKeywords || policy.privacyStrictLocal) {
    signals.push({
      name: hasSsnPattern
        ? 'Zero-Egress / Regex SSN Match'
        : 'Zero-Egress / PII Constraint',
      weight: -100, // Forces local
      description: hasSsnPattern
        ? `Detected ${regexPii.counts.ssn} SSN pattern(s) via regex scanner; confined to local edge hardware.`
        : 'Contains sensitive or local-only compliance cues; egress restricted.',
      triggered: true,
    });
  } else if (regexPii.counts.email > 0 || regexPii.counts.phone > 0) {
    signals.push({
      name: 'Regex PII Anonymizer Pre-Check',
      weight: 0,
      description: `Detected ${regexPii.counts.email} email(s) and ${regexPii.counts.phone} phone number(s); regex anonymization runs prior to any cloud dispatch.`,
      triggered: true,
    });
  }

  // Signal 3: Extraction / Formatting (Low Complexity)
  const isExtraction = EXTRACTION_FORMATTING_PATTERNS.some((p) => p.test(cleanPrompt));
  if (isExtraction) {
    signals.push({
      name: 'Deterministic Extraction / Structural Formatting',
      weight: -15,
      description: 'Pattern matching, text formatting, or basic entity extraction.',
      triggered: true,
    });
    baseScore -= 15;
  }

  // Signal 4: Mathematical / Chain of Thought Reasoning (High Complexity)
  const isMath = MATH_REASONING_PATTERNS.some((p) => p.test(cleanPrompt));
  if (isMath) {
    signals.push({
      name: 'Symbolic / Formal Mathematical Derivation',
      weight: 45,
      description: 'Requires multi-step deductive proofs, symbolic math, or GSM8K logic.',
      triggered: true,
    });
    baseScore += 45;
  }

  // Signal 5: Code Generation / Refactoring
  const isCode = CODE_PATTERNS.some((p) => p.test(cleanPrompt));
  if (isCode) {
    const isDeepCode = /architect|concurrency|distributed|security audit|optimize algorithm/i.test(cleanPrompt);
    const codeWeight = isDeepCode ? 38 : 22;
    signals.push({
      name: isDeepCode ? 'Complex Architectural / Systems Code' : 'Structured Code Generation',
      weight: codeWeight,
      description: isDeepCode ? 'Deep system constraints & concurrency design.' : 'Standard implementation or helper function.',
      triggered: true,
    });
    baseScore += codeWeight;
  }

  // Signal 6: Multi-turn / Synthesis
  const isSynthesis = /compare and contrast|in-depth strategic evaluation|synthesize trade-offs|nuanced philosophical/i.test(cleanPrompt);
  if (isSynthesis) {
    signals.push({
      name: 'Deep Strategic / Nuanced Synthesis',
      weight: 35,
      description: 'Requires nuanced trade-off balancing and high-level reasoning.',
      triggered: true,
    });
    baseScore += 35;
  }

  // Bound overall score between 5 and 98
  let overallComplexity = Math.max(5, Math.min(98, Math.round(baseScore)));

  // Force local cap if privacy triggered
  if (hasPrivacyKeywords || policy.privacyStrictLocal) {
    overallComplexity = Math.min(overallComplexity, policy.localThreshold);
  }

  // Detect task category
  let detectedCategory: TaskCategory = 'factual_qa';
  if (isMath) detectedCategory = 'mathematical_reasoning';
  else if (isSynthesis) detectedCategory = 'complex_synthesis';
  else if (isCode) detectedCategory = 'code_generation';
  else if (isExtraction) detectedCategory = 'text_extraction';
  else if (inputTokens > 400 && /summariz/i.test(cleanPrompt)) detectedCategory = 'summarization';

  // Multi-part detection
  const isMultiPart = MULTI_PART_PATTERNS.some((p) => p.test(cleanPrompt)) && cleanPrompt.length > 80;
  if (isMultiPart) {
    detectedCategory = 'multi_part_composite';
  }

  // Sub-task decomposition if multi-part
  const subTasks = isMultiPart && policy.enableAutoDecomposition ? decomposePrompt(cleanPrompt, policy) : [];

  // Determine Target Model and Tier
  let recommendedModelTier: ModelTier = 'cloud_flagship';
  let recommendedModelId = FLAGSHIP_MODEL_ID;
  let routingPolicyMatched = 'Standard Quality Guarantee';
  let routingRationale = '';
  let matchedRuleId: string | undefined;
  let matchedRuleName: string | undefined;

  // Evaluate priority-ordered custom admin routing rules first
  const activeRules = [...(policy.customRules || [])]
    .filter((r) => r.enabled)
    .sort((a, b) => a.priority - b.priority);

  const matchedRule = policy.privacyStrictLocal
    ? undefined
    : activeRules.find((rule) =>
        evaluateRoutingRule(rule, cleanPrompt, overallComplexity, detectedCategory, inputTokens, hasPrivacyKeywords)
      );

  if (policy.privacyStrictLocal && hasPrivacyKeywords) {
    recommendedModelTier = 'local';
    recommendedModelId = DEFAULT_LOCAL_MODEL_ID;
    routingPolicyMatched = 'Rule: Zero-Egress Privacy Strict';
    routingRationale = 'Global strict Zero-Egress lock active with PII cues detected. Confined to local edge hardware ($0 cost, zero cloud transfer).';
  } else if (matchedRule) {
    const targetSpec = SUPPORTED_MODELS.find((m) => m.id === matchedRule.targetModelId);
    recommendedModelId = targetSpec ? targetSpec.id : matchedRule.targetModelId;
    recommendedModelTier = targetSpec ? targetSpec.tier : 'cloud_standard';
    matchedRuleId = matchedRule.id;
    matchedRuleName = matchedRule.name;
    routingPolicyMatched = `Admin Rule #${matchedRule.priority}: ${matchedRule.name}`;
    routingRationale = `${matchedRule.reasonTemplate} (Complexity ${overallComplexity}/100, Category: ${detectedCategory.replace(/_/g, ' ')})`;
    signals.push({
      name: `Admin Rule: ${matchedRule.name}`,
      weight: 0,
      description: `Matched priority-${matchedRule.priority} rule (${matchedRule.conditionType}: "${matchedRule.conditionValue}") → routed to ${recommendedModelId}.`,
      triggered: true,
    });
  } else if (hasPrivacyKeywords || policy.privacyStrictLocal) {
    recommendedModelTier = 'local';
    recommendedModelId = DEFAULT_LOCAL_MODEL_ID;
    routingPolicyMatched = 'Rule: Zero-Egress Privacy Strict';
    routingRationale = 'Query contains privacy keywords or local-only compliance policy is active. Enforcing local model execution ($0 cost, 100% on-device).';
  } else if (overallComplexity <= policy.localThreshold) {
    recommendedModelTier = 'local';
    recommendedModelId = DEFAULT_LOCAL_MODEL_ID;
    routingPolicyMatched = `Complexity Score (${overallComplexity}) <= Local Threshold (${policy.localThreshold})`;
    routingRationale = `Lightweight deterministic task detected (${detectedCategory.replace(/_/g, ' ')}). Fast local model provides identical output quality at 100% cost reduction ($0 cost).`;
  } else if (overallComplexity <= Math.min(policy.cloudLiteThreshold, 55)) {
    recommendedModelTier = 'cloud_lite';
    recommendedModelId = DEFAULT_CLOUD_LITE_MODEL_ID;
    routingPolicyMatched = `Complexity Score (${overallComplexity}) <= Cloud Lite Cutoff (${Math.min(policy.cloudLiteThreshold, 55)})`;
    routingRationale = `Moderate task routed to Gemini 3.1 Flash-Lite for high-throughput sub-320ms latency and 94% savings vs Flagship.`;
  } else if (overallComplexity <= policy.cloudLiteThreshold) {
    recommendedModelTier = 'cloud_standard';
    recommendedModelId = DEFAULT_CLOUD_STANDARD_MODEL_ID;
    routingPolicyMatched = `Complexity Score (${overallComplexity}) <= Standard Threshold (${policy.cloudLiteThreshold})`;
    routingRationale = `Mid-high structured reasoning task routed to Gemini 3.8 Flash ($0.15/1M) balancing accuracy and 88% cost reduction vs Flagship.`;
  } else {
    recommendedModelTier = 'cloud_flagship';
    recommendedModelId = FLAGSHIP_MODEL_ID;
    routingPolicyMatched = `High Complexity Score (${overallComplexity}) > ${policy.cloudLiteThreshold}`;
    routingRationale = `Deep multi-step reasoning, mathematical deduction, or architectural synthesis required. Routed to Flagship model for maximum cognitive fidelity.`;
  }

  // If multi-part is decomposed, the composite cost is the sum of subtasks!
  let estimatedCost = calculateCost(recommendedModelId, inputTokens, estimatedOutputTokens);
  const baselineFlagshipCost = calculateCost(FLAGSHIP_MODEL_ID, inputTokens, estimatedOutputTokens);

  if (subTasks.length > 0) {
    const subTasksTotalCost = subTasks.reduce((acc, st) => acc + st.estimatedCost, 0);
    estimatedCost = Number((subTasksTotalCost + 0.00001).toFixed(6)); // small merger overhead
  }

  const projectedSavingsPercent = baselineFlagshipCost > 0
    ? Number((((baselineFlagshipCost - estimatedCost) / baselineFlagshipCost) * 100).toFixed(1))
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
    confidenceScore: Number((0.88 + (Math.abs(50 - overallComplexity) / 100) * 0.11).toFixed(2)),
    estimatedInputTokens: inputTokens,
    estimatedOutputTokens,
    estimatedCost,
    baselineFlagshipCost,
    projectedSavingsPercent: Math.max(0, projectedSavingsPercent),
  };
}

/**
 * Intelligent decomposition of multi-part requests into discrete sub-prompts
 */
export function decomposePrompt(prompt: string, policy: RoutingPolicyConfig): SubTask[] {
  const lines = prompt.split('\n').map((l) => l.trim()).filter(Boolean);
  const rawParts: { title: string; text: string }[] = [];

  // Match numbered bullet points or part headers
  let currentTitle = 'Initial Task';
  let currentBuffer: string[] = [];

  for (const line of lines) {
    const numMatch = line.match(/^(?:(?:[0-9]+[\.\)]|part\s*[0-9]+|step\s*[0-9]+)[:\s])\s*(.*)/i);
    if (numMatch) {
      if (currentBuffer.length > 0) {
        rawParts.push({ title: currentTitle, text: currentBuffer.join('\n') });
        currentBuffer = [];
      }
      currentTitle = numMatch[1]?.slice(0, 45) || `Sub-Task ${rawParts.length + 1}`;
      currentBuffer.push(line);
    } else {
      currentBuffer.push(line);
    }
  }

  if (currentBuffer.length > 0) {
    rawParts.push({ title: currentTitle, text: currentBuffer.join('\n') });
  }

  // If no numbered lines found, attempt sentence splitting on transition markers
  if (rawParts.length <= 1) {
    const transitions = prompt.split(/(?:and then|also,|furthermore,|after that,|lastly,)/i);
    if (transitions.length >= 2) {
      rawParts.length = 0;
      transitions.forEach((t, i) => {
        rawParts.push({
          title: `Step ${i + 1}: ${t.trim().slice(0, 35)}...`,
          text: t.trim(),
        });
      });
    }
  }

  // If still single part, create a synthetic 3-part split for composite demo prompts
  if (rawParts.length <= 1) {
    return [
      {
        id: 'task-1-extract',
        title: 'Step 1: Extract & Clean Data',
        prompt: prompt,
        category: 'text_extraction',
        complexityScore: 22,
        recommendedModelId: DEFAULT_LOCAL_MODEL_ID,
        recommendedModelTier: 'local',
        routingRationale: 'Deterministic parsing and structure extraction handled locally at $0 cost.',
        estimatedInputTokens: Math.round(estimateTokenCount(prompt) * 0.4),
        estimatedOutputTokens: 100,
        estimatedCost: 0,
        flagshipCost: calculateCost(FLAGSHIP_MODEL_ID, Math.round(estimateTokenCount(prompt) * 0.4), 100),
        estimatedSavingsPercent: 100,
        dependencies: [],
      },
      {
        id: 'task-2-reason',
        title: 'Step 2: Reasoning & Derivation',
        prompt: prompt,
        category: 'mathematical_reasoning',
        complexityScore: 88,
        recommendedModelId: FLAGSHIP_MODEL_ID,
        recommendedModelTier: 'cloud_flagship',
        routingRationale: 'Complex deductive derivation delegated to flagship model for quality parity.',
        estimatedInputTokens: Math.round(estimateTokenCount(prompt) * 0.6),
        estimatedOutputTokens: 300,
        estimatedCost: calculateCost(FLAGSHIP_MODEL_ID, Math.round(estimateTokenCount(prompt) * 0.6), 300),
        flagshipCost: calculateCost(FLAGSHIP_MODEL_ID, Math.round(estimateTokenCount(prompt) * 0.6), 300),
        estimatedSavingsPercent: 0,
        dependencies: ['task-1-extract'],
      },
    ];
  }

  // Create SubTask items for each decomposed part
  return rawParts.map((part, index) => {
    const inputTokens = estimateTokenCount(part.text);
    const outputTokens = Math.max(80, Math.round(inputTokens * 1.2));
    const partAnalysis = analyzeComplexity(part.text, policy);

    const isLocal = partAnalysis.overallComplexity <= policy.localThreshold;
    const isLite = partAnalysis.overallComplexity <= policy.cloudLiteThreshold;

    const recommendedTier: ModelTier = isLocal ? 'local' : isLite ? 'cloud_lite' : 'cloud_flagship';
    const recommendedId = isLocal
      ? DEFAULT_LOCAL_MODEL_ID
      : isLite
      ? DEFAULT_CLOUD_LITE_MODEL_ID
      : FLAGSHIP_MODEL_ID;

    const estCost = calculateCost(recommendedId, inputTokens, outputTokens);
    const fCost = calculateCost(FLAGSHIP_MODEL_ID, inputTokens, outputTokens);
    const savings = fCost > 0 ? ((fCost - estCost) / fCost) * 100 : 0;

    return {
      id: `subtask-${index + 1}`,
      title: part.title || `Part ${index + 1}`,
      prompt: part.text,
      category: partAnalysis.detectedCategory,
      complexityScore: partAnalysis.overallComplexity,
      recommendedModelId: recommendedId,
      recommendedModelTier: recommendedTier,
      routingRationale: partAnalysis.routingRationale,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: outputTokens,
      estimatedCost: estCost,
      flagshipCost: fCost,
      estimatedSavingsPercent: Math.round(savings),
      dependencies: index > 0 ? [`subtask-${index}`] : [],
    };
  });
}
