import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  agentLogs,
  agentRuns,
  executionTraces,
  routingPolicies,
  routingRules,
  studioDocuments,
  users,
} from './schema.ts';
import type {
  AgentPipelineRun,
  ExecutionTrace,
  RoutingPolicyConfig,
  RoutingRule,
  StudioDocument,
} from '../types/router.ts';
import { DEFAULT_ROUTING_POLICY } from '../lib/classifier';
import type { AgentLogRecord } from '../lib/db.ts';

export type DbUser = typeof users.$inferSelect;

/**
 * Atomically inserts or updates a Firebase-authenticated user in Cloud SQL PostgreSQL.
 */
export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<DbUser> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const fallbackName = cleanEmail.split('@')[0].replace(/[._-]+/g, ' ');
    const resolvedName = (displayName || fallbackName || 'NexusRoute Architect').trim();

    const [row] = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        displayName: resolvedName,
        organization: 'NexusRoute Cloud Workspace',
        role: 'AI Systems Architect',
        tier: 'Enterprise Scale',
        monthlyBudgetUsd: 25000,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          displayName: resolvedName,
          updatedAt: new Date(),
        },
      })
      .returning();

    return row;
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  updates: { organization?: string; role?: string }
): Promise<DbUser> {
  try {
    const [row] = await db
      .update(users)
      .set({
        ...(updates.organization ? { organization: updates.organization.trim().slice(0, 120) } : {}),
        ...(updates.role ? { role: updates.role.trim().slice(0, 120) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return row;
  } catch (error) {
    console.error('Database error in updateUserProfile:', error);
    throw new Error('Failed to update user profile.', { cause: error });
  }
}

// --- Routing Policy & Custom Rules ---

export async function getUserPolicyFromPg(userId: number): Promise<RoutingPolicyConfig> {
  try {
    const [policyRow] = await db
      .select()
      .from(routingPolicies)
      .where(eq(routingPolicies.userId, userId));

    const ruleRows = await db
      .select()
      .from(routingRules)
      .where(eq(routingRules.userId, userId))
      .orderBy(routingRules.priority, routingRules.createdAt);

    let effectivePolicy = policyRow;
    if (!effectivePolicy) {
      const [inserted] = await db
        .insert(routingPolicies)
        .values({
          userId,
          preset: DEFAULT_ROUTING_POLICY.preset,
          localThreshold: DEFAULT_ROUTING_POLICY.localThreshold,
          cloudLiteThreshold: DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
          privacyStrictLocal: DEFAULT_ROUTING_POLICY.privacyStrictLocal,
          enableAutoDecomposition: DEFAULT_ROUTING_POLICY.enableAutoDecomposition,
          customOllamaUrl: DEFAULT_ROUTING_POLICY.customOllamaUrl || null,
        })
        .onConflictDoNothing()
        .returning();

      effectivePolicy =
        inserted ||
        (
          await db
            .select()
            .from(routingPolicies)
            .where(eq(routingPolicies.userId, userId))
        )[0];
    }

    let mappedRules: RoutingRule[];
    if (ruleRows.length > 0) {
      mappedRules = ruleRows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        enabled: r.enabled,
        priority: r.priority,
        conditionType: r.conditionType as RoutingRule['conditionType'],
        conditionValue: r.conditionValue,
        targetModelId: r.targetModelId,
        reasonTemplate: r.reasonTemplate,
        hitCount: r.hitCount,
        createdAt: r.createdAt.toISOString(),
      }));
    } else {
      const seededRules = DEFAULT_ROUTING_POLICY.customRules.map((r) => ({
        ...r,
        id: `${r.id}-u${userId}`,
      }));
      await replaceUserRulesInPg(userId, seededRules);
      mappedRules = seededRules;
    }

    return {
      preset: (effectivePolicy?.preset || DEFAULT_ROUTING_POLICY.preset) as RoutingPolicyConfig['preset'],
      localThreshold: effectivePolicy?.localThreshold ?? DEFAULT_ROUTING_POLICY.localThreshold,
      cloudLiteThreshold: effectivePolicy?.cloudLiteThreshold ?? DEFAULT_ROUTING_POLICY.cloudLiteThreshold,
      privacyStrictLocal: effectivePolicy?.privacyStrictLocal ?? DEFAULT_ROUTING_POLICY.privacyStrictLocal,
      enableAutoDecomposition:
        effectivePolicy?.enableAutoDecomposition ?? DEFAULT_ROUTING_POLICY.enableAutoDecomposition,
      latencyBudgetMs: DEFAULT_ROUTING_POLICY.latencyBudgetMs,
      enableFallbackCascade: DEFAULT_ROUTING_POLICY.enableFallbackCascade,
      customOllamaUrl: effectivePolicy?.customOllamaUrl || '',
      customRules: mappedRules,
    };
  } catch (error) {
    console.error('Database error in getUserPolicyFromPg:', error);
    throw new Error('Failed to load routing policy.', { cause: error });
  }
}

export async function saveUserPolicyToPg(
  userId: number,
  policy: RoutingPolicyConfig
): Promise<RoutingPolicyConfig> {
  try {
    await db
      .insert(routingPolicies)
      .values({
        userId,
        preset: policy.preset,
        localThreshold: policy.localThreshold,
        cloudLiteThreshold: policy.cloudLiteThreshold,
        privacyStrictLocal: policy.privacyStrictLocal,
        enableAutoDecomposition: policy.enableAutoDecomposition,
        customOllamaUrl: policy.customOllamaUrl || null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: routingPolicies.userId,
        set: {
          preset: policy.preset,
          localThreshold: policy.localThreshold,
          cloudLiteThreshold: policy.cloudLiteThreshold,
          privacyStrictLocal: policy.privacyStrictLocal,
          enableAutoDecomposition: policy.enableAutoDecomposition,
          customOllamaUrl: policy.customOllamaUrl || null,
          updatedAt: new Date(),
        },
      });

    if (Array.isArray(policy.customRules)) {
      await replaceUserRulesInPg(userId, policy.customRules);
    }

    return getUserPolicyFromPg(userId);
  } catch (error) {
    console.error('Database error in saveUserPolicyToPg:', error);
    throw new Error('Failed to save routing policy.', { cause: error });
  }
}

export async function replaceUserRulesInPg(userId: number, rules: RoutingRule[]): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(routingRules).where(eq(routingRules.userId, userId));
      if (rules.length > 0) {
        await tx.insert(routingRules).values(
          rules.map((r, idx) => ({
            id: r.id,
            userId,
            name: r.name,
            description: r.description || '',
            enabled: Boolean(r.enabled),
            priority: typeof r.priority === 'number' ? r.priority : idx + 1,
            conditionType: r.conditionType,
            conditionValue: r.conditionValue || '',
            targetModelId: r.targetModelId,
            reasonTemplate: r.reasonTemplate,
            hitCount: r.hitCount || 0,
            createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
          }))
        );
      }
    });
  } catch (error) {
    console.error('Database error in replaceUserRulesInPg:', error);
    throw new Error('Failed to update routing rules.', { cause: error });
  }
}

