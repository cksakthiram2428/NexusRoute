import type {
  ClassifierFeatureSummary,
  ClassifierPrediction,
  ComplexityClass,
  ComplexityClassLabel,
} from '../types/router';

export const CLASS_LABELS: Record<ComplexityClass, ComplexityClassLabel> = {
  0: 'Simple',
  1: 'Moderate',
  2: 'Complex',
  3: 'Expert',
};

export const ENGINEERED_FEATURE_COUNT = 24;
export const SUBWORD_VOCAB_DIM = 192;
export const TOTAL_FEATURE_DIM = ENGINEERED_FEATURE_COUNT + SUBWORD_VOCAB_DIM; // 216

export interface TokenizerArtifact {
  version: string;
  tokenizerType: 'wordpiece_subword_hybrid';
  subwordDim: number;
  engineeredDim: number;
  vocab: string[]; // up to SUBWORD_VOCAB_DIM subword pieces
  featureMeans: number[];
  featureStds: number[];
}

export interface TrainedClassifierArtifact {
  modelType: 'onnx_mlp_2layer';
  version: string;
  trainedAt: string;
  inputDim: number;
  hiddenDim: number;
  numClasses: number;
  tokenizer: TokenizerArtifact;
  w1: number[];
  b1: number[];
  w2: number[];
  b2: number[];
}

export function estimateTokensRough(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.8));
}

export function extractSubtaskSignals(text: string): number {
  const numbered = (text.match(/(?:^|\n)\s*(?:\d+[\.\)]|[-*]\s+(?:step|part|task)|part\s+\d+|step\s+\d+)/gim) || []).length;
  const connectors = (text.match(/\b(?:and then|after that|furthermore|additionally|secondly|thirdly|lastly|also explain|also write|also calculate)\b/gi) || []).length;
  const actionVerbs = (text.match(/\b(?:extract|summarize|implement|design|calculate|compare|analyze|write|verify|optimize|explain)\b/gi) || []).length;
  return Math.max(1, numbered + Math.min(3, connectors) + (actionVerbs >= 3 ? 1 : 0));
}

