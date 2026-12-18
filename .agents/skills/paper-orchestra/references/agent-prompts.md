# PaperOrchestra Agent Contracts & Schemas

Extracted from `https://github.com/google-research/paper-orchestra` (`methods/prompts/*` and `autoraters/*`).

---

## 1. Outline Agent (`methods/prompts/outline_agent.py`)
* **Inputs:** `idea.md`, `experimental_log.md`, `template.tex`, `conference_guidelines.md`
* **Core Directives:**
  * **Plotting Plan (`plotting_plan`):**
    * `plot_type`: strictly `"plot"` or `"diagram"`.
    * `data_source`: strictly `"idea.md"`, `"experimental_log.md"`, or `"both"`.
    * `aspect_ratio`: one of `"1:1"`, `"1:4"`, `"2:3"`, `"3:2"`, `"3:4"`, `"4:1"`, `"4:3"`, `"4:5"`, `"5:4"`, `"9:16"`, `"16:9"`, `"21:9"`.
    * `figure_id`: semantic slug without the word `"Figure"` (e.g., `fig_framework_overview`).
  * **Research Graph Strategy (No Overlap):**
    * *Introduction:* Macro-level problem framing, hook, and problem gap strictly scoped to verified datasets/evaluations in `experimental_log.md` (10–20 papers).
    * *Related Work:* Micro-level technical comparisons against recent baselines/benchmarks.

---

## 2. Literature Review Agent (`methods/prompts/literature_review_agent.py` & `methods/agents/literature_review_agent.py`)
* **Discovery Pipeline:**
  * Concurrent search tasks using Semantic Scholar (`s2_title_search`) + web search verification -> deduplicated `unique_papers_registry` (`PaperData`: `citation_key`, `title`, `authors`, `venue`, `year`, `abstract`, `citation_count`, `journal`, `volume`, `pages`, `publication_date`).
* **Writer Rules:**
  * Fills **only** `Introduction` and `Related Work` in `template.tex`, leaving all other sections intact.
  * Cites exclusively from `collected_papers` / `citation_checklist`.
  * Enforces `cutoff_date` timeline separation and prohibits unsupported SOTA claims.

---

## 3. Section Writing Agent (`methods/prompts/section_writing_agent.py`)
* **Inputs:** `outline.json`, `idea.md`, `experimental_log.md`, `citation_map.json`, `conference_guidelines.md`, `figures_list`
* **Execution Rules:**
  * Preserves existing sections and preamble verbatim.
  * Formats all empirical tables using `booktabs` (`\toprule`, `\midrule`, `\bottomrule`) with exact values from `experimental_log.md`.
  * Grounded mathematical equations only when backed by `idea.md` / `experimental_log.md`.
  * Detailed ablation studies, qualitative analysis, limitations, and future work; tables/figures placed before Conclusion; Appendix placed after References on a new page.

---

## 4. Content Refinement Agent (`methods/prompts/content_refinement_agent.py`)
* **Outputs (Two ordered code blocks):**
  1. JSON worklog: `addressed_weaknesses`, `integrated_answers`, `actions_taken`.
  2. Full revised LaTeX source (no diffs/snippets).
* **Rule on New Experiments:** Never add or promise unexecuted experiments/ablations requested by reviewers if absent from `experimental_log.md`.

---

## 5. Format Agent (`methods/prompts/format_agent.py`)
* **Outputs (Two ordered code blocks):**
  1. JSON worklog: `critical_errors`, `minor_issues`, `actions_taken`.
  2. Full corrected, compilable LaTeX source.
* **Layout & Page Limit Guardrails:**
  * Prefer single-column `figure` and relative `width=1.0\linewidth` (never simultaneous fixed width & height).
  * Fix table overflows via `\small`/`\footnotesize`, header abbreviation, or `tabularx`.
  * Condense over-length manuscripts by cutting redundant adjectives, merging micro-paragraphs, and cautious vertical spacing adjustments—never delete core contributions, main results, Abstract, or Conclusion.

---

## 6. Automated Evaluation (`autoraters/`)
* `citation_f1.py`: Verifies citation precision/recall against valid keys.
* `lit_review_quality.py` / `sxs_lit_review_quality.py`: Rubrics for literature coverage, synthesis coherence, and comparative depth.
* `agent_review.py` & `sxs_paper_quality.py`: Automated simulated peer-review & pairwise manuscript evaluation.
