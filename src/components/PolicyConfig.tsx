import React, { useState, useEffect } from 'react';
import {
  Sliders,
  Shield,
  Zap,
  RotateCcw,
  Check,
  Server,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ModelSpec, RoutingPolicyConfig } from '../types/router';
import { DEFAULT_ROUTING_POLICY } from '../lib/classifier';
import { SUPPORTED_MODELS } from '../lib/pricing';
import { ActiveTab } from './Header';
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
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

  return (
    <div className="space-y-8">
      {onNavigate && <TopPanelBar currentTab="policy" onNavigate={onNavigate} />}

      <LayeredRevealCurtain className="space-y-8">
        {/* Editorial Header */}
        <div
          data-curtain-item
          className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b editorial-hairline"
        >
          <div className="space-y-2.5 max-w-2xl">
            <div className="typo-overline">
              05 / Policy Governance · {localPolicy.localThreshold} / {localPolicy.cloudLiteThreshold} Cutoffs
            </div>
            <h1 className="typo-h1">Transparent Routing Policy & Control Center</h1>
            <p className="typo-lead">
              Calibrate deterministic complexity boundaries, zero-data egress locks, and local Ollama endpoints to balance spend against fidelity.
            </p>
          </div>

          <div className="flex items-center gap-4 flex-wrap glisse-shell shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="tag-transparent tactile-press min-h-[40px] text-[13px] font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
            <GlisseButton
              variant="filled"
              size="md"
              tint="#E84D1C"
              onClick={handleSave}
              className={`tactile-press !min-h-[44px] !px-5 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer ${
                saved ? 'pulse-confirm' : ''
              }`}
            >
              <span className="flex items-center gap-1.5">
                {saved && (
                  <span key="saved-ok" className="icon-crossfade inline-flex">
                    <Check className="w-4 h-4" />
                  </span>
                )}
                <span>{saved ? 'Policy Saved' : 'Save Routing Policy'}</span>
              </span>
            </GlisseButton>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-[#E84D1C]/10 border border-[#E84D1C]/35 text-[13px] text-[#E84D1C]">
            {errorMsg}
          </div>
        )}

        {/* Strategy Presets — Matching Overview Obsidian Active / Concrete Inactive Rhythm */}
        <div data-curtain-item className="space-y-4">
          <div className="typo-label flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#E84D1C]" />
            <span>Quick Strategy Presets</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                key: 'max_savings' as const,
                title: 'Aggressive Cost Reduction',
                metric: '~85% Savings',
                desc: 'Routes queries up to score 55 to Local Edge ($0). Maximize dollar savings.',
              },
              {
                key: 'balanced' as const,
                title: 'Balanced Pareto Frontier',
                metric: 'Recommended',
                desc: 'Local cutoff at 35, Flash cutoff at 72. Retains >98.6% quality parity.',
              },
              {
                key: 'quality_first' as const,
                title: 'Maximum Reasoning Fidelity',
                metric: 'Pro Preferred',
                desc: 'Conservatively routes to Flash & Pro tiers for mission-critical logic.',
              },
            ].map((item, idx) => {
              const isSelected = localPolicy.preset === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => applyPreset(item.key)}
                  className={`tactile-press p-6 rounded-[24px] text-left cursor-pointer flex flex-col justify-between space-y-3 ${
                    isSelected
                      ? 'obsidian-stage'
                      : 'surface-concrete border editorial-hairline hover:border-[#121417]/30 dark:hover:border-[#F3EFEA]/30'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="tag-transparent font-mono text-[11px] uppercase tracking-[0.14em] text-[#E84D1C]">
                      0{idx + 1} / Preset
                    </span>
                    <span
                      className={`tag-transparent text-xs font-mono font-semibold ${
                        isSelected ? 'text-[#FF5C28]' : 'text-[#585B60] dark:text-[#989690]'
                      }`}
                    >
                      {item.metric}
                    </span>
                  </div>
                  <div
                    className={`font-display text-lg font-bold tracking-tight ${
                      isSelected ? 'text-white' : 'text-[#121417] dark:text-[#F3EFEA]'
                    }`}
                  >
                    {item.title}
                  </div>
                  <p
                    className={`text-[13px] leading-relaxed ${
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

        {/* Boundaries & Governance — Unboxed Hairline Split */}
        <div
          data-curtain-item
          className="grid grid-cols-1 lg:grid-cols-2 border-y editorial-hairline divide-y lg:divide-y-0 lg:divide-x editorial-hairline"
        >
          <div className="py-7 lg:pr-8 space-y-6">
            <div className="pb-3 border-b editorial-hairline">
              <span className="typo-label flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#E84D1C]" />
                <span>Complexity Routing Boundaries</span>
              </span>
            </div>

            <div className="space-y-2.5">
              <div className="flex justify-between items-center flex-wrap gap-1">
                <span className="font-mono text-[13px] text-[#121417] dark:text-[#F3EFEA] font-semibold">
                  Local Edge Cutoff (0 to {localPolicy.localThreshold})
                </span>
                <span className="tag-transparent text-[#E84D1C] font-display text-xl font-bold tabular-nums">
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
              <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono">
                Scores ≤ {localPolicy.localThreshold} route to Local Llama 3.2 3B ($0.00 egress).
              </div>
            </div>

            <div className="pt-4 border-t editorial-hairline space-y-2.5">
              <div className="flex justify-between items-center flex-wrap gap-1">
                <span className="font-mono text-[13px] text-[#121417] dark:text-[#F3EFEA] font-semibold">
                  Cloud Lite Cutoff ({localPolicy.localThreshold + 1} to {localPolicy.cloudLiteThreshold})
                </span>
                <span className="tag-transparent text-[#121417] dark:text-[#F3EFEA] font-display text-xl font-bold tabular-nums">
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
              <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono">
                Scores {localPolicy.localThreshold + 1}–{localPolicy.cloudLiteThreshold} route to Gemini Flash-Lite ($0.075/1M).
              </div>
            </div>

            <div className="pt-4 border-t editorial-hairline space-y-1.5">
              <div className="text-[#E84D1C] font-bold font-mono text-[13px]">
                Frontier Reasoning Escalation (Score &gt; {localPolicy.cloudLiteThreshold})
              </div>
              <div className="typo-body text-[13px] text-[#585B60] dark:text-[#989690]">
                Deductive math proofs and formal synthesis automatically escalate to Gemini 3.1 Pro ($1.25/1M).
              </div>
            </div>
          </div>

          <div className="py-7 lg:pl-8 space-y-6">
            <div className="pb-3 border-b editorial-hairline">
              <span className="typo-label flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#E84D1C]" />
                <span>Zero-Data Egress & Privacy Governance</span>
              </span>
            </div>

            <div className="space-y-5">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={localPolicy.privacyStrictLocal}
                  onChange={(e) =>
                    setLocalPolicy({
                      ...localPolicy,
                      privacyStrictLocal: e.target.checked,
                    })
                  }
                  className="mt-1 accent-[#E84D1C] cursor-pointer"
                />
                <div className="space-y-1">
                  <span className="font-bold text-[13px] text-[#121417] dark:text-[#F3EFEA] font-mono block">
                    Strict Zero-Egress on PII Detection (HIPAA / GDPR)
                  </span>
                  <p className="text-[13px] text-[#585B60] dark:text-[#989690] leading-relaxed">
                    Automatically confine requests containing Social Security Numbers, credit cards, or medical IDs to local hardware.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer pt-4 border-t editorial-hairline">
                <input
                  type="checkbox"
                  checked={localPolicy.enableAutoDecomposition}
                  onChange={(e) =>
                    setLocalPolicy({
                      ...localPolicy,
                      enableAutoDecomposition: e.target.checked,
                    })
                  }
                  className="mt-1 accent-[#E84D1C] cursor-pointer"
                />
                <div className="space-y-1">
                  <span className="font-bold text-[13px] text-[#121417] dark:text-[#F3EFEA] font-mono block">
                    Autonomous Multi-Part Query Decomposition
                  </span>
                  <p className="text-[13px] text-[#585B60] dark:text-[#989690] leading-relaxed">
                    Deconstruct multi-intent prompts into sub-tasks and execute concurrently across compute tiers.
                  </p>
                </div>
              </label>

              <div className="pt-4 border-t editorial-hairline space-y-2.5">
                <div className="flex items-center justify-between text-[13px] font-mono">
                  <span className="font-bold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-[#E84D1C]" />
                    Local Ollama Endpoint URL
                  </span>
                  <span className="tag-transparent text-[11px] text-[#E84D1C] font-bold">
                    Active / Connected
                  </span>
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
                  className="w-full panel-input rounded-xl px-3.5 py-2.5 text-[13px] font-mono focus:outline-none focus:ring-1 focus:ring-[#E84D1C]"
                />
                <div className="text-xs text-[#585B60] dark:text-[#989690] font-mono">
                  Connects to locally hosted Llama/Qwen models or falls back to the deterministic edge runtime.
                </div>
              </div>
            </div>
          </div>
        </div>
      </LayeredRevealCurtain>

      <RoutingRulesPanel
        policy={policy}
        models={models}
        onUpdatePolicy={onUpdatePolicy}
        showThresholdControls={false}
      />

      {onNavigate && <BottomNextStep currentTab="policy" onNavigate={onNavigate} />}
    </div>
  );
};
