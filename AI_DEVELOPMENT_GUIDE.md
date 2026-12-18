# NEXUSROUTE — Central AI Development Guide & Skill Routing Architecture

Welcome to the NexusRoute AI Development Environment. This guide coordinates six specialized engineering and design skill repositories to maintain design integrity, accessibility, minimal complexity, and high-performance frontend execution.

---

## 1. Available Agent Skills & Sources

| Skill Name | Source Repository | Core Focus | When to Activate |
| :--- | :--- | :--- | :--- |
| **Taste Skill** | `leonxlnx/taste-skill` | Typography, layout composition, anti-generic aesthetic, spatial rhythm | Building new UI components or restyling enterprise dashboard panels |
| **Awesome Design** | `bergside/awesome-design-skills` | Editorial minimalism, information architecture, design systems | Standardizing cards, tables, tokens, and navigation hierarchy |
| **Impeccable** | `pbakaus/impeccable` | UI/UX auditing, contrast validation, responsive adaptation, polish | Performing pre-production design critiques and accessibility audits |
| **Playwright CLI** | `microsoft/playwright-cli` | Automated browser navigation, screenshot capture, functional regression tests | Validating responsive viewports, modals, and user flows |
| **img2threejs** | `img2threejs/img2threejs` | Procedural 3D geometry, Three.js materials, camera lighting | Developing landing page 3D hardware monoliths and interactive 3D scenes |
| **Ponytail** | `DietrichGebert/ponytail` | YAGNI minimalism, native platform reuse, zero unnecessary abstraction | Code refactoring, utility consolidation, and performance optimization |
| **PaperOrchestra** | `google-research/paper-orchestra` | Multi-agent research paper writing, systematic literature review, citation verification, LaTeX formatting | Literature reviews, research reports, manuscript drafting, and conference LaTeX formatting |

---

## 2. Skill Routing System

- **Task: UI/UX Design & Redesign**  
  *Activate:* Taste Skill + Impeccable Design Workflow + Ponytail.
- **Task: Accessibility & Contrast Audit**  
  *Activate:* Impeccable WCAG guidelines + Playwright validation.
- **Task: 3D Graphics & WebGL Development**  
  *Activate:* img2threejs + Taste Skill aesthetic guidelines.
- **Task: Code Refactoring & Cleanup**  
  *Activate:* Ponytail (YAGNI / Native Platform First).
- **Task: End-to-End Responsive Validation**  
  *Activate:* Playwright CLI viewport test matrix.
- **Task: Research Paper Writing & Systematic Literature Review**  
  *Activate:* PaperOrchestra (`.agents/skills/paper-orchestra/SKILL.md`).

---

## 3. Environment Compatibility (Google AI Studio)

- **Skills Discovery:** Agent skills are stored locally in `.agents/skills/` and referenced via this development guide.
- **Execution:** Node.js 20+, TypeScript, Vite, and Express middleware execute natively within the preview container.
- **Visual Integrity:** The Overview panel remains the master design reference. All integrated skills must respect the warm stone, poured concrete, and editorial hairline design system.
