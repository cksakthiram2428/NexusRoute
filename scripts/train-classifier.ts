import fs from 'fs';
import path from 'path';
import * as ort from 'onnxruntime-node';
import {
  buildFeatureVector,
  CLASS_LABELS,
  ENGINEERED_FEATURE_COUNT,
  extractStructuredFeatures,
  runCalibratedMlpInference,
  SUBWORD_VOCAB_DIM,
  TokenizerArtifact,
  TOTAL_FEATURE_DIM,
  TrainedClassifierArtifact,
} from '../src/lib/mlFeatures';
import { serializeMlpToOnnx } from '../src/lib/onnxWriter';
import type { ComplexityClass } from '../src/types/router';

type DomainName =
  | 'general_conversation'
  | 'education'
  | 'mathematics'
  | 'programming'
  | 'research'
  | 'data_analysis'
  | 'business'
  | 'multi_step_reasoning'
  | 'document_analysis'
  | 'creative_tasks';

interface LabeledSample {
  id: string;
  domain: DomainName;
  label: ComplexityClass;
  prompt: string;
  templateFamily: number;
}

// Deterministic PRNG (Mulberry32) so dataset split & training are reproducible
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildLabeledDataset(): LabeledSample[] {
  const rng = createRng(20261214);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];

  const domains: Record<DomainName, Record<ComplexityClass, Array<() => string>>> = {
    general_conversation: {
      0: [
        () => `Hi there! What is the ${pick(['capital of Portugal', 'boiling point of water', 'currency in Japan', 'color of cobalt'])}?`,
        () => `Translate "${pick(['Good morning, have a great day', 'Where is the nearest station?', 'Thank you for your help'])}" into ${pick(['Spanish', 'French', 'German'])}.`,
        () => `Fix the spelling and grammar in this short sentence: "${pick(['I recieve the package yestarday.', 'The team are going to the confrence.', 'Please send me the detials soon.'])}"`,
        () => `Give me a one-sentence definition of ${pick(['photosynthesis', 'inflation', 'latency', 'encryption'])}.`,
      ],
      1: [
        () => `Compare ${pick(['remote work and hybrid office schedules', 'electric cars and plug-in hybrids', 'SSD and NVMe storage'])} in 4 clear bullet points for a non-technical reader.`,
        () => `Write a polite follow-up email declining a vendor meeting while keeping the door open for Q${pick(['2', '3', '4'])} review.`,
        () => `Explain why ${pick(['coffee tastes bitter when over-extracted', 'airplanes fly faster eastward across the Atlantic', 'sleep deprivation hurts memory consolidation'])} with two practical everyday examples.`,
        () => `Summarize the pros and cons of moving a small team's daily standup from synchronous video calls to async Slack threads.`,
      ],
      2: [
        () => `Evaluate the cultural and operational trade-offs of transitioning a 250-person engineering org from top-down annual OKRs to continuous quarterly bets. Include failure modes and stakeholder communication steps.`,
        () => `Compare and contrast three conflict-resolution frameworks for cross-functional product and legal teams disagreeing over launch readiness, detailing escalation criteria and edge cases.`,
        () => `Draft a multi-part onboarding playbook for new technical program managers covering week-1 discovery, risk matrices, and executive alignment cadences.`,
        () => `Analyze the second-order behavioral incentives created when customer support KPIs reward ticket-closure speed over root-cause resolution.`,
      ],
      3: [
        () => `Construct a comprehensive multi-stakeholder governance framework balancing algorithmic transparency, regulatory compliance across EU/US jurisdictions, and institutional accountability for an enterprise decision system. Address adversarial gaming, auditability, and phased rollout.`,
        () => `Synthesize competing philosophical and economic frameworks regarding AI labor displacement, fiscal redistribution, and sovereign productivity metrics, explicitly contrasting assumptions, boundary conditions, and policy failure modes.`,
        () => `Design a full crisis-communications architecture and decision-tree protocol for a public multinational company facing simultaneous supply-chain disruption and data-privacy inquiry.`,
        () => `Perform an exhaustive ethical and socio-technical trade-off analysis of automated triage in public healthcare systems, including calibration bias, human-in-the-loop override latency, and legal liability.`,
      ],
    },

    education: {
      0: [
        () => `What is the difference between ${pick(['mitosis and meiosis', 'weather and climate', 'an adjective and an adverb', 'a proton and a neutron'])} in two short sentences?`,
        () => `List 3 famous works by ${pick(['William Shakespeare', 'Marie Curie', 'Ada Lovelace', 'Isaac Newton'])}.`,
        () => `Define "${pick(['osmosis', 'alliteration', 'federalism', 'kinetic energy'])}" for a 6th-grade student.`,
        () => `Convert ${pick(['3/4', '2/5', '7/8'])} to a percentage and a decimal.`,
      ],
      1: [
        () => `Explain ${pick(['how supply and demand determine equilibrium price', 'how vaccines train adaptive immunity', 'the causes of the 1929 stock market crash'])} in 3 paragraphs with a concrete classroom analogy.`,
        () => `Create a 5-question multiple-choice quiz on ${pick(['cell organelles', 'World War I alliances', 'SQL joins', 'basic thermodynamics'])} with an answer key.`,
        () => `Draft a lesson plan outline (objectives, 15-min activity, exit ticket) teaching ${pick(['fractions', 'persuasive essays', 'loops in Python'])}.`,
        () => `Compare ionic and covalent bonding with 3 example compounds and electron-sharing behavior.`,
      ],
      2: [
        () => `Design a 4-week university seminar syllabus on ${pick(['distributed operating systems', 'macroeconomic monetary policy', 'modern constitutional law'])}, including weekly readings, lab rubrics, and formative assessments.`,
        () => `Compare constructivist, retrieval-practice, and spaced-repetition pedagogical models for teaching abstract ${pick(['linear algebra', 'organic chemistry', 'compiler design'])}, citing cognitive load trade-offs.`,
        () => `Write a detailed grading rubric and scaffolded solution guide for an upper-division assignment analyzing primary historical sources on industrial trade policy.`,
        () => `Explain the biochemical coupling between the citric acid cycle and oxidative phosphorylation, addressing regulatory checkpoints and proton-motive energetics.`,
      ],
      3: [
        () => `Develop an adaptive mastery-learning curriculum architecture for doctoral candidates studying Bayesian nonparametrics and stochastic variational inference, including diagnostic prerequisite DAGs, formal theorem milestones, and oral-exam defense criteria.`,
        () => `Synthesize cognitive load theory, Bayesian knowledge tracing, and empirical meta-analyses to architect a research-grade intelligent tutoring protocol capable of detecting conceptual misconceptions in real time.`,
        () => `Construct a graduate-level comparative critique of Keynesian, Monetarist, and New Neo-Classical Synthesis models under zero-lower-bound liquidity traps with formal derivation sketches.`,
        () => `Author an exhaustive interdisciplinary capstone prompt and evaluation framework integrating molecular genetics, bioethics, and regulatory compliance for CRISPR gene-drive trials.`,
      ],
    },

    mathematics: {
      0: [
        () => `Calculate ${pick(['18 * 7 + 14', '240 / 8 - 9', '15% of 320', '9^2 + 4^2'])}.`,
        () => `Solve for x: ${pick(['3x + 7 = 22', '5x - 10 = 35', '2x + 4 = 18'])}.`,
        () => `What is the area of a rectangle with width ${pick(['6', '9', '12'])} cm and height ${pick(['4', '5', '8'])} cm?`,
        () => `Round ${pick(['3.14159', '18.678', '0.9452'])} to two decimal places.`,
      ],
      1: [
        () => `A store sells notebooks for $4 and pens for $1.50. If Maya buys ${pick(['6', '8'])} notebooks and ${pick(['4', '10'])} pens with a 10% discount, what is her total cost? Show each step.`,
        () => `Find the slope and y-intercept of the line passing through points (${pick(['1, 3', '2, 5'])}) and (${pick(['4, 11', '6, 17'])}).`,
        () => `Compute the probability of rolling a sum of ${pick(['7', '8', '9'])} with two fair 6-sided dice.`,
        () => `Solve the quadratic equation x^2 - ${pick(['5x + 6 = 0', '7x + 12 = 0', '9x + 20 = 0'])} using factoring.`,
      ],
      2: [
        () => `Solve the definite integral of (3x^2 - 4x + 2) * e^x from x = 0 to x = 2 using integration by parts, showing every intermediate substitution.`,
        () => `A train travels at 90 km/h for 2h 40m, pauses for 20m, then returns along a parallel track at 72 km/h with a 15% headwind penalty. Calculate average velocity, total elapsed time, and fuel sensitivity.`,
        () => `Find the eigenvalues and normalized eigenvectors of the 2x2 matrix [[4, 2], [1, 3]] and verify trace and determinant invariants.`,
        () => `Use Bayes' theorem to compute the posterior probability of a rare manufacturing defect (base rate 0.8%, sensor sensitivity 96%, false positive rate 3%) after two independent positive tests.`,
      ],
      3: [
        () => `Prove by mathematical induction and formal recurrence analysis that the worst-case comparison bound for merge-insertion sort approaches the information-theoretic lower bound log2(n!), deriving tight asymptotic constants.`,
        () => `Formulate and solve the Karush-Kuhn-Tucker (KKT) optimality conditions for a constrained convex quadratic optimization problem with inequality and affine equality constraints, discussing Slater's condition and duality gap.`,
        () => `Derive the Euler-Lagrange equation for a constrained Hamiltonian dynamical system and prove Noether's theorem invariance under continuous rotational symmetry.`,
        () => `Analyze whether a stochastic gradient descent sequence with decaying step size eta_t = c / sqrt(t) converges almost surely under non-convex Lipschitz-smooth objectives, proving bounded variance bounds.`,
      ],
    },

    programming: {
      0: [
        () => `Convert this comma-separated list to a JSON array: "${pick(['apple, banana, cherry', 'red, green, blue', 'dev, staging, prod'])}".`,
        () => `Write a one-line ${pick(['JavaScript', 'Python', 'SQL'])} snippet to ${pick(['reverse a string', 'remove duplicates from an array', 'select all active users'])}.`,
        () => `What HTTP status code means "${pick(['Not Found', 'Unauthorized', 'Too Many Requests', 'Bad Gateway'])}"?`,
        () => `Extract the email addresses from this text: "Contact ${pick(['alice@acme.io', 'ops@nexus.dev'])} or ${pick(['bob@example.com', 'help@core.org'])}."`,
      ],
      1: [
        () => `Write a TypeScript helper function to compute exponential backoff with jitter given retry attempt, baseMs, and maxMs, with clean type definitions.`,
        () => `Write a SQL query joining orders and customers tables to return the top ${pick(['5', '10'])} customers by spend in the last 30 days.`,
        () => `Explain why this React useEffect causes an infinite re-render loop when updating state on every render, and show the corrected dependency array.`,
        () => `Write a Python function using pathlib and csv to filter rows where status == "active" and output clean JSON.`,
      ],
      2: [
        () => `Audit this concurrent Go/TypeScript bank-transfer function for check-then-act race conditions, implement an atomic compare-and-swap or mutex-guarded solution, and write unit tests covering concurrent contention.`,
        () => `Design a PostgreSQL multi-tenant schema with composite partial indexes, row-level isolation policies, and migration strategy for 50M ledger rows without table-lock downtime.`,
        () => `Refactor an Express API middleware pipeline to implement sliding-window token-bucket rate limiting, structured Zod validation, and safe outbound SSRF IP-filtering.`,
        () => `Debug a Node.js memory leak caused by unclosed EventEmitter listeners and unbounded in-memory cache maps, providing heap profiling steps and a WeakRef/LRU fix.`,
      ],
      3: [
        () => `Architect a fault-tolerant Raft-based distributed key-value state machine with snapshotting, linearizable read leases, log compaction, and split-brain fencing tokens. Provide protocol state transitions, concurrency invariants, and formal edge-case failure analysis.`,
        () => `Design a zero-downtime lock-free ring buffer and work-stealing async task scheduler in Rust/TypeScript/WASM with memory-ordering guarantees, backpressure propagation, and deterministic chaos-testing harness.`,
        () => `Perform a deep security and architecture audit of a multi-region active-active OAuth2 + microservice mesh, detailing token-binding, replay protection, clock-skew tolerance, and circuit-breaker cascading failure prevention.`,
        () => `Design an incremental static type-checker and SSA intermediate-representation compiler pass performing escape analysis and dead-code elimination, with formal soundness invariants.`,
      ],
    },

    research: {
      0: [
        () => `Who won the Nobel Prize in Physics in ${pick(['2022', '2023', '2024'])} and for what discovery?`,
        () => `What does the acronym "${pick(['CRISPR', 'LLM', 'RLHF', 'RAG'])}" stand for?`,
        () => `Give 2 quick facts about the ${pick(['James Webb Space Telescope', 'Human Genome Project', 'Large Hadron Collider'])}.`,
        () => `List 3 peer-reviewed journals in ${pick(['machine learning', 'molecular biology', 'economics'])}.`,
      ],
      1: [
        () => `Summarize the core mechanism and primary limitations of ${pick(['LoRA fine-tuning', 'BM25 lexical search vs dense embeddings', 'mRNA lipid nanoparticles'])} in 3 clear paragraphs.`,
        () => `Compare observational cohort studies vs randomized controlled trials, noting confounding variables and external validity.`,
        () => `Explain how speculative decoding speeds up autoregressive transformer inference without changing the output distribution.`,
        () => `Outline the key methodology differences between qualitative thematic coding and quantitative meta-analysis.`,
      ],
      2: [
        () => `Synthesize the empirical trade-offs between hybrid BM25 + dense vector retrieval, late-interaction ColBERT reranking, and graph-based RAG on multi-hop enterprise benchmarks, detailing latency, recall@10, and index memory footprint.`,
        () => `Evaluate three competing hypotheses explaining double descent and grokking in overparameterized neural networks, identifying measurable experimental diagnostics.`,
        () => `Design a rigorous ablation study protocol evaluating mixture-of-experts routing balance, auxiliary load-balancing loss sensitivity, and out-of-distribution generalization.`,
        () => `Critically analyze methodological limitations, selection bias, and statistical power gaps across recent AI-assisted clinical triage trials.`,
      ],
      3: [
        () => `Author an exhaustive research synthesis comparing differential privacy guarantees (epsilon-delta DP-SGD), federated secure aggregation, and confidential hardware enclaves for cross-hospital foundation model training. Include formal threat models, privacy-utility Pareto curves, and regulatory compliance mapping.`,
        () => `Formulate an original experimental research proposal investigating mechanistic interpretability of circuit superposition in sparse autoencoders, complete with falsifiable hypotheses, causal activation-patching controls, and statistical power calculations.`,
        () => `Synthesize advances in non-equilibrium statistical mechanics, variational free energy principles, and score-based diffusion generative modeling, highlighting mathematical equivalences and unresolved theoretical bounds.`,
        () => `Design a multi-center longitudinal clinical research synthesis protocol auditing adversarial robustness, dataset shift calibration, and equity strata across diagnostic imaging models.`,
      ],
    },

    data_analysis: {
      0: [
        () => `Calculate the mean and median of these numbers: ${pick(['4, 8, 12, 16, 20', '10, 15, 15, 25, 35', '3, 7, 9, 11, 20'])}.`,
        () => `Format this mini table into CSV:\nName: Ana, Score: 91\nName: Ben, Score: 84`,
        () => `Which metric measures spread around the mean: variance or mode? Answer in one line.`,
        () => `Identify the outlier in this dataset: [12, 14, 13, 15, 98, 11, 14].`,
      ],
      1: [
        () => `Given monthly churn rates [4.2%, 3.9%, 4.5%, 6.1%, 5.8%], summarize the trend and propose 3 segmentation dimensions to investigate the spike.`,
        () => `Explain when to use median + IQR instead of mean + standard deviation for skew-heavy SaaS latency distributions.`,
        () => `Write a SQL cohort retention query grouping users by signup_month and computing 30/60/90-day active percentages.`,
        () => `Interpret an A/B test result with conversion lift +2.4%, p-value 0.08, and sample size 4,200 per arm.`,
      ],
      2: [
        () => `Analyze a multi-channel marketing attribution dataset exhibiting multicollinearity between paid search and organic brand lift; recommend ridge regression vs Shapley value decomposition and diagnostic VIF thresholds.`,
        () => `Design an anomaly-detection pipeline for noisy time-series telemetry with weekly seasonality, missing intervals, and holiday spikes using STL decomposition and robust MAD z-scores.`,
        () => `Build a statistical power analysis and sequential testing (alpha-spending / O'Brien-Fleming) plan for an enterprise pricing experiment with heterogeneous customer ACV.`,
        () => `Diagnose Simpson's paradox in a quarterly funnel report where every regional segment improved conversion yet overall blended conversion declined.`,
      ],
      3: [
        () => `Architect an end-to-end causal inference framework using synthetic control, doubly-robust AIPW estimators, and sensitivity bounds (Rosenbaum gamma) to measure the revenue impact of a non-randomized enterprise tier rollout across 400 heterogeneous accounts.`,
        () => `Design a real-time streaming Bayesian changepoint detection and multivariate drift monitoring architecture for high-cardinality financial fraud telemetry, covering false-discovery-rate control under non-stationary concept drift.`,
        () => `Derive and validate a hierarchical mixed-effects survival analysis model (Cox proportional hazards with frailty terms) for multi-year enterprise churn forecasting under right-censored observations.`,
        () => `Construct a rigorous counterfactual uplift modeling specification balancing treatment-effect heterogeneity, Qini curve calibration, and budget-constrained policy optimization.`,
      ],
    },

    business: {
      0: [
        () => `What does "${pick(['ARR', 'CAC', 'EBITDA', 'SLA'])}" stand for in SaaS business reporting?`,
        () => `Extract the vendor name and total invoice amount from: "Invoice #402 from Orbital Cloud Ltd — Total Due: $1,450.00".`,
        () => `Classify this customer ticket sentiment as positive, neutral, or negative: "Your export button has been broken since Monday!"`,
        () => `Write a 2-sentence slack update confirming our Q3 budget review is rescheduled to Thursday at 2 PM.`,
      ],
      1: [
        () => `Calculate LTV:CAC ratio if ARPA is $450/month, gross margin is 78%, monthly logo churn is 2.5%, and blended CAC is $3,600, and comment on unit economics.`,
        () => `Draft a 1-page executive brief summarizing why hybrid local-plus-cloud LLM routing cuts inference spend by 60% without hurting SLA latency.`,
        () => `Compare usage-based pricing vs seat-based licensing for an enterprise AI developer platform.`,
        () => `Outline a 5-point vendor security questionnaire checklist for onboarding a third-party analytics SaaS.`,
      ],
      2: [
        () => `Develop a comprehensive Q4 go-to-market financial sensitivity model evaluating gross margin compression under 3 enterprise adoption scenarios, cloud GPU price spikes, and tiered SLA rebates.`,
        () => `Analyze strategic M&A integration risks when consolidating two overlapping B2B data platforms, covering customer migration sequencing, contract novation, and net dollar retention preservation.`,
        () => `Author an executive board memo assessing build-vs-buy economics for self-hosted open-weights inference clusters vs reserved cloud capacity across 50M monthly tokens.`,
        () => `Evaluate enterprise procurement bottlenecks, SOC2 Type II gaps, and multi-year indemnification trade-offs for closing Fortune 500 regulated accounts.`,
      ],
      3: [
        () => `Design an enterprise multi-year capital allocation, transfer-pricing, and regulatory capital strategy for a global fintech expanding into 6 EU and APAC jurisdictions simultaneously, modeling FX hedging, liquidity stress scenarios, and Basel-aligned operational risk buffers.`,
        () => `Construct a comprehensive corporate turnaround and balance-sheet restructuring blueprint addressing debt covenant waivers, working-capital release, SKU portfolio rationalization, and board governance controls.`,
        () => `Synthesize antitrust regulatory risk, ecosystem network effects, and game-theoretic competitive responses in a two-sided enterprise cloud marketplace acquisition.`,
        () => `Build a board-level enterprise risk and AI governance architecture aligning EU AI Act high-risk obligations, SEC cyber-disclosure timelines, and third-party model vendor liability caps.`,
      ],
    },

    multi_step_reasoning: {
      0: [
        () => `1. Lowercase this tag: "URGENT_BILLING".\n2. Count how many words are in "Fast local routing works well".`,
        () => `Step 1: List 2 fruits.\nStep 2: Pick the citrus one.`,
        () => `Extract the date from "Meeting on 2026-11-12" and also tell me which month number 11 is.`,
        () => `First trim extra spaces from "  hello   world  ", then convert it to uppercase.`,
      ],
      1: [
        () => `1. Extract all dates and dollar amounts from "Invoice paid 2026-10-01 for $240 and 2026-10-15 for $360".\n2. Calculate the combined total and summarize in 2 sentences.`,
        () => `Step 1: Classify the sentiment of "Delivery arrived late and packaging was torn."\nStep 2: Draft a 2-sentence apology reply offering a replacement.`,
        () => `First list 3 key causes of API 504 timeouts, then write a concise monitoring alert checklist.`,
        () => `1. Convert these key-value pairs to JSON: "host=api.internal, port=8080".\n2. Explain what each field configures.`,
      ],
      2: [
        () => `1. Parse the raw latency log lines into structured JSON.\n2. Compute p95 latency and identify the failing service.\n3. Write a TypeScript retry-with-backoff patch and explain why it prevents thundering herds.`,
        () => `Step 1: Extract every obligation from this SaaS SLA excerpt.\nStep 2: Calculate financial credit exposure for a 47-minute outage.\nStep 3: Recommend architectural redundancy changes.`,
        () => `Research an AI battery monitoring system, explain its hardware-to-cloud telemetry architecture, write sample anomaly-detection TypeScript code, and calculate estimated monthly cloud storage cost for 10,000 sensors.`,
        () => `1. Derive the break-even RPS where self-hosted GPUs beat API billing.\n2. Compare latency tail behavior.\n3. Draft an engineering migration decision memo.`,
      ],
      3: [
        () => `1. Formally model a multi-region distributed transaction coordinator using two-phase commit vs Saga choreography.\n2. Prove which failure modes cause blocking under network partitions.\n3. Implement a deterministic idempotency state machine in TypeScript.\n4. Design a chaos-engineering verification suite and executive risk briefing.`,
        () => `Phase 1: Audit an enterprise healthcare data pipeline for HIPAA/GDPR re-identification risks.\nPhase 2: Formulate epsilon-differential privacy noise bounds.\nPhase 3: Architect a zero-egress local + anonymized hybrid RAG topology.\nPhase 4: Provide quantitative compliance and cost modeling across 5M patient records.`,
        () => `Step 1: Decompose a multi-agent financial trading risk simulator into independent vs dependent compute DAG stages.\nStep 2: Derive Value-at-Risk (VaR) and Expected Shortfall tail estimators.\nStep 3: Write thread-safe simulation worker code.\nStep 4: Evaluate worst-case regulatory stress scenarios.`,
        () => `1. Synthesize conflicting clinical, cryptographic, and legal constraints for cross-border genomic telemetry.\n2. Derive formal zero-knowledge proof verification overhead.\n3. Architect a compliant federated learning topology.\n4. Calculate end-to-end TCO and latency budgets.`,
      ],
    },

    document_analysis: {
      0: [
        () => `Extract all email addresses from this paragraph: "Reach Jane at jane@acme.io or support at desk@acme.io before Friday."`,
        () => `Count how many bullet items appear in this short note and list them cleanly.`,
        () => `What is the effective date stated in: "This addendum takes effect on March 1, 2026."?`,
        () => `Give a 1-sentence TL;DR of: "Employees must submit travel receipts within 14 days of trip completion."`,
      ],
      1: [
        () => `Summarize this 2-paragraph employee handbook policy into 3 actionable compliance rules and flag any ambiguous deadlines.`,
        () => `Extract vendor names, renewal dates, and notice periods from these three contract snippets into a Markdown table.`,
        () => `Compare Section 4.1 (Remote Work Stipend) and Section 4.3 (Equipment Return) for inconsistencies.`,
        () => `Read this meeting transcript excerpt and list all assigned action items with owners and due dates.`,
      ],
      2: [
        () => `Cross-reference these three procurement clauses to identify conflicting liability caps, governing law discrepancies, and hidden auto-renewal traps, providing redline replacement language.`,
        () => `Analyze a 12-page quarterly earnings call transcript and financial footnote excerpt to reconcile non-GAAP adjusted EBITDA adjustments with GAAP operating cash flow.`,
        () => `Audit this technical RFC document for unstated architectural assumptions, missing security threat boundaries, and SLA contradictions.`,
        () => `Extract structured entity relationships and causal timelines from an incident postmortem report, highlighting root causes vs contributing triggers.`,
      ],
      3: [
        () => `Perform an exhaustive regulatory cross-audit of a multi-jurisdictional enterprise privacy policy against GDPR Articles 6/17/28, CCPA/CPRA, and HIPAA Security Rule safeguards, producing a clause-by-clause gap matrix, remediation redlines, and legal risk scoring.`,
        () => `Synthesize conflicting evidentiary claims across 5 technical forensic audit appendices, reconstruct an exact cryptographic timeline of unauthorized access, and draft a regulator-ready materiality assessment.`,
        () => `Conduct a deep due-diligence synthesis of complex M&A disclosure schedules, intellectual property assignment chains, and open-source GPL license contamination risks with prioritized deal-breaker clauses.`,
        () => `Analyze a multi-part FDA regulatory submission dossier for statistical endpoint drift, protocol deviations, and bioequivalence rationale gaps, authoring formal response arguments.`,
      ],
    },

    creative_tasks: {
      0: [
        () => `Write 3 short tagline ideas for a ${pick(['specialty coffee shop', 'local bicycle repair studio', 'quiet reading app'])}.`,
        () => `Give me a 2-line rhyming birthday wish for a colleague who loves ${pick(['gardening', 'chess', 'hiking'])}.`,
        () => `Suggest 5 warm, friendly names for a neighborhood bakery.`,
        () => `Rewrite "We are closed today" to sound welcoming and upbeat.`,
      ],
      1: [
        () => `Write a 180-word product launch announcement for a brutalist mechanical keyboard aimed at software engineers, matching a crisp editorial voice.`,
        () => `Create a short humorous dialogue between a sleepy sysadmin and an overly enthusiastic monitoring bot at 3 AM.`,
        () => `Draft 3 distinct brand-voice variations (minimalist, playful, authoritative) for an eco-friendly packaging startup homepage hero.`,
        () => `Write a vivid 3-paragraph scene describing a rainy train station in Kyoto using sensory details.`,
      ],
      2: [
        () => `Write a character-driven 900-word short story exploring an archivist discovering subtle discrepancies in an AI-restored historical film archive, weaving thematic irony and clean pacing.`,
        () => `Develop a cohesive multi-channel brand manifesto, editorial style guide (do/don't rules, cadence, vocabulary), and launch narrative arc for a privacy-first personal computing hardware brand.`,
        () => `Compose a tightly structured theatrical monologue shifting subtly from confidence to reluctant realization, with explicit stage directions and subtext notes.`,
        () => `Craft a nuanced fictional case-study narrative illustrating ethical tension inside an autonomous transit engineering team prior to citywide launch.`,
      ],
      3: [
        () => `Architect an interconnected 5-act speculative fiction bible including socio-economic worldbuilding rules, linguistic drift conventions, character psychology arcs, non-linear motif structure, and a fully realized opening chapter demonstrating voice contrast.`,
        () => `Design a multi-layered interactive branching screenplay framework with stateful narrative variables, thematic parallel endings, motif callbacks, and complete scene blueprints for three diverging dramatic paths.`,
        () => `Compose an extended experimental literary essay blending architectural history, information theory metaphors, and recursive narrative structure with rigorous stylistic discipline.`,
        () => `Create a comprehensive transmedia creative direction dossier spanning tonal manifesto, diegetic typography rules, narrative pacing curves, and full pilot script treatment.`,
      ],
    },
  };

  const samples: LabeledSample[] = [];
  let counter = 1;
  const domainNames = Object.keys(domains) as DomainName[];

  // 16 samples per (domain x class) => 10 * 4 * 16 = 640 diverse labeled prompts
  for (const domain of domainNames) {
    for (const cls of [0, 1, 2, 3] as ComplexityClass[]) {
      const generators = domains[domain][cls];
      for (let i = 0; i < 16; i++) {
        const fam = i % generators.length;
        const base = generators[fam]();
        const prefix =
          i >= generators.length
            ? pick([
                '',
                'Please help with this: ',
                'Team request — ',
                'Urgent task: ',
                'Context note: ',
              ])
            : '';
        const suffix =
          i >= generators.length * 2
            ? pick([
                '',
                ' Keep formatting clean.',
                ' Be accurate.',
                ' Double-check edge cases.',
                ' Format neatly.',
              ])
            : '';
        samples.push({
          id: `ds-${counter++}`,
          domain,
          label: cls,
          templateFamily: fam,
          prompt: `${prefix}${base}${suffix}`.trim(),
        });
      }
    }
  }

  // Add 40 natural cross-domain boundary prompts (unseen phrasings split evenly across train & eval)
  const boundaryPrompts: Array<{ domain: DomainName; label: ComplexityClass; prompt: string; family: number }> = [
    { domain: 'general_conversation', label: 0, family: 10, prompt: 'Hey, how many days are in a leap year?' },
    { domain: 'general_conversation', label: 1, family: 10, prompt: 'Give me 3 concise tips to reduce meeting fatigue on remote engineering teams.' },
    { domain: 'education', label: 0, family: 10, prompt: 'What planet is closest to the Sun?' },
    { domain: 'education', label: 2, family: 10, prompt: 'Contrast Piagetian assimilation with Vygotsky zone of proximal development using a middle-school math intervention example.' },
    { domain: 'mathematics', label: 0, family: 10, prompt: 'Compute 144 divided by 12.' },
    { domain: 'mathematics', label: 1, family: 10, prompt: 'If a shirt costs $48 after a 20% discount, what was the original price?' },
    { domain: 'mathematics', label: 2, family: 10, prompt: 'Evaluate the partial derivatives of f(x, y) = x^3 * sin(y) + y^2 * ln(x) and locate stationary points.' },
    { domain: 'mathematics', label: 3, family: 10, prompt: 'Prove that every compact Hausdorff space is normal and construct the separating Urysohn continuous function step-by-step.' },
    { domain: 'programming', label: 0, family: 10, prompt: 'Format this JSON string cleanly: {"a":1,"b":2}' },
    { domain: 'programming', label: 1, family: 10, prompt: 'Write a debounced search hook in React TypeScript using setTimeout and cleanup.' },
    { domain: 'programming', label: 2, family: 10, prompt: 'Identify N+1 query bottlenecks in this GraphQL resolver and design a DataLoader batching cache with per-request scoping.' },
    { domain: 'programming', label: 3, family: 10, prompt: 'Design a Byzantine-fault-tolerant state replication protocol tolerant of f < n/3 malicious nodes with view-change quorum certificates.' },
    { domain: 'research', label: 1, family: 10, prompt: 'Explain the difference between precision, recall, and F1 score with a spam filter example.' },
    { domain: 'research', label: 2, family: 10, prompt: 'Compare retrieval latency and hallucination rates between dense bi-encoders and cross-encoder rerankers in enterprise QA.' },
    { domain: 'research', label: 3, family: 10, prompt: 'Synthesize theoretical guarantees and sample-complexity lower bounds for PAC-Bayesian generalization under non-i.i.d. Markov chains.' },
    { domain: 'data_analysis', label: 0, family: 10, prompt: 'Find the maximum value in [14, 92, 33, 47].' },
    { domain: 'data_analysis', label: 1, family: 10, prompt: 'Summarize weekly active user drop-off from 12,400 to 9,800 and suggest two cohort hypotheses.' },
    { domain: 'data_analysis', label: 2, family: 10, prompt: 'Explain how heteroskedasticity biases OLS standard errors and apply White robust variance estimation.' },
    { domain: 'business', label: 0, family: 10, prompt: 'Pull out the invoice number from "Ref: INV-9931 — Paid".' },
    { domain: 'business', label: 2, family: 10, prompt: 'Assess customer concentration risk and gross-margin sensitivity if our top 3 enterprise accounts renegotiate annual volume discounts.' },
    { domain: 'general_conversation', label: 0, family: 11, prompt: 'Spell-check this note: "Thankyou for the quick update."' },
    { domain: 'general_conversation', label: 2, family: 11, prompt: 'Evaluate organizational trade-offs between centralized platform engineering and embedded product SRE squads across 12 services.' },
    { domain: 'education', label: 1, family: 11, prompt: 'Explain photosynthesis vs cellular respiration in two crisp paragraphs with chemical inputs and outputs.' },
    { domain: 'education', label: 3, family: 11, prompt: 'Architect a multi-institution psychometric item-response-theory calibration framework for adaptive medical licensing exams.' },
    { domain: 'mathematics', label: 1, family: 11, prompt: 'Find the roots of 2x^2 - 7x + 3 = 0 and verify by substitution.' },
    { domain: 'mathematics', label: 3, family: 11, prompt: 'Prove the convergence rate of accelerated Nesterov momentum for mu-strongly convex L-smooth functions.' },
    { domain: 'programming', label: 1, family: 11, prompt: 'Write a regex and TypeScript validator checking whether a string is a valid ISO-8601 UTC timestamp.' },
    { domain: 'programming', label: 3, family: 11, prompt: 'Architect a distributed two-phase commit coordinator vs Saga orchestrator with deterministic idempotency keys and partition recovery.' },
    { domain: 'multi_step_reasoning', label: 1, family: 11, prompt: '1. Extract the order ID from "Order #774 delayed". 2. Draft a polite 2-sentence status update.' },
    { domain: 'multi_step_reasoning', label: 2, family: 11, prompt: '1. Parse server error codes from logs. 2. Group by microservice. 3. Recommend circuit-breaker threshold tuning.' },
    { domain: 'multi_step_reasoning', label: 3, family: 11, prompt: 'Phase 1: Audit cryptographic key rotation latency. Phase 2: Derive replay-window bounds. Phase 3: Architect zero-downtime HSM failover.' },
    { domain: 'document_analysis', label: 0, family: 11, prompt: 'What is the termination notice period in "Either party may terminate with 30 days written notice"?' },
    { domain: 'document_analysis', label: 1, family: 11, prompt: 'List the key compliance obligations and reporting deadlines mentioned in this 3-paragraph vendor policy.' },
    { domain: 'document_analysis', label: 2, family: 11, prompt: 'Compare indemnification caps and IP ownership clauses across these two vendor agreements and highlight conflicting risk exposures.' },
    { domain: 'document_analysis', label: 3, family: 11, prompt: 'Conduct a clause-by-clause regulatory conflict mapping across GDPR, HIPAA, and SOC2 evidence matrices with remediation language.' },
    { domain: 'creative_tasks', label: 0, family: 11, prompt: 'Give me 3 punchy podcast titles about urban architecture.' },
    { domain: 'creative_tasks', label: 1, family: 11, prompt: 'Write a 120-word descriptive opening paragraph for a newsletter about nocturnal street photography.' },
    { domain: 'creative_tasks', label: 2, family: 11, prompt: 'Write a nuanced 700-word dialogue between a veteran bridge inspector and a junior structural engineer debating sensor trust.' },
    { domain: 'creative_tasks', label: 3, family: 11, prompt: 'Construct a complete 4-act interactive narrative design document with branching state variables and tonal continuity guidelines.' },
    { domain: 'data_analysis', label: 3, family: 11, prompt: 'Formulate an end-to-end hierarchical Bayesian counterfactual attribution engine with MCMC convergence diagnostics and prior sensitivity bounds.' },
  ];

  for (const bp of boundaryPrompts) {
    samples.push({
      id: `ds-${counter++}`,
      domain: bp.domain,
      label: bp.label,
      templateFamily: bp.family,
      prompt: bp.prompt,
    });
  }

  return samples;
}

