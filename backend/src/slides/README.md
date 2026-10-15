# Slides engine — AI-generated .pptx pipeline

Three stages, matching the industry playbook (Gamma/Copilot: prompt →
outline → themed slides → edit → editable PPTX):

| Stage | Module | What happens |
|---|---|---|
| A. Content planning | `planner.service.ts` + `prompts.ts` + `slide-spec.ts` | LLM returns STRICT deck JSON. Validated with Zod; on failure the validator errors are fed back and the model gets exactly ONE retry. |
| B. Rendering | `theme.ts` + `renderer/` | Deterministic code, no LLM. One function per slide type, topic-based palettes, safe fonts (Cambria/Calibri), slide masters, sections. |
| C. QA loop | `qa.ts` | Structural OOXML check (mandatory) → render to JPEGs via LibreOffice **if installed** → vision-LLM defect check → spec patches (shorten/split) → max 2 iterations → ship. |

`POST /slides {topic, level, slides, language}` → `{ success, url, … }`
(`slides.service.ts` orchestrates plan → render → QA → R2 upload.)

## Request

```json
{
  "topic": "Explain photosynthesis, Form 2",
  "level": "Form 2",
  "slides": 10,
  "language": "English",
  "sourceText": "optional grounding text",
  "unitId": "optional"
}
```

Auth: `Authorization: Bearer <supabase-jwt>` (same as `/ai/*`).

## Design rules enforced by the renderer

- `pres.layout = "WIDE169"` (10" × 5.625") set BEFORE adding slides.
- Palette by TOPIC (biology greens, chemistry teal/coral, history terracotta…),
  never generic blue. Dark title/summary, light content. One motif: white glyph
  on an accent disc, on every slide.
- Typography: Cambria headings / Calibri body. Title 36–44 bold, section
  20–24 bold, body 14–16, captions 10–12. Never below 14/10 — cut or split.
- 0.5" margins, left body, centered titles, no trailing periods on titles.
- Forbidden and never emitted: accent lines/bars, single-side card borders,
  text-only bullet slides, repeated identical layouts, cream backgrounds.

## pptxgenjs gotchas handled

Hex without `#`, fresh option objects per call, non-negative shadow offsets,
`charSpacing`, per-item `bullet` + `breakLine` + `paraSpaceAfter`, one
instance per file, `rectRadius` only on `ROUNDED_RECTANGLE`, no gradient
fills, `isTextBox: true`, `margin: 0` on aligned boxes, native `addChart`
(title, data labels, theme `chartColors`, `dataLabelPosition: 'ctr'`),
icons via react-icons → SVG → sharp ≥256px PNG data URIs, `&` never appears
unescaped (all text goes through text runs).

Deviations from the reference spec (v4 API reality):
- `defineSlideMaster` carries no custom scheme table in pptxgenjs v4, so every
  painter uses explicit theme hex — visually identical, host-independent.
- Placeholder types are limited to `title|body|pic|chart|tbl|media`
  (no `ctrTitle`); centering is done with `align: 'center'`.

## Visual QA requirements (production)

Install LibreOffice + poppler for the full loop:

```bash
apt-get install -y libreoffice poppler-utils
```

Without them the endpoint still ships after structural QA
(`visualChecked: false`), unless `SLIDES_REQUIRE_VISUAL_QA=1`.

## Config (env, all optional)

| Var | Default | Meaning |
|---|---|---|
| `SLIDES_MIN` / `SLIDES_MAX` / `SLIDES_DEFAULT` | 3 / 12 / 6 | deck size bounds |
| `SLIDES_PLAN_MAX_TOKENS` | 8000 | planner budget cap |
| `SLIDES_TOKENS_PER_SLIDE` | 700 | budget scaling |
| `SLIDES_QA_ITERATIONS` | 2 | fix-loop cap |
| `SLIDES_SOFFICE_TIMEOUT_MS` | 120000 | render timeout |
| `SLIDES_VISION_TIMEOUT_MS` | 60000 | vision call timeout |
| `SLIDES_REQUIRE_VISUAL_QA` | false | fail when binaries missing |
| `SLIDES_SIMPLE_FALLBACK` | true | typographic deck on render failure |
| `SLIDES_R2_PREFIX` | slides | (reserved) key prefix |

## Tests

```bash
npm test -- src/slides
```

- `slide-spec.spec.ts` — schema accept/reject, fence extraction, clamping
- `planner.spec.ts` — first-valid, retry-with-errors, double-failure throws
- `renderer.spec.ts` — golden path (all types incl. real chart XML), fallback
- `qa.spec.ts` — split/trim fixes, loop bounds, skip-without-binaries
