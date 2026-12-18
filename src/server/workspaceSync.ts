import type { GoogleGenAI } from '@google/genai';
import { analyzeComplexity } from '../lib/classifier';
import {
  calculateCost,
  estimateTokenCount,
  FLAGSHIP_MODEL_ID,
  SUPPORTED_MODELS,
} from '../lib/pricing';
import type {
  ExecutionTrace,
  RoutingPolicyConfig,
  StudioDocument,
  SystemMetrics,
} from '../types/router.ts';
import {
  getUserTracesCountPg,
  listUserDocumentsPg,
  upsertUserDocumentPg,
  upsertUserTracePg,
} from '../db/repository.ts';
import {
  buildSampleFacultyHandbookText,
  buildSampleStudentsWorkbookBuffer,
  ingestUploadedBuffer,
} from './documentEngine.ts';
import { getDocumentByIdFromDb } from '../lib/db.ts';

export async function seedInitialTracesForUser(
  userId: number,
  policy: RoutingPolicyConfig,
  displayName?: string
): Promise<void> {
  const existingCount = await getUserTracesCountPg(userId);
  if (existingCount > 0) return;

  const adminActor = displayName || 'Workspace Admin';
  const seedSpecs: {
    prompt: string;
    source: string;
    minutesAgo: number;
    outputPreview: string;
    latencyMs: number;
    manualOverride?: { modelId: string; reason: string; admin: string };
  }[] = [
    {
      prompt:
        'CONFIDENTIAL PII: Scrub SSN and patient IDs from record: "Patient Elena Rostova, SSN 412-88-9012, HealthID HID-4410, Cardiology follow-up."',
      source: 'HIPAA Gateway',
      minutesAgo: 4,
      outputPreview:
        '{"redactedText":"Patient [REDACTED_NAME], SSN [REDACTED_SSN], HealthID [REDACTED_ID], Cardiology follow-up.","zeroDataEgress":true}',
      latencyMs: 92,
    },
    {
      prompt:
        'Audit our Go distributed consensus Raft implementation for potential goroutine deadlocks and write unit test verification.',
      source: 'Engineering CI',
      minutesAgo: 9,
      outputPreview:
        '### Concurrency Audit\nIdentified unbuffered channel send inside `appendEntriesLoop()` holding `mu.Lock()`. Recommend buffered select with `ctx.Done()` guard and `go test -race` harness.',
      latencyMs: 1180,
    },
    {
      prompt:
        'Convert this raw CRM export into valid JSON: "Maya Lin / maya.lin@orbital.io / Austin | Liam Chen / liam@vector.dev / Toronto"',
      source: 'CRM Sync Worker',
      minutesAgo: 14,
      outputPreview:
        '[{"name":"Maya Lin","email":"maya.lin@orbital.io","city":"Austin"},{"name":"Liam Chen","email":"liam@vector.dev","city":"Toronto"}]',
      latencyMs: 108,
    },
    {
      prompt:
        'Write a PostgreSQL table schema with partial composite indexes for multi-tenant invoice ledger queries and foreign key cascades.',
      source: 'Schema Copilot',
      minutesAgo: 21,
      outputPreview:
        "CREATE TABLE tenant_invoices (\n  id UUID PRIMARY KEY,\n  tenant_id UUID NOT NULL,\n  status TEXT NOT NULL,\n  amount_cents BIGINT NOT NULL\n);\nCREATE INDEX idx_tenant_open ON tenant_invoices (tenant_id, created_at) WHERE status = 'OPEN';",
      latencyMs: 390,
    },
    {
      prompt:
        'Janet has 42 marbles. She gives 1/3 to Mark, then 2/7 of the remaining marbles to Sarah, then buys 15 new marbles. Solve step-by-step.',
      source: 'Reasoning Eval',
      minutesAgo: 29,
      outputPreview:
        'Step 1: 42 * (1/3) = 14 given to Mark, leaving 28.\nStep 2: 28 * (2/7) = 8 given to Sarah, leaving 20.\nStep 3: 20 + 15 = 35 marbles final count.',
      latencyMs: 1340,
    },
    {
      prompt:
        'Classify sentiment and urgency of customer ticket: "Checkout API returning 502 Bad Gateway for 18 minutes across EU-West!"',
      source: 'Zendesk Webhook',
      minutesAgo: 37,
      outputPreview:
        '{"category":"urgent_support_escalation","sentiment":"negative","urgency":"P1_critical","confidence":0.97}',
      latencyMs: 98,
    },
    {
      prompt:
        '1. Extract all vendor emails and amounts from: "Vendor: Apex Cloud, billing@apex.io, Total: $18,900.00".\n2. Write an executive memo analyzing how automated invoice validation reduces DSO by 11 days.',
      source: 'FinOps Pipeline',
      minutesAgo: 46,
      outputPreview:
        '## Integrated Multi-Model Response\n### Extract vendor emails & amounts [Handled by local-llama-3.2-3b]\n{"emails":["billing@apex.io"],"amounts":["$18,900.00"]}\n### Executive DSO Memo [Handled by gemini-3.1-flash-lite]\nAutomated pre-validation eliminates 3.4 manual touchpoints per invoice...',
      latencyMs: 440,
    },
    {
      prompt:
        'Draft a concise release announcement for NexusRoute v3.4 highlighting latency telemetry, custom routing policies, and dark mode parity.',
      source: 'Product Marketing',
      minutesAgo: 58,
      outputPreview:
        'Introducing NexusRoute v3.4: Real-time complexity vector transparency, deterministic routing rules, and sub-120ms edge fallbacks...',
      latencyMs: 310,
      manualOverride: {
        modelId: 'gemini-3.8-flash',
        reason: 'Elevated to Standard Flash for sharper brand voice alignment on customer-facing release copy.',
        admin: adminActor,
      },
    },
  ];

  for (let idx = 0; idx < seedSpecs.length; idx++) {
    const spec = seedSpecs[idx];
    const analysis = analyzeComplexity(spec.prompt, policy);
    const inputTokens = estimateTokenCount(spec.prompt);
    const outputTokens = estimateTokenCount(spec.outputPreview);
    const baselineCost = calculateCost(FLAGSHIP_MODEL_ID, inputTokens, outputTokens);

    const isOverridden = Boolean(spec.manualOverride);
    const chosenModelId = spec.manualOverride
      ? spec.manualOverride.modelId
      : analysis.isMultiPart && analysis.subTasks.length > 1
      ? 'multi-part-routed'
      : analysis.recommendedModelId;

    const originalCost =
      analysis.isMultiPart && analysis.subTasks.length > 1
        ? analysis.subTasks.reduce(
            (acc, st) =>
              acc +
              calculateCost(
                st.recommendedModelId,
                Math.max(10, Math.round(inputTokens / analysis.subTasks.length)),
                Math.max(40, Math.round(outputTokens / analysis.subTasks.length))
              ),
            0
          )
        : calculateCost(analysis.recommendedModelId, inputTokens, outputTokens);

    const totalCost = spec.manualOverride
      ? calculateCost(spec.manualOverride.modelId, inputTokens, outputTokens)
      : originalCost;

    const costReductionPercent =
      baselineCost > 0
        ? Math.max(0, Number((((baselineCost - totalCost) / baselineCost) * 100).toFixed(1)))
        : 0;

    const trace: ExecutionTrace = {
      id: `trace-seed-u${userId}-${1000 + idx}`,
      timestamp: new Date(Date.now() - spec.minutesAgo * 60 * 1000).toISOString(),
      requestSource: spec.source,
      prompt: spec.prompt,
      routingAnalysis: analysis,
      selectedModelId: chosenModelId,
      isOverridden,
      originalModelId: isOverridden ? analysis.recommendedModelId : undefined,
      originalCost: isOverridden ? originalCost : undefined,
      overrideModelId: spec.manualOverride?.modelId,
      overrideReason: spec.manualOverride?.reason,
      overriddenBy: spec.manualOverride?.admin,
      overriddenAt: spec.manualOverride
        ? new Date(Date.now() - (spec.minutesAgo - 2) * 60 * 1000).toISOString()
        : undefined,
      matchedRuleId: analysis.matchedRuleId,
      matchedRuleName: analysis.matchedRuleName,
      subTaskResults:
        analysis.isMultiPart && analysis.subTasks.length > 1
          ? analysis.subTasks.map((st) => ({
              subTaskId: st.id,
              title: st.title,
              modelId: st.recommendedModelId,
              output: `Processed subtask "${st.title}" via ${st.recommendedModelId}`,
              latencyMs: Math.round(spec.latencyMs / analysis.subTasks.length),
              tokens: {
                input: st.estimatedInputTokens,
                output: st.estimatedOutputTokens,
              },
              cost: st.estimatedCost,
            }))
          : undefined,
      finalOutput: spec.outputPreview,
      totalLatencyMs: spec.latencyMs,
      totalTokens: {
        input: inputTokens,
        output: outputTokens,
        total: inputTokens + outputTokens,
      },
      totalCost,
      baselineCost,
      costReductionPercent,
    };

    await upsertUserTracePg(userId, trace);
  }
}