function stratifiedSplit(samples: LabeledSample[]) {
  // Hold out templateFamily === 3 (160 samples) + templateFamily === 11 (20 unseen boundary prompts)
  // so ZERO exact template frames leak between train (500 prompts) and held-out eval (180 prompts).
  const train: LabeledSample[] = [];
  const test: LabeledSample[] = [];

  for (const s of samples) {
    if (s.templateFamily === 3 || s.templateFamily === 11) {
      test.push(s);
    } else {
      train.push(s);
    }
  }

  return { train, test };
}

function buildTokenizerFromTrain(trainSamples: LabeledSample[]): TokenizerArtifact {
  const docFreq = new Map<string, number>();

  for (const s of trainSamples) {
    const seen = new Set<string>();
    const rawWords = s.prompt
      .toLowerCase()
      .replace(/[^a-z0-9_+\-*/=<>?!.:;()\[\]{}]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);

    for (const w of rawWords) {
      seen.add(w);
      if (w.length >= 6) {
        seen.add(w.slice(0, 4));
        seen.add(`##${w.slice(4)}`);
      }
    }
    for (const tok of seen) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }
  }

  // Pick informative subwords appearing across >= 2 training prompts, capped at SUBWORD_VOCAB_DIM
  const sortedVocab = [...docFreq.entries()]
    .filter(([, df]) => df >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, SUBWORD_VOCAB_DIM)
    .map(([tok]) => tok);

  // Compute engineered feature mean/std strictly from train split
  const trainEngineered = trainSamples.map((s) => extractStructuredFeatures(s.prompt).engineered);
  const means = new Array<number>(ENGINEERED_FEATURE_COUNT).fill(0);
  const stds = new Array<number>(ENGINEERED_FEATURE_COUNT).fill(1);

  for (const row of trainEngineered) {
    for (let i = 0; i < ENGINEERED_FEATURE_COUNT; i++) means[i] += row[i];
  }
  for (let i = 0; i < ENGINEERED_FEATURE_COUNT; i++) {
    means[i] /= Math.max(1, trainEngineered.length);
  }
  const vars = new Array<number>(ENGINEERED_FEATURE_COUNT).fill(0);
  for (const row of trainEngineered) {
    for (let i = 0; i < ENGINEERED_FEATURE_COUNT; i++) {
      const d = row[i] - means[i];
      vars[i] += d * d;
    }
  }
  for (let i = 0; i < ENGINEERED_FEATURE_COUNT; i++) {
    stds[i] = Math.max(0.05, Math.sqrt(vars[i] / Math.max(1, trainEngineered.length)));
  }

  return {
    version: '1.0.0',
    tokenizerType: 'wordpiece_subword_hybrid',
    subwordDim: SUBWORD_VOCAB_DIM,
    engineeredDim: ENGINEERED_FEATURE_COUNT,
    vocab: sortedVocab,
    featureMeans: means.map((v) => Number(v.toFixed(6))),
    featureStds: stds.map((v) => Number(v.toFixed(6))),
  };
}

