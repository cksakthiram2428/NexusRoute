import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Cpu,
  Layers,
  Zap,
  Sliders,
  BarChart3,
  MessageSquare,
  CheckCircle2,
  Home,
  User,
  FolderKanban,
} from 'lucide-react';
import { Button as GlisseButton } from 'glisse';
import { ActiveTab } from './Header';

export interface TabMeta {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  stepNumber: number;
  description: string;
  nextSuggestionTitle: string;
  nextSuggestionDesc: string;
  icon: React.ElementType;
}

export const TAB_ORDER: TabMeta[] = [
  {
    id: 'landing',
    label: 'Overview & Architecture',
    shortLabel: 'Overview',
    stepNumber: 1,
    description: 'Core architectural dispatch pipeline and economic impact',
    nextSuggestionTitle: 'Test Single Queries in the Live Console',
    nextSuggestionDesc: 'Evaluate real-time complexity vectors and model latency with zero egress.',
    icon: Home,
  },
  {
    id: 'console',
    label: 'Live Router Console',
    shortLabel: 'Router Console',
    stepNumber: 2,
    description: '0–100 heuristic scoring, 24h latency sparklines, and live execution',
    nextSuggestionTitle: 'Split Compound Queries into Sub-Tasks',
    nextSuggestionDesc: 'Partition multi-intent prompts and dispatch concurrently across model tiers.',
    icon: Cpu,
  },
  {
    id: 'decomposer',
    label: 'Multi-Part Query Splitter',
    shortLabel: 'Multi-Part Splitter',
    stepNumber: 3,
    description: 'Parallel sub-task decomposition, concurrency graph, and synthesis engine',
    nextSuggestionTitle: 'Verify Pareto Parity in A/B Quality Arena',
    nextSuggestionDesc: 'Run head-to-head empirical evaluations on GSM8K and MMLU benchmarks.',
    icon: Layers,
  },
  {
    id: 'benchmarks',
    label: 'A/B Quality & Benchmark Arena',
    shortLabel: 'A/B Arena',
    stepNumber: 4,
    description: 'Empirical GSM8K/MMLU benchmarking and cost-accuracy Pareto frontier',
    nextSuggestionTitle: 'Calibrate Dynamic Sensitivity Thresholds',
    nextSuggestionDesc: 'Tune local edge caps and configure Ollama endpoints or PII filters.',
    icon: Zap,
  },
  {
    id: 'policy',
    label: 'Routing Policy & Threshold Controls',
    shortLabel: 'Policy Controls',
    stepNumber: 5,
    description: 'Fine-grained complexity cutoffs, local Ollama integration, and privacy filters',
    nextSuggestionTitle: 'Inspect Real-Time Savings & Audit Ledger',
    nextSuggestionDesc: 'Review cumulative cost reduction graphs, latency trends, and execution traces.',
    icon: Sliders,
  },
  {
    id: 'analytics',
    label: 'Routing Transparency & Audit Dashboard',
    shortLabel: 'Routing Dashboard',
    stepNumber: 6,
    description: 'Full request log, complexity reasoning, cost ledger, manual overrides, and routing rules',
    nextSuggestionTitle: 'Explore Document & Agent Studio',
    nextSuggestionDesc: 'Process spreadsheets and PDFs locally with PII masking and 3-stage agents.',
    icon: BarChart3,
  },
  {
    id: 'studio',
    label: 'Document & Agent Studio',
    shortLabel: 'Agent Studio',
    stepNumber: 7,
    description: 'Spreadsheet $0 analytics, privacy-aware document RAG, and 3-stage Analyst → Mentor → Scheduler pipeline',
    nextSuggestionTitle: 'Consult the LPU Architecture Copilot',
    nextSuggestionDesc: 'Ask questions on prompt decomposition, complexity formulas, and FinOps rules.',
    icon: FolderKanban,
  },
  {
    id: 'chat',
    label: 'Architecture Copilot & Assistant',
    shortLabel: 'Copilot Chat',
    stepNumber: 8,
    description: 'Interactive Groq LPU assistant for prompt engineering and routing design',
    nextSuggestionTitle: 'Review 20/20 Production Verification Checklist',
    nextSuggestionDesc: 'Audit HIPAA compliance, secret management, HTTPS, and Core Web Vitals.',
    icon: MessageSquare,
  },
  {
    id: 'features',
    label: '20/20 Production Features Center',
    shortLabel: '20 Features',
    stepNumber: 9,
    description: 'Full compliance matrix covering security, SEO, analytics, and speed tests',
    nextSuggestionTitle: 'Manage Account Credentials & API Keys',
    nextSuggestionDesc: 'Configure production API keys, organization budgets, and rate limits.',
    icon: CheckCircle2,
  },
  {
    id: 'login',
    label: 'Account & API Key Hub',
    shortLabel: 'Account Hub',
    stepNumber: 10,
    description: 'Enterprise credentials, monthly budget monitoring, and access tokens',
    nextSuggestionTitle: 'Return to Executive Architecture Overview',
    nextSuggestionDesc: 'Explore platform architecture, live routing analyzer, and system topology.',
    icon: User,
  },
];

