export type ModelTier = 'local' | 'cloud_lite' | 'cloud_standard' | 'cloud_flagship';

export interface ModelSpec {
  id: string;
  name: string;
  provider: 'Local / Edge' | 'Google Gemini' | 'OpenAI' | 'Anthropic' | 'Custom Provider';
  tier: ModelTier;
  inputCostPer1M: number; // in USD (for local models, represents amortized hardware/compute cost > $0)
  outputCostPer1M: number; // in USD
  latencyAvgMs: number;
  reasoningCapability: number; // 0-100 score
  maxContext: number;
  description: string;
  status: 'online' | 'standby' | 'custom_endpoint' | 'offline';
  isLocal: boolean;
  providerModelName?: string;
  capabilities?: string[];
  supportsPrivacy?: boolean;
}

export interface ModelHealthStatus {
  modelId: string;
  name: string;
  provider: string;
  tier: ModelTier;
  status: 'online' | 'degraded' | 'offline';
  available?: boolean;
  latencyMs: number;
  throughputTokensPerSec: number;
  uptimePercent: number;
  lastChecked: string;
  egressMode: 'Local Edge (Trusted)' | 'Local Edge' | 'TLS 1.3 Cloud';
  isLocal: boolean;
  circuitState?: 'closed' | 'open' | 'half_open';
  errorMessage?: string;
  detectedModels?: string[];
}

export type ComplexityClass = 0 | 1 | 2 | 3;
export type ComplexityClassLabel = 'Simple' | 'Moderate' | 'Complex' | 'Expert';

export interface ClassifierFeatureSummary {
  tokenCount: number;
  sentenceCount: number;
  subtaskCount: number;
  reasoningDepth: number; // 0 - 1
  mathIntensity: number; // 0 - 1
  codeComplexity: number; // 0 - 1
  contextRequirement: number; // 0 - 1
  expectedOutputLength: number; // estimated tokens
  requiredCapabilities: string[];
}

export interface ClassifierPrediction {
  predictedClass: ComplexityClass;
  classLabel: ComplexityClassLabel;
  probabilities: [number, number, number, number];
  confidence: number;
  modelSource: 'onnx_mlp' | 'calibrated_weights';
  features: ClassifierFeatureSummary;
  thresholdsUsed: {
    localThreshold: number;
    cloudLiteThreshold: number;
  };
}

export type PrivacyCategory =
  | 'pii'
  | 'secret_api_key'
  | 'password_credential'
  | 'auth_token'
  | 'financial_identifier'
  | 'medical_phi'
  | 'confidential_business';

export interface PrivacyGuardResult {
  sensitive: boolean;
  riskLevel: 'none' | 'low' | 'high' | 'critical';
  categories: PrivacyCategory[];
  reasons: string[];
  blockedCloud: boolean;
  redactedText: string;
  detectedCount: number;
}

export type TaskCategory =
  | 'text_extraction'
  | 'data_formatting'
  | 'classification_sentiment'
  | 'factual_qa'
  | 'summarization'
  | 'code_generation'
  | 'mathematical_reasoning'
  | 'complex_synthesis'
  | 'multi_part_composite';

export interface SubTask {
  id: string;
  title: string;
  prompt: string;
  category: TaskCategory;
  complexityScore: number; // 0 - 100
  recommendedModelId: string;
  recommendedModelTier: ModelTier;
  routingRationale: string;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCost: number;
  flagshipCost: number;
  estimatedSavingsPercent: number;
  dependencies: string[]; // subtask IDs it depends on
  executionWave?: number;
  status?: 'pending' | 'routing' | 'running' | 'completed' | 'failed';
  result?: string;
  actualModelId?: string;
  actualLatencyMs?: number;
  actualTokens?: {
    input: number;
    output: number;
    total: number;
  };
  actualCost?: number;
  mlClass?: ComplexityClass;
  mlConfidence?: number;
  privacySensitive?: boolean;
  privacyCategories?: PrivacyCategory[];
  fallbackUsed?: boolean;
  errorMessage?: string;
}

