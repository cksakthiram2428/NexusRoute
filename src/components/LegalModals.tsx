import React, { useState, useEffect, useRef } from 'react';
import { X, ShieldCheck, Lock, FileText, Cookie } from 'lucide-react';
import { Button as GlisseButton } from 'glisse';

interface LegalModalsProps {
  isPrivacyOpen: boolean;
  onClosePrivacy: () => void;
  isTermsOpen: boolean;
  onCloseTerms: () => void;
}

export const LegalModals: React.FC<LegalModalsProps> = ({
  isPrivacyOpen,
  onClosePrivacy,
  isTermsOpen,
  onCloseTerms,
}) => {
  const [cookieConsent, setCookieConsent] = useState<'accepted' | 'declined' | 'pending'>(() => {
    return (localStorage.getItem('nexusroute_cookie_consent') as any) || 'pending';
  });

  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [prefAnalytics, setPrefAnalytics] = useState(true);
  const [prefTelemetry, setPrefTelemetry] = useState(true);

  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isPrivacyOpen || isTermsOpen) {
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
  }, [isPrivacyOpen, isTermsOpen]);

  useEffect(() => {
    if (!isPrivacyOpen && !isTermsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isPrivacyOpen) onClosePrivacy();
        if (isTermsOpen) onCloseTerms();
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
  }, [isPrivacyOpen, isTermsOpen, onClosePrivacy, onCloseTerms]);

  const handleAcceptCookies = () => {
    localStorage.setItem('nexusroute_cookie_consent', 'accepted');
    setCookieConsent('accepted');
  };

  const handleDeclineCookies = () => {
    localStorage.setItem('nexusroute_cookie_consent', 'declined');
    setCookieConsent('declined');
  };

  const handleSavePreferences = () => {
    localStorage.setItem(
      'nexusroute_cookie_preferences',
      JSON.stringify({ analytics: prefAnalytics, telemetry: prefTelemetry })
    );
    localStorage.setItem('nexusroute_cookie_consent', 'custom');
    setCookieConsent('accepted');
    setPreferencesOpen(false);
  };

  return (
    <>
      {/* Privacy Policy Modal */}
      {isPrivacyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#121417]/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privacy-modal-title"
        >
          <div
            ref={modalRef}
            className="panel-surface origin-pop-center rounded-[28px] max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="p-5 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Lock className="w-5 h-5 text-[#E84D1C]" />
                <h3
                  id="privacy-modal-title"
                  className="text-base font-bold text-[#121417] dark:text-[#F3EFEA] font-display"
                >
                  NexusRoute Privacy Policy &amp; Zero-Egress Architecture
                </h3>
              </div>
              <button
                type="button"
                onClick={onClosePrivacy}
                aria-label="Close privacy policy"
                className="p-2 rounded-lg text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer tactile-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-[13px] font-sans text-[#585B60] dark:text-[#D6D2CC] leading-relaxed">
              <div className="pb-4 border-b editorial-hairline space-y-1.5 font-mono">
                <div className="text-[#121417] dark:text-[#F3EFEA] font-bold text-xs flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                  <span>1. Zero-Data Egress Principle</span>
                </div>
                <div className="text-xs text-[#585B60] dark:text-[#989690]">
                  When local mode or PII detection is triggered, all tokens are processed exclusively on on-premises / edge hardware. No payload ever leaves your enterprise perimeter.
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-[#121417] dark:text-[#F3EFEA] text-sm font-display">2. Cloud Token Routing &amp; Security</h4>
                <p>
                  For prompts exceeding local complexity thresholds, encrypted requests are routed over TLS 1.3 to tier-approved cloud providers (Google Gemini Cloud, Groq). No user prompts are used for foundation model training.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-[#121417] dark:text-[#F3EFEA] text-sm font-display">3. HIPAA &amp; GDPR Compliance</h4>
                <p>
                  Deterministic regex filters automatically intercept Social Security Numbers, Medical Record Identifiers, and credit card numbers, enforcing local model confinement.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-[#121417] dark:text-[#F3EFEA] text-sm font-display">4. Persistent Audit Governance</h4>
                <p>
                  Execution traces, uploaded studio documents, and agent pipeline logs are stored cleanly in your encrypted workspace audit log for full governance inspection.
                </p>
              </div>
            </div>

            <div className="p-4 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10 surface-concrete flex justify-end glisse-shell">
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={onClosePrivacy}
                className="!px-5 !py-2 !min-h-[40px] !h-auto !text-xs !font-semibold !text-white cursor-pointer tactile-press"
              >
                Acknowledge &amp; Close
              </GlisseButton>
            </div>
          </div>
        </div>
      )}

      {/* Terms of Service Modal */}
      {isTermsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#121417]/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
        >
          <div
            ref={modalRef}
            className="panel-surface origin-pop-center rounded-[28px] max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="p-5 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileText className="w-5 h-5 text-[#E84D1C]" />
                <h3
                  id="terms-modal-title"
                  className="text-base font-bold text-[#121417] dark:text-[#F3EFEA] font-display"
                >
                  Terms of Service &amp; Routing Governance
                </h3>
              </div>
              <button
                type="button"
                onClick={onCloseTerms}
                aria-label="Close terms of service"
                className="p-2 rounded-lg text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer tactile-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs font-sans text-[#585B60] dark:text-[#D6D2CC] leading-relaxed">
              <div className="space-y-1.5">
                <h4 className="font-bold text-[#121417] dark:text-[#F3EFEA] text-sm font-display">1. Operational SLA &amp; Quality Guarantee</h4>
                <p>
                  NexusRoute provides dynamic model dispatch based on algorithmic complexity heuristic classification. While the Pareto frontier aims for &gt;98% empirical accuracy parity with flagship models, administrators retain full manual override control at all times.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-[#121417] dark:text-[#F3EFEA] text-sm font-display">2. Fallback Cascading Rules</h4>
                <p>
                  If an on-device local model endpoint fails to respond within the configured latency budget (default: 2,500ms), NexusRoute will automatically cascade the request to the next available tier to prevent service disruption.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-bold text-[#121417] dark:text-[#F3EFEA] text-sm font-display">3. Cost Calculation Accuracy</h4>
                <p>
                  Token rates are billed according to published provider schedules ($/1M input and output tokens). Realized enterprise savings depend on workload complexity distribution.
                </p>
              </div>
            </div>

            <div className="p-4 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10 surface-concrete flex justify-end glisse-shell">
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={onCloseTerms}
                className="!px-5 !py-2 !min-h-[40px] !h-auto !text-xs !font-semibold !text-white cursor-pointer tactile-press"
              >
                Accept Terms
              </GlisseButton>
            </div>
          </div>
        </div>
      )}

      {/* Cookie Consent Card */}
      {cookieConsent === 'pending' && (
        <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-md z-50 panel-surface origin-pop-br rounded-2xl p-5 shadow-2xl space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121417] dark:text-[#F3EFEA] flex items-center gap-1.5 font-display">
              <Cookie className="w-4 h-4 text-[#E84D1C]" />
              Essential Telemetry &amp; Cookie Policy
            </span>
          </div>

          <p className="text-xs text-[#585B60] dark:text-[#989690] font-sans leading-relaxed">
            NexusRoute uses strictly local storage for caching benchmark traces and routing preferences. No tracking data is sold to third parties.
          </p>

          {preferencesOpen && (
            <div className="p-3 panel-well origin-pop-top rounded-xl space-y-2 text-xs">
              <label className="flex items-center justify-between text-[#121417] dark:text-[#F3EFEA] cursor-pointer">
                <span>Routing Telemetry &amp; Traces</span>
                <input
                  type="checkbox"
                  checked={prefTelemetry}
                  onChange={(e) => setPrefTelemetry(e.target.checked)}
                  className="accent-[#E84D1C] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-[#121417] dark:text-[#F3EFEA] cursor-pointer">
                <span>Cost Reduction Trend Analytics</span>
                <input
                  type="checkbox"
                  checked={prefAnalytics}
                  onChange={(e) => setPrefAnalytics(e.target.checked)}
                  className="accent-[#E84D1C] cursor-pointer"
                />
              </label>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 font-sans text-xs">
            <button
              type="button"
              onClick={() => setPreferencesOpen(!preferencesOpen)}
              className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] underline text-[11px] cursor-pointer tactile-press"
            >
              {preferencesOpen ? 'Hide Preferences' : 'Customize'}
            </button>

            <div className="flex items-center gap-2 glisse-shell">
              <button
                type="button"
                onClick={handleDeclineCookies}
                className="tag-transparent px-3 py-1.5 min-h-[38px] text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] font-medium transition-colors cursor-pointer tactile-press"
              >
                Decline
              </button>
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={preferencesOpen ? handleSavePreferences : handleAcceptCookies}
                className="!px-4 !py-1.5 !min-h-[38px] !h-auto !text-xs !font-semibold !text-white cursor-pointer tactile-press"
              >
                {preferencesOpen ? 'Save Settings' : 'Accept All'}
              </GlisseButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
