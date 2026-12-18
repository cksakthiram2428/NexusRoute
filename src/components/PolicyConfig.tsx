import React, { useState, useEffect } from 'react';
import {
  Sliders,
  Shield,
  Zap,
  RotateCcw,
  Check,
  Server,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { ModelSpec, RoutingPolicyConfig } from '../types/router';
import { DEFAULT_ROUTING_POLICY } from '../lib/classifier';
import { SUPPORTED_MODELS } from '../lib/pricing';
import { ActiveTab } from './Header';
import { RoutingRulesPanel } from './RoutingRulesPanel';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { WorkspaceAuthGate } from './WorkspaceAuthGate';
import { UserSession } from './LoginPage';
import { authFetch } from '../lib/firebase';

interface PolicyConfigProps {
  policy: RoutingPolicyConfig;
  models?: ModelSpec[];
  currentUser?: UserSession | null;
  onSignIn?: () => Promise<void>;
  onUpdatePolicy: (newPolicy: RoutingPolicyConfig) => void;
  onNavigate?: (tab: ActiveTab) => void;
}

export const PolicyConfig: React.FC<PolicyConfigProps> = ({
  policy,
  models = SUPPORTED_MODELS,
  currentUser,
  onSignIn,
  onUpdatePolicy,
  onNavigate,
}) => {
  const [policySubView, setPolicySubView] = useState<'thresholds' | 'rules'>('thresholds');
  const [localPolicy, setLocalPolicy] = useState<RoutingPolicyConfig>(policy);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocalPolicy(policy);
  }, [policy]);

  if (!currentUser && onSignIn && onNavigate) {
    return (
      <WorkspaceAuthGate
        currentTab="policy"
        overline="05 / Policy Governance"
        title="Transparent Routing Policy & Control Center"
        description="Sign in with Google to configure complexity thresholds, zero-data egress locks, local Ollama URLs, and priority routing rules for your workspace."
        onSignIn={onSignIn}
        onNavigate={onNavigate}
      />
    );
  }

  const applyPreset = (preset: RoutingPolicyConfig['preset']) => {
    const updated: RoutingPolicyConfig = { ...localPolicy, preset };
    if (preset === 'max_savings') {
      updated.localThreshold = 55;
      updated.cloudLiteThreshold = 85;
      updated.enableAutoDecomposition = true;
    } else if (preset === 'balanced') {
      updated.localThreshold = 35;
      updated.cloudLiteThreshold = 72;
      updated.enableAutoDecomposition = true;
    } else if (preset === 'quality_first') {
      updated.localThreshold = 15;
      updated.cloudLiteThreshold = 45;
      updated.enableAutoDecomposition = true;
    }
    setLocalPolicy(updated);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/config/routing-policy', {
        method: 'POST',
        body: JSON.stringify(localPolicy),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save routing policy.');
      }
      onUpdatePolicy(localPolicy);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save routing policy.');
    }
  };

  const handleReset = async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/config/routing-policy', {
        method: 'POST',
        body: JSON.stringify(DEFAULT_ROUTING_POLICY),
      });
      if (res.ok) {
        const data = await res.json();
        const resetPol = data.policy || DEFAULT_ROUTING_POLICY;
        setLocalPolicy(resetPol);
        onUpdatePolicy(resetPol);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reset routing policy.');
    }
  };

  const ollamaUrlConfigured =
    localPolicy.customOllamaUrl.trim().length > 0 &&
    localPolicy.customOllamaUrl.trim() !== 'http://localhost:11434';

  const ruleCount = (policy.customRules || []).length;

  return (
    <div className="space-y-5">
      <LayeredRevealCurtain className="space-y-5">
        {/* Compact Stage Toolbar */}
        <div
          data-curtain-item
          className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b editorial-hairline"
        >
          <div className="flex items-center gap-3.5 flex-wrap glisse-shell">
            <GlisseSegmented
              size="sm"
              value={policySubView}
              onValueChange={(val) => setPolicySubView(val as 'thresholds' | 'rules')}
              items={[
                { value: 'thresholds', label: 'Thresholds & Privacy' },
                { value: 'rules', label: `Conditional Rules (${ruleCount})` },
              ]}
            />
            <span className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums hidden sm:inline">
              Local &le; {localPolicy.localThreshold} &middot; Lite &le; {localPolicy.cloudLiteThreshold}
            </span>
          </div>

          {policySubView === 'thresholds' && (
            <div className="flex items-center gap-3 flex-wrap glisse-shell shrink-0">
              <button
                type="button"
                onClick={handleReset}
                className="tag-transparent tactile-press min-h-[34px] text-[12px] font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={handleSave}
                className={`tactile-press !min-h-[36px] !px-4 !py-1.5 !h-auto !text-[12px] !font-semibold !text-white cursor-pointer ${
                  saved ? 'pulse-confirm' : ''
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {saved && (
                    <span key="saved-ok" className="icon-crossfade inline-flex">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <span>{saved ? 'Policy Saved' : 'Save Policy'}</span>
                </span>
              </GlisseButton>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[12px] text-[#E84D1C]">
            {errorMsg}
          </div>
        )}

        {policySubView === 'thresholds' && (
          <div className="space-y-5">
            {/* Strategy Presets */}
            <div data-curtain-item className="space-y-3">
              <div className="typo-label flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#E84D1C]" />
                <span>Strategy Presets</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    key: 'max_savings' as const,
                    title: 'Cost-Optimized Routing',
                    metric: 'Local <= 55 / Lite <= 85',
                    desc: 'Routes prompts up to score 55 to Local Ollama (~$0.015/1M compute) and up to 85 to Cloud Lite.',
                  },
                  {
                    key: 'balanced' as const,
                    title: 'Balanced Tier Split',
                    metric: 'Local <= 35 / Lite <= 72',
                    desc: 'Default cutoffs balancing local open-weights dispatch with Lite and Pro escalation.',
                  },
                  {
                    key: 'quality_first' as const,
                    title: 'Reasoning Priority',
                    metric: 'Local <= 15 / Lite <= 45',
                    desc: 'Routes moderate and complex tasks early to Cloud Lite and Frontier Pro.',
                  },
                ].map((item, idx) => {
                  const isSelected = localPolicy.preset === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => applyPreset(item.key)}
                      className={`tactile-press p-4.5 rounded-[18px] text-left cursor-pointer flex flex-col justify-between space-y-2 ${
                        isSelected
                          ? 'obsidian-stage'
                          : 'surface-concrete border editorial-hairline hover:border-[#121417]/30 dark:hover:border-[#F3EFEA]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-2">
                        <span className="tag-transparent font-mono text-[10px] uppercase tracking-[0.14em] text-[#E84D1C]">
                          0{idx + 1} / Preset
                        </span>
                        <span
                          className={`tag-transparent text-[11px] font-mono font-semibold tabular-nums ${
                            isSelected ? 'text-[#FF5C28]' : 'text-[#585B60] dark:text-[#989690]'
                          }`}
                        >
                          {item.metric}
                        </span>
                      </div>
                      <div
                        className={`font-display text-[15px] font-bold tracking-tight ${
                          isSelected ? 'text-white' : 'text-[#121417] dark:text-[#F3EFEA]'
                        }`}
                      >
                        {item.title}
                      </div>
                      <p
                        className={`text-[12px] leading-relaxed ${
                          isSelected ? 'text-[#D6D2CC]' : 'text-[#585B60] dark:text-[#989690]'
                        }`}
                      >
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Boundaries & Governance */}
            <div
              data-curtain-item
              className="grid grid-cols-1 lg:grid-cols-2 border-y editorial-hairline divide-y lg:divide-y-0 lg:divide-x editorial-hairline"
            >
              <div className="py-5 lg:pr-6 space-y-4">
                <div className="pb-2 border-b editorial-hairline">
                  <span className="typo-label flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-[#E84D1C]" />
                    <span>Complexity Thresholds</span>
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center flex-wrap gap-1">
                    <span className="font-mono text-[12px] text-[#121417] dark:text-[#F3EFEA] font-semibold">
                      Local Edge Cutoff (0 to {localPolicy.localThreshold})
                    </span>
                    <span className="tag-transparent text-[#E84D1C] font-display text-lg font-bold tabular-nums">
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
                  <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono">
                    Scores &le; {localPolicy.localThreshold} route to {localPolicy.localModelId || 'local-qwen-2.5-3b'} (~${localPolicy.localComputeCostPer1M ?? 0.015}/1M compute).
                  </div>
                </div>

                <div className="pt-3 border-t editorial-hairline space-y-1.5">
                  <div className="flex justify-between items-center flex-wrap gap-1">
                    <span className="font-mono text-[12px] text-[#121417] dark:text-[#F3EFEA] font-semibold">
                      Cloud Lite Cutoff ({localPolicy.localThreshold + 1} to {localPolicy.cloudLiteThreshold})
                    </span>
                    <span className="tag-transparent text-[#121417] dark:text-[#F3EFEA] font-display text-lg font-bold tabular-nums">
                      {localPolicy.cloudLiteThreshold} / 100
                    </span>
                  </div>
                  <input
                    type="range"
                    min={localPolicy.localThreshold + 5}
                    max={90}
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
                  <div className="text-[11px] text-[#585B60] dark:text-[#989690] font-mono">
                    Scores {localPolicy.localThreshold + 1}&ndash;{localPolicy.cloudLiteThreshold} route to Gemini Flash-Lite ($0.075/1M); &gt; {localPolicy.cloudLiteThreshold} escalate to Gemini 3.1 Pro ($1.25/1M).
                  </div>
                </div>
              </div>

              <div className="py-5 lg:pl-6 space-y-3.5">
                <div className="pb-2 border-b editorial-hairline">
                  <span className="typo-label flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#E84D1C]" />
                    <span>Egress &amp; Endpoint Governance</span>
                  </span>
                </div>

                <div className="space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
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
                      <span className="font-bold text-[12px] text-[#121417] dark:text-[#F3EFEA] font-mono block">
                        Strict Zero-Egress on PII Detection (HIPAA / GDPR)
                      </span>
                      <p className="text-[11px] text-[#585B60] dark:text-[#989690]">
                        Confines requests matching SSN, credit card, or medical regex patterns to Local Edge.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer pt-2.5 border-t editorial-hairline">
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
                      <span className="font-bold text-[12px] text-[#121417] dark:text-[#F3EFEA] font-mono block">
                        Multi-Part Query Decomposition
                      </span>
                      <p className="text-[11px] text-[#585B60] dark:text-[#989690]">
                        Splits composite prompts into sub-tasks routed concurrently across model tiers.
                      </p>
                    </div>
                  </label>

                  <div className="pt-2.5 border-t editorial-hairline grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-mono font-bold text-[#121417] dark:text-[#F3EFEA] block">
                        Preferred Tier-1 Local Model
                      </label>
                      <select
                        value={localPolicy.localModelId || 'local-qwen-2.5-3b'}
                        onChange={(e) =>
                          setLocalPolicy({ ...localPolicy, localModelId: e.target.value })
                        }
                        className="w-full panel-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                      >
                        {models
                          .filter((m) => m.isLocal)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-mono font-bold text-[#121417] dark:text-[#F3EFEA] block">
                        Baseline Comparison Model
                      </label>
                      <select
                        value={localPolicy.baselineModelId || 'gemini-3.1-pro-preview'}
                        onChange={(e) =>
                          setLocalPolicy({ ...localPolicy, baselineModelId: e.target.value })
                        }
                        className="w-full panel-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                      >
                        {models
                          .filter((m) => !m.isLocal)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} (${m.inputCostPer1M}/1M)
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t editorial-hairline space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-bold text-[#121417] dark:text-[#F3EFEA]">
                        ML Confidence Threshold ({Math.round((localPolicy.mlConfidenceThreshold ?? 0.55) * 100)}%)
                      </span>
                      <label className="flex items-center gap-1.5 cursor-pointer text-[#585B60] dark:text-[#989690]">
                        <input
                          type="checkbox"
                          checked={localPolicy.enableFallbackCascade}
                          onChange={(e) =>
                            setLocalPolicy({
                              ...localPolicy,
                              enableFallbackCascade: e.target.checked,
                            })
                          }
                          className="accent-[#E84D1C] cursor-pointer"
                        />
                        <span>Non-PII Fallback Cascade</span>
                      </label>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={90}
                      value={Math.round((localPolicy.mlConfidenceThreshold ?? 0.55) * 100)}
                      onChange={(e) =>
                        setLocalPolicy({
                          ...localPolicy,
                          mlConfidenceThreshold: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-[#E84D1C] cursor-pointer"
                    />
                  </div>

                  <div className="pt-2.5 border-t editorial-hairline space-y-1.5">
                    <div className="flex items-center justify-between text-[12px] font-mono">
                      <span className="font-bold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5">
                        <Server className="w-3.5 h-3.5 text-[#E84D1C]" />
                        Local Ollama Endpoint URL
                      </span>
                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[#585B60] dark:text-[#989690]">
                        <input
                          type="checkbox"
                          checked={localPolicy.trustedLocalEndpoint !== false}
                          onChange={(e) =>
                            setLocalPolicy({
                              ...localPolicy,
                              trustedLocalEndpoint: e.target.checked,
                            })
                          }
                          className="accent-[#E84D1C] cursor-pointer"
                        />
                        <span>{ollamaUrlConfigured ? 'Trusted Custom' : 'Trusted Local'}</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={localPolicy.customOllamaUrl}
                      onChange={(e) =>
                        setLocalPolicy({
                          ...localPolicy,
                          customOllamaUrl: e.target.value,
                        })
                      }
                      placeholder="http://localhost:11434"
                      className="w-full panel-input rounded-xl px-3 py-2 text-[12px] font-mono focus:outline-none focus:ring-1 focus:ring-[#E84D1C]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {policySubView === 'rules' && (
          <div data-curtain-item>
            <RoutingRulesPanel
              policy={policy}
              models={models}
              onUpdatePolicy={onUpdatePolicy}
              showThresholdControls={false}
            />
          </div>
        )}
      </LayeredRevealCurtain>
    </div>
  );
};
