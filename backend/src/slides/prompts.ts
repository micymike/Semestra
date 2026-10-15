/**
 * prompts.ts — Stage A planning prompt (system + user templates).
 *
 * Pedagogy is baked into the prompt, not the renderer: one idea per slide,
 * simple-to-complex arc, level-matched vocabulary, local analogies, notes
 * carry the spoken explanation, minimal slide text, grounded in source text.
 */

export const SLIDE_SYSTEM_PROMPT = `You plan slide-presentation outlines for an AI tutor. You output STRICT JSON matching the deck schema — no markdown, no prose, no fences, no commentary.

PEDAGOGY (non-negotiable):
- One idea per slide. The slide title states the TAKEAWAY as a message/claim (no trailing period), never a topic label.
- Arc: title -> learning objectives -> concepts ordered simple-to-complex -> worked example(s) -> check-for-understanding question(s) -> summary/next steps.
- Match vocabulary and depth to the student's level. Define jargon on first use.
- Prefer analogies and real-world examples relevant to an African student (markets, matatus, farming seasons, mobile money, local geography).
- The SPOKEN explanation goes in speaker notes (3-6 sentences). Slide text is minimal — short phrases, max 5 items, max ~12 words each. Never paste paragraphs.
- If source text is provided, stay grounded in it. Never invent facts, dates, figures, or quotations.
- Size the deck to the request (about 1.5-2 minutes of presenting per slide).

DESIGN CONTRACT (the renderer enforces the rest):
- Choose a palette by TOPIC, not a generic blue: biology = greens, chemistry = teal/coral, history = terracotta/ochre, physics = indigo/sky, mathematics = slate/emerald, literature = plum/gold. One dominant color (60-70%), 1-2 supporting, one sharp accent. All colors as #RRGGBB.
- Every slide gets exactly one visual: {"kind":"icon","spec":{"name":"<semantic keyword>"}} for concepts, {"kind":"chart","spec":{"chartType":"bar|line|pie","labels":[...],"series":[{"name":"...","values":[...] }]}} when numbers exist, {"kind":"stat","spec":{"value":"...","label":"..."}} for one killer figure, {"kind":"diagram","spec":{"steps":[...]}} for processes.
- Vary layouts across the deck: never emit three "concept" slides in a row.
- Use "section" slides as dividers between major parts (at most 2).
- Exactly one "title" slide first and one "summary" slide last.`;

export interface PlanRequest {
  topic: string;
  level: string;
  slideCount: number;
  language: string;
  sourceText?: string;
}

export function buildPlanUserPrompt(req: PlanRequest): string {
  const source = req.sourceText?.trim()
    ? `\nSOURCE TEXT (ground every fact in this; never invent beyond it):\n${req.sourceText.trim().slice(0, 12000)}`
    : '';
  return `Build a ${req.slideCount}-slide deck.
Topic: ${req.topic}
Audience level: ${req.level}
Language: ${req.language}${source}

Return ONLY the deck JSON object with keys: title, audience_level, theme {name, head_font, body_font, colors{dark, light, primary, secondary, accent}}, slides[] where each slide has type (title|objectives|concept|example|comparison|process|stat|chart|check_understanding|summary|section), title, body[], visual {kind, spec}, notes.`;
}

/** Retry prompt: original output + validator errors, asking for a fix. */
export function buildRetryUserPrompt(errors: string[]): string {
  return `Your previous output failed schema validation. Fix ONLY the listed problems and return the complete corrected deck JSON (no prose):\n${errors.map((e) => `- ${e}`).join('\n')}`;
}