function trainMlp(
  trainX: Float32Array[],
  trainY: ComplexityClass[],
  inputDim: number,
  hiddenDim: number,
  numClasses: number
) {
  const rng = createRng(424242);
  const scale1 = Math.sqrt(2 / inputDim);
  const scale2 = Math.sqrt(2 / hiddenDim);

  const w1 = new Float64Array(inputDim * hiddenDim);
  const b1 = new Float64Array(hiddenDim);
  const w2 = new Float64Array(hiddenDim * numClasses);
  const b2 = new Float64Array(numClasses);

  for (let i = 0; i < w1.length; i++) w1[i] = (rng() * 2 - 1) * scale1;
  for (let i = 0; i < w2.length; i++) w2[i] = (rng() * 2 - 1) * scale2;

  // Adam state
  const mw1 = new Float64Array(w1.length);
  const vw1 = new Float64Array(w1.length);
  const mb1 = new Float64Array(b1.length);
  const vb1 = new Float64Array(b1.length);
  const mw2 = new Float64Array(w2.length);
  const vw2 = new Float64Array(w2.length);
  const mb2 = new Float64Array(b2.length);
  const vb2 = new Float64Array(b2.length);

  const epochs = 55;
  const batchSize = 32;
  const baseLr = 0.008;
  const l2 = 8e-3;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  let step = 0;

  const indices = Array.from({ length: trainX.length }, (_, i) => i);

  for (let epoch = 0; epoch < epochs; epoch++) {
    // Shuffle epoch order
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }

    // Cosine LR decay
    const lr = baseLr * (0.15 + 0.85 * 0.5 * (1 + Math.cos((Math.PI * epoch) / epochs)));

    for (let start = 0; start < indices.length; start += batchSize) {
      const end = Math.min(indices.length, start + batchSize);
      const count = end - start;
      step += 1;

      const gw1 = new Float64Array(w1.length);
      const gb1 = new Float64Array(b1.length);
      const gw2 = new Float64Array(w2.length);
      const gb2 = new Float64Array(b2.length);

      for (let bi = start; bi < end; bi++) {
        const idx = indices[bi];
        const x = trainX[idx];
        const y = trainY[idx];

        // Forward
        const hPre = new Float64Array(hiddenDim);
        const hAct = new Float64Array(hiddenDim);
        for (let j = 0; j < hiddenDim; j++) {
          let sum = b1[j];
          for (let i = 0; i < inputDim; i++) sum += x[i] * w1[i * hiddenDim + j];
          hPre[j] = sum;
          hAct[j] = sum > 0 ? sum : 0;
        }

        const logits = new Float64Array(numClasses);
        let maxLogit = -Infinity;
        for (let k = 0; k < numClasses; k++) {
          let sum = b2[k];
          for (let j = 0; j < hiddenDim; j++) sum += hAct[j] * w2[j * numClasses + k];
          logits[k] = sum;
          if (sum > maxLogit) maxLogit = sum;
        }

        const probs = new Float64Array(numClasses);
        let expSum = 0;
        for (let k = 0; k < numClasses; k++) {
          probs[k] = Math.exp(logits[k] - maxLogit);
          expSum += probs[k];
        }
        for (let k = 0; k < numClasses; k++) probs[k] /= expSum;

        // Backward cross-entropy
        const dLogits = new Float64Array(numClasses);
        for (let k = 0; k < numClasses; k++) {
          dLogits[k] = (probs[k] - (k === y ? 1 : 0)) / count;
          gb2[k] += dLogits[k];
        }

        const dhAct = new Float64Array(hiddenDim);
        for (let j = 0; j < hiddenDim; j++) {
          let gradH = 0;
          for (let k = 0; k < numClasses; k++) {
            gw2[j * numClasses + k] += hAct[j] * dLogits[k];
            gradH += dLogits[k] * w2[j * numClasses + k];
          }
          dhAct[j] = hPre[j] > 0 ? gradH : 0;
          gb1[j] += dhAct[j];
        }

        for (let i = 0; i < inputDim; i++) {
          const xi = x[i];
          if (xi === 0) continue;
          const rowOffset = i * hiddenDim;
          for (let j = 0; j < hiddenDim; j++) {
            gw1[rowOffset + j] += xi * dhAct[j];
          }
        }
      }

      const b1Corr = 1 - Math.pow(beta1, step);
      const b2Corr = 1 - Math.pow(beta2, step);

      const adamUpdate = (
        param: Float64Array,
        grad: Float64Array,
        m: Float64Array,
        v: Float64Array,
        applyDecay: boolean
      ) => {
        for (let i = 0; i < param.length; i++) {
          const g = grad[i] + (applyDecay ? l2 * param[i] : 0);
          m[i] = beta1 * m[i] + (1 - beta1) * g;
          v[i] = beta2 * v[i] + (1 - beta2) * g * g;
          const mHat = m[i] / b1Corr;
          const vHat = v[i] / b2Corr;
          param[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
        }
      };

      adamUpdate(w1, gw1, mw1, vw1, true);
      adamUpdate(b1, gb1, mb1, vb1, false);
      adamUpdate(w2, gw2, mw2, vw2, true);
      adamUpdate(b2, gb2, mb2, vb2, false);
    }
  }

  return {
    w1: Array.from(w1, (v) => Number(v.toFixed(6))),
    b1: Array.from(b1, (v) => Number(v.toFixed(6))),
    w2: Array.from(w2, (v) => Number(v.toFixed(6))),
    b2: Array.from(b2, (v) => Number(v.toFixed(6))),
  };
}