export async function incrementUserRuleHitInPg(userId: number, ruleId: string): Promise<void> {
  try {
    await db
      .update(routingRules)
      .set({ hitCount: sql`${routingRules.hitCount} + 1` })
      .where(and(eq(routingRules.id, ruleId), eq(routingRules.userId, userId)));
  } catch (error) {
    console.error('Database error in incrementUserRuleHitInPg:', error);
  }
}

// --- Execution Traces ---

export async function getUserTracesCountPg(userId: number): Promise<number> {
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(executionTraces)
      .where(eq(executionTraces.userId, userId));
    return row?.count || 0;
  } catch (error) {
    console.error('Database error in getUserTracesCountPg:', error);
    throw new Error('Failed to count execution traces.', { cause: error });
  }
}

export async function listUserTracesPg(userId: number, limit = 250): Promise<ExecutionTrace[]> {
  try {
    const rows = await db
      .select({ payloadJson: executionTraces.payloadJson })
      .from(executionTraces)
      .where(eq(executionTraces.userId, userId))
      .orderBy(desc(executionTraces.createdAt))
      .limit(limit);
    return rows.map((r) => r.payloadJson);
  } catch (error) {
    console.error('Database error in listUserTracesPg:', error);
    throw new Error('Failed to fetch execution traces.', { cause: error });
  }
}

