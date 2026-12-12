import React, { useState } from 'react';
import {
  AlertTriangle,
  Search,
  Home,
  Cpu,
  Layers,
  Compass,
  CheckCircle2,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ActiveTab } from './Header';

interface Custom404Props {
  onNavigate: (tab: ActiveTab) => void;
  attemptedPath?: string;
}

export const Custom404: React.FC<Custom404Props> = ({
  onNavigate,
  attemptedPath = '/unknown/route-endpoint',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);

  const popularRoutes = [
    {
      name: 'Routing Console',
      tab: 'console' as const,
      desc: 'Classify prompts & preview routing decisions',
      icon: Cpu,
    },
    {
      name: 'Multi-Part Splitter',
      tab: 'decomposer' as const,
      desc: 'Split composite queries into parallel model streams',
      icon: Layers,
    },
    {
      name: 'Benchmark Lab & A/B Arena',
      tab: 'benchmarks' as const,
      desc: 'Empirical MMLU/GSM8K quality validation',
      icon: Zap,
    },
    {
      name: 'Policy & Thresholds',
      tab: 'policy' as const,
      desc: 'Calibrate sensitivity, fallbacks & local endpoints',
      icon: Compass,
    },
    {
      name: '20-Feature Production Center',
      tab: 'features' as const,
      desc: 'Verify all 20 web production requirements',
      icon: ShieldCheck,
    },
  ];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.toLowerCase().trim();
    if (q.includes('console') || q.includes('prompt') || q.includes('route')) {
      onNavigate('console');
    } else if (q.includes('split') || q.includes('part') || q.includes('decompose')) {
      onNavigate('decomposer');
    } else if (q.includes('bench') || q.includes('arena') || q.includes('compare')) {
      onNavigate('benchmarks');
    } else if (q.includes('policy') || q.includes('threshold') || q.includes('setting')) {
      onNavigate('policy');
    } else if (q.includes('analytic') || q.includes('metric') || q.includes('saving')) {
      onNavigate('analytics');
    } else if (q.includes('feature') || q.includes('seo') || q.includes('check')) {
      onNavigate('features');
    } else {
      setTestResult(`No exact match for "${searchQuery}". Redirecting to Routing Console.`);
      setTimeout(() => onNavigate('console'), 1200);
    }
  };

  return (
    <div className="py-2">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Diagnostic, Route Search & Recovery Actions */}
        <div className="lg:col-span-7 panel-surface rounded-[22px] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="typo-overline inline-flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>HTTP 404 &middot; Unresolved Route</span>
            </div>

            <div className="flex items-baseline gap-4 flex-wrap">
              <div className="text-5xl sm:text-6xl font-extrabold tracking-tight text-[#121417] dark:text-[#F3EFEA] font-display leading-none tabular-nums">
                4<span className="text-[#E84D1C] dark:text-[#FF5C28]">0</span>4
              </div>
              <h1 className="typo-h2">The requested routing path does not exist.</h1>
            </div>

            <p className="typo-body text-[#585B60] dark:text-[#989690]">
              The endpoint{' '}
              <code className="px-1.5 py-0.5 font-mono text-[#121417] dark:text-[#F3EFEA] underline underline-offset-4">
                {attemptedPath}
              </code>{' '}
              was either moved, partitioned during dynamic query splitting, or does not match any registered system handlers.
            </p>
          </div>

          <div className="space-y-4 pt-3 border-t editorial-hairline">
            <form onSubmit={handleSearch} className="flex gap-2.5 glisse-shell">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#585B60] dark:text-[#989690] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search modules (e.g., 'arena', 'decomposer', 'policy')..."
                  className="w-full pl-10 pr-3.5 py-2.5 panel-input rounded-xl text-[13px] focus:outline-none focus:ring-2 focus:ring-[#E84D1C] font-sans"
                />
              </div>
              <GlisseButton
                type="submit"
                variant="filled"
                size="sm"
                tint="#121417"
                className="!px-5 !py-2.5 !min-h-[42px] !h-auto !text-[13px] !font-semibold !text-[#F3EFEA] dark:!bg-[#F3EFEA] dark:!text-[#121417] cursor-pointer"
              >
                Locate
              </GlisseButton>
            </form>

            {testResult && (
              <div className="text-[#121417] dark:text-[#F3EFEA] text-[12px] font-mono flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
                <span>{testResult}</span>
              </div>
            )}

            <div className="flex items-center gap-4 flex-wrap glisse-shell">
              <button
                type="button"
                onClick={() => onNavigate('landing')}
                className="tag-transparent flex items-center gap-1.5 text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] text-[13px] font-semibold cursor-pointer transition-colors"
              >
                <Home className="w-4 h-4" />
                <span>Return to Overview</span>
              </button>
              <GlisseButton
                variant="filled"
                size="sm"
                tint="#E84D1C"
                onClick={() => onNavigate('console')}
                className="!px-4 !py-2 !min-h-[38px] !h-auto !text-[12px] !font-semibold !text-white cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Launch Router Console</span>
                </span>
              </GlisseButton>
            </div>
          </div>
        </div>

        {/* Right: Active Registered Destinations */}
        <div className="lg:col-span-5 surface-concrete border editorial-hairline rounded-[22px] p-5 space-y-3">
          <div className="typo-label pb-2 border-b editorial-hairline">
            Registered Active Destinations
          </div>
          <div className="divide-y editorial-hairline">
            {popularRoutes.map((route, idx) => {
              const Icon = route.icon;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onNavigate(route.tab)}
                  className="w-full py-3 px-2 text-left hover:bg-[#121417]/[0.03] dark:hover:bg-[#F3EFEA]/[0.04] transition-colors group cursor-pointer rounded-lg"
                >
                  <div className="flex items-center gap-2 mb-0.5">
                    <Icon className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
                    <span className="font-display text-sm font-bold text-[#121417] dark:text-[#F3EFEA] group-hover:text-[#E84D1C] transition-colors">
                      {route.name}
                    </span>
                  </div>
                  <p className="text-xs text-[#585B60] dark:text-[#989690] pl-5.5">{route.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
