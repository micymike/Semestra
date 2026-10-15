/**
 * slide-spec.ts — STRICT deck spec (Zod): the contract between Stage A
 * (LLM planning) and Stage B (deterministic rendering).
 *
 * The planner asks the model for exactly this shape, validates with
 * `validateDeckSpec`, and retries once with the validation error fed back.
 * The renderer only ever receives a validated DeckSpec, so it never has to
 * guess — unknown shapes fail closed at the boundary, not mid-render.
 */
import { z } from 'zod';

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export const ThemeSchema = z.object({
  name: z.string().min(1).max(40),
  head_font: z.string().min(1).max(40).default('Cambria'),
  body_font: z.string().min(1).max(40).default('Calibri'),
  colors: z.object({
    dark: z.string().regex(HEX_COLOR, 'dark must be #RRGGBB'),
    light: z.string().regex(HEX_COLOR, 'light must be #RRGGBB'),
    primary: z.string().regex(HEX_COLOR, 'primary must be #RRGGBB'),
    secondary: z.string().regex(HEX_COLOR, 'secondary must be #RRGGBB'),
    accent: z.string().regex(HEX_COLOR, 'accent must be #RRGGBB'),
  }),
});

export const SlideTypeSchema = z.enum([
  'title',
  'objectives',
  'concept',
  'example',
  'comparison',
  'process',
  'stat',
  'chart',
  'check_understanding',
  'summary',
  'section',
]);

export const VisualKindSchema = z.enum(['icon', 'chart', 'diagram', 'stat']);

export const VisualSpecSchema = z.object({
  kind: VisualKindSchema,
  spec: z.record(z.string(), z.unknown()).default({}),
});

export const SlideSpecSchema = z.object({
  type: SlideTypeSchema,
  title: z.string().min(3).max(90),
  body: z.array(z.string().min(1).max(90)).max(5).default([]),
  visual: VisualSpecSchema.optional(),
  notes: z.string().min(10).max(1200).default(''),
});

export const DeckSpecSchema = z.object({
  title: z.string().min(3).max(120),
  audience_level: z.string().min(1).max(80),
  theme: ThemeSchema,
  slides: z.array(SlideSpecSchema).min(3).max(20),
});

export type DeckSpec = z.infer<typeof DeckSpecSchema>;
export type SlideSpec = z.infer<typeof SlideSpecSchema>;
export type DeckTheme = z.infer<typeof ThemeSchema>;

/** Slide-count requested by the student, clamped to configured bounds. */
export function clampSlideCount(requested: number, min: number, max: number): number {
  if (!Number.isFinite(requested)) return min;
  return Math.min(max, Math.max(min, Math.round(requested)));
}

function stripFences(text: string): string {
  const m = text.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
  if (m) return m[1].trim();
  return text.trim();
}

/**
 * Extract the first JSON object span from model output. Handles preamble
 * prose and fenced blocks. Returns null when no balanced object is found.
 */
export function extractJsonObject(text: string): string | null {
  if (!text) return null;
  const src = stripFences(text);
  const start = src.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  return null;
}

export interface ValidationResult {
  ok: boolean;
  deck?: DeckSpec;
  /** Human-readable error lines, fed back to the model on retry. */
  errors: string[];
}

/** Validate raw model output into a DeckSpec. Never throws. */
export function validateDeckSpec(rawText: string): ValidationResult {
  const json = extractJsonObject(rawText || '');
  if (!json) {
    return { ok: false, errors: ['No JSON object found in model output. Return ONLY the deck JSON.'] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e: any) {
    return { ok: false, errors: [`Deck JSON is not parseable: ${e?.message || e}. Return valid JSON with no trailing commas.`] };
  }
  const result = DeckSpecSchema.safeParse(parsed);
  if (result.success) return { ok: true, deck: result.data, errors: [] };
  const errors = result.error.issues.map((iss) => {
    const path = iss.path.length > 0 ? iss.path.join('.') : '(root)';
    return `${path}: ${iss.message}`;
  });
  return { ok: false, errors };
}
