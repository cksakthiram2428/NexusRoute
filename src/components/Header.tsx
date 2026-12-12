import React, { useState, useEffect } from 'react';
import { Menu, X, ChevronDown, ArrowUpRight } from 'lucide-react';
import { RoutingPolicyConfig } from '../types/router';
import { UserSession } from './LoginPage';
import { ThemeToggle } from './ThemeToggle';

export type ActiveTab =
  | 'landing'
  | 'console'
  | 'decomposer'
  | 'studio'
  | 'benchmarks'
  | 'policy'
  | 'analytics'
  | 'chat'
  | 'login'
  | 'features'
  | '404';

interface HeaderProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  policy: RoutingPolicyConfig;
  totalSavedUsd: number;
  currentUser: UserSession | null;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  totalSavedUsd,
  currentUser,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 18);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const primaryLinks: { id: ActiveTab; label: string }[] = [
    { id: 'landing', label: 'Overview' },
    { id: 'analytics', label: 'Dashboard' },
    { id: 'studio', label: 'Agent Studio' },
    { id: 'console', label: 'Router Console' },
    { id: 'benchmarks', label: 'Benchmarks' },
  ];

  const secondaryLinks: { id: ActiveTab; label: string }[] = [
    { id: 'decomposer', label: 'Multi-Part Splitter' },
    { id: 'policy', label: 'Policy Controls' },
    { id: 'chat', label: 'Copilot' },
    { id: 'features', label: '20/20 Capabilities' },
  ];

  const handleNavClick = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isSecondaryActive = secondaryLinks.some((s) => s.id === activeTab);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 w-full transition-colors duration-300 ${
        scrolled
          ? 'bg-[#EAE6DF]/92 dark:bg-[#111316]/92 backdrop-blur-md border-b border-[#121417]/10 dark:border-[#F3EFEA]/10'
          : activeTab === 'landing'
          ? 'bg-gradient-to-b from-[#EAE6DF]/78 via-[#EAE6DF]/35 to-transparent dark:from-[#111316]/82 dark:via-[#111316]/40 dark:to-transparent border-b border-transparent'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-4">
        {/* Left: Original Minimal Logo + Wordmark (Single element, zero subtitle clutter) */}
        <button
          type="button"
          onClick={() => handleNavClick('landing')}
          className="tag-transparent tactile-press flex items-center gap-2.5 text-left cursor-pointer group shrink-0 min-h-[40px]"
        >
          <svg
            className="w-7 h-7 text-[#121417] dark:text-[#F3EFEA] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 27L18 7L30 27"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M12 27L18 16L27 27"
              stroke="#E84D1C"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="18" cy="7" r="2.1" fill="#E84D1C" />
          </svg>
          <span className="font-display text-lg font-semibold tracking-tight text-[#121417] dark:text-[#F3EFEA]">
            NexusRoute
          </span>
        </button>

        {/* Center: Hick's Law Focused 5-Link Rail + Origin-Aware Secondary Tools */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-7"
        >
          {primaryLinks.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`tag-transparent tactile-press relative min-h-[40px] px-1 flex items-center text-sm font-medium transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'text-[#121417] dark:text-[#F3EFEA]'
                    : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-0 bottom-1 h-[2px] bg-[#E84D1C] origin-left transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </button>
            );
          })}

          {/* Compact Tools Dropdown emerging from top-left trigger anchor */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className={`tag-transparent tactile-press flex items-center gap-1 min-h-[40px] px-1 text-sm font-medium transition-colors cursor-pointer ${
                isSecondaryActive
                  ? 'text-[#E84D1C]'
                  : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
              }`}
            >
              <span>Tools</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  moreOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {moreOpen && (
              <div
                onMouseLeave={() => setMoreOpen(false)}
                className="origin-pop-tl absolute left-0 top-full mt-1.5 w-56 py-2 rounded-2xl bg-[#EAE6DF] dark:bg-[#1A1D22] shadow-[0_18px_40px_rgba(18,20,23,0.18)] border border-[#121417]/10 dark:border-[#F3EFEA]/10 flex flex-col"
              >
                {secondaryLinks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`tag-transparent group px-4 py-2.5 text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                      activeTab === item.id
                        ? 'text-[#E84D1C]'
                        : 'text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* Right: Transparent borderless savings readout, theme switch, account & mobile menu */}
        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('analytics')}
            className="tag-transparent tactile-press hidden sm:inline-flex items-baseline gap-1.5 min-h-[40px] text-xs font-mono text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer"
          >
            <span>Saved</span>
            <span className="font-semibold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
              ${totalSavedUsd.toFixed(2)}
            </span>
          </button>

          <ThemeToggle />

          <button
            type="button"
            onClick={() => handleNavClick('login')}
            className="tag-transparent tactile-press hidden sm:inline-flex items-center gap-2 min-h-[40px] text-xs font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors"
          >
            {currentUser ? (
              <span className="inline-flex items-center gap-2">
                {currentUser.avatarUrl && (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    className="w-5 h-5 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                )}
                <span className="truncate max-w-[120px]">{currentUser.name}</span>
              </span>
            ) : (
              <span className="font-mono text-[#E84D1C] font-semibold">Sign In</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="tag-transparent tactile-press lg:hidden p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-[#121417] dark:text-[#F3EFEA] cursor-pointer"
            aria-label="Toggle menu"
          >
            <span
              key={mobileMenuOpen ? 'close' : 'menu'}
              className="icon-crossfade block"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Drawer (Origin-aware top unfold) */}
      {mobileMenuOpen && (
        <div className="origin-pop-top lg:hidden bg-[#EAE6DF]/98 dark:bg-[#111316]/98 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10 px-6 py-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10">
            <span className="text-xs font-mono text-[#585B60] dark:text-[#989690]">
              Appearance
            </span>
            <ThemeToggle showLabels />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[...primaryLinks, ...secondaryLinks, { id: 'login' as ActiveTab, label: currentUser ? currentUser.name : 'Sign In with Google' }].map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`tag-transparent tactile-press py-2.5 min-h-[44px] text-left text-sm font-medium cursor-pointer truncate ${
                    isActive
                      ? 'text-[#E84D1C]'
                      : 'text-[#121417] dark:text-[#F3EFEA]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
