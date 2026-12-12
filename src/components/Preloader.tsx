import React, { useEffect, useState } from 'react';

interface PreloaderProps {
  onComplete?: () => void;
}

/**
 * Short, tactile opening curtain (~650ms) so the page transitions in cleanly
 * without delaying interactive access. Immediately bypasses under reduced-motion.
 */
export const Preloader: React.FC<PreloaderProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<'loading' | 'lifting' | 'done'>(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return 'done';
    }
    return 'loading';
  });

  useEffect(() => {
    if (phase === 'done') {
      onComplete?.();
      return;
    }

    const liftTimer = window.setTimeout(() => {
      setPhase('lifting');
    }, 420);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
      onComplete?.();
    }, 820);

    return () => {
      window.clearTimeout(liftTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase, onComplete]);

  if (phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] surface-paper flex flex-col items-center justify-center transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        phase === 'lifting'
          ? 'opacity-0 -translate-y-4 pointer-events-none'
          : 'opacity-100 translate-y-0'
      }`}
    >
      <div className="flex flex-col items-center gap-5 px-6">
        {/* Original Geometric Prism Logo Mark */}
        <div className="flex items-center gap-3">
          <svg
            className="w-8 h-8 text-[#121417] dark:text-[#F3EFEA]"
            viewBox="0 0 36 36"
            fill="none"
          >
            <path
              d="M6 27L18 7L30 27"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M12 27L18 16L27 27"
              stroke="#E84D1C"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="18" cy="7" r="2.2" fill="#E84D1C" />
          </svg>
          <span className="font-display text-2xl font-semibold tracking-tight text-[#121417] dark:text-[#F3EFEA]">
            NexusRoute
          </span>
        </div>

        {/* Minimal hairline optical progress bar */}
        <div className="w-44 h-[2px] bg-[#121417]/12 dark:bg-[#F3EFEA]/15 overflow-hidden">
          <div
            className="h-full bg-[#E84D1C] transition-all duration-400 ease-out"
            style={{ width: phase === 'lifting' ? '100%' : '72%' }}
          />
        </div>
      </div>
    </div>
  );
};