interface TopPanelBarProps {
  currentTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
}

export const TopPanelBar: React.FC<TopPanelBarProps> = ({ currentTab, onNavigate }) => {
  const currentIndex = TAB_ORDER.findIndex((t) => t.id === currentTab);
  const currentMeta = TAB_ORDER[currentIndex] || TAB_ORDER[0];
  const prevTab = currentIndex > 0 ? TAB_ORDER[currentIndex - 1] : null;
  const nextTab = currentIndex < TAB_ORDER.length - 1 ? TAB_ORDER[currentIndex + 1] : null;

  return (
    <div className="w-full pb-2 border-b editorial-hairline flex items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 font-mono min-w-0">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] flex items-center gap-1 cursor-pointer transition-colors shrink-0"
        >
          <Home className="w-3 h-3" />
          <span>Overview</span>
        </button>
        <span className="text-[#121417]/25 dark:text-[#F3EFEA]/25">/</span>
        <span className="font-mono uppercase tracking-[0.12em] text-[#E84D1C] font-semibold tabular-nums text-[11px]">
          {String(currentMeta.stepNumber).padStart(2, '0')}/{TAB_ORDER.length}
        </span>
        <span className="text-[#585B60] dark:text-[#989690] truncate hidden sm:inline font-sans">
          · {currentMeta.label}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0 ml-auto font-mono text-[11px]">
        {prevTab && (
          <button
            type="button"
            onClick={() => onNavigate(prevTab.id)}
            className="tag-transparent flex items-center gap-1 text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer"
          >
            <ChevronLeft className="w-3 h-3" />
            <span className="hidden md:inline">{prevTab.shortLabel}</span>
          </button>
        )}
        {nextTab && (
          <button
            type="button"
            onClick={() => onNavigate(nextTab.id)}
            className="tag-transparent flex items-center gap-1 text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] font-semibold cursor-pointer"
          >
            <span>Next: {nextTab.shortLabel}</span>
            <ChevronRight className="w-3 h-3 text-[#E84D1C]" />
          </button>
        )}
      </div>
    </div>
  );
};

interface BottomNextStepProps {
  currentTab: ActiveTab;
  onNavigate: (tab: ActiveTab) => void;
}

export const BottomNextStep: React.FC<BottomNextStepProps> = ({ currentTab, onNavigate }) => {
  const currentIndex = TAB_ORDER.findIndex((t) => t.id === currentTab);
  const nextTab = currentIndex < TAB_ORDER.length - 1 ? TAB_ORDER[currentIndex + 1] : TAB_ORDER[0];

  return (
    <div className="w-full pt-3 border-t editorial-hairline flex items-center justify-between gap-3 text-xs">
      <span className="font-mono text-[#585B60] dark:text-[#989690] truncate">
        Next: <strong className="text-[#121417] dark:text-[#F3EFEA]">{nextTab.label}</strong>
      </span>
      <GlisseButton
        variant="filled"
        size="sm"
        tint="#E84D1C"
        onClick={() => onNavigate(nextTab.id)}
        className="!px-3.5 !py-1.5 !h-auto !text-xs !font-semibold !text-white cursor-pointer shrink-0"
      >
        <span className="flex items-center gap-1.5">
          <span>{nextTab.shortLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </GlisseButton>
    </div>
  );
};
