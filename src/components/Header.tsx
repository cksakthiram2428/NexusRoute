import React from 'react';
import { LayoutDashboard } from 'lucide-react';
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
  currentUser,
}) => {
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 18);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNavClick = (tab: ActiveTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 w-full transition-colors duration-300 ${
        scrolled
          ? 'bg-[#EAE6DF]/96 dark:bg-[#111316]/96 border-b border-[#121417]/10 dark:border-[#F3EFEA]/10'
          : activeTab === 'landing'
          ? 'bg-gradient-to-b from-[#EAE6DF]/78 via-[#EAE6DF]/35 to-transparent dark:from-[#111316]/82 dark:via-[#111316]/40 dark:to-transparent border-b border-transparent'
          : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-4">
        {/* Left: Minimal Logo + Wordmark */}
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

        {/* Right: Theme Toggle, Account & Simple Workspace Access Button */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <ThemeToggle />

          <button
            type="button"
            onClick={() => handleNavClick('login')}
            className="tag-transparent tactile-press inline-flex items-center gap-2 min-h-[40px] text-xs font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors"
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
                <span className="hidden sm:inline truncate max-w-[120px]">
                  {currentUser.name}
                </span>
              </span>
            ) : (
              <span className="font-mono text-[#E84D1C] font-semibold">Sign In</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('analytics')}
            className="tactile-press inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-full bg-[#121417] dark:bg-[#F3EFEA] text-[#F3EFEA] dark:text-[#121417] hover:bg-[#E84D1C] dark:hover:bg-[#E84D1C] dark:hover:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Open Dashboard</span>
          </button>
        </div>
      </div>
    </header>
  );
};
