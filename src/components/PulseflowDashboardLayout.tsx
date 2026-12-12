/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  LayoutDashboard,
  Terminal,
  Layers,
  FolderKanban,
  Zap,
  SlidersHorizontal,
  MessageSquare,
  ShieldCheck,
  KeyRound,
  Search,
  RefreshCw,
  Bell,
  Download,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Check,
  ArrowUpRight,
  Home,
  Shield,
  LogIn,
} from 'lucide-react';
import { ActiveTab } from './Header';
import { UserSession } from './LoginPage';
import {
  SystemMetrics,
  RoutingPolicyConfig,
  ModelSpec,
  ExecutionTrace,
} from '../types/router';
import { formatUsd } from '../lib/pricing';
import { ThemeToggle } from './ThemeToggle';

interface PulseflowDashboardLayoutProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  currentUser: UserSession | null;
  metrics: SystemMetrics | null;
  policy: RoutingPolicyConfig;
  models: ModelSpec[];
  onSignIn: () => Promise<void>;
  onRefresh: () => void;
  onSelectTrace?: (trace: ExecutionTrace, focusOverride?: boolean) => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  children: React.ReactNode;
}

interface NavItemMeta {
  id: ActiveTab;
  label: string;
  section: 'core' | 'governance';
  icon: React.ElementType;
  keywords: string;
}

const NAV_ITEMS: NavItemMeta[] = [
  {
    id: 'analytics',
    label: 'Dashboard',
    section: 'core',
    icon: LayoutDashboard,
    keywords: 'analytics audit logs cost savings traces overview',
  },
  {
    id: 'console',
    label: 'Router Console',
    section: 'core',
    icon: Terminal,
    keywords: 'live console execute prompt complexity pii route',
  },
  {
    id: 'decomposer',
    label: 'Multi-Part Splitter',
    section: 'core',
    icon: Layers,
    keywords: 'decompose split subtasks parallel pipeline',
  },
  {
    id: 'studio',
    label: 'Agent Studio',
    section: 'core',
    icon: FolderKanban,
    keywords: 'document rag spreadsheet excel pdf agents',
  },
  {
    id: 'benchmarks',
    label: 'A/B Quality Arena',
    section: 'core',
    icon: Zap,
    keywords: 'benchmark gsm8k mmlu pareto compare models',
  },
  {
    id: 'policy',
    label: 'Policy Controls',
    section: 'governance',
    icon: SlidersHorizontal,
    keywords: 'rules thresholds ollama privacy local egress',
  },
  {
    id: 'chat',
    label: 'Architecture Copilot',
    section: 'governance',
    icon: MessageSquare,
    keywords: 'assistant chat lpu groq architecture',
  },
  {
    id: 'features',
    label: '20/20 Capabilities',
    section: 'governance',
    icon: ShieldCheck,
    keywords: 'compliance seo vitals security privacy terms audit',
  },
  {
    id: 'login',
    label: 'Account & API Keys',
    section: 'governance',
    icon: KeyRound,
    keywords: 'auth profile api key budget tier session',
  },
];

const PANEL_TITLES: Record<ActiveTab, { title: string; subtitle: string }> = {
  landing: { title: 'Overview', subtitle: 'Platform Architecture' },
  analytics: {
    title: 'Routing Transparency & Audit',
    subtitle: 'Real-time token ledger, complexity scoring, and policy rules',
  },
  console: {
    title: 'Live Router Console',
    subtitle: 'Heuristic pre-flight classification and live model dispatch',
  },
  decomposer: {
    title: 'Multi-Part Query Splitter',
    subtitle: 'Parallel sub-task decomposition across compute tiers',
  },
  studio: {
    title: 'Document & Agent Studio',
    subtitle: 'Zero-cost spreadsheet analytics, redacted RAG, and 3-stage agents',
  },
  benchmarks: {
    title: 'A/B Quality & Benchmark Arena',
    subtitle: 'Empirical GSM8K / MMLU parity validation and cost frontier',
  },
  policy: {
    title: 'Routing Policy & Thresholds',
    subtitle: 'Dynamic sensitivity cutoffs, local endpoints, and custom rules',
  },
  chat: {
    title: 'Architecture Copilot',
    subtitle: 'Interactive LPU assistant for routing rules and FinOps design',
  },
  features: {
    title: '20/20 Production Capabilities',
    subtitle: 'Security, SEO, accessibility, and Core Web Vitals verification',
  },
  login: {
    title: 'Account & API Key Hub',
    subtitle: 'Workspace session, monthly budget guardrails, and credentials',
  },
  '404': {
    title: 'Route Diagnostic (404)',
    subtitle: 'Unresolved endpoint lookup and module index',
  },
};

