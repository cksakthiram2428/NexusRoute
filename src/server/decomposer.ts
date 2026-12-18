import type { GoogleGenAI } from '@google/genai';
import { executeModelWithReliability, ProviderAdapters } from './providers';
import { getModelSpec } from '../lib/pricing';
import type { RoutingPolicyConfig, SubTask } from '../types/router';

export interface SubTaskExecutionRecord {
  subTaskId: string;
  title: string;
  modelId: string;
  output: string;
  latencyMs: number;
  tokens: { input: number; output: number };
  cost: number;
  localComputeCostUsd: number;
  cloudSpendUsd: number;
  usageSource: 'provider_reported' | 'estimated';
  dependencies: string[];
  executionWave: number;
  privacyLocked: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  errorMessage?: string;
}

export interface DecomposedExecutionOutput {
  subTaskResults: SubTaskExecutionRecord[];
  mergedOutput: string;
  totalLatencyMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCost: number;
  localComputeCostUsd: number;
  cloudSpendUsd: number;
  fallbackUsed: boolean;
  privacyLocked: boolean;
  tokenUsageSource: 'provider_reported' | 'estimated';
}

/**
 * Computes topological execution waves from subtask dependencies.
 * Independent tasks share Wave 1 and execute concurrently.
 */
export function buildExecutionWaves(subTasks: SubTask[]): SubTask[][] {
  const remaining = new Map<string, SubTask>();
  for (const st of subTasks) remaining.set(st.id, st);

  const completedIds = new Set<string>();
  const waves: SubTask[][] = [];
  let waveNum = 1;

  while (remaining.size > 0) {
    const ready: SubTask[] = [];
    for (const st of remaining.values()) {
      const depsReady = (st.dependencies || []).every(
        (d) => !remaining.has(d) || completedIds.has(d)
      );
      if (depsReady) {
        ready.push({ ...st, executionWave: waveNum });
      }
    }

    // Cycle safety guard: break deadlock by running remaining tasks in next wave
    if (ready.length === 0) {
      const rest = Array.from(remaining.values()).map((st) => ({
        ...st,
        executionWave: waveNum,
      }));
      waves.push(rest);
      break;
    }

    waves.push(ready);
    for (const r of ready) {
      remaining.delete(r.id);
      completedIds.add(r.id);
    }
    waveNum += 1;
  }

  return waves;
}

/**
 * Executes a decomposed multi-part DAG with concurrent independent waves,
 * sequential dependency context forwarding, per-subtask privacy enforcement,
 * and source-attributed merged synthesis.
 */
export async function executeDecomposedPlan(params: {
  subTasks: SubTask[];
  policy: RoutingPolicyConfig;
  ai: GoogleGenAI | null;
  adapters?: ProviderAdapters;
}): Promise<DecomposedExecutionOutput> {
  const startAll = Date.now();
  const waves = buildExecutionWaves(params.subTasks);
  const completedOutputs = new Map<string, SubTaskExecutionRecord>();
  const orderedRecords: SubTaskExecutionRecord[] = [];

  for (const wave of waves) {
    const waveResults = await Promise.all(
      wave.map(async (st): Promise<SubTaskExecutionRecord> => {
        const depContext = (st.dependencies || [])
          .map((depId) => {
            const dep = completedOutputs.get(depId);
            return dep ? `[Dependency Output: ${dep.title} (${dep.modelId})]\n${dep.output}` : '';
          })
          .filter(Boolean)
          .join('\n\n');

        const promptWithDeps = depContext
          ? `${st.prompt}\n\nPrior Dependency Context:\n${depContext}`
          : st.prompt;

        const res = await executeModelWithReliability({
          prompt: promptWithDeps,
          modelId: st.recommendedModelId,
          policy: params.policy,
          ai: params.ai,
          adapters: params.adapters,
        });

        const spec = getModelSpec(res.modelId);
        return {
          subTaskId: st.id,
          title: st.title,
          modelId: res.modelId,
          output: res.text,
          latencyMs: res.latencyMs,
          tokens: { input: res.tokens.input, output: res.tokens.output },
          cost: res.cost,
          localComputeCostUsd: res.localComputeCostUsd,
          cloudSpendUsd: res.cloudSpendUsd,
          usageSource: res.usageSource,
          dependencies: st.dependencies || [],
          executionWave: st.executionWave || 1,
          privacyLocked: Boolean(st.privacySensitive) && spec.isLocal,
          fallbackUsed: res.fallbackUsed,
          fallbackReason: res.fallbackReason,
        };
      })
    );

    for (const rec of waveResults) {
      completedOutputs.set(rec.subTaskId, rec);
      orderedRecords.push(rec);
    }
  }

  // Sort back into original subtask order for coherent synthesis
  const byOriginalOrder = params.subTasks
    .map((st) => orderedRecords.find((r) => r.subTaskId === st.id))
    .filter((r): r is SubTaskExecutionRecord => Boolean(r));

  const sections = byOriginalOrder.map((r, i) => {
    const depBadge =
      r.dependencies.length > 0 ? ` | Depends on: ${r.dependencies.join(', ')}` : ' | Independent Wave';
    const fbBadge = r.fallbackUsed ? ' | Fallback Activated' : '';
    return `### ${i + 1}. ${r.title}\n> Source: \`${r.modelId}\` (Wave ${r.executionWave}${depBadge}${fbBadge})\n\n${r.output}`;
  });

  const mergedOutput = `## Synthesized Multi-Part Response (${byOriginalOrder.length} Subtasks, ${waves.length} Execution Wave${waves.length === 1 ? '' : 's'})\n\n${sections.join('\n\n---\n\n')}`;

  const totalInputTokens = byOriginalOrder.reduce((s, r) => s + r.tokens.input, 0);
  const totalOutputTokens = byOriginalOrder.reduce((s, r) => s + r.tokens.output, 0);
  const totalCost = Number(byOriginalOrder.reduce((s, r) => s + r.cost, 0).toFixed(7));
  const localComputeCostUsd = Number(
    byOriginalOrder.reduce((s, r) => s + r.localComputeCostUsd, 0).toFixed(7)
  );
  const cloudSpendUsd = Number(
    byOriginalOrder.reduce((s, r) => s + r.cloudSpendUsd, 0).toFixed(7)
  );

  return {
    subTaskResults: byOriginalOrder,
    mergedOutput,
    totalLatencyMs: Date.now() - startAll,
    totalInputTokens,
    totalOutputTokens,
    totalCost,
    localComputeCostUsd,
    cloudSpendUsd,
    fallbackUsed: byOriginalOrder.some((r) => r.fallbackUsed),
    privacyLocked: byOriginalOrder.some((r) => r.privacyLocked),
    tokenUsageSource: byOriginalOrder.every((r) => r.usageSource === 'provider_reported')
      ? 'provider_reported'
      : 'estimated',
  };
}