export async function ensureUserSampleDocuments(
  userId: number,
  ai: GoogleGenAI | null,
  forceReload = false
): Promise<StudioDocument[]> {
  const existing = await listUserDocumentsPg(userId);
  if (existing.length > 0 && !forceReload) {
    // Ensure chunk store has local chunks for retrieval
    for (const doc of existing) {
      if (doc.id.startsWith('sample-students-xlsx-u') && !getDocumentByIdFromDb(doc.id)) {
        const xlsxBuf = buildSampleStudentsWorkbookBuffer();
        await ingestUploadedBuffer({
          buffer: xlsxBuf,
          originalName: doc.name,
          mimeType: doc.mimeType,
          ai,
          isSample: true,
          customId: doc.id,
        });
      } else if (doc.id.startsWith('sample-faculty-handbook-u') && !getDocumentByIdFromDb(doc.id)) {
        const handbookBuf = Buffer.from(buildSampleFacultyHandbookText(), 'utf8');
        await ingestUploadedBuffer({
          buffer: handbookBuf,
          originalName: doc.name,
          mimeType: doc.mimeType,
          ai,
          isSample: true,
          customId: doc.id,
        });
      }
    }
    return existing;
  }

  const xlsxId = `sample-students-xlsx-u${userId}`;
  const xlsxBuf = buildSampleStudentsWorkbookBuffer();
  const xlsxDoc = await ingestUploadedBuffer({
    buffer: xlsxBuf,
    originalName: 'students_midterm_marks.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ai,
    isSample: true,
    customId: xlsxId,
  });
  await upsertUserDocumentPg(userId, xlsxDoc);

  const handbookId = `sample-faculty-handbook-u${userId}`;
  const handbookBuf = Buffer.from(buildSampleFacultyHandbookText(), 'utf8');
  const handbookDoc = await ingestUploadedBuffer({
    buffer: handbookBuf,
    originalName: 'Faculty_Handbook_2026.txt',
    mimeType: 'text/plain',
    ai,
    isSample: true,
    customId: handbookId,
  });
  await upsertUserDocumentPg(userId, handbookDoc);

  return listUserDocumentsPg(userId);
}

