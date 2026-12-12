import { analyzeComplexity } from '../lib/classifier';
import {
  calculateCost,
  DEFAULT_CLOUD_LITE_MODEL_ID,
  DEFAULT_CLOUD_STANDARD_MODEL_ID,
  DEFAULT_LOCAL_MODEL_ID,
  FLAGSHIP_MODEL_ID,
  SUPPORTED_MODELS,
} from '../lib/pricing';
import {
  AgentPipelineRun,
  AgentStageResult,
  ExecutionTrace,
  RoutingPolicyConfig,
  SpreadsheetSummary,
  StudioDocument,
  StudioPrivacyMode,
} from '../types/router';
import {
  getDocumentByIdFromDb,
  saveAgentLog,
  saveAgentRunInDb,
  upsertTraceInDb,
} from '../lib/db';
import {
  getUserDocumentByIdPg,
  listUserAgentRunsPg,
  upsertUserAgentRunPg,
  upsertUserTracePg,
} from '../db/repository.ts';
import { retrieveRelevantChunks } from './documentEngine';
import { anonymizeTextWithVault, rehydrateText } from './privacy';
import { GoogleGenAI } from '@google/genai';

export interface ModelExecutorCallbacks {
  executeLocal: (
    prompt: string,
    modelId?: string
  ) => Promise<{ text: string; latencyMs: number; tokens: { input: number; output: number } }>;
  executeCloud: (
    prompt: string,
    modelId: string,
    systemInstruction?: string
  ) => Promise<{ text: string; latencyMs: number; tokens: { input: number; output: number } }>;
}

function buildStageSystemPrompt(stage: 'analyst' | 'mentor' | 'scheduler'): string {
  if (stage === 'analyst') {
    return 'You are an Academic Cohort Analyst Agent. Given deterministic statistics and anonymized student rows, identify the hardest subjects, root bottlenecks, attendance correlations, and at-risk cohorts concisely using structured bullet points.';
  }
  if (stage === 'mentor') {
    return 'You are an Academic Mentor Agent. Based on the Analyst findings, craft targeted study interventions, prerequisite bridge topics, and actionable weekly practice guidance for the struggling cohort.';
  }
  return 'You are an Academic Scheduler Agent. Turn the Mentor interventions into a concrete 4-week remedial timetable (Week 1 to Week 4, Tuesday/Thursday 15:30-17:00 slots, checkpoints, and faculty office hours) ready for department rollout.';
}

function formatDeterministicMetricsDigest(
  doc: StudioDocument,
  summary: SpreadsheetSummary,
  privacyMode: StudioPrivacyMode
): string {
  const rowsToInclude =
    privacyMode === 'strict_local' || !doc.localLock
      ? summary.anonymizedRows.slice(0, 12)
      : summary.anonymizedRows.slice(0, 12);
  const colLines = summary.columnStats
    .map(
      (c) =>
        `- ${c.column}: Mean ${c.mean}% · Median ${c.median}% · Min ${c.min}% · Max ${c.max}% · Pass Rate ${c.passRatePercent}% (${c.passCount}/${c.count})`
    )
    .join('\n');

  return [
    `Dataset: ${doc.name} (${summary.rowCount} rows, Pass Threshold: ${summary.passThreshold}%)`,
    `Overall Mean Score: ${summary.overallMeanScore}% · Overall Pass Rate: ${summary.overallPassRatePercent}% · At-Risk Count: ${summary.atRiskCount}`,
    `Subject Breakdown:\n${colLines}`,
    `Sample Cohort Records (De-identified):\n${JSON.stringify(rowsToInclude, null, 2)}`,
  ].join('\n\n');
}

