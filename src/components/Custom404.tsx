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
    <div className="max-w-4xl mx-auto space-y-10 py-6">
      <div className="surface-concrete border editorial-hairline rounded-[28px] p-8 sm:p-12 text-center space-y-5">
        <div className="max-w-xl mx-auto space-y-4">
          <div className="typo-overline inline-flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>HTTP 404 · Unresolved Route Detected</span>
          </div>

          <div className="text-7xl sm:text-8xl font-extrabold tracking-tight text-[#121417] dark:text-[#F3EFEA] font-display leading-none">
            4<span className="text-[#E84D1C] dark:text-[#FF5C28]">0</span>4
          </div>

          <h1 className="typo-h2 text-2xl">The requested routing path does not exist.</h1>

          <p className="typo-body">
            The endpoint{' '}
            <code className="px-1.5 py-0.5 font-mono text-[#121417] dark:text-[#F3EFEA] underline underline-offset-4">
              {attemptedPath}
            </code>{' '}
            was either moved, partitioned during dynamic query splitting, or does not match any registered system handlers.
          </p>

          <form onSubmit={handleSearch} className="pt-2 flex gap-2.5 max-w-md mx-auto glisse-shell">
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
            <div className="pt-2 text-[#121417] dark:text-[#F3EFEA] text-[13px] font-mono flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28]" />
              <span>{testResult}</span>
            </div>
          )}

          <div className="pt-3 flex items-center justify-center gap-5 flex-wrap glisse-shell">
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
              size="md"
              tint="#E84D1C"
              onClick={() => onNavigate('console')}
              className="!px-5 !py-2.5 !min-h-[42px] !h-auto !text-[13px] !font-semibold !text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Zap className="w-4 h-4" />
                <span>Launch Router Console</span>
              </span>
            </GlisseButton>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="typo-label px-1">Registered Active Routes & Destinations</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-y editorial-hairline divide-y md:divide-y-0 md:divide-x editorial-hairline">
          {popularRoutes.map((route, idx) => {
            const Icon = route.icon;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onNavigate(route.tab)}
                className="p-5 text-left hover:bg-[#121417]/[0.03] dark:hover:bg-[#F3EFEA]/[0.04] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-2.5 mb-2">
                  <Icon className="w-4 h-4 text-[#E84D1C] dark:text-[#FF5C28] shrink-0" />
                  <span className="font-display text-base font-bold text-[#121417] dark:text-[#F3EFEA] group-hover:text-[#E84D1C] transition-colors">
                    {route.name}
                  </span>
                </div>
                <p className="typo-body text-[13px] text-[#585B60] dark:text-[#989690]">{route.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
