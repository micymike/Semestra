/**
 * slide-deck.ts — slide outline schema, generation prompt, and parser.
 *
 * Follows the marking/challenge protocol pattern: the model returns a fenced
 * JSON block, parseSlideDeck() extracts + validates + sanitizes it, and
 * parseSlideSegments() splits chat text into renderable text/slides parts so
 * decks persist inside ordinary chat messages (Supabase history included).
 *
 * Pure logic (no React Native imports) so it can be unit-tested with plain node.
 */

import { sanitizeTheme, type DeckTheme } from './slide-theme';

export const SLIDE_FENCE = 'slides';

export type SlideLayout =
  | 'title'
  | 'bullets'
  | 'two-column'
  | 'quote'
  | 'section'
  | 'stats'
  | 'steps';

export interface StatItem {
  value: string;
  label: string;
}

export interface StepItem {
  title: string;
  desc: string;
}

export interface DeckImage {
  url: string;
  alt: string;
  credit?: string;
}

export interface DeckSlide {
  layout: SlideLayout;
  title: string;
  subtitle?: string;
  /** Kicker/eyebrow line above the title (defaults per layout when omitted). */
  eyebrow?: string;
  /** 2-5 words from the title to render in the accent color. */
  highlight?: string;
  /** Text alignment override. Defaults: heroes/dividers/quotes/stats center, body left. */
  align?: 'left' | 'center';
  /** Concrete visual for the side image panel ("student desk night lamp"). */
  imageQuery?: string;
  /** Resolved stock photo (attached post-generation, never model-written). */
  image?: DeckImage;
  bullets?: string[];
  leftTitle?: string;
  leftBullets?: string[];
  rightTitle?: string;
  rightBullets?: string[];
  quote?: string;
  author?: string;
  stats?: StatItem[];
  steps?: StepItem[];
  notes?: string;
}

export interface SlideDeck {
  title: string;
  subtitle?: string;
  slides: DeckSlide[];
  /** User-pickable design (default: white + blue). Renderer + exporter read it. */
  theme?: DeckTheme;
}

export type SlideSegment = { type: 'text'; text: string } | { type: 'slides'; deck: SlideDeck };

const MIN_SLIDES = 3;
const MAX_SLIDES = 12;
const MAX_BULLETS = 5;
const MAX_BULLET_CHARS = 60;
const MAX_TITLE_CHARS = 120;

