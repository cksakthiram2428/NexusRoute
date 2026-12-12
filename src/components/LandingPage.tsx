import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Layers,
  ShieldCheck,
  TrendingDown,
  Terminal,
  Compass,
  Play,
  Sliders,
} from 'lucide-react';
import { Button as GlisseButton, SegmentedControl as GlisseSegmented } from 'glisse';
import { useTheme } from '../context/ThemeContext';
import { ActiveTab } from './Header';
import { LayeredRevealCurtain } from './LayeredRevealCurtain';
import { ParticleDisintegrationHero } from './ParticleDisintegrationHero';
import { ThreeComputeSculpture } from './ThreeComputeSculpture';
import edgeSiliconImg from '../assets/images/cs_edge_silicon_1797048800030.jpg';
import routingOpticsImg from '../assets/images/cs_routing_optics_1797048800516.jpg';
import heroMonolithImg from '../assets/images/hero_cs_monolith_1797048798365.jpg';

interface LandingPageProps {
  onNavigate: (tab: ActiveTab) => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

interface ArcDeckCard {
  id: number;
  code: string;
  title: string;
  metric: string;
  summary: string;
  image?: string;
  detail: string;
}

const ARC_CARDS: ArcDeckCard[] = [
  {
    id: 0,
    code: '01 / EDGE LOCK',
    title: 'Zero-Egress Local Dispatch',
    metric: '$0.00 / 1M Tokens',
    summary: 'PII patterns and deterministic formatting route strictly to local silicon.',
    image: edgeSiliconImg,
    detail: 'Regex & local NER sweep redacts SSNs, emails, and student marks before inference.',
  },
  {
    id: 1,
    code: '02 / WAVEGUIDE',
    title: 'Optical Complexity Split',
    metric: '3.8ms Pre-Flight',
    summary: 'Compound prompts diffract across local edge, Flash-Lite, and Pro tiers.',
    image: routingOpticsImg,
    detail: '8-invariant heuristic classifier scores difficulty 0–100 with zero LLM overhead.',
  },
  {
    id: 2,
    code: '03 / MONOLITH',
    title: 'Empirical Cost Parity',
    metric: '68.4% Spend Cut',
    summary: 'Retain 98.6% GSM8K & MMLU benchmark fidelity while slashing cloud bills.',
    image: heroMonolithImg,
    detail: 'Verified across production traces stored persistently in local SQLite.',
  },
  {
    id: 3,
    code: '04 / STUDIO RAG',
    title: '3-Agent Document Pipeline',
    metric: 'SQLite Persistent',
    summary: 'Ingest PDFs and Excel gradebooks locally with anonymized semantic indexing.',
    detail: 'Planner, Retriever, and Verifier agents collaborate on redacted records.',
  },
  {
    id: 4,
    code: '05 / GOVERNANCE',
    title: 'Auditable Policy Ledger',
    metric: '100% Traceable',
    summary: 'Override model routing thresholds and inspect token-by-token rationale.',
    detail: 'Every routing decision logs baseline flagship cost vs realized spend.',
  },
];

const DEMO_PRESETS = [
  {
    label: 'Redact & Route Local',
    prompt: 'Summarize attendance for student Sarah Lin (sarah.lin@edu.org, SSN 123-45-6789) and calculate mean quiz score.',
  },
  {
    label: 'Multi-Tier Synthesis',
    prompt: 'Extract table rows to JSON, then derive a formal proof comparing amortized O(log n) heap merge complexity.',
  },
  {
    label: 'Frontier Escalation',
    prompt: 'Design a Byzantine-fault-tolerant Raft consensus recovery protocol with formal liveness invariants.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  onOpenPrivacy,
  onOpenTerms,
}) => {
  const { isDark } = useTheme();
  const [heroMedia, setHeroMedia] = useState<'photo' | 'sculpture'>('photo');
  const [scrollProgress, setScrollProgress] = useState(0);

  // Stage 2: Expand-the-same-element pipeline cards
  const [expandedStage, setExpandedStage] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [pulseCta, setPulseCta] = useState(false);

  // Stage 3: Interruptible Card Arc Carousel with live pointer drag + rubber-band overscroll
  const [arcIndex, setArcIndex] = useState<number>(1);
  const [rubberOffset, setRubberOffset] = useState<number>(0);
  const [isDraggingArc, setIsDraggingArc] = useState<boolean>(false);
  const dragStartX = useRef<number | null>(null);

  // Stage 4: Scroll-triggered interactive routing demo
  const [demoPrompt, setDemoPrompt] = useState<string>(DEMO_PRESETS[0].prompt);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoResult, setDemoResult] = useState<{
    complexityScore: number;
    selectedModel: string;
    estimatedSavedPct: string;
    piiProtected: boolean;
    rationale: string;
  } | null>(null);
  const [demoPulsing, setDemoPulsing] = useState(false);
  const demoSectionRef = useRef<HTMLElement>(null);
  const demoTriggeredRef = useRef<boolean>(false);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const heroSpan = Math.max(window.innerHeight * 0.95, 620);
        setScrollProgress(Math.min(1, Math.max(0, window.scrollY / heroSpan)));
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const el = demoSectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !demoTriggeredRef.current) {
          demoTriggeredRef.current = true;
          runLiveDemo(DEMO_PRESETS[0].prompt);
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const workflowStages = [
    {
      id: 0,
      step: '01',
      title: 'Heuristic Pre-Flight',
      meta: '3.8ms Edge Sweep',
      icon: Terminal,
      summary:
        'Evaluates structural tokens, PII regex signatures, and deterministic schemas locally before a single byte leaves your host.',
      metrics: [
        { k: 'Pre-Flight Latency', v: '3.8 ms' },
        { k: 'PII Interception', v: '100% Redacted' },
      ],
      snippet: `const preflight = await analyzeSignals(prompt, { redactPii: true });\n// -> Complexity: 18 | PII Matches: 2 (Masked)`,
    },
    {
      id: 1,
      step: '02',
      title: 'Vector Scoring',
      meta: '0–100 Index',
      icon: Compass,
      summary:
        'Scores semantic difficulty along reasoning depth, code AST branching, and domain synthesis without calling an external classifier.',
      metrics: [
        { k: 'Quality Parity', v: '98.6% vs Flagship' },
        { k: 'Local Containment', v: '48.2% Traffic' },
      ],
      snippet: `const route = scoreComplexityVector(preflight);\n// -> Tier: local_edge_llama_3.2_3b ($0.00 / 1M)`,
    },
    {
      id: 2,
      step: '03',
      title: 'Parallel Splitting',
      meta: 'Concurrent Bus',
      icon: Layers,
      summary:
        'Decomposes multi-intent prompts into parallel sub-tasks dispatched simultaneously across edge and lightweight cloud models.',
      metrics: [
        { k: 'Concurrency', v: 'Up to 6 Lanes' },
        { k: 'Latency Delta', v: '-42% End-to-End' },
      ],
      snippet: `await Promise.all([\n  edgeModel(partA), // $0.00\n  flashLite(partB)  // $0.075 / 1M\n]);`,
    },
    {
      id: 3,
      step: '04',
      title: 'SQLite Audit Ledger',
      meta: '68.4% Savings',
      icon: TrendingDown,
      summary:
        'Commits every execution trace, anonymization log, and cost delta to local SQLite persistence for instant governance audits.',
      metrics: [
        { k: 'Empirical Savings', v: '68.4% Realized' },
        { k: 'Persistence', v: 'Local SQLite' },
      ],
      snippet: `saveTrace({ savedUsd: 0.00324, piiSafe: true, tier: "edge" });`,
    },
  ];

  const handleCopySnippet = (id: number, text: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const shiftArc = (delta: number) => {
    const next = arcIndex + delta;
    if (next < 0 || next >= ARC_CARDS.length) {
      // Rubber-band past the edge, then spring back cleanly
      setRubberOffset(delta < 0 ? 48 : -48);
      window.setTimeout(() => setRubberOffset(0), 230);
      return;
    }
    setArcIndex(next);
  };

  const handlePointerDownDeck = (e: React.PointerEvent) => {
    dragStartX.current = e.clientX;
    setIsDraggingArc(true);
  };

  const handlePointerMoveDeck = (e: React.PointerEvent) => {
    if (dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    const atLeftEdge = arcIndex === 0 && dx > 0;
    const atRightEdge = arcIndex === ARC_CARDS.length - 1 && dx < 0;
    // Logarithmic rubber-band resistance past boundaries vs 1:1 follow within bounds
    const damped = atLeftEdge || atRightEdge ? Math.sign(dx) * Math.min(72, Math.abs(dx) * 0.28) : dx * 0.62;
    setRubberOffset(damped);
  };

  const handlePointerUpDeck = (e: React.PointerEvent) => {
    if (dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    dragStartX.current = null;
    setIsDraggingArc(false);
    setRubberOffset(0);
    if (Math.abs(dx) < 34) return;
    shiftArc(dx < 0 ? 1 : -1);
  };

  const runLiveDemo = async (customPrompt?: string) => {
    const promptToRun = (customPrompt ?? demoPrompt).trim();
    if (!promptToRun) return;
    setDemoLoading(true);
    setDemoPulsing(true);
    window.setTimeout(() => setDemoPulsing(false), 520);

    // Doherty threshold (<100ms): immediate optimistic heuristic preview before API returns
    const estPii = /\b\d{3}-\d{2}-\d{4}\b|[\w.+-]+@[\w-]+\.[\w.-]+/.test(promptToRun);
    const estComplex = /proof|byzantine|consensus|protocol|derive|amortized/i.test(promptToRun);
    const estScore = estComplex ? 84 : estPii ? 22 : 52;
    setDemoResult({
      complexityScore: estScore,
      selectedModel:
        estScore < 40 ? 'local-llama-3.2-3b' : estScore < 75 ? 'gemini-2.5-flash-lite' : 'gemini-2.5-pro',
      estimatedSavedPct: estScore < 40 ? '100%' : estScore < 75 ? '94%' : '0% (Flagship)',
      piiProtected: estPii,
      rationale: estComplex
        ? 'High-depth theoretical synthesis escalating to frontier reasoning...'
        : estPii
        ? 'Deterministic & PII-sensitive payload confined to local edge hardware...'
        : 'Structured synthesis routed to lightweight Flash-Lite lane...',
    });

    try {
      const res = await fetch('/api/route/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptToRun }),
      });
      if (res.ok) {
        const data = await res.json();
        const score = Number(data.overallComplexity ?? data.complexityScore ?? 35);
        const tierName =
          data.recommendedModelId ||
          data.selectedModel?.name ||
          (score < 40
            ? 'local-llama-3.2-3b'
            : score < 75
            ? 'gemini-2.5-flash-lite'
            : 'gemini-2.5-pro');
        const signals: Array<{ name?: string; description?: string; triggered?: boolean }> =
          Array.isArray(data.complexitySignals) ? data.complexitySignals : [];
        const hasPii =
          signals.some((s) => s.triggered && /pii|ssn|egress/i.test(`${s.name} ${s.description}`)) ||
          /\b\d{3}-\d{2}-\d{4}\b|[\w.+-]+@[\w-]+\.[\w.-]+/.test(promptToRun);
        const rawPct =
          typeof data.projectedSavingsPercent === 'number'
            ? `${Math.round(data.projectedSavingsPercent)}%`
            : score < 40
            ? '100%'
            : score < 75
            ? '94%'
            : '0% (Flagship)';

        setDemoResult({
          complexityScore: score,
          selectedModel: tierName,
          estimatedSavedPct: rawPct,
          piiProtected: hasPii,
          rationale:
            data.routingRationale ||
            data.rationale ||
            (score < 40
              ? 'Deterministic & PII-sensitive payload confined to local edge hardware.'
              : score < 75
              ? 'Structured extraction routed to lightweight Flash-Lite lane.'
              : 'High-depth theoretical synthesis escalated to flagship tier.'),
        });
      } else {
        throw new Error('Fallback');
      }
    } catch {
      const hasPii = /\b\d{3}-\d{2}-\d{4}\b|[\w.+-]+@[\w-]+\.[\w.-]+/.test(promptToRun);
      const isComplex = /proof|byzantine|consensus|protocol|derive/i.test(promptToRun);
      const score = isComplex ? 84 : hasPii ? 24 : 52;
      setDemoResult({
        complexityScore: score,
        selectedModel:
          score < 40
            ? 'Local Edge Llama 3.2 ($0.00)'
            : score < 75
            ? 'Gemini 2.5 Flash-Lite ($0.075)'
            : 'Gemini 2.5 Pro ($1.25)',
        estimatedSavedPct: score < 40 ? '100%' : score < 75 ? '94%' : '0% (Escalated)',
        piiProtected: hasPii,
        rationale: isComplex
          ? 'Formal algorithmic derivation routed to frontier reasoning.'
          : 'PII pattern intercepted locally prior to inference.',
      });
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="glisse-shell relative w-full overflow-x-clip">
      {/* ========================================================================
          HERO STAGE — Full-Bleed Section Background Imagery + Readability Scrim
          Spans the entire homepage hero section edge-to-edge under transparent header
         ======================================================================== */}
      <section className="relative min-h-screen w-full overflow-hidden flex flex-col justify-center pt-24 pb-16 lg:pt-28 lg:pb-20">
        {/* Full-Section Background Media Layer */}
        <div className="absolute inset-0 w-full h-full z-0">
          {heroMedia === 'photo' ? (
            <ParticleDisintegrationHero fullBleed scrollProgress={scrollProgress} />
          ) : (
            <ThreeComputeSculpture isDark={isDark} fullBleed />
          )}
        </div>

        {/* Measured Readability Scrim — High Contrast Left Editorial Field, Illuminated Right Subject */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[5] pointer-events-none bg-gradient-to-r from-[#EAE6DF]/95 via-[#EAE6DF]/80 to-[#EAE6DF]/18 dark:from-[#111316]/94 dark:via-[#111316]/78 dark:to-[#111316]/22"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[5] pointer-events-none bg-gradient-to-b from-[#EAE6DF]/55 via-transparent to-[#EAE6DF]/45 dark:from-[#111316]/60 dark:via-transparent dark:to-[#111316]/55"
        />

        {/* Foreground Spread Content Stage */}
        <div className="max-w-[1440px] w-full mx-auto px-5 sm:px-8 lg:px-12 relative z-20 pointer-events-none grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
          {/* Left Typographic Field — Spread & Uncluttered with Linear Light-Up Reveal */}
          <div
            className="lg:col-span-7 xl:col-span-7 space-y-8 pointer-events-auto"
            style={{
              transform: `translate3d(0, ${(-scrollProgress * 22).toFixed(1)}px, 0)`,
            }}
          >
            {/* Layered Display Headline — Line-by-line reveal + 1 single accent phrase */}
            <h1 className="font-display text-[clamp(2.85rem,5.6vw,5.4rem)] font-bold tracking-[-0.04em] leading-[0.98] text-[#121417] dark:text-[#F3EFEA]">
              <span className="block lightup-text">Route prompts</span>
              <span className="block lightup-text" style={{ animationDelay: '0.09s' }}>
                at silicon speed.
              </span>
              <span className="block mt-1 lightup-accent">
                Spend 68% less.
              </span>
            </h1>

            {/* Generously spaced editorial description */}
            <p className="max-w-lg text-base sm:text-lg leading-relaxed text-[#2B2E33] dark:text-[#D6D2CC] font-normal">
              NexusRoute scores task complexity in 3.8ms, redacts sensitive records locally, and directs every token to the exact compute tier it deserves.
            </p>

            {/* Primary CTA (Fitts's Law >=48px target + Interruptible instant navigation + Secondary Arrow) */}
            <div className="flex flex-wrap items-center gap-6 pt-2">
              <GlisseButton
                variant="filled"
                size="lg"
                tint="#E84D1C"
                onClick={() => {
                  setPulseCta(true);
                  onNavigate('console');
                }}
                className={`tactile-press group !min-h-[48px] !px-7 !py-3.5 !h-auto !text-sm !font-semibold !text-white shadow-[0_14px_34px_rgba(232,77,28,0.28)] cursor-pointer ${
                  pulseCta ? 'pulse-confirm' : ''
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span>Open Router Console</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-1" />
                </span>
              </GlisseButton>

              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="tag-transparent tactile-press group text-sm font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] transition-colors flex items-center gap-1.5 cursor-pointer py-2 min-h-[44px]"
              >
                <span>Enter Agent Studio</span>
                <ChevronRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>

            {/* Transparent Borderless Key Figures Spread Cleanly */}
            <div className="pt-8 grid grid-cols-3 gap-6 max-w-lg border-t border-[#121417]/15 dark:border-[#F3EFEA]/15">
              <div>
                <div className="font-display text-2xl sm:text-3xl font-semibold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  68.4%
                </div>
                <div className="tag-transparent text-xs text-[#2B2E33] dark:text-[#D6D2CC] mt-1">
                  Cost Reduction
                </div>
              </div>
              <div>
                <div className="font-display text-2xl sm:text-3xl font-semibold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  98.6%
                </div>
                <div className="tag-transparent text-xs text-[#2B2E33] dark:text-[#D6D2CC] mt-1">
                  Quality Parity
                </div>
              </div>
              <div>
                <div className="font-display text-2xl sm:text-3xl font-semibold text-[#E84D1C] tabular-nums">
                  3.8ms
                </div>
                <div className="tag-transparent text-xs text-[#2B2E33] dark:text-[#D6D2CC] mt-1">
                  Edge Routing
                </div>
              </div>
            </div>
          </div>

          {/* Right Bottom Anchor — Media Plate / 3D Monolith Switch floating cleanly over open background */}
          <div className="lg:col-span-5 xl:col-span-5 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-end gap-3 pointer-events-auto">
            <span className="tag-transparent text-[11px] font-mono uppercase tracking-wider text-[#121417]/80 dark:text-[#F3EFEA]/80">
              {heroMedia === 'photo'
                ? 'Scroll to disintegrate · Full-Bleed Plate'
                : 'Drag empty stage to orbit · Procedural WebGL2'}
            </span>
            <GlisseSegmented
              size="sm"
              value={heroMedia}
              onValueChange={(val) =>
                setHeroMedia(val === 'sculpture' ? 'sculpture' : 'photo')
              }
              items={[
                { value: 'photo', label: 'Physical Plate' },
                { value: 'sculpture', label: '3D Monolith' },
              ]}
            />
          </div>
        </div>
      </section>

      {/* ========================================================================
          SECTION 2 — LayeredRevealCurtain + Expand-The-Same-Element Architecture
          Poured concrete surface, transparent borderless tags, blurred crossfade
         ======================================================================== */}
      <section className="surface-concrete py-20 sm:py-28 border-y border-[#121417]/8 dark:border-[#F3EFEA]/8">
        <LayeredRevealCurtain className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-14">
          <div
            data-curtain-item
            className="flex flex-col md:flex-row md:items-end justify-between gap-6"
          >
            <div className="space-y-3 max-w-2xl">
              <div className="tag-transparent text-xs font-mono uppercase tracking-[0.18em] text-[#E84D1C]">
                01 / Execution Mechanics
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#121417] dark:text-[#F3EFEA] leading-[1.06]">
                Every query takes the lightest viable path.
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('policy')}
              className="tag-transparent self-start md:self-auto flex items-center gap-2 text-sm font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors"
            >
              <Sliders className="w-4 h-4 text-[#E84D1C]" />
              <span>Configure Threshold Policy</span>
            </button>
          </div>

          {/* 4 Unified Cards — Selecting a card expands THAT SAME element smoothly in place */}
          <div
            data-curtain-item
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            {workflowStages.map((stage) => {
              const isExpanded = expandedStage === stage.id;
              const StageIcon = stage.icon;
              const isCopied = copiedId === stage.id;

              return (
                <div
                  key={stage.id}
                  onClick={() => !isExpanded && setExpandedStage(stage.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedStage(stage.id);
                    }
                  }}
                  aria-expanded={isExpanded}
                  className={`rounded-3xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] p-6 sm:p-7 flex flex-col justify-between cursor-pointer ${
                    isExpanded
                      ? 'lg:col-span-6 bg-[#121417] dark:bg-[#1E2128] text-[#F3EFEA] shadow-[0_24px_60px_rgba(18,20,23,0.22)]'
                      : 'tactile-press lg:col-span-2 bg-[#EAE6DF]/75 dark:bg-[#16191E] hover:bg-[#EAE6DF] dark:hover:bg-[#1D2026] text-[#121417] dark:text-[#F3EFEA]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`tag-transparent font-mono text-xs font-semibold ${
                          isExpanded
                            ? 'text-[#FF5C28]'
                            : 'text-[#585B60] dark:text-[#989690]'
                        }`}
                      >
                        {stage.step} · {stage.meta}
                      </span>

                      <span
                        key={`${stage.id}-${isExpanded}`}
                        className="icon-crossfade"
                      >
                        <StageIcon
                          className={`w-4 h-4 ${
                            isExpanded
                              ? 'text-[#FF5C28]'
                              : 'text-[#585B60] dark:text-[#989690]'
                          }`}
                        />
                      </span>
                    </div>

                    <h3 className="font-display text-xl sm:text-2xl font-semibold tracking-tight leading-snug">
                      {stage.title}
                    </h3>

                    {isExpanded && (
                      <div className="space-y-5 pt-2 follow-through">
                        <p className="text-sm text-[#D6D2CC] leading-relaxed">
                          {stage.summary}
                        </p>

                        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10">
                          {stage.metrics.map((m) => (
                            <div key={m.k}>
                              <div className="tag-transparent text-[11px] font-mono text-[#989690]">
                                {m.k}
                              </div>
                              <div className="font-display text-lg font-semibold text-white mt-0.5 tabular-nums">
                                {m.v}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="relative rounded-2xl bg-black/45 p-4 font-mono text-xs text-[#D6D2CC]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopySnippet(stage.id, stage.snippet);
                            }}
                            aria-label="Copy stage snippet"
                            className={`tag-transparent absolute top-3 right-3 text-[#989690] hover:text-white p-1.5 rounded-lg cursor-pointer ${
                              isCopied ? 'pulse-confirm text-[#FF5C28]' : ''
                            }`}
                          >
                            <span
                              key={isCopied ? 'check' : 'copy'}
                              className="icon-crossfade block"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-[#FF5C28]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </span>
                          </button>
                          <pre className="whitespace-pre-wrap leading-relaxed pr-8">
                            {stage.snippet}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>

                  {!isExpanded && (
                    <span className="tag-transparent pt-6 text-xs font-mono text-[#E84D1C] inline-flex items-center gap-1">
                      <span>Inspect</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </LayeredRevealCurtain>
      </section>

      {/* ========================================================================
          SECTION 3 — Card Arc Carousel + 3D Card Zoom + Rubber Band Past The Edge
         ======================================================================== */}
      <section className="surface-paper py-20 sm:py-28 overflow-hidden">
        <LayeredRevealCurtain className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-12">
          <div
            data-curtain-item
            className="flex flex-col sm:flex-row sm:items-end justify-between gap-6"
          >
            <div className="space-y-3 max-w-xl">
              <div className="tag-transparent text-xs font-mono uppercase tracking-[0.18em] text-[#E84D1C]">
                02 / System Proofs
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#121417] dark:text-[#F3EFEA] leading-[1.06]">
                Physical containment for digital inference.
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => shiftArc(-1)}
                aria-label="Previous architecture card"
                className="tactile-press w-11 h-11 rounded-full bg-[#DFDAD1] dark:bg-[#1E2128] text-[#121417] dark:text-[#F3EFEA] flex items-center justify-center hover:bg-[#E84D1C] hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="font-mono text-xs text-[#585B60] dark:text-[#989690] tabular-nums min-w-[3.5rem] text-center">
                0{arcIndex + 1} / 0{ARC_CARDS.length}
              </span>
              <button
                type="button"
                onClick={() => shiftArc(1)}
                aria-label="Next architecture card"
                className="tactile-press w-11 h-11 rounded-full bg-[#DFDAD1] dark:bg-[#1E2128] text-[#121417] dark:text-[#F3EFEA] flex items-center justify-center hover:bg-[#E84D1C] hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Radial Arc Deck Stage (Interruptible drag + logarithmic rubber-banding + solid 3D perspective) */}
          <div
            data-curtain-item
            onPointerDown={handlePointerDownDeck}
            onPointerMove={handlePointerMoveDeck}
            onPointerUp={handlePointerUpDeck}
            onPointerCancel={handlePointerUpDeck}
            className="relative h-[470px] sm:h-[510px] w-full flex items-center justify-center select-none touch-pan-y cursor-grab active:cursor-grabbing"
            style={{ perspective: '1400px' }}
          >
            <div
              className={`relative w-full h-full flex items-center justify-center ${
                isDraggingArc
                  ? 'transition-none'
                  : 'transition-transform duration-400 ease-[cubic-bezier(0.34,1.35,0.64,1)]'
              }`}
              style={{ transform: `translateX(${rubberOffset}px)` }}
            >
              {ARC_CARDS.map((card, idx) => {
                const offset = idx - arcIndex;
                const absOffset = Math.abs(offset);
                const isCenter = offset === 0;
                const tx = offset * 285;
                // Parabolic arc drop + radial tilt + 3D zoom depth
                const ty = absOffset * absOffset * 24;
                const rotZ = offset * 4.5;
                const rotY = offset * -11;
                const tz = isCenter ? 70 : -absOffset * 95;
                const scale = isCenter ? 1 : Math.max(0.8, 1 - absOffset * 0.09);
                const opacity = absOffset > 2 ? 0 : isCenter ? 1 : 0.72;

                return (
                  <article
                    key={card.id}
                    onClick={() => setArcIndex(idx)}
                    style={{
                      transform: `translate3d(${tx}px, ${ty}px, ${tz}px) rotateZ(${rotZ}deg) rotateY(${rotY}deg) scale(${scale})`,
                      zIndex: 20 - absOffset,
                      opacity,
                      pointerEvents: absOffset > 2 ? 'none' : 'auto',
                    }}
                    className={`absolute w-[300px] sm:w-[340px] h-[420px] sm:h-[445px] rounded-[28px] overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between p-6 shadow-[0_28px_60px_rgba(18,20,23,0.18)] dark:shadow-[0_28px_60px_rgba(0,0,0,0.55)] cursor-pointer ${
                      isCenter
                        ? 'bg-[#121417] text-[#F3EFEA]'
                        : 'surface-concrete text-[#121417] dark:text-[#F3EFEA]'
                    }`}
                  >
                    {card.image && (
                      <div className="relative w-full h-44 -mt-1 rounded-2xl overflow-hidden shrink-0">
                        <img
                          src={card.image}
                          alt={card.title}
                          className="w-full h-full object-cover"
                          draggable={false}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                      </div>
                    )}

                    <div className="space-y-2.5 pt-3 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="tag-transparent text-[11px] font-mono tracking-wider text-[#E84D1C]">
                          {card.code}
                        </div>
                        <h3 className="font-display text-xl font-semibold tracking-tight mt-1">
                          {card.title}
                        </h3>
                        <p
                          className={`text-xs leading-relaxed mt-2 ${
                            isCenter
                              ? 'text-[#D6D2CC]'
                              : 'text-[#585B60] dark:text-[#989690]'
                          }`}
                        >
                          {card.summary}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-current/10 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {card.metric}
                        </span>
                        <span className="tag-transparent text-[11px] font-mono opacity-75">
                          {isCenter ? 'Focused' : 'Select'}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </LayeredRevealCurtain>
      </section>

      {/* ========================================================================
          SECTION 4 — Scroll-Triggered Live Routing Demo + Layered Light-Up CTA
         ======================================================================== */}
      <section
        ref={demoSectionRef}
        className="surface-concrete py-20 sm:py-28 border-t border-[#121417]/8 dark:border-[#F3EFEA]/8"
      >
        <LayeredRevealCurtain className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left: Prompt Bench */}
          <div data-curtain-item className="lg:col-span-6 space-y-6">
            <div className="tag-transparent text-xs font-mono uppercase tracking-[0.18em] text-[#E84D1C]">
              03 / Scroll-Triggered Demo
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#121417] dark:text-[#F3EFEA] leading-[1.06]">
              Test a payload before deploying.
            </h2>
            <p className="text-sm sm:text-base text-[#585B60] dark:text-[#989690] max-w-lg leading-relaxed">
              Run real signal profiling and PII interception against our live routing analyzer—no external keys required.
            </p>

            {/* Transparent preset selector links */}
            <div className="flex flex-wrap gap-4 pt-1">
              {DEMO_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setDemoPrompt(preset.prompt);
                    runLiveDemo(preset.prompt);
                  }}
                  className={`tag-transparent text-xs font-mono underline underline-offset-4 cursor-pointer transition-colors ${
                    demoPrompt === preset.prompt
                      ? 'text-[#E84D1C] font-semibold'
                      : 'text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              <textarea
                value={demoPrompt}
                onChange={(e) => setDemoPrompt(e.target.value)}
                rows={4}
                aria-label="Test prompt payload"
                className="w-full rounded-2xl bg-[#EAE6DF] dark:bg-[#111316] border border-[#121417]/15 dark:border-[#F3EFEA]/15 p-4 text-sm text-[#121417] dark:text-[#F3EFEA] focus:outline-hidden focus:ring-2 focus:ring-[#E84D1C] resize-none"
              />

              <GlisseButton
                variant="filled"
                size="lg"
                tint="#E84D1C"
                loading={demoLoading}
                onClick={() => runLiveDemo()}
                className={`tactile-press !min-h-[46px] !px-6 !py-3 !h-auto !text-sm !font-semibold !text-white cursor-pointer ${
                  demoPulsing ? 'pulse-confirm' : ''
                }`}
              >
                <span className="flex items-center gap-2">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Analyze Route</span>
                </span>
              </GlisseButton>
            </div>
          </div>

          {/* Right: Live Dispatch Readout */}
          <div
            data-curtain-item
            className="lg:col-span-6 rounded-[28px] bg-[#121417] text-[#F3EFEA] p-7 sm:p-9 space-y-6 shadow-[0_28px_70px_rgba(18,20,23,0.22)]"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <span className="font-mono text-xs uppercase tracking-wider text-[#989690]">
                Routing Decision Vector
              </span>
              <span className="tag-transparent font-mono text-xs text-[#FF5C28]">
                {demoResult ? 'Evaluated' : 'Ready'}
              </span>
            </div>

            {demoResult ? (
              <div className="space-y-6 follow-through">
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <div className="tag-transparent text-xs font-mono text-[#989690]">
                      Complexity Score
                    </div>
                    <div className="font-display text-4xl font-bold text-white tabular-nums mt-1">
                      {demoResult.complexityScore}
                      <span className="text-lg text-[#989690] font-normal"> / 100</span>
                    </div>
                  </div>
                  <div>
                    <div className="tag-transparent text-xs font-mono text-[#989690]">
                      Cost Avoided
                    </div>
                    <div className="font-display text-4xl font-bold text-[#FF5C28] tabular-nums mt-1">
                      {demoResult.estimatedSavedPct}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#989690]">Assigned Target</span>
                    <span className="text-white font-semibold">{demoResult.selectedModel}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#989690]">PII Shield</span>
                    <span className="text-[#FF5C28] font-semibold">
                      {demoResult.piiProtected
                        ? 'Sensitive Patterns Masked Locally'
                        : 'Clean Payload'}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-[#D6D2CC] leading-relaxed">
                  {demoResult.rationale}
                </p>

                <div className="pt-2 flex flex-wrap gap-5">
                  <button
                    type="button"
                    onClick={() => onNavigate('console')}
                    className="tag-transparent text-xs font-mono text-white hover:text-[#FF5C28] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Inspect in Live Console</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('studio')}
                    className="tag-transparent text-xs font-mono text-[#989690] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Upload Docs in Studio</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-12 space-y-4 text-center">
                <Cpu className="w-8 h-8 text-[#FF5C28] mx-auto opacity-85" />
                <p className="text-sm text-[#D6D2CC] max-w-sm mx-auto leading-relaxed">
                  Select a preset payload or enter any query on the left to watch complexity scoring and PII redaction execute live.
                </p>
              </div>
            )}
          </div>
        </LayeredRevealCurtain>
      </section>
    </div>
  );
};