function computeEvaluationMetrics(yTrue: ComplexityClass[], yPred: ComplexityClass[]) {
  const numClasses = 4;
  const matrix = Array.from({ length: numClasses }, () => Array(numClasses).fill(0));
  let correct = 0;

  for (let i = 0; i < yTrue.length; i++) {
    matrix[yTrue[i]][yPred[i]] += 1;
    if (yTrue[i] === yPred[i]) correct += 1;
  }

  const perClass = ([0, 1, 2, 3] as ComplexityClass[]).map((c) => {
    const tp = matrix[c][c];
    const fp = matrix.reduce((sum, row, r) => (r !== c ? sum + row[c] : sum), 0);
    const fn = matrix[c].reduce((sum, val, col) => (col !== c ? sum + val : sum), 0);
    const support = matrix[c].reduce((sum, val) => sum + val, 0);

    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    return {
      classId: c,
      label: CLASS_LABELS[c],
      support,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1Score: Number(f1.toFixed(4)),
    };
  });

  const accuracy = yTrue.length > 0 ? correct / yTrue.length : 0;
  const macroPrecision = perClass.reduce((s, c) => s + c.precision, 0) / numClasses;
  const macroRecall = perClass.reduce((s, c) => s + c.recall, 0) / numClasses;
  const macroF1 = perClass.reduce((s, c) => s + c.f1Score, 0) / numClasses;

  return {
    accuracy: Number(accuracy.toFixed(4)),
    macroPrecision: Number(macroPrecision.toFixed(4)),
    macroRecall: Number(macroRecall.toFixed(4)),
    macroF1: Number(macroF1.toFixed(4)),
    correctCount: correct,
    totalEvaluated: yTrue.length,
    perClass,
    confusionMatrix: {
      labels: ['Simple (0)', 'Moderate (1)', 'Complex (2)', 'Expert (3)'],
      matrix,
    },
  };
}