export async function getUserTraceByIdPg(
  userId: number,
  traceId: string
): Promise<ExecutionTrace | null> {
  try {
    const [row] = await db
      .select({ payloadJson: executionTraces.payloadJson })
      .from(executionTraces)
      .where(and(eq(executionTraces.id, traceId), eq(executionTraces.userId, userId)));
    return row?.payloadJson || null;
  } catch (error) {
    console.error('Database error in getUserTraceByIdPg:', error);
    throw new Error('Failed to fetch execution trace.', { cause: error });
  }
}

export async function upsertUserTracePg(userId: number, trace: ExecutionTrace): Promise<void> {
  try {
    await db
      .insert(executionTraces)
      .values({
        id: trace.id,
        userId,
        requestSource: trace.requestSource || 'Router Gateway',
        prompt: trace.prompt,
        selectedModelId: trace.selectedModelId,
        isOverridden: Boolean(trace.isOverridden),
        totalCost: trace.totalCost,
        baselineCost: trace.baselineCost,
        overallComplexity: trace.routingAnalysis.overallComplexity,
        matchedRuleId: trace.matchedRuleId || null,
        payloadJson: trace,
        createdAt: trace.timestamp ? new Date(trace.timestamp) : new Date(),
      })
      .onConflictDoUpdate({
        target: executionTraces.id,
        set: {
          selectedModelId: trace.selectedModelId,
          isOverridden: Boolean(trace.isOverridden),
          totalCost: trace.totalCost,
          baselineCost: trace.baselineCost,
          overallComplexity: trace.routingAnalysis.overallComplexity,
          matchedRuleId: trace.matchedRuleId || null,
          payloadJson: trace,
        },
      });
  } catch (error) {
    console.error('Database error in upsertUserTracePg:', error);
    throw new Error('Failed to save execution trace.', { cause: error });
  }
}

// --- Studio Documents ---

export async function listUserDocumentsPg(userId: number): Promise<StudioDocument[]> {
  try {
    const rows = await db
      .select({ payloadJson: studioDocuments.payloadJson })
      .from(studioDocuments)
      .where(eq(studioDocuments.userId, userId))
      .orderBy(desc(studioDocuments.createdAt));
    return rows.map((r) => r.payloadJson);
  } catch (error) {
    console.error('Database error in listUserDocumentsPg:', error);
    throw new Error('Failed to list studio documents.', { cause: error });
  }
}

export async function getUserDocumentByIdPg(
  userId: number,
  documentId: string
): Promise<StudioDocument | null> {
  try {
    const [row] = await db
      .select({ payloadJson: studioDocuments.payloadJson })
      .from(studioDocuments)
      .where(and(eq(studioDocuments.id, documentId), eq(studioDocuments.userId, userId)));
    return row?.payloadJson || null;
  } catch (error) {
    console.error('Database error in getUserDocumentByIdPg:', error);
    throw new Error('Failed to load document.', { cause: error });
  }
}

export async function upsertUserDocumentPg(userId: number, doc: StudioDocument): Promise<StudioDocument> {
  try {
    await db
      .insert(studioDocuments)
      .values({
        id: doc.id,
        userId,
        name: doc.name,
        fileType: doc.fileType,
        sensitivity: doc.sensitivity,
        localLock: Boolean(doc.localLock),
        chunkCount: doc.chunkCount,
        pageOrRowCount: doc.pageOrRowCount,
        payloadJson: doc,
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(),
      })
      .onConflictDoUpdate({
        target: studioDocuments.id,
        set: {
          name: doc.name,
          sensitivity: doc.sensitivity,
          localLock: Boolean(doc.localLock),
          chunkCount: doc.chunkCount,
          pageOrRowCount: doc.pageOrRowCount,
          payloadJson: doc,
        },
      });
    return doc;
  } catch (error) {
    console.error('Database error in upsertUserDocumentPg:', error);
    throw new Error('Failed to store document metadata.', { cause: error });
  }
}

