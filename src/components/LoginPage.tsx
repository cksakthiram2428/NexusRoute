import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Key,
  Building,
  UserCheck,
  ArrowRight,
  Copy,
  Check,
  Cpu,
  Layers,
  Zap,
  LogOut,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ActiveTab } from './Header';
import { TopPanelBar, BottomNextStep } from './PanelNavigation';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { authFetch } from '../lib/firebase';

export interface UserSession {
  email: string;
  name: string;
  organization: string;
  role: string;
  apiKey: string;
  tier: 'Enterprise Scale' | 'Growth' | 'Developer';
  monthlyBudgetUsd: number;
  avatarUrl?: string;
}

interface LoginPageProps {
  currentUser: UserSession | null;
  onSignIn: () => Promise<void>;
  onUpdateUser: (session: UserSession) => void;
  onLogout: () => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  currentUser,
  onSignIn,
  onUpdateUser,
  onLogout,
  onNavigate,
}) => {
  const [org, setOrg] = useState(currentUser?.organization || '');
  const [role, setRole] = useState(currentUser?.role || '');
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setOrg(currentUser.organization);
      setRole(currentUser.role);
    }
  }, [currentUser]);

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setAuthError(null);
    try {
      await onSignIn();
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setAuthError(err?.message || 'Google authentication did not complete.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || isSavingProfile) return;
    setIsSavingProfile(true);
    setAuthError(null);
    try {
      const res = await authFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          organization: org.trim() || currentUser.organization,
          role: role.trim() || currentUser.role,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update workspace profile.');
      if (data.user) onUpdateUser(data.user);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2000);
    } catch (err: any) {
      setAuthError(err?.message || 'Profile update failed.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  if (currentUser) {
    return (
      <div className="w-full space-y-8">
        <TopPanelBar currentTab="login" onNavigate={onNavigate} />

        <LayeredRevealCurtain className="space-y-8">
          {/* Editorial Session Header */}
          <div
            data-curtain-item
            className="pb-6 border-b editorial-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-6"
          >
            <div className="flex items-start gap-4 min-w-0">
              {currentUser.avatarUrl && (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  className="w-14 h-14 rounded-2xl object-cover shrink-0 border editorial-hairline"
                  referrerPolicy="no-referrer"
                />
              )}
              <div className="space-y-2 min-w-0">
                <div className="typo-overline">10 / Verified Google Workspace Session</div>
                <h1 className="typo-h1 truncate">{currentUser.name}</h1>
                <p className="typo-lead">
                  {currentUser.role} ·{' '}
                  <strong className="text-[#121417] dark:text-[#F3EFEA] font-semibold">
                    {currentUser.organization}
                  </strong>{' '}
                  <span className="font-mono text-xs text-[#585B60] dark:text-[#989690] ml-1">
                    ({currentUser.email})
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap glisse-shell shrink-0">
              <GlisseButton
                variant="filled"
                size="md"
                tint="#E84D1C"
                onClick={() => onNavigate('console')}
                className="tactile-press !min-h-[44px] !px-5 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <span>Open Router Console</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </GlisseButton>

              <button
                type="button"
                onClick={() => onLogout()}
                className="tactile-press inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border editorial-hairline hover:border-[#E84D1C]/60 text-[#121417] dark:text-[#F3EFEA] text-[13px] font-mono transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Two-Column Flat Split: Workspace Identity Form + Gateway Key Stage */}
          <div data-curtain-item className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Workspace Profile Settings */}
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-6 pb-6 lg:pb-0 lg:pr-8 border-b lg:border-b-0 lg:border-r editorial-hairline space-y-5"
            >
              <div className="space-y-1">
                <div className="typo-label">Workspace Organization Profile</div>
                <h2 className="typo-h2">Team & Governance Metadata</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-[#121417] dark:text-[#F3EFEA]">
                    Organization Name
                  </label>
                  <div className="relative">
                    <Building className="w-4 h-4 text-[#585B60] dark:text-[#989690] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={org}
                      onChange={(e) => setOrg(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl panel-input text-sm font-sans focus:outline-none focus:border-[#E84D1C]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-[#121417] dark:text-[#F3EFEA]">
                    Engineering Role
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-[#585B60] dark:text-[#989690] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl panel-input text-sm font-sans focus:outline-none focus:border-[#E84D1C]"
                    />
                  </div>
                </div>
              </div>

              {authError && (
                <div className="text-[13px] text-[#E84D1C] font-medium">{authError}</div>
              )}

              <div className="flex items-center justify-between pt-2 glisse-shell">
                <span className="text-xs font-mono text-[#585B60] dark:text-[#989690]">
                  Monthly Guardrail Budget: ${currentUser.monthlyBudgetUsd.toLocaleString()}
                </span>
                <GlisseButton
                  type="submit"
                  variant="filled"
                  size="sm"
                  tint="#121417"
                  loading={isSavingProfile}
                  className={`tactile-press !min-h-[40px] !px-5 !py-2 !h-auto !text-xs !font-semibold !text-[#F3EFEA] dark:!bg-[#F3EFEA] dark:!text-[#121417] cursor-pointer ${
                    profileSaved ? 'pulse-confirm' : ''
                  }`}
                >
                  {profileSaved ? 'Saved' : isSavingProfile ? 'Updating...' : 'Save Profile'}
                </GlisseButton>
              </div>
            </form>

            {/* Enterprise Proxy API Key (Obsidian Focal Stage) */}
            <div className="lg:col-span-6 obsidian-stage rounded-[28px] p-7 sm:p-8 space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-mono uppercase tracking-[0.16em] text-[#FF5C28] flex items-center gap-2 font-semibold">
                  <Key className="w-4 h-4" />
                  Enterprise Proxy Key
                </span>
                <span className="tag-transparent text-xs font-mono text-[#D6D2CC]">
                  Tier: {currentUser.tier}
                </span>
              </div>

              <div className="flex items-center justify-between bg-white/[0.06] border border-white/12 rounded-xl px-4 py-3 text-sm font-mono text-white">
                <span className="truncate mr-3">{currentUser.apiKey}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(currentUser.apiKey);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 2000);
                  }}
                  className="text-[#D6D2CC] hover:text-white cursor-pointer flex items-center gap-1.5 shrink-0 text-xs"
                >
                  <span key={copiedKey ? 'k-ok' : 'k-cp'} className="icon-crossfade inline-flex">
                    {copiedKey ? (
                      <Check className="w-4 h-4 text-[#FF5C28]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </span>
                  <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <p className="text-[13px] text-[#D6D2CC] leading-relaxed">
                Pass your verified session token with gateway SDK calls to authenticate requests across edge, lite, and flagship inference tiers.
              </p>
            </div>
          </div>

          {/* Unboxed Architectural Gateway Dispatch Topology */}
          <div
            data-curtain-item
            className="surface-concrete rounded-[28px] border editorial-hairline p-6 sm:p-8 space-y-6"
          >
            <div className="flex items-center justify-between flex-wrap gap-3 pb-4 border-b editorial-hairline">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                <h2 className="typo-h2">
                  Gateway Dispatch Topology · {currentUser.organization}
                </h2>
              </div>
              <span className="typo-label text-[#E84D1C]">Zero-Egress Verified</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x editorial-hairline">
              <div className="py-4 md:pr-6 flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl panel-surface border editorial-hairline flex items-center justify-center text-[#121417] dark:text-[#F3EFEA] shrink-0">
                  <Cpu className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#585B60] dark:text-[#989690]">
                    01 · Ingress
                  </div>
                  <div className="font-display text-base font-bold text-[#121417] dark:text-[#F3EFEA]">
                    Client SDK
                  </div>
                  <div className="text-[13px] text-[#585B60] dark:text-[#989690]">
                    PII scrubbed before dispatch
                  </div>
                </div>
              </div>

              <div className="py-4 md:px-6 flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E84D1C] dark:bg-[#FF5C28] text-white flex items-center justify-center shrink-0">
                  <Zap className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#E84D1C]">
                    02 · Classifier
                  </div>
                  <div className="font-display text-base font-bold text-[#121417] dark:text-[#F3EFEA]">
                    NexusRoute Engine
                  </div>
                  <div className="text-[13px] text-[#585B60] dark:text-[#989690]">
                    Sub-task splitting & scoring
                  </div>
                </div>
              </div>

              <div className="py-4 md:pl-6 flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl obsidian-stage flex items-center justify-center text-[#FF5C28] shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#585B60] dark:text-[#989690]">
                    03 · Dispatch Mesh
                  </div>
                  <div className="font-display text-base font-bold text-[#121417] dark:text-[#F3EFEA]">
                    Edge · Lite · Pro
                  </div>
                  <div className="text-[13px] text-[#585B60] dark:text-[#989690]">
                    Up to 68.4% net spend reduction
                  </div>
                </div>
              </div>
            </div>
          </div>
        </LayeredRevealCurtain>

        <BottomNextStep currentTab="login" onNavigate={onNavigate} />
      </div>
    );
  }

  return (
    <div className="w-full space-y-8">
      <TopPanelBar currentTab="login" onNavigate={onNavigate} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 py-4 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between pb-6 lg:pb-0 lg:pr-8 border-b lg:border-b-0 lg:border-r editorial-hairline space-y-6">
          <div className="space-y-4">
            <div className="typo-overline">10 / Google Workspace Authentication</div>
            <h1 className="typo-h1">Sign in to NexusRoute</h1>
            <p className="typo-lead max-w-xl">
              Authenticate with Google to access persistent routing policies, request audit logs, Document & Agent Studio workspaces, and live LPU architecture copilot sessions.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t editorial-hairline">
            <div className="space-y-1.5">
              <div className="typo-label">Single Sign-On</div>
              <div className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                Passwordless Google Auth
              </div>
              <p className="text-[13px] text-[#585B60] dark:text-[#989690]">
                Cryptographic ID token checks on every protected route.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="typo-label">Zero-Egress Ready</div>
              <div className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                Private Document Vault
              </div>
              <p className="text-[13px] text-[#585B60] dark:text-[#989690]">
                Upload spreadsheets & handbooks with deterministic PII locks.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="typo-label">Audit Ledger</div>
              <div className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                Manual Trace Overrides
              </div>
              <p className="text-[13px] text-[#585B60] dark:text-[#989690]">
                Promote single trace overrides directly into priority-1 rules.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 obsidian-stage rounded-[28px] p-8 sm:p-10 flex flex-col justify-between space-y-8">
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#E84D1C]/15 border border-[#E84D1C]/35 text-[#FF5C28] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Continue with Google Enterprise
            </h2>
            <p className="text-sm text-[#D6D2CC] leading-relaxed">
              Your routing thresholds, custom rules, and execution history sync automatically under your verified Google profile.
            </p>
          </div>

          <div className="space-y-4 glisse-shell">
            {authError && (
              <div className="p-3 rounded-xl bg-[#E84D1C]/15 border border-[#E84D1C]/40 text-xs text-[#FF8A65]">
                {authError}
              </div>
            )}

            <GlisseButton
              variant="filled"
              size="md"
              tint="#E84D1C"
              onClick={handleGoogleLogin}
              disabled={isLoading}
              loading={isLoading}
              className="tactile-press w-full !min-h-[48px] !px-6 !py-3 !h-auto !text-sm !font-semibold !text-white cursor-pointer"
            >
              <span className="flex items-center justify-center gap-2.5">
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#FFFFFF"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#FFFFFF"
                    fillOpacity="0.85"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FFFFFF"
                    fillOpacity="0.7"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#FFFFFF"
                    fillOpacity="0.9"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>{isLoading ? 'Signing in...' : 'Continue with Google'}</span>
                {!isLoading && <ArrowRight className="w-4 h-4" />}
              </span>
            </GlisseButton>
          </div>
        </div>
      </div>
    </div>
  );
};
