import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Copy,
  Check,
  Sliders,
  AlertCircle,
  Play,
  GitBranch,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ExecutionTrace, ModelSpec, RoutingPolicyConfig } from '../types/router';
import { estimateTokenCount, calculateCost, formatUsd } from '../lib/pricing';
import { authFetch } from '../lib/firebase';

interface TraceInspectorModalProps {
  trace: ExecutionTrace | null;
  models: ModelSpec[];
  initialFocusOverride?: boolean;
  adminName?: string;
  onClose: () => void;
  onOverrideApplied: (updatedTrace: ExecutionTrace, updatedPolicy?: RoutingPolicyConfig) => void;
}

export const TraceInspectorModal: React.FC<TraceInspectorModalProps> = ({
  trace,
  models,
  initialFocusOverride = false,
  adminName = 'Workspace Admin',
  onClose,
  onOverrideApplied,
}) => {
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [createPermanentRule, setCreatePermanentRule] = useState<boolean>(false);
  const [ruleKeyword, setRuleKeyword] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState<boolean>(false);
  const [pulseConfirm, setPulseConfirm] = useState<boolean>(false);
  const [showOverrideForm, setShowOverrideForm] = useState<boolean>(initialFocusOverride);

  useEffect(() => {
    if (trace) {
      setSelectedModelId(
        trace.selectedModelId === 'multi-part-routed'
          ? trace.routingAnalysis.recommendedModelId
          : trace.selectedModelId
      );
      setOverrideReason(trace.overrideReason || '');
      setCreatePermanentRule(false);
      const suggested = trace.prompt
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 4)
        .slice(0, 3)
        .join(', ');
      setRuleKeyword(suggested);
      setErrorMsg(null);
      setShowOverrideForm(initialFocusOverride);
    }
  }, [trace, initialFocusOverride]);

  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (trace) {
      previousActiveElement.current = document.activeElement as HTMLElement;
      const timer = setTimeout(() => {
        const focusable = modalRef.current?.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable && focusable.length > 0) {
          (focusable[0] as HTMLElement).focus();
        }
      }, 50);
      return () => clearTimeout(timer);
    } else if (previousActiveElement.current) {
      previousActiveElement.current.focus();
    }
  }, [trace]);

  useEffect(() => {
    if (!trace) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0] as HTMLElement;
        const last = focusable[focusable.length - 1] as HTMLElement;
        if (e.shiftKey) {
          if (document.activeElement === first) {
            last.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === last) {
            first.focus();
            e.preventDefault();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [trace, onClose]);

  if (!trace) return null;

  const inputTok = trace.totalTokens.input || estimateTokenCount(trace.prompt);
  const outputTok = trace.totalTokens.output || 120;
  const projectedOverrideCost = selectedModelId
    ? calculateCost(selectedModelId, inputTok, outputTok)
    : trace.totalCost;

  const handleCopyOutput = () => {
    if (trace.finalOutput) {
      navigator.clipboard.writeText(trace.finalOutput);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 2000);
    }
  };

  const handleApplyOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModelId || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/traces/${trace.id}/override`, {
        method: 'POST',
        body: JSON.stringify({
          targetModelId: selectedModelId,
          reason:
            overrideReason.trim() ||
            `Admin manually overrode router selection to ${selectedModelId}.`,
          adminName,
          createPermanentRule,
          ruleKeyword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to override routing decision.');
        return;
      }

      setPulseConfirm(true);
      setTimeout(() => setPulseConfirm(false), 600);
      onOverrideApplied(data.trace, data.policy);
      setShowOverrideForm(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error while applying override.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeModelSpec = models.find((m) => m.id === trace.selectedModelId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#121417]/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trace-inspector-title"
    >
      <div
        ref={modalRef}
        className="panel-surface origin-pop-center rounded-[28px] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b editorial-hairline flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="tag-transparent flex items-center gap-2 text-xs text-[#585B60] dark:text-[#989690] font-mono">
              <span>{trace.id}</span>
              <span aria-hidden="true">·</span>
              <span>{trace.requestSource || 'Router Gateway'}</span>
              <span aria-hidden="true">·</span>
              <span>{new Date(trace.timestamp).toLocaleString()}</span>
            </div>
            <h3
              id="trace-inspector-title"
              className="typo-h2 mt-0.5 truncate"
            >
              Request Transparency & Manual Override Inspector
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0 glisse-shell">
            <GlisseButton
              variant="filled"
              size="sm"
              tint={showOverrideForm ? '#E84D1C' : '#121417'}
              onClick={() => setShowOverrideForm((prev) => !prev)}
              className="!px-4 !py-2 !min-h-[40px] !h-auto !text-[13px] !font-medium !text-white dark:!bg-[#F3EFEA] dark:!text-[#121417] cursor-pointer tactile-press"
            >
              <span className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                <span>{showOverrideForm ? 'Hide Override Controls' : 'Manual Override'}</span>
              </span>
            </GlisseButton>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="p-2.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#585B60] hover:text-[#121417] dark:text-[#989690] dark:hover:text-[#F3EFEA] transition-colors cursor-pointer tactile-press"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-[13px]">
          <div className="space-y-2">
            <div className="typo-label">
              Incoming Request Prompt ({trace.totalTokens.input} input tokens · {trace.totalTokens.output} output tokens)
            </div>
            <div className="p-4 panel-well rounded-xl text-[#121417] dark:text-[#F3EFEA] font-mono text-[13px] leading-relaxed whitespace-pre-wrap">
              {trace.prompt}
            </div>
          </div>

          {/* Unboxed 4-Metric Hairline Summary Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 border-y editorial-hairline divide-y md:divide-y-0 md:divide-x editorial-hairline">
            <div className="py-4 md:pr-4">
              <div className="typo-label">Model Handled</div>
              <div className="text-[13px] font-mono font-bold text-[#121417] dark:text-[#F3EFEA] mt-1.5 truncate">
                {activeModelSpec?.name || trace.selectedModelId}
              </div>
              {trace.isOverridden && trace.originalModelId && (
                <div className="tag-transparent text-[11px] font-mono text-[#E84D1C] dark:text-[#FF5C28] mt-1">
                  Overridden from {trace.originalModelId}
                </div>
              )}
            </div>

            <div className="py-4 md:px-4">
              <div className="typo-label">Complexity Score</div>
              <div className="font-display text-xl font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums mt-1">
                {trace.routingAnalysis.overallComplexity} / 100
              </div>
              <div className="text-[11px] text-[#585B60] dark:text-[#989690] mt-0.5 capitalize">
                {trace.routingAnalysis.detectedCategory.replace(/_/g, ' ')}
              </div>
            </div>

            <div className="py-4 md:px-4">
              <div className="typo-label">Associated Cost</div>
              <div className="font-display text-xl font-bold text-[#E84D1C] dark:text-[#FF5C28] tabular-nums mt-1">
                {formatUsd(trace.totalCost)}
              </div>
              <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums mt-0.5">
                Baseline {formatUsd(trace.baselineCost)} ({trace.costReductionPercent}% saved)
              </div>
            </div>

            <div className="py-4 md:pl-4">
              <div className="typo-label">Latency & Confidence</div>
              <div className="font-display text-xl font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums mt-1">
                {trace.totalLatencyMs} ms
              </div>
              <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums mt-0.5">
                Router confidence {Math.round(trace.routingAnalysis.confidenceScore * 100)}%
              </div>
            </div>
          </div>

          {trace.isOverridden && (
            <div className="p-4 rounded-2xl panel-well border border-[#E84D1C]/35 follow-through space-y-1.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-semibold text-[#E84D1C] flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  Administrator Manual Override Applied
                </span>
                <span className="text-xs font-mono text-[#585B60] dark:text-[#989690]">
                  By {trace.overriddenBy || 'Admin'}
                  {trace.overriddenAt ? ` · ${new Date(trace.overriddenAt).toLocaleTimeString()}` : ''}
                </span>
              </div>
              <p className="text-[13px] text-[#121417] dark:text-[#F3EFEA] leading-relaxed">
                {trace.overrideReason}
              </p>
              {trace.originalModelId && (
                <div className="text-xs font-mono text-[#585B60] dark:text-[#989690] pt-1">
                  Model change: {trace.originalModelId} ({formatUsd(trace.originalCost ?? 0)}) →{' '}
                  {trace.selectedModelId} ({formatUsd(trace.totalCost)})
                </div>
              )}
            </div>
          )}

          {showOverrideForm && (
            <form
              onSubmit={handleApplyOverride}
              className="p-5 rounded-2xl surface-concrete border border-[#E84D1C]/35 origin-pop-top space-y-4"
            >
              <div>
                <h4 className="font-display text-base font-semibold text-[#121417] dark:text-[#F3EFEA]">
                  Override Router Decision & Re-Execute Request
                </h4>
                <p className="text-[13px] text-[#585B60] dark:text-[#989690]">
                  Select a replacement model to re-run this prompt, recalculate token billing, and update the audit ledger.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#121417] dark:text-[#F3EFEA] mb-1.5">
                    Target Model Override
                  </label>
                  <select
                    value={selectedModelId}
                    onChange={(e) => setSelectedModelId(e.target.value)}
                    className="w-full rounded-xl px-3.5 py-2.5 text-[13px] font-mono panel-input"
                  >
                    {models.map((m) => {
                      const estCost = calculateCost(m.id, inputTok, outputTok);
                      return (
                        <option key={m.id} value={m.id}>
                          {m.name} — {formatUsd(estCost)} ({m.latencyAvgMs}ms avg)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#121417] dark:text-[#F3EFEA] mb-1.5">
                    Projected New Cost & Delta
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl panel-input font-mono text-[13px] flex items-center justify-between">
                    <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold tabular-nums">
                      {formatUsd(projectedOverrideCost)}
                    </span>
                    <span className="text-xs text-[#585B60] dark:text-[#989690] tabular-nums">
                      Current: {formatUsd(trace.totalCost)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#121417] dark:text-[#F3EFEA] mb-1.5">
                  Override Justification (recorded in audit log)
                </label>
                <input
                  type="text"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="e.g., Downgrade to Flash-Lite for lower latency SLA or escalate to Pro for verification"
                  className="w-full rounded-xl px-3.5 py-2.5 text-[13px] panel-input"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-[13px] text-[#121417] dark:text-[#F3EFEA]">
                  <input
                    type="checkbox"
                    checked={createPermanentRule}
                    onChange={(e) => setCreatePermanentRule(e.target.checked)}
                    className="accent-[#E84D1C] cursor-pointer"
                  />
                  <span>Also promote this override into a permanent priority-1 Routing Rule</span>
                </label>

                {createPermanentRule && (
                  <div className="pl-6 origin-pop-top">
                    <label className="block text-xs text-[#585B60] dark:text-[#989690] mb-1">
                      Trigger keywords (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={ruleKeyword}
                      onChange={(e) => setRuleKeyword(e.target.value)}
                      placeholder="keyword1, keyword2"
                      className="w-full rounded-xl px-3 py-2 text-[13px] font-mono panel-input"
                    />
                  </div>
                )}
              </div>

              {errorMsg && <div className="text-[13px] text-[#E84D1C] font-medium">{errorMsg}</div>}

              <div className="flex items-center justify-end gap-3 pt-1 glisse-shell">
                <button
                  type="button"
                  onClick={() => setShowOverrideForm(false)}
                  className="tag-transparent px-3 py-2 text-[13px] font-medium text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer tactile-press"
                >
                  Cancel
                </button>
                <GlisseButton
                  type="submit"
                  variant="filled"
                  size="sm"
                  tint="#E84D1C"
                  loading={isSubmitting}
                  className={`!px-5 !py-2.5 !min-h-[40px] !h-auto !text-[13px] !font-semibold !text-white cursor-pointer tactile-press ${
                    pulseConfirm ? 'pulse-confirm' : ''
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{isSubmitting ? 'Re-executing...' : 'Apply Override & Re-Execute'}</span>
                  </span>
                </GlisseButton>
              </div>
            </form>
          )}

          {/* Routing Reasoning & Heuristic Signals */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="typo-label">Routing Decision & Complexity Reasoning</span>
              <span className="tag-transparent text-xs font-mono text-[#E84D1C] font-semibold">
                Policy Matched: {trace.routingAnalysis.routingPolicyMatched}
              </span>
            </div>

            <div className="pt-2 border-t editorial-hairline space-y-3">
              <p className="typo-body">{trace.routingAnalysis.routingRationale}</p>

              {trace.routingAnalysis.complexitySignals.length > 0 && (
                <div className="pt-3 border-t editorial-hairline space-y-2">
                  <div className="typo-label">Triggered Heuristic & Rule Signals</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                    {trace.routingAnalysis.complexitySignals.map((sig, i) => (
                      <div
                        key={i}
                        className="py-2 border-b editorial-hairline flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#121417] dark:text-[#F3EFEA]">
                            {sig.name}
                          </div>
                          <div className="text-[11px] text-[#585B60] dark:text-[#989690] mt-0.5">
                            {sig.description}
                          </div>
                        </div>
                        <span className="tag-transparent text-xs font-mono font-bold shrink-0 tabular-nums text-[#E84D1C] dark:text-[#FF5C28]">
                          {sig.weight > 0 ? `+${sig.weight}` : sig.weight === 0 ? 'RULE' : sig.weight}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {trace.subTaskResults && trace.subTaskResults.length > 0 && (
                <div className="pt-3 border-t editorial-hairline space-y-2">
                  <div className="typo-label flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5 text-[#E84D1C]" />
                    Decomposed Sub-Task Execution ({trace.subTaskResults.length} parallel branches)
                  </div>
                  <div className="divide-y editorial-hairline">
                    {trace.subTaskResults.map((sub, idx) => (
                      <div
                        key={sub.subTaskId || idx}
                        className="py-2 flex items-center justify-between gap-3 font-mono text-xs"
                      >
                        <span className="text-[#121417] dark:text-[#F3EFEA] truncate">
                          {sub.title || sub.subTaskId}
                        </span>
                        <div className="flex items-center gap-3 shrink-0 text-[#585B60] dark:text-[#989690] tabular-nums">
                          <span className="text-[#121417] dark:text-[#F3EFEA] font-semibold">
                            {sub.modelId}
                          </span>
                          <span>{sub.latencyMs}ms</span>
                          <span className="text-[#E84D1C] dark:text-[#FF5C28] font-semibold">
                            {formatUsd(sub.cost)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Model Output — Obsidian Focal Stage */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="typo-label">Generated Response Output</span>
              <button
                type="button"
                onClick={handleCopyOutput}
                className="tag-transparent text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] flex items-center gap-1.5 cursor-pointer text-xs font-mono"
              >
                <span key={copiedOutput ? 'check' : 'copy'} className="icon-crossfade inline-flex">
                  {copiedOutput ? (
                    <Check className="w-3.5 h-3.5 text-[#E84D1C]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </span>
                <span>{copiedOutput ? 'Copied' : 'Copy Output'}</span>
              </button>
            </div>
            <div className="p-4 obsidian-stage follow-through rounded-2xl text-[#F3EFEA] whitespace-pre-wrap max-h-56 overflow-y-auto font-mono text-[13px] leading-relaxed">
              {trace.finalOutput}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t editorial-hairline surface-concrete flex items-center justify-between gap-3 glisse-shell">
          <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono">
            {trace.isOverridden
              ? 'Audit Status: Manual Admin Override'
              : trace.matchedRuleName
              ? `Audit Status: Rule (${trace.matchedRuleName})`
              : 'Audit Status: Autonomous Vector Route'}
          </div>
          <GlisseButton
            variant="filled"
            size="sm"
            tint="#121417"
            onClick={onClose}
            className="!px-5 !py-2 !min-h-[40px] !h-auto !text-[13px] !font-medium !text-[#F3EFEA] dark:!bg-[#F3EFEA] dark:!text-[#121417] cursor-pointer tactile-press"
          >
            Close Inspector
          </GlisseButton>
        </div>
      </div>
    </div>
  );
};
