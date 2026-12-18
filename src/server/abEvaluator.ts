import type { GoogleGenAI } from '@google/genai';
import { analyzeComplexity } from '../lib/classifier';
import { getModelSpec } from '../lib/pricing';
import { executeModelWithReliability, ProviderAdapters } from './providers';
import type {
  ABComparisonResult,
  ModelComparisonStats,
  RoutingPolicyConfig,
} from '../types/router';

function evaluateAutomatedChecks(
  prompt: string,
  output: string,
  groundTruth?: string,
  executionError?: string
): ModelComparisonStats['automatedChecks'] {
  if (executionError || !output || !output.trim()) {
    return {
      nonEmpty: false,
      formatCompliance: 0,
      passed: false,
    };
  }

  const trimmed = output.trim();
  const wantsJson = /\bjson\b/i.test(prompt) || (groundTruth ? groundTruth.trim().startsWith('{') || groundTruth.trim().startsWith('[') : false);

  let jsonValid: boolean | undefined;
  if (wantsJson) {
    const jsonBlock = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] || trimmed;
    try {
      JSON.parse(jsonBlock);
      jsonValid = true;
    } catch {
      jsonValid = false;
    }
  }

  let groundTruthMatch: boolean | undefined;
  let groundTruthScore: number | undefined;

  if (groundTruth && groundTruth.trim()) {
    const gt = groundTruth.trim();
    const outLower = trimmed.toLowerCase();

    // Check explicit Answer: X pattern or numeric extraction
    const gtAnsMatch = gt.match(/Answer:\s*([^\n.]+)/i);
    if (gtAnsMatch) {
      const target = gtAnsMatch[1].trim().toLowerCase();
      groundTruthMatch = outLower.includes(target);
      groundTruthScore = groundTruthMatch ? 100 : 25;
    } else {
      // Token overlap F1 against ground truth keywords
      const gtTokens = new Set(
        gt
          .toLowerCase()
          .replace(/[^a-z0-9.]+/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2)
      );
      const outTokens = new Set(
        outLower
          .replace(/[^a-z0-9.]+/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2)
      );
      let hits = 0;
      for (const tok of gtTokens) {
        if (outTokens.has(tok)) hits += 1;
      }
      const recall = gtTokens.size > 0 ? hits / gtTokens.size : 0;
      groundTruthScore = Math.round(recall * 100);
      groundTruthMatch = recall >= 0.6;
    }
  }

  // Objective structural compliance checks
  let formatCompliance = 70;
  if (trimmed.length >= 30) formatCompliance += 15;
  if (jsonValid === true) formatCompliance = 100;
  else if (jsonValid === false) formatCompliance = 35;
  else if (/```|\n[-*1-9]/.test(trimmed)) formatCompliance += 15;
  formatCompliance = Math.min(100, formatCompliance);

  const passed =
    (jsonValid !== false) &&
    (groundTruthMatch !== false) &&
    trimmed.length >= 8;

  return {
    nonEmpty: true,
    jsonValid,
    groundTruthMatch,
    groundTruthScore,
    formatCompliance,
    passed,
  };
}

function scoreReasoningStructure(output: string): number {
  if (!output.trim()) return 0;
  const words = output.trim().split(/\s+/).length;
  const stepMarkers = (output.match(/(?:^|\n)\s*(?:\d+\.|[-*]|step\s+\d+|###)/gim) || []).length;
  const connectors = (output.match(/\b(?:therefore|because|however|consequently|given that|verify)\b/gi) || []).length;
  return Math.min(100, Math.round(30 + Math.min(35, words / 6) + Math.min(20, stepMarkers * 5) + Math.min(15, connectors * 5)));
}

export async function evaluateAbComparison(params: {
  prompt: string;
  modelAId: string;
  modelBId: string;
  groundTruth?: string;
  policy: RoutingPolicyConfig;
  ai: GoogleGenAI | null;
  adapters?: ProviderAdapters;
}): Promise<ABComparisonResult> {
  const { prompt, modelAId, modelBId, groundTruth, policy, ai, adapters } = params;
  const analysis = analyzeComplexity(prompt, policy);

  const runSide = async (mid: string): Promise<ModelComparisonStats> => {
    const spec = getModelSpec(mid);
    const singlePolicy: RoutingPolicyConfig = { ...policy, enableFallbackCascade: false };
    try {
      const res = await executeModelWithReliability({
        prompt,
        modelId: mid,
        policy: singlePolicy,
        ai,
        adapters,
      });

      const checks = evaluateAutomatedChecks(prompt, res.text, groundTruth);
      const correctness = checks?.groundTruthScore ?? (checks?.passed ? checks.formatCompliance : 20);
      const reasoningDepth = scoreReasoningStructure(res.text);
      const formatPrecision = checks?.formatCompliance ?? 0;

      return {
        modelId: mid,
        modelName: spec.name,
        tier: spec.tier,
        output: res.text,
        latencyMs: res.latencyMs,
        tokens: res.tokens,
        cost: res.cost,
        usageSource: res.usageSource,
        costPerSuccessfulResponse: checks?.passed ? res.cost : null,
        automatedChecks: checks,
        scores: {
          correctness,
          reasoningDepth,
          formatPrecision,
          roiEfficiency: 0, // computed comparatively below
        },
      };
    } catch (err: any) {
      const errorMsg = err?.message || 'Execution failed';
      const checks = evaluateAutomatedChecks(prompt, '', groundTruth, errorMsg);
      return {
        modelId: mid,
        modelName: spec.name,
        tier: spec.tier,
        output: `[Execution Error] ${errorMsg}`,
        latencyMs: 0,
        tokens: { input: 0, output: 0, total: 0 },
        cost: 0,
        usageSource: 'estimated',
        costPerSuccessfulResponse: null,
        executionError: errorMsg,
        automatedChecks: checks,
        scores: {
          correctness: 0,
          reasoningDepth: 0,
          formatPrecision: 0,
          roiEfficiency: 0,
        },
      };
    }
  };

  const [modelA, modelB] = await Promise.all([runSide(modelAId), runSide(modelBId)]);

  // Objective ROI score based strictly on automated pass status & actual cost ratio
  const computeRoi = (m: ModelComparisonStats, otherCost: number) => {
    if (!m.automatedChecks?.passed) return 0;
    if (m.cost <= 0) return 95;
    const costRatio = otherCost > 0 ? Math.min(1, m.cost / Math.max(m.cost, otherCost)) : 0.5;
    return Math.round(m.scores.correctness * (1 - 0.35 * costRatio));
  };
  modelA.scores.roiEfficiency = computeRoi(modelA, modelB.cost);
  modelB.scores.roiEfficiency = computeRoi(modelB, modelA.cost);

  const costDeltaUsd = Number((modelB.cost - modelA.cost).toFixed(7));
  const costSavingsPercent =
    modelB.cost > 0 ? Number((((modelB.cost - modelA.cost) / modelB.cost) * 100).toFixed(1)) : 0;
  const latencyDeltaMs = modelB.latencyMs - modelA.latencyMs;

  let winner: 'modelA' | 'modelB' | 'tie' = 'tie';
  const passA = Boolean(modelA.automatedChecks?.passed);
  const passB = Boolean(modelB.automatedChecks?.passed);

  if (passA && !passB) {
    winner = 'modelA';
  } else if (passB && !passA) {
    winner = 'modelB';
  } else if (passA && passB) {
    if (Math.abs(modelA.scores.correctness - modelB.scores.correctness) >= 12) {
      winner = modelA.scores.correctness > modelB.scores.correctness ? 'modelA' : 'modelB';
    } else if (modelA.cost !== modelB.cost) {
      winner = modelA.cost < modelB.cost ? 'modelA' : 'modelB';
    }
  }

  const winnerStats = winner === 'modelA' ? modelA : winner === 'modelB' ? modelB : null;
  const headline = winnerStats
    ? `${winnerStats.modelName} leads automated checks`
    : !passA && !passB
    ? 'Both models failed automated execution checks'
    : 'Equivalent automated check performance';

  const analysisText = `Automated checks (non-fabricated): ${modelA.modelName} ${
    passA ? 'passed' : 'failed'
  } (${modelA.scores.correctness}% check score, $${modelA.cost.toFixed(6)}, ${modelA.latencyMs}ms) vs ${
    modelB.modelName
  } ${passB ? 'passed' : 'failed'} (${modelB.scores.correctness}% check score, $${modelB.cost.toFixed(6)}, ${
    modelB.latencyMs
  }ms). Human evaluation can be submitted independently below.`;

  return {
    id: `ab-${Date.now()}`,
    timestamp: new Date().toISOString(),
    prompt,
    groundTruth,
    complexityScore: analysis.overallComplexity,
    complexityCategory: analysis.detectedCategory,
    evaluationType: 'automated_checks',
    modelA,
    modelB,
    costDeltaUsd,
    costSavingsPercent,
    latencyDeltaMs,
    verdict: {
      winner,
      headline,
      analysis: analysisText,
      routingRecommendation: `Router recommended ${analysis.recommendedModelId} (${analysis.routingPolicyMatched}).`,
    },
  };
}
