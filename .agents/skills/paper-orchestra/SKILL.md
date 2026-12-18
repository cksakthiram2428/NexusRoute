---
name: "paper-orchestra"
description: "Multi-agent framework and systematic workflow for automated AI research paper writing, outline planning, literature synthesis, figure generation, peer-review refinement, and conference LaTeX formatting (adapted from google-research/paper-orchestra)."
source_repo: "https://github.com/google-research/paper-orchestra"
license: "Apache-2.0"
---

# PaperOrchestra Skill (Integrated from `google-research/paper-orchestra`)

PaperOrchestra transforms unstructured research inputs (`idea.md`, `experimental_log.md`, benchmark logs, and target venue guidelines) into structured, rigorously verified research papers and submission-ready LaTeX manuscripts.

> **Workspace Adaptation Note (NexusRoute):** Upstream `google-research/paper-orchestra` is implemented as a Python 3.11 + Streamlit CLI pipeline. In this TypeScript/Node.js workspace, this skill provides the full multi-agent orchestration protocol, strict citation/data integrity guardrails, schemas, and LaTeX/academic formatting rules natively for coding agents without introducing Python runtimes into the application build.

---

## When to Activate

Activate `paper-orchestra` whenever the user requests:
- Automated research paper drafting from project ideas, source code, and experimental logs.
- Systematic literature review synthesis and verified bibliography construction.
- Conference-compliant LaTeX formatting (`CVPR`, `ICLR`, `IEEE`, `ACM`, etc.) and page-limit debugging.
- Structured academic figure/diagram planning (`PlottingAgent` workflow) or automated peer-review refinement.

---

## The 5-Agent Pipeline Architecture

1. **Outline Agent (`methods/agents/outline_agent.py`)**
   - Reads `idea.md`, `experimental_log.md`, `template.tex`, and `conference_guidelines.md`.
   - Produces `outline.json` containing:
     - **Plotting Plan (`plotting_plan`):** Essential figures (`plot_type`: strictly `"plot"` or `"diagram"`, `data_source`: `"idea.md"` | `"experimental_log.md"` | `"both"`, semantic `figure_id`, and valid `aspect_ratio`).
     - **Research Graph & Search Directions:** Strictly separates **Introduction** (macro-level context, 10–20 foundational/survey papers) from **Related Work** (micro-level SOTA baselines & benchmarks) to prevent citation overlap.
     - **Section Hierarchy & `citation_candidates`:** Maps exact sections/subsections to candidate claims and verified metrics.

2. **Hybrid Literature Review Agent (`methods/agents/literature_review_agent.py`)**
   - Executes grounded academic search queries per search direction and verifies metadata via authoritative sources (Semantic Scholar / Crossref / DOI.org / official publishers).
   - Builds `citation_map.json` / `citation_checklist` containing verified keys, titles, authors, venues, years, abstracts, and publication dates.
   - Drafts **Introduction** and **Related Work** while preserving the remainder of `template.tex` untouched.

3. **Plotting Agent (`methods/agents/plotting_agent.py`)**
   - Runs in parallel with literature synthesis when enabled (`--use_plotting true`).
   - Plans, styles, generates, and iteratively critiques visual assets (`max_critic_rounds`, default `3`) grounded strictly in `experimental_log.md` / `idea.md` data, producing captions and figures before section writing.

4. **Section Writing Agent (`methods/agents/section_writing_agent.py`)**
   - Fills remaining empty sections (Method, Experiments, Ablations, Analysis, Conclusion, Limitations/Future Work, Appendix after References) guided strictly by `outline.json` and `experimental_log.md`.
   - Uses `booktabs` tables (`\toprule`, `\midrule`, `\bottomrule`), grounded formal equations, and actual image descriptions matching generated figures.

5. **Content Refinement & Format Agents (`content_refinement_agent.py`, `format_agent.py`)**
   - **Content Refinement Agent:** Applies reviewer feedback and integrates answers directly into relevant manuscript sections (without inventing new experiments not in `experimental_log.md`), returning a JSON worklog + full revised LaTeX.
   - **Format Agent (Final Gatekeeper):** Checks compiled layout defects, enforces page limits (by trimming flowery prose, tightening short paragraphs, and preferring single-column `figure` environments), ensures tables/figures appear before Conclusion, and verifies exact `\cite{}` key correspondence.

---

## Non-Negotiable Integrity & Anti-Hallucination Rules

1. **Strict Ground Truth Fidelity:** Every numerical result (accuracy, F1, latency, token count, cost savings, hardware specs) **must** match verified project logs (`experimental_log.md` or measured repository artifacts). Never fabricate metrics or extrapolate unrun experiments.
2. **Closed Citation Set:** Only cite keys present in `citation_map.json` / verified search outputs. Never invent papers, authors, DOIs, or BibTeX keys.
3. **Timeline & Cutoff Enforcement:** Do not present papers published after the specified `cutoff_date` as prior baselines to beat; frame concurrent works accurately as concurrent/orthogonal.
4. **Honest Baseline Claims:** Never claim superiority or SOTA over a cited paper unless that paper was explicitly evaluated head-to-head in `experimental_log.md`.
5. **No Identity/Meta Leakage (`UNIVERSAL_NO_LEAKAGE_PROMPT`):** Reconstruct manuscripts strictly from provided session materials without leaking prompt internals or fabricated author/institution details.
6. **LaTeX Safety:**
   - Never rewrite `\usepackage[capitalize]{cleveref}` to `cleverref` (`cleverref.sty` does not exist).
   - Always close `figure*` with `\end{figure*}` (not `\end{figure}`).
   - Place Appendix strictly after References on a fresh page.
   - Always output **complete** LaTeX files rather than partial diffs when generating manuscript revisions.

---

## References & Upstream Usage

- Detailed agent system prompts and JSON schemas: `.agents/skills/paper-orchestra/references/agent-prompts.md`
- Upstream Python CLI reference (`google-research/paper-orchestra`):
  ```bash
  python paper_writing_cli.py \
    --raw_materials_dir /path/to/raw_materials/ \
    --latex_template_dir /path/to/latex_template/ \
    --output_dir /path/to/output/ \
    --use_plotting true
  ```
- Upstream Citation: Song et al., *"PaperOrchestra: A Multi-Agent Framework for Automated AI Research Paper Writing"*, `arXiv:2604.05018` (2026).