export async function deleteUserDocumentPg(userId: number, documentId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(studioDocuments)
      .where(and(eq(studioDocuments.id, documentId), eq(studioDocuments.userId, userId)))
      .returning({ id: studioDocuments.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database error in deleteUserDocumentPg:', error);
    throw new Error('Failed to delete document.', { cause: error });
  }
}

// --- Studio Agent Pipeline Runs & Stage Logs ---

export async function upsertUserAgentRunPg(userId: number, run: AgentPipelineRun): Promise<void> {
  try {
    await db
      .insert(agentRuns)
      .values({
        id: run.id,
        userId,
        documentId: run.documentId,
        datasetName: run.datasetName,
        privacyMode: run.privacyMode,
        totalCost: run.totalCost,
        baselineCost: run.baselineCost,
        payloadJson: run,
        createdAt: run.createdAt ? new Date(run.createdAt) : new Date(),
      })
      .onConflictDoUpdate({
        target: agentRuns.id,
        set: {
          totalCost: run.totalCost,
          baselineCost: run.baselineCost,
          payloadJson: run,
        },
      });

    // Mirror stage entries into normalized agentLogs table cleanly
    for (const st of run.stages) {
      const logId = `alog-${run.id}-${st.stage}`;
      await db
        .insert(agentLogs)
        .values({
          id: logId,
          userId,
          runId: run.id,
          documentId: run.documentId,
          datasetName: run.datasetName,
          stage: st.stage,
          title: st.title,
          modelId: st.modelId,
          complexityScore: st.complexityScore,
          privacyPosture: st.privacyPosture,
          maskedTokenCount: st.maskedTokenCount || 0,
          latencyMs: st.latencyMs,
          cost: st.cost,
          baselineCost: st.baselineCost,
          traceId: st.traceId,
          isOverridden: Boolean(st.isOverridden),
          outputPreview: st.output.slice(0, 800),
          payloadJson: {
            stage: st.stage,
            tokens: st.tokens,
            privacyMode: run.privacyMode,
          },
          createdAt: run.createdAt ? new Date(run.createdAt) : new Date(),
        })
        .onConflictDoUpdate({
          target: agentLogs.id,
          set: {
            modelId: st.modelId,
            privacyPosture: st.privacyPosture,
            latencyMs: st.latencyMs,
            cost: st.cost,
            baselineCost: st.baselineCost,
            isOverridden: Boolean(st.isOverridden),
            outputPreview: st.output.slice(0, 800),
          },
        });
    }
  } catch (error) {
    console.error('Database error in upsertUserAgentRunPg:', error);
    throw new Error('Failed to persist agent workflow run.', { cause: error });
  }
}

export async function listUserAgentRunsPg(
  userId: number,
  limit = 30
): Promise<AgentPipelineRun[]> {
  try {
    const rows = await db
      .select({ payloadJson: agentRuns.payloadJson })
      .from(agentRuns)
      .where(eq(agentRuns.userId, userId))
      .orderBy(desc(agentRuns.createdAt))
      .limit(limit);
    return rows.map((r) => r.payloadJson);
  } catch (error) {
    console.error('Database error in listUserAgentRunsPg:', error);
    throw new Error('Failed to fetch agent runs.', { cause: error });
  }
}

export async function queryUserPersistentHistoryPg(
  userId: number,
  query: {
    type?: 'all' | 'documents' | 'agents' | 'logs' | 'traces';
    documentId?: string;
    search?: string;
    privacyMode?: string;
    limit?: number;
  } = {}
) {
  try {
    const type = query.type || 'all';
    const limit = Math.max(1, Math.min(250, Number(query.limit) || 50));
    const search = (query.search || '').trim();
    const pattern = search ? `%${search}%` : '';

    let documents: StudioDocument[] = [];
    if (type === 'all' || type === 'documents') {
      const filters = [eq(studioDocuments.userId, userId)];
      if (query.documentId) filters.push(eq(studioDocuments.id, query.documentId));
      if (pattern) {
        const searchCond = or(
          ilike(studioDocuments.name, pattern),
          ilike(studioDocuments.sensitivity, pattern)
        );
        if (searchCond) filters.push(searchCond);
      }
      const rows = await db
        .select({ payloadJson: studioDocuments.payloadJson })
        .from(studioDocuments)
        .where(and(...filters))
        .orderBy(desc(studioDocuments.createdAt))
        .limit(limit);
      documents = rows.map((r) => r.payloadJson);
    }

    let runs: AgentPipelineRun[] = [];
    if (type === 'all' || type === 'agents') {
      const filters = [eq(agentRuns.userId, userId)];
      if (query.documentId) filters.push(eq(agentRuns.documentId, query.documentId));
      if (query.privacyMode) filters.push(eq(agentRuns.privacyMode, query.privacyMode));
      if (pattern) {
        const searchCond = ilike(agentRuns.datasetName, pattern);
        filters.push(searchCond);
      }
      const rows = await db
        .select({ payloadJson: agentRuns.payloadJson })
        .from(agentRuns)
        .where(and(...filters))
        .orderBy(desc(agentRuns.createdAt))
        .limit(limit);
      runs = rows.map((r) => r.payloadJson);
    }

    let logs: AgentLogRecord[] = [];
    if (type === 'all' || type === 'logs' || type === 'agents') {
      const filters = [eq(agentLogs.userId, userId)];
      if (query.documentId) filters.push(eq(agentLogs.documentId, query.documentId));
      if (pattern) {
        const searchCond = or(
          ilike(agentLogs.datasetName, pattern),
          ilike(agentLogs.title, pattern),
          ilike(agentLogs.modelId, pattern),
          ilike(agentLogs.outputPreview, pattern)
        );
        if (searchCond) filters.push(searchCond);
      }
      const rows = await db
        .select()
        .from(agentLogs)
        .where(and(...filters))
        .orderBy(desc(agentLogs.createdAt))
        .limit(limit);
      logs = rows.map((r) => ({
        id: r.id,
        runId: r.runId,
        documentId: r.documentId,
        datasetName: r.datasetName,
        stage: r.stage,
        title: r.title,
        modelId: r.modelId,
        complexityScore: r.complexityScore,
        privacyPosture: r.privacyPosture,
        maskedTokenCount: r.maskedTokenCount,
        latencyMs: r.latencyMs,
        cost: r.cost,
        baselineCost: r.baselineCost,
        traceId: r.traceId || undefined,
        isOverridden: r.isOverridden,
        promptPreview: '',
        outputPreview: r.outputPreview,
        metadata: r.payloadJson || {},
        createdAt: r.createdAt.toISOString(),
      }));
    }

    let traces: ExecutionTrace[] = [];
    if (type === 'all' || type === 'traces') {
      const filters = [eq(executionTraces.userId, userId)];
      if (pattern) {
        const searchCond = or(
          ilike(executionTraces.prompt, pattern),
          ilike(executionTraces.requestSource, pattern),
          ilike(executionTraces.selectedModelId, pattern)
        );
        if (searchCond) filters.push(searchCond);
      }
      const rows = await db
        .select({ payloadJson: executionTraces.payloadJson })
        .from(executionTraces)
        .where(and(...filters))
        .orderBy(desc(executionTraces.createdAt))
        .limit(limit);
      traces = rows.map((r) => r.payloadJson);
    }

    const [docCount] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(studioDocuments)
      .where(eq(studioDocuments.userId, userId));
    const [runStats] = await db
      .select({
        cnt: sql<number>`count(*)::int`,
        cost: sql<number>`coalesce(sum(${agentRuns.totalCost}), 0)::double precision`,
        baseline: sql<number>`coalesce(sum(${agentRuns.baselineCost}), 0)::double precision`,
      })
      .from(agentRuns)
      .where(eq(agentRuns.userId, userId));
    const [logCount] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(agentLogs)
      .where(eq(agentLogs.userId, userId));
    const [traceCount] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(executionTraces)
      .where(eq(executionTraces.userId, userId));

    const totalAgentCost = Number((runStats?.cost || 0).toFixed(6));
    const totalBaselineCost = Number((runStats?.baseline || 0).toFixed(6));

    return {
      documents,
      agentRuns: runs,
      agentLogs: logs,
      traces,
      summary: {
        totalDocuments: docCount?.cnt || 0,
        totalAgentRuns: runStats?.cnt || 0,
        totalAgentLogs: logCount?.cnt || 0,
        totalTraces: traceCount?.cnt || 0,
        totalAgentCost,
        totalCostSaved: Number(Math.max(0, totalBaselineCost - totalAgentCost).toFixed(6)),
      },
    };
  } catch (error) {
    console.error('Database error in queryUserPersistentHistoryPg:', error);
    throw new Error('Failed to query workspace history.', { cause: error });
  }
}