export interface ComplexitySignal {
  name: string;
  weight: number; // e.g. +15, -10
  description: string;
  triggered: boolean;
}

export type RoutingRuleConditionType =
  | 'keyword_match'
  | 'regex'
  | 'category'
  | 'complexity_gte'
  | 'complexity_lte'
  | 'token_length_gt'
  | 'pii_detected';

export interface RoutingRule {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  priority: number;
  conditionType: RoutingRuleConditionType;
  conditionValue: string;
  targetModelId: string;
  reasonTemplate: string;
  hitCount: number;
  createdAt: string;
}

export interface RoutingAnalysis {
  overallComplexity: number; // 0 - 100
  isMultiPart: boolean;
  detectedCategory: TaskCategory;
  complexitySignals: ComplexitySignal[];
  subTasks: SubTask[];
  recommendedModelId: string;
  recommendedModelTier: ModelTier;
  routingPolicyMatched: string;
  routingRationale: string;
  matchedRuleId?: string;
  matchedRuleName?: string;
  confidenceScore: number; // 0 - 1
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCost: number;
  baselineFlagshipCost: number;
  projectedSavingsPercent: number;
  mlPrediction?: ClassifierPrediction;
  privacyGuard?: Omit<PrivacyGuardResult, 'redactedText'>;
  costBreakdown?: {
    modelCostUsd: number;
    localComputeCostUsd: number;
    cloudSpendUsd: number;
    baselineCostUsd: number;
    estimatedSavingsUsd: number;
    isEstimated: boolean;
    baselineModelId: string;
  };
  candidateModelsEvaluated?: Array<{
    modelId: string;
    tier: ModelTier;
    eligible: boolean;
    reason: string;
  }>;
}

export interface ExecutionTrace {
  id: string;
  timestamp: string;
  requestSource?: string;
  prompt: string;
  routingAnalysis: RoutingAnalysis;
  selectedModelId: string;
  isOverridden: boolean;
  originalModelId?: string;
  originalCost?: number;
  overrideModelId?: string;
  overrideReason?: string;
  overriddenBy?: string;
  overriddenAt?: string;
  matchedRuleId?: string;
  matchedRuleName?: string;
  subTaskResults?: {
    subTaskId: string;
    title?: string;
    modelId: string;
    output: string;
    latencyMs: number;
    tokens: { input: number; output: number };
    cost: number;
    dependencies?: string[];
    executionWave?: number;
    privacyLocked?: boolean;
    fallbackUsed?: boolean;
    errorMessage?: string;
  }[];
  finalOutput: string;
  totalLatencyMs: number;
  totalTokens: {
    input: number;
    output: number;
    total: number;
  };
  totalCost: number;
  baselineCost: number;
  costReductionPercent: number;
  qualityRating?: number; // 1-5 or evaluation score
  userFeedback?: 'optimal' | 'underpowered' | 'overpowered';
  privacyLocked?: boolean;
  privacyCategories?: PrivacyCategory[];
  promptRedacted?: boolean;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  actualProviderSpendUsd?: number;
  localComputeCostUsd?: number;
  tokenUsageSource?: 'provider_reported' | 'estimated';
  executionSuccess?: boolean;
  errorMessage?: string;
}

export interface BenchmarkItem {
  id: string;
  benchmark: 'GSM8K' | 'MMLU' | 'EnterpriseOps' | 'CodeRefactor';
  question: string;
  groundTruth: string;
  expectedCategory: TaskCategory;
  complexity: number;
  idealModelTier: ModelTier;
}

export interface BenchmarkResult {
  itemId: string;
  benchmark: string;
  question: string;
  groundTruth: string;
  flagship: {
    modelId: string;
    output: string;
    accuracy: number; // 0 or 1
    latencyMs: number;
    cost: number;
  };
  local: {
    modelId: string;
    output: string;
    accuracy: number; // 0 or 1
    latencyMs: number;
    cost: number;
  };
  routed: {
    modelId: string;
    routedTier: ModelTier;
    output: string;
    accuracy: number; // 0 or 1
    latencyMs: number;
    cost: number;
  };
}