export const PulseflowDashboardLayout: React.FC<PulseflowDashboardLayoutProps> = ({
  activeTab,
  setActiveTab,
  currentUser,
  metrics,
  policy,
  models,
  onSignIn,
  onRefresh,
  onSelectTrace,
  onOpenPrivacy,
  onOpenTerms,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [topSearch, setTopSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [exportDone, setExportDone] = useState(false);

  const topSearchInputRef = useRef<HTMLInputElement>(null);
  const topSearchContainerRef = useRef<HTMLDivElement>(null);
  const alertsContainerRef = useRef<HTMLDivElement>(null);
  const mainStageRef = useRef<HTMLElement>(null);

  // Cmd+K / Ctrl+K focuses global workspace search, Escape closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchFocused(true);
        topSearchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchFocused(false);
        setAlertsOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Reset single-stage scroll cleanly when switching panels
  useEffect(() => {
    if (mainStageRef.current) {
      mainStageRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  // Outside click closes search results & alerts popover
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        topSearchContainerRef.current &&
        !topSearchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
      if (
        alertsContainerRef.current &&
        !alertsContainerRef.current.contains(e.target as Node)
      ) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const filteredNavItems = NAV_ITEMS;

  const globalSearchResults = useMemo(() => {
    const q = topSearch.trim().toLowerCase();
    if (!q) return { modules: [], models: [], traces: [] };

    return {
      modules: NAV_ITEMS.filter(
        (item) =>
          item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q)
      ).slice(0, 4),
      models: models
        .filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.provider.toLowerCase().includes(q) ||
            m.tier.toLowerCase().includes(q)
        )
        .slice(0, 3),
      traces: (metrics?.recentTraces || [])
        .filter(
          (t) =>
            t.prompt.toLowerCase().includes(q) ||
            t.selectedModelId.toLowerCase().includes(q) ||
            t.routingAnalysis.routingRationale.toLowerCase().includes(q)
        )
        .slice(0, 4),
    };
  }, [topSearch, models, metrics?.recentTraces]);

  const recentAlerts = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      detail: string;
      tone: 'accent' | 'neutral';
      trace?: ExecutionTrace;
    }> = [];

    if (policy.privacyStrictLocal) {
      list.push({
        id: 'pii-lock',
        title: 'Zero-Egress Strict Local Active',
        detail: `Payloads with complexity ≤ ${policy.localThreshold} or PII patterns route strictly on-host.`,
        tone: 'accent',
      });
    }

    (metrics?.recentTraces || []).slice(0, 4).forEach((t) => {
      if (t.isOverridden) {
        list.push({
          id: `ovr-${t.id}`,
          title: `Manual Override → ${t.selectedModelId}`,
          detail: t.prompt.slice(0, 72) + (t.prompt.length > 72 ? '...' : ''),
          tone: 'accent',
          trace: t,
        });
      } else if (t.matchedRuleName || t.routingAnalysis.matchedRuleName) {
        list.push({
          id: `rule-${t.id}`,
          title: `Rule Matched: ${t.matchedRuleName || t.routingAnalysis.matchedRuleName}`,
          detail: `${t.selectedModelId} · Saved ${t.costReductionPercent}%`,
          tone: 'neutral',
          trace: t,
        });
      }
    });

    if (list.length === 0) {
      list.push({
        id: 'healthy',
        title: 'Gateway Nominal',
        detail: `${models.length} model endpoints ready · Active preset: ${policy.preset.replace(/_/g, ' ')}`,
        tone: 'neutral',
      });
    }
    return list;
  }, [policy, metrics?.recentTraces, models.length]);

  const handleNavSelect = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileDrawerOpen(false);
    setSearchFocused(false);
    if (mainStageRef.current) {
      mainStageRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSync = () => {
    onRefresh();
    setSyncDone(true);
    window.setTimeout(() => setSyncDone(false), 1200);
  };

  const handleExportSnapshot = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspace: currentUser?.organization || 'NexusRoute Enterprise',
      activePolicy: policy,
      summaryMetrics: {
        totalRequests: metrics?.totalRequests ?? 0,
        totalCostSavedUsd: metrics?.totalCostSavedUsd ?? 0,
        baselineCostUsd: metrics?.baselineCostUsd ?? 0,
        actualCostUsd: metrics?.actualCostUsd ?? 0,
        overallCostReductionPercent: metrics?.overallCostReductionPercent ?? 0,
        averageLatencyMs: metrics?.averageLatencyMs ?? 0,
        averageComplexityScore: metrics?.averageComplexityScore ?? 0,
      },
      recentTraces: (metrics?.recentTraces || []).slice(0, 50),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nexusroute-audit-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setExportDone(true);
    window.setTimeout(() => setExportDone(false), 1600);
  };

  const activeHeaderMeta = PANEL_TITLES[activeTab] || PANEL_TITLES.analytics;
  const presetLabel = policy.preset.replace(/_/g, ' ');
  const totalSaved = metrics?.totalCostSavedUsd ?? 0;

  const renderSidebarBody = (isMobile = false) => {
    const compact = !isMobile && sidebarCollapsed;
    const coreItems = filteredNavItems.filter((i) => i.section === 'core');
    const govItems = filteredNavItems.filter((i) => i.section === 'governance');

    return (
      <div className="flex flex-col h-full">
        {/* Brand Row */}
        <div
          className={`h-14 px-4 flex items-center ${
            compact ? 'justify-center' : 'justify-between'
          } border-b border-[#121417]/8 dark:border-[#F3EFEA]/10 shrink-0`}
        >
          <button
            type="button"
            onClick={() => handleNavSelect('landing')}
            className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
            title="Return to Overview"
          >
            <svg
              className="w-6 h-6 text-[#121417] dark:text-[#F3EFEA] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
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
            {!compact && (
              <div className="min-w-0">
                <span className="font-display font-bold text-[15px] tracking-tight text-[#121417] dark:text-[#F3EFEA] block leading-none">
                  NexusRoute
                </span>
                <span className="text-[9px] font-mono text-[#585B60] dark:text-[#989690] uppercase tracking-[0.12em] block mt-0.5 truncate">
                  ML Router
                </span>
              </div>
            )}
          </button>

          {!isMobile && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="w-6 h-6 rounded-lg border border-[#121417]/10 dark:border-[#F3EFEA]/10 flex items-center justify-center text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] hover:bg-[#F4F5F7] dark:hover:bg-[#1C2028] transition-colors cursor-pointer shrink-0"
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {compact ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="p-1.5 rounded-lg text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Dashboard navigation" className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
          <div>
            <button
              type="button"
              onClick={() => handleNavSelect('landing')}
              title="Overview & Architecture"
              className={`w-full flex items-center ${
                compact ? 'justify-center px-2' : 'gap-2.5 px-3'
              } py-2 rounded-lg text-[13px] font-medium text-[#585B60] dark:text-[#989690] hover:bg-[#F4F5F7] dark:hover:bg-[#1A1E26] hover:text-[#121417] dark:hover:text-[#F3EFEA] transition-colors cursor-pointer`}
            >
              <Home className="w-4 h-4 shrink-0" />
              {!compact && <span className="truncate">Overview</span>}
            </button>
          </div>

          <div className="space-y-1">
            {!compact && (
              <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-[0.14em] text-[#585B60] dark:text-[#989690]">
                Workspace
              </div>
            )}
            {coreItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  title={item.label}
                  className={`w-full flex items-center ${
                    compact ? 'justify-center px-2' : 'gap-2.5 px-3'
                  } py-2 rounded-lg text-[13px] transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#E84D1C] text-white font-semibold'
                      : 'text-[#585B60] dark:text-[#989690] font-medium hover:bg-[#F4F5F7] dark:hover:bg-[#1A1E26] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!compact && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            {!compact && (
              <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-[0.14em] text-[#585B60] dark:text-[#989690]">
                Governance
              </div>
            )}
            {govItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  title={item.label}
                  className={`w-full flex items-center ${
                    compact ? 'justify-center px-2' : 'gap-2.5 px-3'
                  } py-2 rounded-lg text-[13px] transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#E84D1C] text-white font-semibold'
                      : 'text-[#585B60] dark:text-[#989690] font-medium hover:bg-[#F4F5F7] dark:hover:bg-[#1A1E26] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!compact && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Compact Active Policy Readout */}
        {!compact && (
          <div className="mx-3 mb-2.5 px-3 py-2.5 rounded-xl bg-[#121417] dark:bg-[#1A1E26] text-[#F3EFEA] border border-white/10 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-display font-semibold capitalize truncate">
                <Shield className="w-3.5 h-3.5 text-[#E84D1C] shrink-0" />
                <span>{presetLabel}</span>
              </span>
              <span className="font-mono text-[10px] text-[#D6D2CC] tabular-nums shrink-0">
                {policy.localThreshold}/{policy.cloudLiteThreshold}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleNavSelect('policy')}
              className="w-full py-1 px-2 bg-[#E84D1C] hover:bg-[#D03C0D] text-white rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
            >
              Policy Controls
            </button>
          </div>
        )}

        {/* User Profile & Theme Footer */}
        <div
          className={`px-3 py-2.5 border-t border-[#121417]/8 dark:border-[#F3EFEA]/10 flex items-center ${
            compact ? 'flex-col gap-2' : 'justify-between gap-2'
          }`}
        >
          {currentUser ? (
            <button
              type="button"
              onClick={() => handleNavSelect('login')}
              title="Open Account & API Keys"
              className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity cursor-pointer"
            >
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-[#121417]/10 dark:border-[#F3EFEA]/15 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#E84D1C] text-white flex items-center justify-center font-display font-bold text-xs shrink-0">
                  {currentUser.name.charAt(0).toUpperCase()}
                </div>
              )}
              {!compact && (
                <div className="min-w-0">
                  <span className="font-semibold text-xs text-[#121417] dark:text-[#F3EFEA] block truncate">
                    {currentUser.name}
                  </span>
                  <span className="text-[10px] text-[#585B60] dark:text-[#989690] block truncate">
                    {currentUser.role || currentUser.tier}
                  </span>
                </div>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavSelect('login')}
              title="Sign in to NexusRoute"
              className="flex items-center gap-2 text-xs font-semibold text-[#E84D1C] hover:underline cursor-pointer min-w-0"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              {!compact && <span className="truncate">Sign In</span>}
            </button>
          )}

          <ThemeToggle />
        </div>
      </div>
    );
  };

  const hasGlobalResults =
    globalSearchResults.modules.length > 0 ||
    globalSearchResults.models.length > 0 ||
    globalSearchResults.traces.length > 0;

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden w-full flex bg-[#F4F5F7] dark:bg-[#0B0E13] text-[#121417] dark:text-[#F3EFEA] font-sans transition-colors duration-200">
      {/* Desktop Left Side Rail */}
      <aside
        className={`${
          sidebarCollapsed ? 'w-[68px]' : 'w-60'
        } border-r border-[#121417]/8 dark:border-[#F3EFEA]/10 bg-white dark:bg-[#12151B] hidden lg:flex flex-col shrink-0 h-full transition-[width] duration-200 select-none z-30`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#121417]/45 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[85vw] h-full bg-white dark:bg-[#12151B] border-r border-[#121417]/10 dark:border-[#F3EFEA]/10 flex flex-col z-10 shadow-2xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* Main Content Column — Unified Single-Stage Scroll Architecture */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen lg:min-h-0 lg:h-full">
        {/* Top Utility Header */}
        <header className="h-14 px-5 sm:px-7 border-b border-[#121417]/8 dark:border-[#F3EFEA]/10 bg-white/95 dark:bg-[#12151B]/95 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[#121417]/10 dark:border-[#F3EFEA]/10 text-[#121417] dark:text-[#F3EFEA] hover:bg-[#F4F5F7] dark:hover:bg-[#1A1E26] cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-[15px] text-[#121417] dark:text-[#F3EFEA] tracking-tight truncate leading-tight">
                {activeHeaderMeta.title}
              </h2>
              <p className="hidden md:block text-[11px] text-[#585B60] dark:text-[#989690] truncate leading-tight">
                {activeHeaderMeta.subtitle}
              </p>
            </div>

            {/* Working Global Search with Live Popover */}
            <div ref={topSearchContainerRef} className="relative hidden md:block max-w-xs lg:max-w-sm flex-1 ml-4">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#585B60] dark:text-[#989690]" />
              <input
                ref={topSearchInputRef}
                type="text"
                value={topSearch}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setTopSearch(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search panels, models, traces... (⌘K)"
                aria-label="Global workspace search"
                className="w-full bg-[#F4F5F7] dark:bg-[#1A1E26] border border-[#121417]/10 dark:border-[#F3EFEA]/10 rounded-full pl-9 pr-8 py-1.5 text-xs text-[#121417] dark:text-[#F3EFEA] placeholder-[#585B60] dark:placeholder-[#989690] focus:outline-none focus:border-[#E84D1C]"
              />
              {topSearch && (
                <button
                  type="button"
                  onClick={() => setTopSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#585B60] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer"
                  aria-label="Clear global search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchFocused && topSearch.trim().length > 0 && (
                <div className="origin-pop-tl absolute left-0 right-0 top-full mt-2 rounded-2xl bg-white dark:bg-[#16191E] border border-[#121417]/12 dark:border-[#F3EFEA]/12 shadow-2xl p-3 space-y-3 z-50 max-h-96 overflow-y-auto">
                  {!hasGlobalResults ? (
                    <div className="text-xs text-[#585B60] dark:text-[#989690] py-3 text-center font-mono">
                      No matching modules, models, or traces.
                    </div>
                  ) : (
                    <>
                      {globalSearchResults.modules.length > 0 && (
                        <div className="space-y-1">
                          <div className="px-2 text-[10px] font-mono uppercase tracking-wider text-[#585B60] dark:text-[#989690]">
                            Modules
                          </div>
                          {globalSearchResults.modules.map((m) => {
                            const Icon = m.icon;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  handleNavSelect(m.id);
                                  setTopSearch('');
                                }}
                                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium text-[#121417] dark:text-[#F3EFEA] hover:bg-[#F4F5F7] dark:hover:bg-[#1F242E] cursor-pointer"
                              >
                                <span className="flex items-center gap-2">
                                  <Icon className="w-3.5 h-3.5 text-[#E84D1C]" />
                                  <span>{m.label}</span>
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {globalSearchResults.models.length > 0 && (
                        <div className="space-y-1 pt-2 border-t border-[#121417]/8 dark:border-[#F3EFEA]/10">
                          <div className="px-2 text-[10px] font-mono uppercase tracking-wider text-[#585B60] dark:text-[#989690]">
                            Models
                          </div>
                          {globalSearchResults.models.map((mod) => (
                            <button
                              key={mod.id}
                              type="button"
                              onClick={() => {
                                handleNavSelect('console');
                                setTopSearch('');
                              }}
                              className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-[#121417] dark:text-[#F3EFEA] hover:bg-[#F4F5F7] dark:hover:bg-[#1F242E] cursor-pointer"
                            >
                              <span className="font-mono font-medium truncate">{mod.name}</span>
                              <span className="text-[11px] font-mono text-[#E84D1C]">
                                {mod.isLocal ? '$0.00' : `$${mod.inputCostPer1M}/1M`}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {globalSearchResults.traces.length > 0 && (
                        <div className="space-y-1 pt-2 border-t border-[#121417]/8 dark:border-[#F3EFEA]/10">
                          <div className="px-2 text-[10px] font-mono uppercase tracking-wider text-[#585B60] dark:text-[#989690]">
                            Recent Request Traces
                          </div>
                          {globalSearchResults.traces.map((tr) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() => {
                                if (onSelectTrace) {
                                  onSelectTrace(tr, false);
                                } else {
                                  handleNavSelect('analytics');
                                }
                                setSearchFocused(false);
                                setTopSearch('');
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-xl text-xs hover:bg-[#F4F5F7] dark:hover:bg-[#1F242E] cursor-pointer space-y-0.5"
                            >
                              <div className="text-[#121417] dark:text-[#F3EFEA] font-medium truncate">
                                {tr.prompt}
                              </div>
                              <div className="text-[11px] font-mono text-[#585B60] dark:text-[#989690]">
                                {tr.selectedModelId} · -{tr.costReductionPercent}% saved
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Header Action Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Savings Readout Pill -> Jumps to Dashboard */}
            <button
              type="button"
              onClick={() => handleNavSelect('analytics')}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#F4F5F7] dark:bg-[#1A1E26] border border-[#121417]/10 dark:border-[#F3EFEA]/10 text-xs font-mono hover:border-[#E84D1C]/50 transition-colors cursor-pointer"
              title="View savings ledger"
            >
              <span className="text-[#585B60] dark:text-[#989690]">Saved</span>
              <span className="font-bold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                {formatUsd(totalSaved)}
              </span>
            </button>

            {/* Notifications Popover */}
            <div ref={alertsContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((v) => !v)}
                className="relative p-2.5 rounded-full bg-[#F4F5F7] dark:bg-[#1A1E26] border border-[#121417]/10 dark:border-[#F3EFEA]/10 text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] transition-colors cursor-pointer"
                aria-label="Routing alerts and notifications"
                aria-expanded={alertsOpen}
              >
                <Bell className="w-4 h-4" />
                {recentAlerts.some((a) => a.tone === 'accent') && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#E84D1C]"
                  />
                )}
              </button>

              {alertsOpen && (
                <div className="origin-pop-tl absolute right-0 top-full mt-2 w-80 max-w-[90vw] rounded-2xl bg-white dark:bg-[#16191E] border border-[#121417]/12 dark:border-[#F3EFEA]/12 shadow-2xl p-4 space-y-3 z-50">
                  <div className="flex items-center justify-between border-b border-[#121417]/8 dark:border-[#F3EFEA]/10 pb-2.5">
                    <span className="font-display font-bold text-sm text-[#121417] dark:text-[#F3EFEA]">
                      Routing Alerts & Governance
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        handleNavSelect('policy');
                      }}
                      className="text-[11px] font-mono text-[#E84D1C] hover:underline cursor-pointer"
                    >
                      Configure
                    </button>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {recentAlerts.map((alertItem) => (
                      <button
                        key={alertItem.id}
                        type="button"
                        onClick={() => {
                          setAlertsOpen(false);
                          if (alertItem.trace && onSelectTrace) {
                            onSelectTrace(alertItem.trace, false);
                          } else {
                            handleNavSelect('policy');
                          }
                        }}
                        className="w-full text-left p-2.5 rounded-xl bg-[#F4F5F7] dark:bg-[#1C2028] hover:bg-[#EAECEF] dark:hover:bg-[#232833] transition-colors cursor-pointer space-y-1"
                      >
                        <div className="text-xs font-semibold text-[#121417] dark:text-[#F3EFEA] flex items-center justify-between gap-2">
                          <span className="truncate">{alertItem.title}</span>
                          {alertItem.tone === 'accent' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#E84D1C] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-[#585B60] dark:text-[#989690] line-clamp-2">
                          {alertItem.detail}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Refresh Workspace Telemetry */}
            <button
              type="button"
              onClick={handleSync}
              className="p-2.5 rounded-full bg-[#F4F5F7] dark:bg-[#1A1E26] border border-[#121417]/10 dark:border-[#F3EFEA]/10 text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] transition-colors cursor-pointer"
              aria-label="Sync workspace metrics"
              title="Refresh workspace metrics"
            >
              {syncDone ? (
                <Check className="w-4 h-4 text-[#E84D1C]" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
            </button>

            {/* Export JSON Audit Snapshot */}
            <button
              type="button"
              onClick={handleExportSnapshot}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#121417] dark:bg-[#F3EFEA] text-white dark:text-[#121417] font-semibold text-xs hover:bg-[#E84D1C] dark:hover:bg-[#E84D1C] dark:hover:text-white transition-colors cursor-pointer shadow-sm"
            >
              {exportDone ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span className="hidden xs:inline">
                {exportDone ? 'Exported' : 'Export Audit'}
              </span>
            </button>
          </div>
        </header>

        {/* Active Panel Single-Stage Scroll Viewport */}
        <main
          ref={mainStageRef}
          className="flex-1 min-h-0 lg:overflow-y-auto scroll-smooth"
        >
          <div className="w-full max-w-[1380px] mx-auto px-5 sm:px-7 py-5 min-h-full flex flex-col">
            <div className="flex-1">{children}</div>
          </div>
        </main>

        {/* Slim Workspace Footer */}
        <footer className="border-t border-[#121417]/8 dark:border-[#F3EFEA]/10 bg-white/80 dark:bg-[#12151B]/80 py-2 px-5 sm:px-7 text-[11px] text-[#585B60] dark:text-[#989690] font-sans flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-[#121417] dark:text-[#F3EFEA]">
              NexusRoute
            </span>
            <span aria-hidden="true">·</span>
            <span>Dynamic Multi-Model Router</span>
          </div>

          <div className="flex items-center flex-wrap gap-4 font-medium">
            <button
              type="button"
              onClick={() => handleNavSelect('features')}
              className="text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors"
            >
              20/20 Capabilities
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
            >
              Privacy &amp; Zero-Egress
            </button>
            <button
              type="button"
              onClick={onOpenTerms}
              className="text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => handleNavSelect('404')}
              className="text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
            >
              404 View
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