export async function runThreeStageAgentPipeline(params: {
  userId: number;
  documentId: string;
  cohortFocus: string;
  passThreshold?: number;
  privacyMode: StudioPrivacyMode;
  policy: RoutingPolicyConfig;
  ai: GoogleGenAI | null;
  executors: ModelExecutorCallbacks;
}): Promise<AgentPipelineRun> {
  const pgDoc = await getUserDocumentByIdPg(params.userId, params.documentId);
  const doc = pgDoc || getDocumentByIdFromDb(params.documentId);
  if (!doc) {
    throw new Error('Selected dataset or document was not found in your workspace.');
  }

  const runId = `agent-run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const startAll = Date.now();
  const stages: AgentStageResult[] = [];

  let groundContext = '';
  if (doc.sheetSummary) {
    groundContext = formatDeterministicMetricsDigest(doc, doc.sheetSummary, params.privacyMode);
  } else {
    const chunks = await retrieveRelevantChunks({
      documentId: doc.id,
      query: params.cohortFocus || 'key findings policy governance cohort intervention',
      topK: 4,
      ai: params.ai,
      allowCloudEmbedding: params.privacyMode !== 'strict_local' && !doc.localLock,
    });
    groundContext = chunks.map((c) => `[${c.locationLabel}]\n${c.redactedContent}`).join('\n\n');
  }

  const isConfidential = doc.sensitivity === 'confidential_pii' || doc.localLock;
  const knownNames = doc.sheetSummary
    ? doc.sheetSummary.rawRows
        .map((r) => {
          const nameKey = Object.keys(r).find((k) =>
            /^(?:name|student(?:_?name)?|full_?name)$/i.test(k)
          );
          return nameKey ? String(r[nameKey] || '') : '';
        })
        .filter(Boolean)
    : [];

  const executeStage = async (
    stage: 'analyst' | 'mentor' | 'scheduler',
    title: string,
    roleDescription: string,
    stagePromptRaw: string,
    forcedModelId?: string
  ): Promise<AgentStageResult> => {
    let privacyPosture: AgentStageResult['privacyPosture'] = 'public_cloud';
    let effectivePrompt = stagePromptRaw;
    let maskedTokenCount = 0;
    let tokenMap: Record<string, string> = {};

    const mustStayLocal =
      params.privacyMode === 'strict_local' ||
      params.policy.privacyStrictLocal ||
      (isConfidential && params.privacyMode === 'auto' && stage === 'analyst');

    if (isConfidential || params.privacyMode === 'anonymize_cloud') {
      const anonymized = anonymizeTextWithVault(stagePromptRaw, doc.id, knownNames);
      effectivePrompt = anonymized.redactedText;
      tokenMap = anonymized.tokenMap;
      maskedTokenCount = anonymized.maskedCount;
    }

    const analysis = analyzeComplexity(effectivePrompt, params.policy);

    let chosenModelId = forcedModelId || analysis.recommendedModelId;
    if (mustStayLocal) {
      chosenModelId = stage === 'analyst' ? 'local-qwen-2.5-7b' : DEFAULT_LOCAL_MODEL_ID;
      privacyPosture = 'zero_egress_local';
    } else {
      if (!forcedModelId) {
        if (stage === 'analyst') {
          chosenModelId = isConfidential ? DEFAULT_LOCAL_MODEL_ID : DEFAULT_CLOUD_LITE_MODEL_ID;
        } else if (stage === 'mentor') {
          chosenModelId = DEFAULT_CLOUD_LITE_MODEL_ID;
        } else {
          chosenModelId = DEFAULT_CLOUD_STANDARD_MODEL_ID;
        }
      }
      const chosenSpec = SUPPORTED_MODELS.find((m) => m.id === chosenModelId);
      if (chosenSpec?.isLocal) {
        privacyPosture = 'zero_egress_local';
      } else {
        privacyPosture =
          maskedTokenCount > 0 || isConfidential ? 'pii_anonymized_cloud' : 'public_cloud';
      }
    }

    const targetSpec = SUPPORTED_MODELS.find((m) => m.id === chosenModelId) || SUPPORTED_MODELS[0];
    const execResult = targetSpec.isLocal
      ? await params.executors.executeLocal(effectivePrompt, targetSpec.id)
      : await params.executors.executeCloud(
          effectivePrompt,
          targetSpec.id,
          buildStageSystemPrompt(stage)
        );

    const finalOutput =
      Object.keys(tokenMap).length > 0 ? rehydrateText(execResult.text, tokenMap) : execResult.text;
    const cost = calculateCost(targetSpec.id, execResult.tokens.input, execResult.tokens.output);
    const baselineCost = calculateCost(
      FLAGSHIP_MODEL_ID,
      execResult.tokens.input,
      execResult.tokens.output
    );
    const reductionPct =
      baselineCost > 0
        ? Math.max(0, Number((((baselineCost - cost) / baselineCost) * 100).toFixed(1)))
        : 0;

    const traceId = `trace-agent-${stage}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const stageTrace: ExecutionTrace = {
      id: traceId,
      timestamp: new Date().toISOString(),
      requestSource: `Agent Studio · ${title}`,
      prompt: `[Dataset: ${doc.name}] Focus: ${params.cohortFocus}\n\n${effectivePrompt.slice(0, 600)}`,
      routingAnalysis: {
        ...analysis,
        recommendedModelId: targetSpec.id,
        recommendedModelTier: targetSpec.tier,
        routingPolicyMatched:
          privacyPosture === 'zero_egress_local'
            ? 'Zero-Egress Cohort Isolation'
            : privacyPosture === 'pii_anonymized_cloud'
            ? 'PII-Redacted Cloud Dispatch'
            : analysis.routingPolicyMatched,
        routingRationale:
          privacyPosture === 'zero_egress_local'
            ? `Stage "${title}" confined to local model (${targetSpec.name}) for $0 cost and zero network egress.`
            : `Stage "${title}" routed to ${targetSpec.name} (${maskedTokenCount} sensitive identifiers masked via vault).`,
      },
      selectedModelId: targetSpec.id,
      isOverridden: Boolean(forcedModelId),
      matchedRuleId: analysis.matchedRuleId,
      matchedRuleName: analysis.matchedRuleName,
      finalOutput,
      totalLatencyMs: execResult.latencyMs,
      totalTokens: {
        input: execResult.tokens.input,
        output: execResult.tokens.output,
        total: execResult.tokens.input + execResult.tokens.output,
      },
      totalCost: cost,
      baselineCost,
      costReductionPercent: reductionPct,
    };

    upsertTraceInDb(stageTrace);
    await upsertUserTracePg(params.userId, stageTrace);
    saveAgentLog({
      id: `alog-${runId}-${stage}`,
      runId,
      documentId: doc.id,
      datasetName: doc.name,
      stage,
      title,
      modelId: targetSpec.id,
      complexityScore: analysis.overallComplexity,
      privacyPosture,
      maskedTokenCount,
      latencyMs: execResult.latencyMs,
      cost,
      baselineCost,
      traceId,
      isOverridden: Boolean(forcedModelId),
      promptPreview: effectivePrompt.slice(0, 400),
      outputPreview: finalOutput.slice(0, 800),
      metadata: {
        cohortFocus: params.cohortFocus,
        privacyMode: params.privacyMode,
        tokens: stageTrace.totalTokens,
      },
    });

    return {
      stage,
      title,
      roleDescription,
      status: 'completed',
      modelId: targetSpec.id,
      modelTier: targetSpec.tier,
      complexityScore: analysis.overallComplexity,
      privacyPosture,
      maskedTokenCount,
      latencyMs: execResult.latencyMs,
      cost,
      baselineCost,
      tokens: stageTrace.totalTokens,
      output: finalOutput,
      traceId,
      isOverridden: Boolean(forcedModelId),
    };
  };

  const analystPrompt = `Analyze this academic dataset and summarize numeric bottlenecks, hardest subjects, attendance correlations, and top intervention priorities.\nFocus Goal: ${params.cohortFocus}\n\n${groundContext}`;
  const stage1 = await executeStage(
    'analyst',
    '01. Cohort Analyst',
    'Inspects deterministic score stats, identifies failing subjects, and profiles at-risk cohorts.',
    analystPrompt
  );
  stages.push(stage1);

  const mentorPrompt = `Using these Analyst findings, design a faculty mentoring plan with prerequisite topic refreshers, targeted practice exercises, and small-group coaching guidelines.\nFocus Goal: ${params.cohortFocus}\n\nAnalyst Findings:\n${stage1.output}`;
  const stage2 = await executeStage(
    'mentor',
    '02. Academic Mentor',
    'Crafts personalized study modules, conceptual refreshers, and faculty mentoring checklists.',
    mentorPrompt
  );
  stages.push(stage2);

  const schedulerPrompt = `Convert the Analyst findings and Mentor plan into an actionable 4-week remedial timetable (Week 1-4, Tuesday & Thursday 15:30-17:00 slots, weekly quiz checkpoints, and office hour blocks).\nFocus Goal: ${params.cohortFocus}\n\nMentor Plan:\n${stage2.output.slice(0, 1800)}`;
  const stage3 = await executeStage(
    'scheduler',
    '03. Intervention Scheduler',
    'Allocates weekly remedial lab slots, milestone assessments, and faculty coordination timeline.',
    schedulerPrompt
  );
  stages.push(stage3);

  const totalCost = Number(stages.reduce((acc, s) => acc + s.cost, 0).toFixed(7));
  const baselineCost = Number(stages.reduce((acc, s) => acc + s.baselineCost, 0).toFixed(7));
  const costSavingsPercent =
    baselineCost > 0
      ? Math.max(0, Number((((baselineCost - totalCost) / baselineCost) * 100).toFixed(1)))
      : 100;

  const run: AgentPipelineRun = {
    id: runId,
    documentId: doc.id,
    datasetName: doc.name,
    cohortFocus: params.cohortFocus,
    passThreshold: params.passThreshold || doc.sheetSummary?.passThreshold || 50,
    privacyMode: params.privacyMode,
    status: 'completed',
    stages,
    totalCost,
    baselineCost,
    costSavingsPercent,
    totalLatencyMs: Date.now() - startAll,
    createdAt: new Date().toISOString(),
  };

  saveAgentRunInDb(run);
  await upsertUserAgentRunPg(params.userId, run);
  return run;
}