export interface BenchmarkSuiteSummary {
  id: string;
  timestamp: string;
  totalItems: number;
  results: BenchmarkResult[];
  flagshipAccuracy: number;
  localAccuracy: number;
  routedAccuracy: number;
  flagshipTotalCost: number;
  localTotalCost: number;
  routedTotalCost: number;
  costReductionPercent: number; // e.g. 64.2%
  qualityRetentionPercent: number; // e.g. 98.5%
  qualityDeltaPercent: number; // e.g. -1.5%
}

export interface ABComparisonRequest {
  modelAId: string;
  modelBId: string;
  prompt: string;
  groundTruth?: string;
}

export interface ModelComparisonStats {
  modelId: string;
  modelName: string;
  tier: ModelTier;
  output: string;
  latencyMs: number;
  tokens: {
    input: number;
    output: number;
    total: number;
  };
  cost: number;
  usageSource?: 'provider_reported' | 'estimated';
  costPerSuccessfulResponse?: number | null;
  executionError?: string;
  automatedChecks?: {
    nonEmpty: boolean;
    jsonValid?: boolean;
    groundTruthMatch?: boolean;
    groundTruthScore?: number;
    formatCompliance: number;
    passed: boolean;
  };
  scores: {
    correctness: number; // derived strictly from automated ground-truth/heuristic checks (0-100)
    reasoningDepth: number; // structural step/evidence density (0-100)
    formatPrecision: number; // structural/JSON/list compliance (0-100)
    roiEfficiency: number; // quality-per-dollar relative check (0-100)
  };
}

export interface ABComparisonResult {
  id: string;
  timestamp: string;
  prompt: string;
  groundTruth?: string;
  complexityScore: number;
  complexityCategory: TaskCategory;
  evaluationType: 'automated_checks';
  userVote?: 'modelA' | 'modelB' | 'tie';
  modelA: ModelComparisonStats;
  modelB: ModelComparisonStats;
  costDeltaUsd: number;
  costSavingsPercent: number; // Model A vs Model B
  latencyDeltaMs: number;
  verdict: {
    winner: 'modelA' | 'modelB' | 'tie';
    headline: string;
    analysis: string;
    routingRecommendation: string;
  };
}


export interface RoutingPolicyConfig {
  preset: 'max_savings' | 'balanced' | 'quality_first' | 'custom';
  localThreshold: number; // complexity <= threshold goes to local (e.g. 35)
  cloudLiteThreshold: number; // complexity <= threshold goes to cloud_lite (e.g. 72)
  enableAutoDecomposition: boolean;
  privacyStrictLocal: boolean;
  latencyBudgetMs: number;
  enableFallbackCascade: boolean;
  customOllamaUrl: string;
  customRules: RoutingRule[];
  localModelId?: string;
  cloudLiteModelId?: string;
  flagshipModelId?: string;
  baselineModelId?: string;
  trustedLocalEndpoint?: boolean;
  mlConfidenceThreshold?: number;
  localComputeCostPer1M?: number;
}

export interface SystemMetrics {
  totalRequests: number;
  totalCostSavedUsd: number;
  baselineCostUsd: number;
  actualCostUsd: number;
  overallCostReductionPercent: number;
  averageLatencyMs: number;
  averageComplexityScore: number;
  averageQualityRetention: number;
  overriddenCount: number;
  ruleMatchedCount: number;
  localRequests?: number;
  cloudRequests?: number;
  fallbackCount?: number;
  privacyBlockedCount?: number;
  avgClassificationConfidence?: number;
  localComputeCostUsd?: number;
  actualProviderSpendUsd?: number;
  costPerRequestUsd?: number;
  costPerSuccessfulTaskUsd?: number;
  successfulTasksCount?: number;
  modelUsageDistribution?: Record<string, number>;
  mlClassDistribution?: Record<ComplexityClassLabel, number>;
  tierDistribution: {
    local: number;
    cloud_lite: number;
    cloud_standard: number;
    cloud_flagship: number;
  };
  recentTraces: ExecutionTrace[];
}