export function buildMetricsSummary(allTraces: ExecutionTrace[]): SystemMetrics {
  const totalRequests = allTraces.length;
  const baselineCost = allTraces.reduce((a, b) => a + b.baselineCost, 0);
  const actualCost = allTraces.reduce((a, b) => a + b.totalCost, 0);
  const totalCostSaved = Math.max(0, baselineCost - actualCost);
  const overallCostReductionPercent =
    baselineCost > 0 ? Number(((totalCostSaved / baselineCost) * 100).toFixed(1)) : 0;

  const tierCounts = {
    local: 0,
    cloud_lite: 0,
    cloud_standard: 0,
    cloud_flagship: 0,
  };

  const modelUsageDistribution: Record<string, number> = {};
  const mlClassDistribution: Record<'Simple' | 'Moderate' | 'Complex' | 'Expert', number> = {
    Simple: 0,
    Moderate: 0,
    Complex: 0,
    Expert: 0,
  };

  let totalLatency = 0;
  let totalComplexity = 0;
  let totalRetention = 0;
  let totalConfidence = 0;
  let confidenceCount = 0;
  let overriddenCount = 0;
  let ruleMatchedCount = 0;
  let localRequests = 0;
  let cloudRequests = 0;
  let fallbackCount = 0;
  let privacyBlockedCount = 0;
  let localComputeCostUsd = 0;
  let actualProviderSpendUsd = 0;
  let successfulTasksCount = 0;

  allTraces.forEach((t) => {
    totalLatency += t.totalLatencyMs;
    const complexity = t.routingAnalysis.overallComplexity;
    totalComplexity += complexity;
    if (t.isOverridden) overriddenCount++;
    if (t.matchedRuleId || t.routingAnalysis.matchedRuleId) ruleMatchedCount++;
    if (t.fallbackUsed) fallbackCount++;
    if (t.privacyLocked || t.routingAnalysis.privacyGuard?.blockedCloud) privacyBlockedCount++;
    if (t.executionSuccess !== false) successfulTasksCount++;

    if (typeof t.routingAnalysis.confidenceScore === 'number') {
      totalConfidence += t.routingAnalysis.confidenceScore;
      confidenceCount++;
    }

    const mlLabel = t.routingAnalysis.mlPrediction?.classLabel;
    if (mlLabel && mlClassDistribution[mlLabel] !== undefined) {
      mlClassDistribution[mlLabel]++;
    }

    const activeSpec = SUPPORTED_MODELS.find((m) => m.id === t.selectedModelId);
    const tier = activeSpec?.tier || t.routingAnalysis.recommendedModelTier || 'cloud_standard';
    if (tierCounts[tier] !== undefined) {
      tierCounts[tier]++;
    }

    if (tier === 'local' || activeSpec?.isLocal) {
      localRequests++;
      localComputeCostUsd += t.localComputeCostUsd ?? t.totalCost;
    } else {
      cloudRequests++;
      actualProviderSpendUsd += t.actualProviderSpendUsd ?? t.totalCost;
    }

    const modelKey = t.selectedModelId || 'unknown';
    modelUsageDistribution[modelKey] = (modelUsageDistribution[modelKey] || 0) + 1;

    const capability = activeSpec?.reasoningCapability ?? (t.selectedModelId === 'multi-part-routed' ? 96 : 85);
    const traceRetention =
      complexity <= capability
        ? 100
        : Math.max(55, 100 - (complexity - capability) * 0.8);
    totalRetention += traceRetention;
  });

  const avgClassificationConfidence =
    confidenceCount > 0 ? Number((totalConfidence / confidenceCount).toFixed(3)) : 0;
  const costPerRequestUsd =
    totalRequests > 0 ? Number((actualCost / totalRequests).toFixed(6)) : 0;
  const costPerSuccessfulTaskUsd =
    successfulTasksCount > 0 ? Number((actualCost / successfulTasksCount).toFixed(6)) : 0;

  return {
    totalRequests,
    totalCostSavedUsd: Number(totalCostSaved.toFixed(6)),
    baselineCostUsd: Number(baselineCost.toFixed(6)),
    actualCostUsd: Number(actualCost.toFixed(6)),
    overallCostReductionPercent,
    averageLatencyMs: totalRequests > 0 ? Math.round(totalLatency / totalRequests) : 0,
    averageComplexityScore: totalRequests > 0 ? Math.round(totalComplexity / totalRequests) : 0,
    averageQualityRetention:
      totalRequests > 0 ? Number((totalRetention / totalRequests).toFixed(1)) : 0,
    overriddenCount,
    ruleMatchedCount,
    localRequests,
    cloudRequests,
    fallbackCount,
    privacyBlockedCount,
    avgClassificationConfidence,
    localComputeCostUsd: Number(localComputeCostUsd.toFixed(6)),
    actualProviderSpendUsd: Number(actualProviderSpendUsd.toFixed(6)),
    costPerRequestUsd,
    costPerSuccessfulTaskUsd,
    successfulTasksCount,
    modelUsageDistribution,
    mlClassDistribution,
    tierDistribution: tierCounts,
    recentTraces: allTraces,
  };
}