export async function overrideAgentStage(params: {
  userId: number;
  runId: string;
  stage: 'analyst' | 'mentor' | 'scheduler';
  targetModelId: string;
  reason?: string;
  adminName?: string;
  executors: ModelExecutorCallbacks;
}): Promise<AgentPipelineRun> {
  const runs = await listUserAgentRunsPg(params.userId, 50);
  const run = runs.find((r) => r.id === params.runId);
  if (!run) throw new Error('Agent workflow run not found.');

  const stageIdx = run.stages.findIndex((s) => s.stage === params.stage);
  if (stageIdx === -1) throw new Error('Agent stage not found in workflow run.');

  const targetSpec = SUPPORTED_MODELS.find((m) => m.id === params.targetModelId);
  if (!targetSpec) throw new Error('Invalid target model selected.');

  const stageObj = run.stages[stageIdx];
  const promptContext =
    params.stage === 'analyst'
      ? `Re-evaluate dataset "${run.datasetName}" with focus: ${run.cohortFocus}`
      : params.stage === 'mentor'
      ? `Refine Mentor intervention strategy for "${run.datasetName}" (Focus: ${run.cohortFocus}) based on Analyst findings:\n${run.stages[0]?.output || ''}`
      : `Rebuild 4-week remedial timetable for "${run.datasetName}" (Focus: ${run.cohortFocus}) based on Mentor guidance:\n${run.stages[1]?.output || ''}`;

  const execRes = targetSpec.isLocal
    ? await params.executors.executeLocal(promptContext, targetSpec.id)
    : await params.executors.executeCloud(
        promptContext,
        targetSpec.id,
        buildStageSystemPrompt(params.stage)
      );

  const newCost = calculateCost(targetSpec.id, execRes.tokens.input, execRes.tokens.output);
  const baseCost = calculateCost(FLAGSHIP_MODEL_ID, execRes.tokens.input, execRes.tokens.output);
  const totalTokens = execRes.tokens.input + execRes.tokens.output;

  const updatedStage: AgentStageResult = {
    ...stageObj,
    modelId: targetSpec.id,
    modelTier: targetSpec.tier,
    privacyPosture: targetSpec.isLocal
      ? 'zero_egress_local'
      : stageObj.maskedTokenCount > 0
      ? 'pii_anonymized_cloud'
      : 'public_cloud',
    latencyMs: execRes.latencyMs,
    cost: newCost,
    baselineCost: baseCost,
    tokens: {
      input: execRes.tokens.input,
      output: execRes.tokens.output,
      total: totalTokens,
    },
    output: execRes.text,
    isOverridden: true,
  };

  run.stages[stageIdx] = updatedStage;
  run.totalCost = Number(run.stages.reduce((a, s) => a + s.cost, 0).toFixed(7));
  run.baselineCost = Number(run.stages.reduce((a, s) => a + s.baselineCost, 0).toFixed(7));
  run.costSavingsPercent =
    run.baselineCost > 0
      ? Math.max(0, Number((((run.baselineCost - run.totalCost) / run.baselineCost) * 100).toFixed(1)))
      : 100;

  const traceAnalysis = analyzeComplexity(promptContext);
  const updatedTrace: ExecutionTrace = {
    id: stageObj.traceId,
    timestamp: new Date().toISOString(),
    requestSource: `Agent Studio · ${stageObj.title}`,
    prompt: promptContext.slice(0, 600),
    routingAnalysis: traceAnalysis,
    selectedModelId: targetSpec.id,
    isOverridden: true,
    originalModelId: stageObj.modelId,
    originalCost: stageObj.cost,
    overrideModelId: targetSpec.id,
    overrideReason:
      params.reason || `Admin manually re-executed ${stageObj.title} on ${targetSpec.name}.`,
    overriddenBy: params.adminName || 'Admin',
    overriddenAt: new Date().toISOString(),
    finalOutput: execRes.text,
    totalLatencyMs: execRes.latencyMs,
    totalTokens: updatedStage.tokens,
    totalCost: newCost,
    baselineCost: baseCost,
    costReductionPercent:
      baseCost > 0 ? Math.max(0, Number((((baseCost - newCost) / baseCost) * 100).toFixed(1))) : 100,
  };

  upsertTraceInDb(updatedTrace);
  await upsertUserTracePg(params.userId, updatedTrace);
  saveAgentRunInDb(run);
  await upsertUserAgentRunPg(params.userId, run);
  saveAgentLog({
    id: `alog-${run.id}-${params.stage}-override-${Date.now()}`,
    runId: run.id,
    documentId: run.documentId,
    datasetName: run.datasetName,
    stage: params.stage,
    title: stageObj.title,
    modelId: targetSpec.id,
    complexityScore: traceAnalysis.overallComplexity,
    privacyPosture: updatedStage.privacyPosture,
    maskedTokenCount: updatedStage.maskedTokenCount,
    latencyMs: execRes.latencyMs,
    cost: newCost,
    baselineCost: baseCost,
    traceId: stageObj.traceId,
    isOverridden: true,
    promptPreview: promptContext.slice(0, 400),
    outputPreview: execRes.text.slice(0, 800),
    metadata: {
      overrideReason: updatedTrace.overrideReason,
      overriddenBy: updatedTrace.overriddenBy,
    },
  });
  return run;
}