export function extractStructuredFeatures(prompt: string): {
  engineered: number[];
  summary: ClassifierFeatureSummary;
} {
  const clean = (prompt || '').trim();
  const lower = clean.toLowerCase();
  const tokenCount = estimateTokensRough(clean);
  const words = clean.split(/\s+/).filter(Boolean);
  const sentenceCount = Math.max(1, (clean.match(/[.!?]+(?:\s|$)/g) || []).length || 1);
  const lineCount = clean.split('\n').filter((l) => l.trim().length > 0).length;
  const subtaskCount = extractSubtaskSignals(clean);

  // Domain & signal matchers
  const mathHits = (
    lower.match(
      /\b(?:solve|equation|integral|derivative|differential|matrix|eigenvalue|probability|combinatorics|theorem|proof|lemma|induction|calculus|logarithm|quadratic|recurrence|polynomial|bayes|variance|gradient|convex|optimization)\b/g
    ) || []
  ).length + (clean.match(/[=+\-*/^∑∫√≤≥≠]/g) || []).length * 0.35;

  const codeHits = (
    lower.match(
      /\b(?:function|class|interface|typescript|javascript|python|rust|golang|sql|schema|postgres|kubernetes|docker|async|await|mutex|deadlock|concurrency|race condition|distributed|raft|consensus|refactor|debug|unit test|vitest|algorithm|complexity|big-o|memory leak|compiler|microservice|api endpoint)\b/g
    ) || []
  ).length + (clean.match(/```|\{|\}|=>|SELECT\s+|CREATE\s+TABLE/gi) || []).length * 0.8;

  const reasoningHits = (
    lower.match(
      /\b(?:why|analyze|compare|contrast|trade-off|tradeoffs|architecture|evaluate|critique|synthesize|strategy|strategic|implications|root cause|step-by-step|first principles|hypothesis|counterargument|edge cases|failure mode|bottleneck|design)\b/g
    ) || []
  ).length;

  const simpleHits = (
    lower.match(
      /\b(?:hello|hi|thanks|define|what is|who is|capital of|translate|fix typo|spelling|grammar|lowercase|uppercase|extract emails|extract names|convert to json|csv|bullet points|sentiment|classify|short summary|one sentence|yes or no|list)\b/g
    ) || []
  ).length;

  const expertHits = (
    lower.match(
      /\b(?:formal verification|tla\+|byzantine|lock-free|zero-knowledge|cryptographic|stochastic|hamiltonian|np-hard|np-complete|distributed consensus|multi-region active-active|incident postmortem|regulatory compliance|sec filing|differential privacy|theorem|adversarial|architecture blueprint|research synthesis)\b/g
    ) || []
  ).length;

  const docAnalysisHits = (
    lower.match(
      /\b(?:document|contract|clause|policy|handbook|transcript|report|spreadsheet|csv|audit|compliance|citation|excerpt|cross-reference|section|appendix|stakeholder)\b/g
    ) || []
  ).length;

  const creativeHits = (
    lower.match(
      /\b(?:story|poem|narrative|dialogue|campaign|brand voice|tagline|manifesto|screenplay|metaphor|novel|tone|persona)\b/g
    ) || []
  ).length;

  const dataHits = (
    lower.match(
      /\b(?:dataset|cohort|regression|correlation|percentile|anomaly|kpi|metrics|forecast|funnel|churn|attribution|cohort|pivot|histogram|time series)\b/g
    ) || []
  ).length;

  const longOutputCues = (
    lower.match(
      /\b(?:comprehensive|detailed|in-depth|exhaustive|complete|end-to-end|production-ready|step-by-step|report|specification|guide|roadmap|multi-section)\b/g
    ) || []
  ).length;

  const shortOutputCues = (
    lower.match(/\b(?:brief|concise|one line|one sentence|tl;dr|short|only json|just the answer|single word)\b/g) || []
  ).length;

  const mathIntensity = Math.min(1, mathHits / 4);
  const codeComplexity = Math.min(1, codeHits / 5);
  const reasoningDepth = Math.min(
    1,
    (reasoningHits * 0.22 + expertHits * 0.4 + Math.max(0, subtaskCount - 1) * 0.18 + Math.max(0, mathIntensity - 0.3) * 0.3)
  );
  const contextRequirement = Math.min(
    1,
    tokenCount / 700 + (docAnalysisHits > 0 ? 0.2 : 0) + (lineCount > 6 ? 0.15 : 0)
  );

  const expectedOutputLength = Math.max(
    40,
    Math.min(
      2400,
      Math.round(
        110 +
          tokenCount * 0.9 +
          longOutputCues * 240 -
          shortOutputCues * 70 +
          subtaskCount * 140 +
          codeComplexity * 260 +
          reasoningDepth * 300
      )
    )
  );

  const requiredCapabilities: string[] = [];
  if (simpleHits > 0 && reasoningDepth < 0.3 && codeComplexity < 0.25) requiredCapabilities.push('fast_extraction');
  if (mathIntensity >= 0.25) requiredCapabilities.push('symbolic_math');
  if (codeComplexity >= 0.25) requiredCapabilities.push('code_synthesis');
  if (reasoningDepth >= 0.45) requiredCapabilities.push('multi_step_reasoning');
  if (contextRequirement >= 0.45) requiredCapabilities.push('long_context');
  if (docAnalysisHits > 0) requiredCapabilities.push('document_grounding');
  if (dataHits > 0) requiredCapabilities.push('quantitative_analysis');
  if (creativeHits > 0) requiredCapabilities.push('creative_writing');
  if (requiredCapabilities.length === 0) requiredCapabilities.push('general_language');

  const avgWordLen =
    words.length > 0 ? words.reduce((s, w) => s + w.length, 0) / words.length : 0;
  const questionCount = (clean.match(/\?/g) || []).length;
  const codeFenceCount = (clean.match(/```/g) || []).length;
  const numericDensity =
    clean.length > 0 ? (clean.match(/\d/g) || []).length / Math.max(1, clean.length) : 0;
  const jsonCues = /\b(json|yaml|csv|markdown table|schema)\b/i.test(clean) ? 1 : 0;

  const engineered = [
    Math.min(1, Math.log1p(tokenCount) / Math.log1p(2000)), // 0
    Math.min(1, words.length / 250), // 1
    Math.min(1, sentenceCount / 12), // 2
    Math.min(1, lineCount / 15), // 3
    Math.min(1, (subtaskCount - 1) / 5), // 4
    Math.min(1, avgWordLen / 10), // 5
    Math.min(1, questionCount / 4), // 6
    Math.min(1, codeFenceCount / 2), // 7
    Math.min(1, numericDensity * 10), // 8
    jsonCues, // 9
    mathIntensity, // 10
    codeComplexity, // 11
    reasoningDepth, // 12
    contextRequirement, // 13
    Math.min(1, simpleHits / 3), // 14
    Math.min(1, expertHits / 3), // 15
    Math.min(1, docAnalysisHits / 3), // 16
    Math.min(1, creativeHits / 2), // 17
    Math.min(1, dataHits / 3), // 18
    Math.min(1, longOutputCues / 3), // 19
    Math.min(1, shortOutputCues / 2), // 20
    Math.min(1, expectedOutputLength / 1800), // 21
    requiredCapabilities.length / 6, // 22
    clean.includes(';') || clean.includes(':') ? 1 : 0, // 23
  ];

  return {
    engineered,
    summary: {
      tokenCount,
      sentenceCount,
      subtaskCount,
      reasoningDepth: Number(reasoningDepth.toFixed(3)),
      mathIntensity: Number(mathIntensity.toFixed(3)),
      codeComplexity: Number(codeComplexity.toFixed(3)),
      contextRequirement: Number(contextRequirement.toFixed(3)),
      expectedOutputLength,
      requiredCapabilities,
    },
  };
}

