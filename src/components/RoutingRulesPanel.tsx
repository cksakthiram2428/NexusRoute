import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Sliders,
  Shield,
  Zap,
  Check,
  RotateCcw,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import {
  ModelSpec,
  RoutingPolicyConfig,
  RoutingRule,
  RoutingRuleConditionType,
} from '../types/router';
import { DEFAULT_ROUTING_POLICY } from '../lib/classifier';
import { authFetch } from '../lib/firebase';

interface RoutingRulesPanelProps {
  policy: RoutingPolicyConfig;
  models: ModelSpec[];
  onUpdatePolicy: (updated: RoutingPolicyConfig) => void;
  showThresholdControls?: boolean;
}

const CONDITION_LABELS: Record<RoutingRuleConditionType, string> = {
  keyword_match: 'Keyword Match (comma-separated)',
  regex: 'Regular Expression (Regex)',
  category: 'Detected Task Category',
  complexity_gte: 'Complexity Score >=',
  complexity_lte: 'Complexity Score <=',
  token_length_gt: 'Input Token Count >',
  pii_detected: 'PII / Sensitive Data Detected',
};

const TASK_CATEGORIES = [
  'text_extraction',
  'data_formatting',
  'classification_sentiment',
  'factual_qa',
  'summarization',
  'code_generation',
  'mathematical_reasoning',
  'complex_synthesis',
  'multi_part_composite',
];