function cleanStr(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanBullets(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((b) => cleanStr(b, MAX_BULLET_CHARS))
    .filter((b) => b.length > 0)
    .slice(0, MAX_BULLETS);
}

const LAYOUTS: SlideLayout[] = ['title', 'bullets', 'two-column', 'quote', 'section', 'stats', 'steps'];

/**
 * Research-backed default alignment: heroes, dividers, quotes, and stat
 * callouts read best centered; body copy stays left-aligned for scanability.
 * An explicit per-slide `align` always wins.
 */
export function defaultSlideAlign(layout: SlideLayout): 'left' | 'center' {
  switch (layout) {
    case 'title':
    case 'section':
    case 'quote':
    case 'stats':
      return 'center';
    case 'bullets':
    case 'two-column':
    case 'steps':
    default:
      return 'left';
  }
}

function sanitizeSlide(raw: any): DeckSlide | null {
  if (!raw || typeof raw !== 'object') return null;
  const layout: SlideLayout = LAYOUTS.includes(raw.layout) ? raw.layout : 'bullets';
  const title = cleanStr(raw.title, MAX_TITLE_CHARS);
  if (!title) return null;

  const slide: DeckSlide = { layout, title };
  const subtitle = cleanStr(raw.subtitle, MAX_TITLE_CHARS);
  if (subtitle) slide.subtitle = subtitle;
  const eyebrow = cleanStr(raw.eyebrow, 60);
  if (eyebrow) slide.eyebrow = eyebrow;
  const highlight = cleanStr(raw.highlight, 60);
  if (highlight) slide.highlight = highlight;
  if (raw.align === 'left' || raw.align === 'center') slide.align = raw.align;
  const imageQuery = cleanStr(raw.imageQuery, 80).replace(/^["']|["']$/g, '');
  if (imageQuery) slide.imageQuery = imageQuery;
  if (raw.image && typeof raw.image === 'object') {
    const url = typeof raw.image.url === 'string' ? raw.image.url.trim() : '';
    // Model must never supply URLs (prompt forbids it) — accept only https so
    // a jailbroken outline can't inject tracking or file URLs.
    if (/^https:\/\//i.test(url) && url.length <= 500) {
      slide.image = {
        url,
        alt: cleanStr(raw.image.alt, 120) || title,
        credit: cleanStr(raw.image.credit, 120) || undefined,
      };
    }
  }

  const bullets = cleanBullets(raw.bullets);
  if (bullets.length > 0) slide.bullets = bullets;

  if (layout === 'two-column') {
    const lt = cleanStr(raw.leftTitle, 80);
    const rt = cleanStr(raw.rightTitle, 80);
    const lb = cleanBullets(raw.leftBullets);
    const rb = cleanBullets(raw.rightBullets);
    if (lt) slide.leftTitle = lt;
    if (lb.length > 0) slide.leftBullets = lb;
    if (rt) slide.rightTitle = rt;
    if (rb.length > 0) slide.rightBullets = rb;
    // A two-column slide with no columns is just bullets.
    if (!slide.leftTitle && !slide.leftBullets && !slide.rightTitle && !slide.rightBullets) {
      slide.layout = 'bullets';
    }
  }

  if (layout === 'quote') {
    const quote = cleanStr(raw.quote, 280);
    if (!quote && bullets.length === 0) return null;
    if (quote) slide.quote = quote;
    const author = cleanStr(raw.author, 80);
    if (author) slide.author = author;
  }

  if (layout === 'stats') {
    const items = Array.isArray(raw.stats) ? raw.stats : [];
    const stats = items
      .map((s: any) => ({
        value: cleanStr(s?.value, 40),
        label: cleanStr(s?.label, 80),
      }))
      .filter((s) => s.value.length > 0 && s.label.length > 0)
      .slice(0, 4);
    if (stats.length < 2) return null;
    slide.stats = stats;
  }

  if (layout === 'steps') {
    const items = Array.isArray(raw.steps) ? raw.steps : [];
    const steps = items
      .map((s: any) => ({
        title: cleanStr(s?.title, 80),
        desc: cleanStr(s?.desc, 140),
      }))
      .filter((s) => s.title.length > 0)
      .slice(0, 5);
    if (steps.length < 2) return null;
    slide.steps = steps;
  }

  const notes = cleanStr(raw.notes, 300);
  if (notes) slide.notes = notes;
  return slide;
}

/** Validate + sanitize a parsed JSON value into a SlideDeck, or null. */
export function sanitizeDeck(raw: any): SlideDeck | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = cleanStr(raw.title, MAX_TITLE_CHARS);
  if (!title || !Array.isArray(raw.slides)) return null;

  const slides = raw.slides
    .map(sanitizeSlide)
    .filter((s): s is DeckSlide => s !== null)
    .slice(0, MAX_SLIDES);

  if (slides.length < MIN_SLIDES) return null;

  const deck: SlideDeck = { title, slides };
  const subtitle = cleanStr(raw.subtitle, MAX_TITLE_CHARS);
  if (subtitle) deck.subtitle = subtitle;
  const theme = sanitizeTheme(raw.theme);
  if (theme) deck.theme = theme;
  return deck;
}

/** Pull the first fenced ```slides JSON block out of model output. */
function extractFence(text: string): string | null {
  const fence = new RegExp('```' + SLIDE_FENCE + '\\s*\\n([\\s\\S]*?)```', 'i');
  const m = text.match(fence);
  if (m) return m[1].trim();
  // Fallback: generic json fence, then bare { ... } span.
  const jsonFence = text.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
  if (jsonFence) return jsonFence[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) return text.slice(start, end + 1);
  return null;
}

/** Parse model output into a SlideDeck. Never throws — null on failure. */
export function parseSlideDeck(text: string): SlideDeck | null {
  if (!text) return null;
  try {
    const raw = extractFence(text);
    if (!raw) return null;
    return sanitizeDeck(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * Split chat content into text/slides segments (mirrors parseMarkingSegments).
 * Returns null when there is no deck block, so callers can fall through.
 */
export function parseSlideSegments(content: string): SlideSegment[] | null {
  if (!content || content.indexOf('```' + SLIDE_FENCE) === -1) return null;
  const fence = new RegExp('```' + SLIDE_FENCE + '\\s*\\n([\\s\\S]*?)```', 'i');
  const segments: SlideSegment[] = [];
  let rest = content;
  let m: RegExpExecArray | null;

  // fresh regex per call state — use exec loop on the remaining string
  const re = new RegExp(fence.source, fence.flags);
  while ((m = re.exec(rest)) !== null) {
    const before = rest.slice(0, m.index).trim();
    if (before) segments.push({ type: 'text', text: before });
    try {
      const deck = sanitizeDeck(JSON.parse(m[1].trim()));
      if (deck) segments.push({ type: 'slides', deck });
      else if (m[0].trim()) segments.push({ type: 'text', text: m[0].trim() });
    } catch {
      segments.push({ type: 'text', text: m[0].trim() });
    }
    rest = rest.slice(m.index + m[0].length);
    // guard against zero-length progress
    if (m[0].length === 0) break;
  }
  const after = rest.trim();
  if (after) segments.push({ type: 'text', text: after });
  if (!segments.some((s) => s.type === 'slides')) return null;
  return segments;
}

/** "make it 8 slides" → 8 (clamped 3–12, default 6). */
export function parseSlideCount(text: string): number {
  const m = (text || '').match(/(\d{1,2})\s*-?\s*slides?/i);
  if (!m) return 6;
  const n = parseInt(m[1], 10);
  if (Number.isNaN(n)) return 6;
  return Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, n));
}

/** Strip slide-count scaffolding so it doesn't pollute the topic. */
export function stripSlideCount(text: string): string {
  return (text || '').replace(/(\d{1,2})\s*-?\s*slides?/gi, ' ').replace(/\s+/g, ' ').trim();
}

/** "make me 8 slides about mitosis" → "mitosis". Never returns empty. */
export function extractDeckTopic(text: string): string {
  let t = stripSlideCount(text || '');
  t = t.replace(/^(please\s+)?(make|create|generate|build|give|produce|prepare|design)\s+(me|us)?\s*/i, '');
  t = t.replace(/^(a|an|some|my)\b\s*/i, '');
  t = t.replace(/^(slide deck|slides?|slide presentation|powerpoint|pptx?|presentation|deck)\s*(about|on|for|of|covering|regarding)?\s*/i, '');
  t = t.replace(/^(about|on|for|of)\s+/i, '');
  t = t.trim();
  return t || (text || '').trim() || 'Untitled';
}

export function buildSlideDeckPrompt(topic: string, slideCount: number, context?: string): string {
  const ctx = context && context.trim() ? `\nUse this course material as the source of truth:\n${context.trim().slice(0, 6000)}` : '';
  return `You create slide-presentation outlines for university students. Topic: "${topic}".${ctx}

Return ONLY one fenced block, no other text:

\`\`\`slides
{
  "title": "<deck title, max 8 words>",
  "subtitle": "<one-line subtitle, optional>",
  "slides": [
    { "layout": "title", "title": "<deck title>", "subtitle": "<subtitle>", "highlight": "<2-4 words of the title to emphasize>", "notes": "<presenter opener, 1-2 sentences>" },
    { "layout": "bullets", "title": "<slide title as a takeaway>", "eyebrow": "<kicker, 1-3 words>", "bullets": ["<short point>", "..."], "notes": "<1-2 sentence speaker note>" },
    { "layout": "two-column", "title": "<comparison title>", "leftTitle": "<left head>", "leftBullets": ["..."], "rightTitle": "<right head>", "rightBullets": ["..."], "notes": "<note>" },
    { "layout": "quote", "title": "<context title>", "quote": "<key quote or definition>", "author": "<source, optional>", "notes": "<note>" },
    { "layout": "stats", "title": "<numbers that matter>", "stats": [{ "value": "<figure or date>", "label": "<what it means>" }], "notes": "<note>" },
    { "layout": "steps", "title": "<how it happens>", "steps": [{ "title": "<step name>", "desc": "<one-line explanation>" }], "notes": "<note>" },
    { "layout": "section", "title": "<Part 2: ...>", "notes": "<transition line>" }
  ]
}
\`\`\`

RULES — professional slide craft (5/5/5, hierarchy, whitespace):
- Exactly ${slideCount} slides: slide 1 uses "title" layout, the last content slide should be a takeaway/recap, and include at least one "section" divider when ${slideCount} >= 6.
- One clear purpose per slide — a single idea the presenter can state in one sentence. Never crowd two topics onto one slide.
- Action titles: each title STATES the takeaway (e.g. "Mitosis splits one cell into two"), max 8 words, never a bare topic label.
- 5/5/5 discipline: max 5 bullets per slide, max 6 words per bullet. Cut ruthlessly — detail belongs in "notes", not on the slide.
- Visual variety: never place two "bullets" slides back-to-back. Use "stats" for figures, dates, and quantities; "steps" for processes and sequences; "two-column" for comparisons; "quote" (at most once) for the single most quotable definition.
- Emphasis: set "highlight" to 2-4 words copied EXACTLY from the title (the key term). Set "eyebrow" to a 1-3 word kicker when it adds context. Never specify colors — the renderer applies the reader's theme.
- Visuals: set "imageQuery" (3-6 concrete, photographable words, e.g. "student desk night lamp") ONLY on the title slide and up to 2 key "bullets" slides; omit it everywhere else. Concrete nouns and scenes only — never text, diagrams, charts, or logos. Never invent URLs.
- Every slide has "notes": 1-2 sentences the presenter actually says.
- Plain text only inside JSON (no markdown, no LaTeX) — escape double quotes.
- Valid JSON only. No trailing commas. No text outside the fence.`;
}

export function buildReportPrompt(topic: string, context?: string): string {
  const ctx = context && context.trim() ? `\nGround the report in this course material:\n${context.trim().slice(0, 8000)}` : '';
  return `You write structured study reports for university students. Topic: "${topic}".${ctx}

Return the report as Markdown with this exact structure:

# <Report title>
<One-paragraph executive summary>

## Key Findings
- <finding>
- <finding>
- <finding>

## <Section heading>
<2-4 paragraphs or bullets with the substance>

## <Section heading>
<2-4 paragraphs or bullets with the substance>

| <Column> | <Column> |
|---|---|
| <cell> | <cell> |

## Conclusion
<Closing paragraph with takeaways>

RULES:
- 3-5 ## sections plus Key Findings and Conclusion. A comparison table where it genuinely helps (at most one).
- Substantive and specific to the topic — definitions, mechanisms, examples, dates/figures where relevant.
- Markdown only: #, ##, bullets, **bold**, tables. No LaTeX, no code fences, no preamble before the # title.`;
}