/**
 * WordPiece-style greedy subword tokenization compatible with HuggingFace vocabularies.
 */
export function wordPieceSubwords(text: string, vocabSet: Set<string>): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9_+\-*/=<>?!.:;()\[\]{}]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens: string[] = [];
  for (const word of words) {
    if (vocabSet.has(word)) {
      tokens.push(word);
      continue;
    }
    let start = 0;
    let matchedAny = false;
    while (start < word.length) {
      let end = word.length;
      let curSub: string | null = null;
      while (start < end) {
        let sub = word.slice(start, end);
        if (start > 0) sub = `##${sub}`;
        if (vocabSet.has(sub)) {
          curSub = sub;
          break;
        }
        end -= 1;
      }
      if (curSub) {
        tokens.push(curSub);
        matchedAny = true;
        start = end;
      } else {
        break;
      }
    }
    if (!matchedAny) {
      tokens.push(word);
    }
  }
  return tokens;
}

function hashBucket(token: string, dim: number): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h % dim;
}

export function buildFeatureVector(
  prompt: string,
  tokenizer: TokenizerArtifact
): { vector: Float32Array; summary: ClassifierFeatureSummary } {
  const { engineered, summary } = extractStructuredFeatures(prompt);
  const vocabIndex = new Map<string, number>();
  tokenizer.vocab.forEach((tok, idx) => vocabIndex.set(tok, idx));
  const vocabSet = new Set(tokenizer.vocab);

  const subwordVec = new Float32Array(tokenizer.subwordDim);
  const subwords = wordPieceSubwords(prompt, vocabSet);

  for (const sw of subwords) {
    const idx = vocabIndex.get(sw);
    if (idx !== undefined && idx < tokenizer.subwordDim) {
      subwordVec[idx] += 1;
    } else {
      // Fallback hashed subword projection into tail slots so unseen OOV tokens contribute weakly
      const bucket = hashBucket(sw, tokenizer.subwordDim);
      subwordVec[bucket] += 0.35;
    }
  }

  // L2-normalize subword TF vector
  let normSq = 0;
  for (let i = 0; i < subwordVec.length; i++) {
    normSq += subwordVec[i] * subwordVec[i];
  }
  if (normSq > 0) {
    const invNorm = 1 / Math.sqrt(normSq);
    for (let i = 0; i < subwordVec.length; i++) {
      subwordVec[i] *= invNorm;
    }
  }

  const out = new Float32Array(tokenizer.engineeredDim + tokenizer.subwordDim);
  for (let i = 0; i < engineered.length; i++) {
    const mean = tokenizer.featureMeans[i] ?? 0;
    const std = tokenizer.featureStds[i] && tokenizer.featureStds[i] > 1e-6 ? tokenizer.featureStds[i] : 1;
    out[i] = (engineered[i] - mean) / std;
  }
  for (let i = 0; i < tokenizer.subwordDim; i++) {
    out[tokenizer.engineeredDim + i] = subwordVec[i];
  }

  return { vector: out, summary };
}