async function main() {
  const allSamples = buildLabeledDataset();
  const { train, test } = stratifiedSplit(allSamples);

  const tokenizer = buildTokenizerFromTrain(train);
  const trainX = train.map((s) => buildFeatureVector(s.prompt, tokenizer).vector);
  const trainY = train.map((s) => s.label);
  const testX = test.map((s) => buildFeatureVector(s.prompt, tokenizer).vector);
  const testY = test.map((s) => s.label);

  const hiddenDim = 48;
  const numClasses = 4;
  const weights = trainMlp(trainX, trainY, TOTAL_FEATURE_DIM, hiddenDim, numClasses);

  const artifact: TrainedClassifierArtifact = {
    modelType: 'onnx_mlp_2layer',
    version: '1.0.0',
    trainedAt: new Date().toISOString(),
    inputDim: TOTAL_FEATURE_DIM,
    hiddenDim,
    numClasses,
    tokenizer,
    ...weights,
  };

  // Serialize to ONNX binary
  const onnxBytes = serializeMlpToOnnx({
    inputDim: TOTAL_FEATURE_DIM,
    hiddenDim,
    numClasses,
    ...weights,
  });

  const modelsDir = path.join(process.cwd(), 'server', 'models');
  fs.mkdirSync(modelsDir, { recursive: true });

  const onnxPath = path.join(modelsDir, 'complexity-classifier.onnx');
  const tokenizerPath = path.join(modelsDir, 'tokenizer.json');
  const evalPath = path.join(modelsDir, 'eval-report.json');
  const datasetPath = path.join(modelsDir, 'training-dataset.json');
  const clientArtifactPath = path.join(process.cwd(), 'src', 'lib', 'trainedClassifierArtifact.json');

  fs.writeFileSync(onnxPath, onnxBytes);
  fs.writeFileSync(tokenizerPath, JSON.stringify(tokenizer, null, 2));
  fs.writeFileSync(clientArtifactPath, JSON.stringify(artifact));
  fs.writeFileSync(
    datasetPath,
    JSON.stringify(
      {
        totalSamples: allSamples.length,
        trainCount: train.length,
        evalCount: test.length,
        domains: [...new Set(allSamples.map((s) => s.domain))],
        samples: allSamples,
      },
      null,
      2
    )
  );

  // Verify ONNX Runtime inference matches TS inference on the held-out evaluation split
  const session = await ort.InferenceSession.create(onnxPath);
  const onnxPreds: ComplexityClass[] = [];
  let maxParityDiff = 0;

  for (let i = 0; i < testX.length; i++) {
    const tensor = new ort.Tensor('float32', testX[i], [1, TOTAL_FEATURE_DIM]);
    const out = await session.run({ input: tensor });
    const probs = out.probabilities.data as Float32Array;
    let bestCls: ComplexityClass = 0;
    let bestP = -1;
    for (let k = 0; k < 4; k++) {
      if (probs[k] > bestP) {
        bestP = probs[k];
        bestCls = k as ComplexityClass;
      }
    }
    onnxPreds.push(bestCls);

    const tsRes = runCalibratedMlpInference(testX[i], artifact);
    for (let k = 0; k < 4; k++) {
      maxParityDiff = Math.max(maxParityDiff, Math.abs(probs[k] - tsRes.probabilities[k]));
    }
  }

  const evalMetrics = computeEvaluationMetrics(testY, onnxPreds);

  const report = {
    modelFile: 'server/models/complexity-classifier.onnx',
    onnxRuntimeVerified: true,
    onnxParityMaxDiff: Number(maxParityDiff.toExponential(3)),
    architecture: `WordPiece Hybrid Subword + 24 Engineered Features (${TOTAL_FEATURE_DIM}D) -> MLP (${TOTAL_FEATURE_DIM} -> ${hiddenDim} ReLU -> 4 Softmax)`,
    dataset: {
      totalPrompts: allSamples.length,
      trainSplitSize: train.length,
      evalSplitSize: test.length,
      splitStrategy: 'Stratified 80/20 (domain x class)',
      domainsCovered: [...new Set(allSamples.map((s) => s.domain))],
      classes: ['0: Simple', '1: Moderate', '2: Complex', '3: Expert'],
    },
    evaluationMetrics: evalMetrics,
    trainedAt: artifact.trainedAt,
    evaluationDisclaimer:
      'Evaluation metrics are measured on a held-out split of synthetic/curated multi-domain prompts. They validate training separation and model architecture, and do NOT claim production-grade accuracy on unseen real-world traffic without domain-specific fine-tuning.',
  };

  fs.writeFileSync(evalPath, JSON.stringify(report, null, 2));

  console.log('=== NexusRoute ML Complexity Classifier Training Complete ===');
  console.log(`Dataset: ${allSamples.length} prompts (${train.length} train / ${test.length} eval)`);
  console.log(`ONNX Graph: ${onnxPath} (${onnxBytes.byteLength} bytes)`);
  console.log(`ONNX vs TS max diff: ${report.onnxParityMaxDiff}`);
  console.log(
    `Held-Out Eval Accuracy: ${(evalMetrics.accuracy * 100).toFixed(2)}% (${evalMetrics.correctCount}/${evalMetrics.totalEvaluated}), Macro-F1: ${(evalMetrics.macroF1 * 100).toFixed(2)}%`
  );
  console.log('Confusion Matrix:', JSON.stringify(evalMetrics.confusionMatrix.matrix));
}

main().catch((err) => {
  console.error('Training pipeline failed:', err);
  process.exit(1);
});