export type DocumentSensitivity = 'public' | 'internal' | 'confidential_pii';

export type StudioPrivacyMode = 'auto' | 'strict_local' | 'anonymize_cloud';

export interface PiiEntitySummary {
  names: number;
  rollIds: number;
  emails: number;
  phones: number;
  ssns: number;
  academicRows: number;
  flaggedColumns: string[];
  totalEntities: number;
}

export interface NumericColumnStat {
  column: string;
  count: number;
  mean: number;
  min: number;
  max: number;
  median: number;
  passCount: number;
  passRatePercent: number;
}

export interface ScoreBucket {
  range: string;
  count: number;
}

export interface SpreadsheetSummary {
  sheetName: string;
  sheetNames: string[];
  headers: string[];
  rowCount: number;
  passThreshold: number;
  scoreColumns: string[];
  identifierColumns: string[];
  overallMeanScore: number;
  overallPassRatePercent: number;
  atRiskCount: number;
  columnStats: NumericColumnStat[];
  distributionBuckets: ScoreBucket[];
  anonymizedRows: Record<string, string | number>[];
  rawRows: Record<string, string | number>[];
  computedAt: string;
}

export interface StudioDocument {
  id: string;
  name: string;
  fileType: 'xlsx' | 'csv' | 'pdf' | 'docx' | 'txt';
  mimeType: string;
  sizeBytes: number;
  sensitivity: DocumentSensitivity;
  piiSummary: PiiEntitySummary;
  localLock: boolean;
  isSample: boolean;
  pageOrRowCount: number;
  chunkCount: number;
  hasEmbeddings: boolean;
  rawPreview: string;
  sheetSummary?: SpreadsheetSummary;
  createdAt: string;
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  chunkIndex: number;
  locationLabel: string;
  content: string;
  redactedContent: string;
  hasPii: boolean;
  similarityScore: number;
  matchMethod: 'hybrid_embedding_bm25' | 'local_bm25';
}

export interface RagQueryResult {
  documentId: string;
  documentName: string;
  question: string;
  answer: string;
  privacyModeUsed: 'strict_local' | 'anonymized_cloud' | 'public_cloud';
  maskedTokenCount: number;
  citations: RetrievedChunk[];
  trace: ExecutionTrace;
}

export interface ExcelQueryResult {
  documentId: string;
  documentName: string;
  question: string;
  answer: string;
  privacyModeUsed: 'strict_local' | 'anonymized_cloud' | 'public_cloud';
  maskedTokenCount: number;
  deterministicFactsUsed: string[];
  trace: ExecutionTrace;
}

export interface AgentStageResult {
  stage: 'analyst' | 'mentor' | 'scheduler';
  title: string;
  roleDescription: string;
  status: 'completed' | 'failed';
  modelId: string;
  modelTier: ModelTier;
  complexityScore: number;
  privacyPosture: 'zero_egress_local' | 'pii_anonymized_cloud' | 'public_cloud';
  maskedTokenCount: number;
  latencyMs: number;
  cost: number;
  baselineCost: number;
  tokens: {
    input: number;
    output: number;
    total: number;
  };
  output: string;
  traceId: string;
  isOverridden?: boolean;
}

export interface AgentPipelineRun {
  id: string;
  documentId: string;
  datasetName: string;
  cohortFocus: string;
  passThreshold: number;
  privacyMode: StudioPrivacyMode;
  status: 'completed' | 'failed';
  stages: AgentStageResult[];
  totalCost: number;
  baselineCost: number;
  costSavingsPercent: number;
  totalLatencyMs: number;
  createdAt: string;
}