export function runCalibratedMlpInference(
  vector: Float32Array,
  artifact: TrainedClassifierArtifact
): { predictedClass: ComplexityClass; probabilities: [number, number, number, number]; confidence: number } {
  const { inputDim, hiddenDim, numClasses, w1, b1, w2, b2 } = artifact;
  const hidden = new Float32Array(hiddenDim);

  for (let j = 0; j < hiddenDim; j++) {
    let sum = b1[j] || 0;
    for (let i = 0; i < inputDim; i++) {
      sum += vector[i] * w1[i * hiddenDim + j];
    }
    hidden[j] = sum > 0 ? sum : 0; // ReLU
  }

  const logits = new Float32Array(numClasses);
  let maxLogit = -Infinity;
  for (let k = 0; k < numClasses; k++) {
    let sum = b2[k] || 0;
    for (let j = 0; j < hiddenDim; j++) {
      sum += hidden[j] * w2[j * numClasses + k];
    }
    logits[k] = sum;
    if (sum > maxLogit) maxLogit = sum;
  }

  let expSum = 0;
  const probs = [0, 0, 0, 0] as [number, number, number, number];
  for (let k = 0; k < numClasses; k++) {
    const e = Math.exp(logits[k] - maxLogit);
    probs[k] = e;
    expSum += e;
  }
  let bestClass: ComplexityClass = 0;
  let bestProb = -1;
  for (let k = 0; k < numClasses; k++) {
    probs[k] = Number((probs[k] / (expSum || 1)).toFixed(4));
    if (probs[k] > bestProb) {
      bestProb = probs[k];
      bestClass = k as ComplexityClass;
    }
  }

  return {
    predictedClass: bestClass,
    probabilities: probs,
    confidence: Number(bestProb.toFixed(4)),
  };
}

export function predictFromArtifact(
  prompt: string,
  artifact: TrainedClassifierArtifact,
  thresholds: { localThreshold: number; cloudLiteThreshold: number },
  modelSource: 'onnx_mlp' | 'calibrated_weights' = 'calibrated_weights'
): ClassifierPrediction {
  const { vector, summary } = buildFeatureVector(prompt, artifact.tokenizer);
  const { predictedClass, probabilities, confidence } = runCalibratedMlpInference(vector, artifact);
  return {
    predictedClass,
    classLabel: CLASS_LABELS[predictedClass],
    probabilities,
    confidence,
    modelSource,
    features: summary,
    thresholdsUsed: thresholds,
  };
}

/**
 * Maps ML class probabilities [Simple, Moderate, Complex, Expert] onto a continuous 0..100 complexity index
 * so existing threshold rules & gauges stay smooth while respecting the ML classifier output.
 */
export function probabilitiesToScore(probs: [number, number, number, number]): number {
  const anchors = [16, 46, 74, 92];
  const score =
    probs[0] * anchors[0] +
    probs[1] * anchors[1] +
    probs[2] * anchors[2] +
    probs[3] * anchors[3];
  return Math.max(5, Math.min(98, Math.round(score)));
}