export const RoutingRulesPanel: React.FC<RoutingRulesPanelProps> = ({
  policy,
  models,
  onUpdatePolicy,
  showThresholdControls = true,
}) => {
  const [localPolicy, setLocalPolicy] = useState<RoutingPolicyConfig>(policy);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newConditionType, setNewConditionType] = useState<RoutingRuleConditionType>('keyword_match');
  const [newConditionValue, setNewConditionValue] = useState('');
  const [newTargetModelId, setNewTargetModelId] = useState(
    models[2]?.id || 'gemini-3.1-flash-lite'
  );
  const [newReasonTemplate, setNewReasonTemplate] = useState('');
  const [newPriority, setNewPriority] = useState<number>(1);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [isMutatingRule, setIsMutatingRule] = useState(false);

  useEffect(() => {
    setLocalPolicy(policy);
  }, [policy]);

  const handleSaveThresholds = async () => {
    setSavingPolicy(true);
    try {
      const res = await authFetch('/api/config/routing-policy', {
        method: 'POST',
        body: JSON.stringify(localPolicy),
      });
      if (res.ok) {
        const data = await res.json();
        onUpdatePolicy(data.policy || localPolicy);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2200);
      }
    } catch (err) {
      console.error('Failed to save policy:', err);
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleResetDefaults = async () => {
    try {
      const res = await authFetch('/api/config/routing-policy', {
        method: 'POST',
        body: JSON.stringify(DEFAULT_ROUTING_POLICY),
      });
      if (res.ok) {
        const data = await res.json();
        onUpdatePolicy(data.policy || DEFAULT_ROUTING_POLICY);
      }
    } catch (err) {
      console.error('Failed to reset policy:', err);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setRuleError('Please provide a clear rule name.');
      return;
    }
    if (newConditionType !== 'pii_detected' && !newConditionValue.trim()) {
      setRuleError('Please provide a condition value.');
      return;
    }

    setIsMutatingRule(true);
    setRuleError(null);
    try {
      const res = await authFetch('/api/config/rules', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          conditionType: newConditionType,
          conditionValue:
            newConditionType === 'pii_detected' && !newConditionValue.trim()
              ? 'ssn,pii,hipaa,gdpr'
              : newConditionValue.trim(),
          targetModelId: newTargetModelId,
          reasonTemplate:
            newReasonTemplate.trim() ||
            `Admin Rule "${newName.trim()}" matched (${newConditionType}: ${newConditionValue.trim()}) → routed to ${newTargetModelId}.`,
          priority: Number(newPriority) || 1,
          enabled: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRuleError(data.error || 'Failed to create rule.');
        return;
      }
      if (data.policy) {
        onUpdatePolicy(data.policy);
      }
      setNewName('');
      setNewConditionValue('');
      setNewReasonTemplate('');
      setShowNewForm(false);
    } catch (err: any) {
      setRuleError(err?.message || 'Error creating rule.');
    } finally {
      setIsMutatingRule(false);
    }
  };

  const handleToggleRule = async (rule: RoutingRule) => {
    try {
      const res = await authFetch(`/api/config/rules/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      const data = await res.json();
      if (res.ok && data.policy) {
        onUpdatePolicy(data.policy);
      }
    } catch (err) {
      console.error('Toggle rule failed:', err);
    }
  };

  const handleAdjustPriority = async (rule: RoutingRule, delta: number) => {
    const nextPriority = Math.max(1, rule.priority + delta);
    try {
      const res = await authFetch(`/api/config/rules/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ priority: nextPriority }),
      });
      const data = await res.json();
      if (res.ok && data.policy) {
        onUpdatePolicy(data.policy);
      }
    } catch (err) {
      console.error('Priority update failed:', err);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      const res = await authFetch(`/api/config/rules/${ruleId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.policy) {
        onUpdatePolicy(data.policy);
      }
    } catch (err) {
      console.error('Delete rule failed:', err);
    }
  };

  const rules = [...(policy.customRules || [])].sort((a, b) => a.priority - b.priority);

  return (
    <div className="space-y-4">
      {/* Custom Deterministic Routing Rules Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b editorial-hairline">
          <div>
            <h3 className="typo-h2">Conditional Routing Rules</h3>
            <p className="typo-body text-[12px] text-[#585B60] dark:text-[#989690]">
              Evaluated in priority order before numeric thresholds.
            </p>
          </div>

          <div className="glisse-shell">
            <GlisseButton
              variant="filled"
              size="sm"
              tint={showNewForm ? '#121417' : '#E84D1C'}
              onClick={() => {
                setNewPriority(rules.length + 1);
                setShowNewForm((prev) => !prev);
              }}
              className="!px-3.5 !py-1.5 !min-h-[34px] !h-auto !text-[12px] !font-medium !text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                <span>{showNewForm ? 'Cancel' : 'Add Rule'}</span>
              </span>
            </GlisseButton>
          </div>
        </div>

        {/* Create New Rule Inline Form */}
        {showNewForm && (
          <form
            onSubmit={handleCreateRule}
            className="p-4 rounded-[18px] surface-concrete border editorial-hairline space-y-3 origin-pop-top"
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] mb-1">
                  Rule Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Force Legal Contracts to Pro"
                  className="w-full rounded-xl px-3 py-2 text-[12px] panel-input"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] mb-1">
                  Priority Order
                </label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={newPriority}
                  onChange={(e) => setNewPriority(Number(e.target.value))}
                  className="w-full rounded-xl px-3 py-2 text-[12px] font-mono panel-input"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] mb-1">
                  Target Model
                </label>
                <select
                  value={newTargetModelId}
                  onChange={(e) => setNewTargetModelId(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-[12px] font-mono panel-input"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.tier === 'local' ? `$${m.inputCostPer1M}/1M local` : `$${m.inputCostPer1M}/1M`})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] mb-1">
                  Trigger Condition Type
                </label>
                <select
                  value={newConditionType}
                  onChange={(e) => {
                    const val = e.target.value as RoutingRuleConditionType;
                    setNewConditionType(val);
                    if (val === 'category') setNewConditionValue('code_generation');
                    else if (val === 'complexity_gte') setNewConditionValue('75');
                    else if (val === 'complexity_lte') setNewConditionValue('30');
                    else if (val === 'token_length_gt') setNewConditionValue('400');
                    else if (val === 'pii_detected') setNewConditionValue('ssn,pii,hipaa,gdpr');
                    else setNewConditionValue('');
                  }}
                  className="w-full rounded-xl px-3 py-2 text-[12px] panel-input"
                >
                  {Object.entries(CONDITION_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] mb-1">
                  Condition Value
                </label>
                {newConditionType === 'category' ? (
                  <select
                    value={newConditionValue}
                    onChange={(e) => setNewConditionValue(e.target.value)}
                    className="w-full rounded-xl px-3 py-2 text-[12px] font-mono panel-input"
                  >
                    {TASK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={newConditionValue}
                    onChange={(e) => setNewConditionValue(e.target.value)}
                    placeholder={
                      newConditionType === 'keyword_match'
                        ? 'contract, nda, legal, compliance'
                        : newConditionType === 'regex'
                        ? '^SELECT\\s+.*FROM'
                        : '80'
                    }
                    className="w-full rounded-xl px-3 py-2 text-[12px] font-mono panel-input"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#121417] dark:text-[#F3EFEA] mb-1">
                Audit Reasoning Description
              </label>
              <input
                type="text"
                value={newReasonTemplate}
                onChange={(e) => setNewReasonTemplate(e.target.value)}
                placeholder="e.g., Legal clauses escalated to Frontier reasoning."
                className="w-full rounded-xl px-3 py-2 text-[12px] panel-input"
              />
            </div>

            {ruleError && <p className="text-[12px] text-[#E84D1C] font-medium">{ruleError}</p>}

            <div className="flex justify-end gap-2 glisse-shell">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="tag-transparent px-3 py-1.5 text-[12px] font-medium text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer"
              >
                Cancel
              </button>
              <GlisseButton
                type="submit"
                variant="filled"
                size="sm"
                tint="#E84D1C"
                loading={isMutatingRule}
                className="!px-4 !py-1.5 !min-h-[34px] !h-auto !text-[12px] !font-semibold !text-white cursor-pointer"
              >
                {isMutatingRule ? 'Saving...' : 'Save Rule'}
              </GlisseButton>
            </div>
          </form>
        )}

        {/* Rules Table — Flat Hairline Container */}
        <div className="overflow-x-auto border-y editorial-hairline">
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="border-b editorial-hairline text-[#585B60] dark:text-[#989690] font-mono text-[10px] uppercase tracking-[0.12em]">
                <th className="py-2 px-3 font-semibold">Priority</th>
                <th className="py-2 px-3 font-semibold">Rule Name & Reasoning</th>
                <th className="py-2 px-3 font-semibold">Condition</th>
                <th className="py-2 px-3 font-semibold">Target</th>
                <th className="py-2 px-3 font-semibold text-right">Hits</th>
                <th className="py-2 px-3 font-semibold text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y editorial-hairline">
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[12px] text-[#585B60] dark:text-[#989690]">
                    No custom routing rules configured.
                  </td>
                </tr>
              ) : (
                rules.map((rule) => {
                  const targetModel = models.find((m) => m.id === rule.targetModelId);
                  return (
                    <tr
                      key={rule.id}
                      className={`transition-colors ${
                        rule.enabled
                          ? 'hover:bg-[#DFDAD1]/35 dark:hover:bg-[#1D2026]/70'
                          : 'opacity-55'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#121417] dark:text-[#F3EFEA]">
                            #{rule.priority}
                          </span>
                          <div className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => handleAdjustPriority(rule, -1)}
                              className="p-0.5 text-[#585B60] hover:text-[#E84D1C] cursor-pointer"
                              title="Increase priority"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdjustPriority(rule, 1)}
                              className="p-0.5 text-[#585B60] hover:text-[#E84D1C] cursor-pointer"
                              title="Decrease priority"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-3 max-w-[240px]">
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                          {rule.name}
                        </div>
                        <div className="text-[11px] text-[#585B60] dark:text-[#989690] line-clamp-1">
                          {rule.reasonTemplate}
                        </div>
                      </td>

                      <td className="py-2 px-3 font-mono text-[11px]">
                        <div className="text-[#585B60] dark:text-[#989690]">
                          {rule.conditionType}
                        </div>
                        <div className="text-[#121417] dark:text-[#F3EFEA] font-medium truncate max-w-[170px]">
                          {rule.conditionValue || 'auto'}
                        </div>
                      </td>

                      <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                        <div className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                          {targetModel?.name || rule.targetModelId}
                        </div>
                        <div className="text-[10px] text-[#585B60] dark:text-[#989690]">
                          {targetModel?.tier === 'local'
                            ? `$${targetModel?.inputCostPer1M}/1M local`
                            : `$${targetModel?.inputCostPer1M}/1M`}
                        </div>
                      </td>

                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-[#121417] dark:text-[#F3EFEA]">
                        {rule.hitCount || 0}
                      </td>

                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleRule(rule)}
                            className={`tag-transparent px-2 py-0.5 text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                              rule.enabled
                                ? 'text-[#E84D1C]'
                                : 'text-[#585B60] dark:text-[#989690]'
                            }`}
                          >
                            {rule.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(rule.id)}
                            aria-label={`Delete rule ${rule.name}`}
                            className="p-1 rounded-lg text-[#585B60] hover:text-[#E84D1C] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Complexity Cutoffs & Global Policy Guardrails */}
      {showThresholdControls && (
        <div className="surface-concrete rounded-[20px] border editorial-hairline p-4 space-y-4 transition-colors">
          <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b editorial-hairline">
            <div>
              <h3 className="typo-h2">Fallback Thresholds &amp; Guardrails</h3>
              <p className="typo-body text-[12px] text-[#585B60] dark:text-[#989690]">
                Applied when no custom rule above matches.
              </p>
            </div>

            <div className="flex items-center gap-2.5 glisse-shell">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="tag-transparent px-2.5 py-1.5 text-[12px] font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                loading={savingPolicy}
                onClick={handleSaveThresholds}
                className={`!px-3.5 !py-1.5 !min-h-[34px] !h-auto !text-[12px] !font-semibold !text-white cursor-pointer ${
                  savedNotice ? 'pulse-confirm' : ''
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span key={savedNotice ? 'saved' : 'save'} className="icon-crossfade inline-flex">
                    {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Sliders className="w-3.5 h-3.5" />}
                  </span>
                  <span>
                    {savedNotice ? 'Saved' : savingPolicy ? 'Saving...' : 'Save Thresholds'}
                  </span>
                </span>
              </GlisseButton>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[12px] font-mono">
                  <span className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                    Local Edge Cutoff (0 &ndash; {localPolicy.localThreshold})
                  </span>
                  <span className="tag-transparent font-bold text-[#E84D1C] tabular-nums">
                    {localPolicy.localThreshold} / 100
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={60}
                  value={localPolicy.localThreshold}
                  onChange={(e) =>
                    setLocalPolicy({
                      ...localPolicy,
                      localThreshold: Number(e.target.value),
                      preset: 'custom',
                    })
                  }
                  className="w-full accent-[#E84D1C] cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[12px] font-mono">
                  <span className="font-semibold text-[#121417] dark:text-[#F3EFEA]">
                    Frontier Escalation Cutoff (&gt; {localPolicy.cloudLiteThreshold})
                  </span>
                  <span className="tag-transparent font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                    {localPolicy.cloudLiteThreshold} / 100
                  </span>
                </div>
                <input
                  type="range"
                  min={localPolicy.localThreshold + 5}
                  max={92}
                  value={localPolicy.cloudLiteThreshold}
                  onChange={(e) =>
                    setLocalPolicy({
                      ...localPolicy,
                      cloudLiteThreshold: Number(e.target.value),
                      preset: 'custom',
                    })
                  }
                  className="w-full accent-[#E84D1C] cursor-pointer"
                />
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-start gap-2.5 pb-3 border-b editorial-hairline cursor-pointer">
                <input
                  type="checkbox"
                  checked={localPolicy.privacyStrictLocal}
                  onChange={(e) =>
                    setLocalPolicy({
                      ...localPolicy,
                      privacyStrictLocal: e.target.checked,
                    })
                  }
                  className="mt-0.5 accent-[#E84D1C] cursor-pointer"
                />
                <div>
                  <div className="text-[12px] font-semibold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#E84D1C]" />
                    <span>Enforce Zero-Egress Local Lock on PII</span>
                  </div>
                  <p className="text-[11px] text-[#585B60] dark:text-[#989690]">
                    Blocks external cloud routing when SSN, HIPAA, GDPR, or medical identifiers appear.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={localPolicy.enableAutoDecomposition}
                  onChange={(e) =>
                    setLocalPolicy({
                      ...localPolicy,
                      enableAutoDecomposition: e.target.checked,
                    })
                  }
                  className="mt-0.5 accent-[#E84D1C] cursor-pointer"
                />
                <div>
                  <div className="text-[12px] font-semibold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-[#E84D1C]" />
                    <span>Enable Multi-Part Sub-Task Splitting</span>
                  </div>
                  <p className="text-[11px] text-[#585B60] dark:text-[#989690]">
                    Splits composite requests into discrete sub-prompts routed across tiers.
                  </p>
                </div>
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
