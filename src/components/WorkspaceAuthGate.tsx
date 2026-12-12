import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, Lock } from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ActiveTab } from './Header';

interface WorkspaceAuthGateProps {
  currentTab: ActiveTab;
  overline: string;
  title: string;
  description: string;
  onSignIn: () => Promise<void>;
  onNavigate: (tab: ActiveTab) => void;
}

export const WorkspaceAuthGate: React.FC<WorkspaceAuthGateProps> = ({
  currentTab,
  overline,
  title,
  description,
  onSignIn,
  onNavigate,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClick = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      await onSignIn();
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setErrorMsg(err?.message || 'Unable to complete Google Sign-In. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-2 items-stretch">
      <div className="lg:col-span-7 panel-surface rounded-2xl p-6 flex flex-col justify-between space-y-5">
        <div className="space-y-2.5">
          <div className="typo-overline">{overline}</div>
          <h1 className="typo-h1">{title}</h1>
          <p className="typo-lead max-w-xl">{description}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t editorial-hairline">
          <div className="space-y-1">
            <div className="typo-label">01 / Identity</div>
            <div className="font-display text-xs font-bold text-[#121417] dark:text-[#F3EFEA]">
              Google Workspace SSO
            </div>
            <p className="text-xs text-[#585B60] dark:text-[#989690] leading-snug">
              Session-bound routing keys and isolated records.
            </p>
          </div>
          <div className="space-y-1">
            <div className="typo-label">02 / Privacy</div>
            <div className="font-display text-xs font-bold text-[#121417] dark:text-[#F3EFEA]">
              Zero-Egress PII Lock
            </div>
            <p className="text-xs text-[#585B60] dark:text-[#989690] leading-snug">
              Documents and traces stay scoped to your account.
            </p>
          </div>
          <div className="space-y-1">
            <div className="typo-label">03 / Governance</div>
            <div className="font-display text-xs font-bold text-[#121417] dark:text-[#F3EFEA]">
              Persisted Audit Trail
            </div>
            <p className="text-xs text-[#585B60] dark:text-[#989690] leading-snug">
              Rules, manual overrides, and history saved across sessions.
            </p>
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 obsidian-stage rounded-2xl p-6 flex flex-col justify-between space-y-5">
        <div className="space-y-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#E84D1C]/15 border border-[#E84D1C]/35 text-[#FF5C28] flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#FF5C28]">
              Workspace Sign-In
            </div>
            <h2 className="font-display text-lg font-bold text-white tracking-tight">
              Continue with Google
            </h2>
            <p className="text-xs text-[#D6D2CC] leading-relaxed">
              Sign in to access live execution traces, routing rules, documents, and copilot sessions.
            </p>
          </div>
        </div>

        <div className="space-y-2.5 glisse-shell">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-[#E84D1C]/15 border border-[#E84D1C]/40 text-xs text-[#FF8A65] font-sans">
              {errorMsg}
            </div>
          )}

          <GlisseButton
            variant="filled"
            size="md"
            tint="#E84D1C"
            onClick={handleClick}
            loading={isLoading}
            disabled={isLoading}
            className="tactile-press w-full !min-h-[42px] !px-5 !py-2.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer"
          >
            <span className="flex items-center justify-center gap-2">
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#FFFFFF" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#FFFFFF" fillOpacity="0.85" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FFFFFF" fillOpacity="0.7" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#FFFFFF" fillOpacity="0.9" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{isLoading ? 'Connecting Google Account...' : 'Sign in with Google'}</span>
              {!isLoading && <ArrowRight className="w-3.5 h-3.5" />}
            </span>
          </GlisseButton>

          <div className="flex items-center justify-between pt-1.5 text-[11px] text-[#989690] font-mono">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#FF5C28]" />
              Token Verified
            </span>
            <button
              type="button"
              onClick={() => onNavigate('benchmarks')}
              className="tag-transparent text-[#D6D2CC] hover:text-white underline underline-offset-4 cursor-pointer"
            >
              Explore Benchmarks
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
