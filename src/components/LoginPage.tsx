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
      <div className="w-full space-y-5">
        <LayeredRevealCurtain className="space-y-5">
          {/* Compact Session Header */}
          <div
            data-curtain-item
            className="pb-3.5 border-b editorial-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {currentUser.avatarUrl && (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border editorial-hairline"
                  referrerPolicy="no-referrer"
                />
              )}
              <div className="min-w-0">
                <div className="typo-overline">Verified Google Workspace Session</div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <h2 className="typo-h2 truncate">{currentUser.name}</h2>
                  <span className="font-mono text-[11px] text-[#585B60] dark:text-[#989690]">
                    {currentUser.role} &middot; {currentUser.organization} ({currentUser.email})
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap glisse-shell shrink-0">
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={() => onNavigate('console')}
                className="tactile-press !min-h-[36px] !px-4 !py-1.5 !h-auto !text-[12px] !font-semibold !text-white cursor-pointer whitespace-nowrap"
              >
                <span className="flex items-center gap-1.5">
                  <span>Open Console</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </GlisseButton>

              <button
                type="button"
                onClick={() => onLogout()}
                className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-xl border editorial-hairline hover:border-[#E84D1C]/60 text-[#121417] dark:text-[#F3EFEA] text-[12px] font-mono transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Two-Column Split: Workspace Identity Form + Gateway Key */}
          <div data-curtain-item className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-6 panel-surface rounded-[20px] p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="typo-label">Workspace Organization Profile</div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[#121417] dark:text-[#F3EFEA]">
                      Organization Name
                    </label>
                    <div className="relative">
                      <Building className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690] absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={org}
                        onChange={(e) => setOrg(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 rounded-xl panel-input text-[13px] font-sans focus:outline-none focus:border-[#E84D1C]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[#121417] dark:text-[#F3EFEA]">
                      Engineering Role
                    </label>
                    <div className="relative">
                      <UserCheck className="w-3.5 h-3.5 text-[#585B60] dark:text-[#989690] absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 rounded-xl panel-input text-[13px] font-sans focus:outline-none focus:border-[#E84D1C]"
                      />
                    </div>
                  </div>
                </div>

                {authError && (
                  <div className="text-[12px] text-[#E84D1C] font-medium">{authError}</div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t editorial-hairline glisse-shell">
                <span className="text-[11px] font-mono text-[#585B60] dark:text-[#989690] tabular-nums">
                  Budget Cap: ${currentUser.monthlyBudgetUsd.toLocaleString()}/mo
                </span>
                <GlisseButton
                  type="submit"
                  variant="filled"
                  size="sm"
                  tint="#121417"
                  loading={isSavingProfile}
                  className={`tactile-press !min-h-[34px] !px-4 !py-1.5 !h-auto !text-[12px] !font-semibold !text-[#F3EFEA] dark:!bg-[#F3EFEA] dark:!text-[#121417] cursor-pointer ${
                    profileSaved ? 'pulse-confirm' : ''
                  }`}
                >
                  {profileSaved ? 'Saved' : isSavingProfile ? 'Updating...' : 'Save Profile'}
                </GlisseButton>
              </div>
            </form>

            {/* Enterprise Proxy API Key */}
            <div className="lg:col-span-6 obsidian-stage rounded-[20px] p-5 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#FF5C28] flex items-center gap-1.5 font-semibold">
                  <Key className="w-3.5 h-3.5" />
                  Enterprise Proxy Key
                </span>
                <span className="tag-transparent text-[11px] font-mono text-[#D6D2CC]">
                  Tier: {currentUser.tier}
                </span>
              </div>

              <div className="flex items-center justify-between bg-white/[0.06] border border-white/12 rounded-xl px-3.5 py-2.5 text-[12px] font-mono text-white">
                <span className="truncate mr-3">{currentUser.apiKey}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(currentUser.apiKey);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 2000);
                  }}
                  className="text-[#D6D2CC] hover:text-white cursor-pointer flex items-center gap-1 shrink-0 text-[11px]"
                >
                  <span key={copiedKey ? 'k-ok' : 'k-cp'} className="icon-crossfade inline-flex">
                    {copiedKey ? (
                      <Check className="w-3.5 h-3.5 text-[#FF5C28]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <p className="text-[12px] text-[#D6D2CC] leading-relaxed">
                Include your session token in gateway SDK requests across edge, lite, and flagship tiers.
              </p>
            </div>
          </div>

          {/* Gateway Dispatch Topology */}
          <div
            data-curtain-item
            className="surface-concrete rounded-[20px] border editorial-hairline p-5 space-y-4"
          >
            <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b editorial-hairline">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                <h2 className="typo-h2">
                  Gateway Topology &middot; {currentUser.organization}
                </h2>
              </div>
              <span className="typo-label text-[#E84D1C]">Active Session</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x editorial-hairline">
              <div className="py-2 md:pr-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl panel-surface border editorial-hairline flex items-center justify-center text-[#121417] dark:text-[#F3EFEA] shrink-0">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#585B60] dark:text-[#989690]">
                    01 &middot; Ingress
                  </div>
                  <div className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                    Client SDK
                  </div>
                  <div className="text-[11px] text-[#585B60] dark:text-[#989690]">
                    PII scrubbed pre-dispatch
                  </div>
                </div>
              </div>

              <div className="py-2 md:px-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#E84D1C] dark:bg-[#FF5C28] text-white flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#E84D1C]">
                    02 &middot; Classifier
                  </div>
                  <div className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                    NexusRoute Engine
                  </div>
                  <div className="text-[11px] text-[#585B60] dark:text-[#989690]">
                    Sub-task splitting &amp; scoring
                  </div>
                </div>
              </div>

              <div className="py-2 md:pl-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl obsidian-stage flex items-center justify-center text-[#FF5C28] shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#585B60] dark:text-[#989690]">
                    03 &middot; Dispatch Mesh
                  </div>
                  <div className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA]">
                    Edge &middot; Lite &middot; Pro
                  </div>
                  <div className="text-[11px] text-[#585B60] dark:text-[#989690]">
                    Policy-scored tier execution
                  </div>
                </div>
              </div>
            </div>
          </div>
        </LayeredRevealCurtain>
      </div>
    );
  }

  return (
    <div className="w-full py-2">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 panel-surface rounded-[22px] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="typo-overline">Google Workspace Authentication</div>
            <h2 className="typo-h1">Sign in to NexusRoute</h2>
            <p className="typo-body text-[#585B60] dark:text-[#989690] max-w-xl">
              Authenticate with Google to access persistent routing policies, request audit logs, Document &amp; Agent Studio, and live copilot sessions.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t editorial-hairline">
            <div className="space-y-1">
              <div className="typo-label">Single Sign-On</div>
              <div className="font-display text-[13px] font-bold text-[#121417] dark:text-[#F3EFEA]">
                Passwordless Google Auth
              </div>
              <p className="text-[12px] text-[#585B60] dark:text-[#989690]">
                Cryptographic ID token verification per request.
              </p>
            </div>
            <div className="space-y-1">
              <div className="typo-label">Zero-Egress Ready</div>
              <div className="font-display text-[13px] font-bold text-[#121417] dark:text-[#F3EFEA]">
                Private Document Vault
              </div>
              <p className="text-[12px] text-[#585B60] dark:text-[#989690]">
                Upload spreadsheets &amp; docs with local PII locks.
              </p>
            </div>
            <div className="space-y-1">
              <div className="typo-label">Audit Ledger</div>
              <div className="font-display text-[13px] font-bold text-[#121417] dark:text-[#F3EFEA]">
                Trace Overrides
              </div>
              <p className="text-[12px] text-[#585B60] dark:text-[#989690]">
                Promote single overrides into priority-1 rules.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 obsidian-stage rounded-[22px] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#E84D1C]/15 border border-[#E84D1C]/35 text-[#FF5C28] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-white tracking-tight">
              Continue with Google
            </h2>
            <p className="text-[13px] text-[#D6D2CC] leading-relaxed">
              Your routing thresholds, custom rules, and execution traces sync under your verified Google profile.
            </p>
          </div>

          <div className="space-y-3 glisse-shell">
            {authError && (
              <div className="p-2.5 rounded-xl bg-[#E84D1C]/15 border border-[#E84D1C]/40 text-xs text-[#FF8A65]">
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
              className="tactile-press w-full !min-h-[42px] !px-5 !py-2.5 !h-auto !text-[13px] !font-semibold !text-white cursor-pointer"
            >
              <span className="flex items-center justify-center gap-2">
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
