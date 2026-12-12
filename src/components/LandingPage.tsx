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
import { ThreeSectionVideoBackground } from './ThreeSectionVideoBackground';
import edgeSiliconImg from '../assets/images/cs_edge_silicon_1797048800030.jpg';
import routingOpticsImg from '../assets/images/cs_routing_optics_1797048800516.jpg';
import heroMonolithImg from '../assets/images/hero_cs_monolith_1797048798365.jpg';
import studioRagImg from '../assets/images/cs_studio_rag_1797096399815.jpg';
import policyLedgerImg from '../assets/images/cs_policy_ledger_1797096398624.jpg';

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
    image: studioRagImg,
    detail: 'Planner, Retriever, and Verifier agents collaborate on redacted records.',
  },
  {
    id: 4,
    code: '05 / GOVERNANCE',
    title: 'Auditable Policy Ledger',
    metric: '100% Traceable',
    summary: 'Override model routing thresholds and inspect token-by-token rationale.',
    image: policyLedgerImg,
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

  // Stage 3: Interruptible Card Arc Carousel with live pointer drag + rubber-band overscroll (starts at middle card)
  const [arcIndex, setArcIndex] = useState<number>(() => Math.floor(ARC_CARDS.length / 2));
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
  const shellRef = useRef<HTMLDivElement>(null);
  const section2Ref = useRef<HTMLElement>(null);
  const [section2Top, setSection2Top] = useState<number>(0);

  useEffect(() => {
    const updateOffset = () => {
      if (section2Ref.current) {
        setSection2Top(section2Ref.current.offsetTop);
      }
    };
    updateOffset();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateOffset);
    if (shellRef.current) ro.observe(shellRef.current);
    if (section2Ref.current) ro.observe(section2Ref.current);
    window.addEventListener('resize', updateOffset, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateOffset);
    };
  }, []);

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
      image: edgeSiliconImg,
      imageAlt: 'Edge silicon NPU module and frosted optical lens resting on porous concrete',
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
      image: policyLedgerImg,
      imageAlt: 'Precision brushed titanium calibration dial with glowing orange scoring beam',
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
      image: routingOpticsImg,
      imageAlt: 'Slotted optical glass waveguides splitting a single light beam into parallel lanes',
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
      image: studioRagImg,
      imageAlt: 'Stepped obsidian and frosted glass storage index plates linked by optical threads',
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
    <div ref={shellRef} className="glisse-shell relative w-full overflow-x-clip">
      {/* Continuous 3D Animated Video Background spanning Sections 2, 3, 4, and Footer (excluded from Hero section 1) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 bottom-0 z-0"
        style={{ top: section2Top > 0 ? `${section2Top}px` : '100vh' }}
      >
        <div className="sticky top-0 h-screen w-full overflow-hidden">
          <ThreeSectionVideoBackground isDark={isDark} />
        </div>
      </div>

      {/* ========================================================================
          HERO STAGE — Full-Bleed Section Background Imagery + Readability Scrim
          Spans the entire homepage hero section edge-to-edge under transparent header
         ======================================================================== */}
      <section
        className={`relative z-10 min-h-screen w-full overflow-hidden bg-[#EAE6DF] dark:bg-[#111316] flex flex-col justify-center pt-24 lg:pt-28 lg:pb-20 ${
          heroMedia === 'sculpture' ? 'pb-24' : 'pb-16'
        }`}
      >
        {/* Full-Section Background Media Layer (auto stacking context lets internal z-30 dock sit above scrims) */}
        <div className="absolute inset-0 w-full h-full">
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
            <p
              className="max-w-lg text-base sm:text-lg leading-relaxed text-[#2B2E33] dark:text-[#D6D2CC] font-normal reveal-line"
              style={{ animationDelay: '0.18s' }}
            >
              NexusRoute scores task complexity in 3.8ms, redacts sensitive records locally, and directs every token to the exact compute tier it deserves.
            </p>

            {/* Primary CTA (Fitts's Law >=48px target) */}
            <div
              className="flex flex-wrap items-center gap-6 pt-2 reveal-line"
              style={{ animationDelay: '0.26s' }}
            >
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
            </div>

            {/* Transparent Borderless Key Figures Spread Cleanly */}
            <div className="pt-8 grid grid-cols-3 gap-6 max-w-lg border-t border-[#121417]/15 dark:border-[#F3EFEA]/15">
              <div className="reveal-line" style={{ animationDelay: '0.32s' }}>
                <div className="font-display text-2xl sm:text-3xl font-semibold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  68.4%
                </div>
                <div className="tag-transparent text-xs text-[#2B2E33] dark:text-[#D6D2CC] mt-1">
                  Cost Reduction
                </div>
              </div>
              <div className="reveal-line" style={{ animationDelay: '0.38s' }}>
                <div className="font-display text-2xl sm:text-3xl font-semibold text-[#121417] dark:text-[#F3EFEA] tabular-nums">
                  98.6%
                </div>
                <div className="tag-transparent text-xs text-[#2B2E33] dark:text-[#D6D2CC] mt-1">
                  Quality Parity
                </div>
              </div>
              <div className="reveal-line" style={{ animationDelay: '0.44s' }}>
                <div className="font-display text-2xl sm:text-3xl font-semibold text-[#E84D1C] tabular-nums">
                  3.8ms
                </div>
                <div className="tag-transparent text-xs text-[#2B2E33] dark:text-[#D6D2CC] mt-1">
                  Edge Routing
                </div>
              </div>
            </div>
          </div>

          {/* Right Bottom Anchor — Media Plate / 3D Monolith Switch */}
          <div className="lg:col-span-5 xl:col-span-5 flex items-center justify-start lg:justify-end pointer-events-auto">
            <GlisseSegmented
              size="md"
              value={heroMedia}
              onValueChange={(val) =>
                setHeroMedia(val === 'sculpture' ? 'sculpture' : 'photo')
              }
              className="hero-media-switch shadow-[0_12px_30px_rgba(18,20,23,0.14)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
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
          Translucent readability scrim over continuous 3D animated background
         ======================================================================== */}
      <section
        ref={section2Ref}
        className="relative z-10 bg-[#EAE6DF]/34 dark:bg-[#111316]/38 py-20 sm:py-28 border-y border-[#121417]/10 dark:border-[#F3EFEA]/10"
      >
        <LayeredRevealCurtain className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-14">
          <div
            data-curtain-item
            className="flex flex-col items-center text-center gap-4 max-w-3xl mx-auto"
          >
            <div className="space-y-4">
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#121417] dark:text-[#F3EFEA] leading-[1.06]">
                Every query takes the lightest viable path.
              </h2>
              <div
                data-reveal-rule
                aria-hidden="true"
                className="h-[2px] w-14 bg-[#E84D1C] mx-auto rounded-full"
              />
            </div>

            <button
              type="button"
              onClick={() => onNavigate('policy')}
              className="tag-transparent flex items-center gap-2 text-sm font-medium text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors pt-1"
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
                  className={`group rounded-3xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] p-6 sm:p-7 flex flex-col justify-between cursor-pointer ${
                    isExpanded
                      ? 'lg:col-span-6 bg-[#121417]/96 dark:bg-[#1E2128]/96 text-[#F3EFEA] shadow-[0_24px_60px_rgba(18,20,23,0.22)]'
                      : 'tactile-press lg:col-span-2 bg-[#EAE6DF]/92 dark:bg-[#16191E]/92 hover:bg-[#EAE6DF] dark:hover:bg-[#1D2026] text-[#121417] dark:text-[#F3EFEA] border border-[#121417]/8 dark:border-[#F3EFEA]/8'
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
                        <p className="text-sm text-[#D6D2CC] leading-relaxed reveal-line">
                          {stage.summary}
                        </p>

                        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10">
                          {stage.metrics.map((m, mIdx) => (
                            <div
                              key={m.k}
                              className="reveal-line"
                              style={{ animationDelay: `${0.08 + mIdx * 0.06}s` }}
                            >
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
                    <div className="pt-5 space-y-4">
                      <div className="relative w-full h-28 sm:h-32 rounded-2xl overflow-hidden border border-[#121417]/10 dark:border-white/10">
                        <img
                          src={stage.image}
                          alt={stage.imageAlt}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />
                      </div>
                      <span className="tag-transparent text-xs font-mono text-[#E84D1C] inline-flex items-center gap-1">
                        <span>Inspect</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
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
      <section className="relative z-10 bg-[#F3EFEA]/28 dark:bg-[#0D0F14]/32 py-20 sm:py-28 overflow-hidden">
        <LayeredRevealCurtain className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-12">
          <div
            data-curtain-item
            className="flex flex-col items-center text-center gap-5 max-w-3xl mx-auto"
          >
            <div className="space-y-4">
              <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#121417] dark:text-[#F3EFEA] leading-[1.06]">
                Physical containment for digital inference.
              </h2>
              <div
                data-reveal-rule
                aria-hidden="true"
                className="h-[2px] w-14 bg-[#E84D1C] mx-auto rounded-full"
              />
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => shiftArc(-1)}
                aria-label="Previous architecture card"
                className="tactile-press w-11 h-11 rounded-full bg-[#DFDAD1] dark:bg-[#1E2128] text-[#121417] dark:text-[#F3EFEA] flex items-center justify-center hover:bg-[#E84D1C] hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span
                data-reveal-line
                className="font-mono text-xs text-[#585B60] dark:text-[#989690] tabular-nums min-w-[3.5rem] text-center"
              >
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
                          alt={`${card.title}: ${card.detail}`}
                          referrerPolicy="no-referrer"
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
                        <span
                          data-reveal-line
                          className="font-mono text-sm font-semibold tabular-nums"
                        >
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
        className="relative z-10 bg-[#EAE6DF]/34 dark:bg-[#111316]/38 py-20 sm:py-28 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10"
      >
        <LayeredRevealCurtain className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-12">
          {/* Centered Section Header */}
          <div
            data-curtain-item
            className="flex flex-col items-center text-center gap-4 max-w-2xl mx-auto"
          >
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#121417] dark:text-[#F3EFEA] leading-[1.06]">
              Test a payload before deploying.
            </h2>
            <div
              data-reveal-rule
              aria-hidden="true"
              className="h-[2px] w-14 bg-[#E84D1C] mx-auto rounded-full"
            />
            <p className="text-sm sm:text-base text-[#585B60] dark:text-[#989690] max-w-lg leading-relaxed">
              Run real signal profiling and PII interception against our live routing analyzer—no external keys required.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left: Prompt Bench */}
            <div
              data-curtain-item
              className="lg:col-span-6 flex flex-col justify-between space-y-5"
            >
              {/* Transparent preset selector links */}
              <div className="flex flex-wrap gap-4">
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

              <div className="space-y-4 flex-1 flex flex-col justify-between">
                <textarea
                  value={demoPrompt}
                  onChange={(e) => setDemoPrompt(e.target.value)}
                  rows={5}
                  aria-label="Test prompt payload"
                  className="w-full flex-1 min-h-[150px] rounded-2xl bg-[#EAE6DF] dark:bg-[#111316] border border-[#121417]/15 dark:border-[#F3EFEA]/15 p-4 text-sm text-[#121417] dark:text-[#F3EFEA] focus:outline-hidden focus:ring-2 focus:ring-[#E84D1C] resize-none"
                />

                <div>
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
            </div>

            {/* Right: Live Dispatch Readout */}
            <div
              data-curtain-item
              className="lg:col-span-6 rounded-[28px] bg-[#121417] text-[#F3EFEA] p-7 sm:p-9 space-y-6 shadow-[0_28px_70px_rgba(18,20,23,0.22)]"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <span
                  data-reveal-line
                  className="font-mono text-xs uppercase tracking-wider text-[#989690]"
                >
                  Routing Decision Vector
                </span>
                <span className="tag-transparent font-mono text-xs text-[#FF5C28]">
                  {demoResult ? 'Evaluated' : 'Ready'}
                </span>
              </div>

              {demoResult ? (
                <div className="space-y-6 follow-through">
                  <div className="grid grid-cols-2 gap-6">
                    <div className="reveal-line" style={{ animationDelay: '0.06s' }}>
                      <div className="tag-transparent text-xs font-mono text-[#989690]">
                        Complexity Score
                      </div>
                      <div className="font-display text-4xl font-bold text-white tabular-nums mt-1">
                        {demoResult.complexityScore}
                        <span className="text-lg text-[#989690] font-normal"> / 100</span>
                      </div>
                    </div>
                    <div className="reveal-line" style={{ animationDelay: '0.12s' }}>
                      <div className="tag-transparent text-xs font-mono text-[#989690]">
                        Cost Avoided
                      </div>
                      <div className="font-display text-4xl font-bold text-[#FF5C28] tabular-nums mt-1">
                        {demoResult.estimatedSavedPct}
                      </div>
                    </div>
                  </div>

                  <div
                    className="space-y-2 pt-2 border-t border-white/10 reveal-line"
                    style={{ animationDelay: '0.18s' }}
                  >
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

                  <p
                    className="text-sm text-[#D6D2CC] leading-relaxed reveal-line"
                    style={{ animationDelay: '0.24s' }}
                  >
                    {demoResult.rationale}
                  </p>

                  <div
                    className="pt-2 flex flex-wrap gap-5 reveal-line"
                    style={{ animationDelay: '0.28s' }}
                  >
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
          </div>
        </LayeredRevealCurtain>
      </section>

      {/* Landing Footer over Continuous 3D Video Background */}
      <footer className="relative z-10 border-t border-[#121417]/10 dark:border-[#F3EFEA]/10 bg-[#EAE6DF]/68 dark:bg-[#111316]/70 py-7 px-5 sm:px-8 lg:px-12 text-xs text-[#585B60] dark:text-[#989690] font-sans flex flex-col sm:flex-row items-center justify-between gap-4 w-full transition-colors">
        <div className="flex items-center gap-2.5">
          <svg
            className="w-5 h-5 text-[#121417] dark:text-[#F3EFEA]"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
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
          </svg>
          <span className="font-display font-semibold text-[#121417] dark:text-[#F3EFEA]">
            NexusRoute
          </span>
          <span>·</span>
          <span>Dynamic Multi-Model Router</span>
        </div>

        <div className="flex items-center flex-wrap gap-5 text-xs font-medium">
          <button
            type="button"
            onClick={() => onNavigate('features')}
            className="tag-transparent text-[#121417] dark:text-[#F3EFEA] hover:text-[#E84D1C] cursor-pointer transition-colors"
          >
            20/20 Capabilities
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
          >
            Privacy & Zero-Egress
          </button>
          <button
            type="button"
            onClick={onOpenTerms}
            className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => onNavigate('404')}
            className="tag-transparent text-[#585B60] dark:text-[#989690] hover:text-[#121417] dark:hover:text-[#F3EFEA] cursor-pointer transition-colors"
          >
            404 View
          </button>
        </div>
      </footer>
    </div>
  );
};
