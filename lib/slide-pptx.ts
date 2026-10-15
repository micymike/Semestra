/**
 * slide-pptx.ts — render a SlideDeck to a real editable .pptx (OOXML) with
 * pptxgenjs, then hand it to the platform delivery pipeline (share sheet on
 * native, download on web — same as the essay PDF export).
 *
 * Design comes from lib/slide-theme (user-pickable accent, white default),
 * shared with the in-app renderer so export matches Canvas 1:1. Professional
 * rules applied: 32pt+ headlines, 18pt+ body, centered heroes/dividers,
 * left body, kickers, accent-word highlights, bottom whitespace.
 *
 * RN notes: only text/shapes are used (no SVG images, which need DOM canvas)
 * and output goes through write({ outputType: 'base64' }) — no Blob/anchor
 * code paths. The library loads lazily via require() so app startup never
 * pays for it; every failure surfaces as a thrown Error for the UI.
 */

import type PptxGenJS from 'pptxgenjs';
import type { DeckSlide, SlideDeck } from './slide-deck';
import { defaultSlideAlign } from './slide-deck';
import {
  pptxColor,
  splitHighlight,
  themeFor,
  type DeckTheme,
  type ThemeColors,
} from './slide-theme';

declare const require: any;

const TITLE_FONT = 'Calibri';

function C(t: ThemeColors) {
  return {
    bg: pptxColor(t.bg),
    bgDim: pptxColor(t.bgDim),
    ink: pptxColor(t.ink),
    muted: pptxColor(t.muted),
    line: pptxColor(t.line),
    accent: pptxColor(t.accent),
  };
}

/** base64 → bytes without atob (which may not exist in RN/Hermes). */
function base64ToUint8(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Map<string, number>();
  for (let i = 0; i < chars.length; i++) lookup.set(chars[i], i);
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((clean.length * 3) / 4 - pad);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup.get(clean[i]) ?? 0;
    const b = lookup.get(clean[i + 1]) ?? 0;
    const c = lookup.get(clean[i + 2]) ?? 0;
    const d = lookup.get(clean[i + 3]) ?? 0;
    out[o++] = (a << 2) | (b >> 4);
    if (o < out.length) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (o < out.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out;
}

/** bytes → base64 without btoa (chunked to avoid call-stack limits). */
function uint8ToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[(b0 >> 2) & 0x3f];
    out += chars[((b0 & 3) << 4) | ((b1 >> 4) & 0xf)];
    out += i + 1 < bytes.length ? chars[((b1 & 0xf) << 2) | ((b2 >> 6) & 0x3)] : '=';
    out += i + 2 < bytes.length ? chars[b2 & 0x3f] : '=';
  }
  return out;
}

/** Fetch a remote photo to a pptxgenjs data URI. Null on any failure. */
async function fetchImageDataUri(url: string, timeoutMs = 15000): Promise<string | null> {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const b64 = uint8ToBase64(new Uint8Array(buf));
      if (!b64) return null;
      const mime = /\.png(\?|#|$)/i.test(url)
        ? 'image/png'
        : /\.gif(\?|#|$)/i.test(url)
          ? 'image/gif'
          : /\.webp(\?|#|$)/i.test(url)
            ? 'image/webp'
            : 'image/jpeg';
      return `data:${mime};base64,${b64}`;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/** Right-side cover panel shared by image slides (both painters below). */
function paintImagePanel(slide: any, imgDataUri: string): void {
  try {
    slide.addImage({
      data: imgDataUri,
      x: 8.55, y: 0.35, w: 4.08, h: 6.8,
      sizing: { type: 'cover', w: 4.08, h: 6.8 },
    });
  } catch {
    // a broken image must never fail the export
  }
}

/** Title with the highlight phrase in accent ("Welcome to Semestra"). */
function titleRuns(
  title: string,
  highlight: string | undefined,
  fontSize: number,
  c: ReturnType<typeof C>,
  align: 'left' | 'center',
): any[] {
  const [before, match, after] = splitHighlight(title, highlight);
  const base = { fontSize, color: c.ink, fontFace: TITLE_FONT, bold: true };
  if (!match) return [{ text: title, options: { ...base, align } }];
  return [
    { text: before, options: { ...base, align } },
    { text: match, options: { fontSize, color: c.accent, fontFace: TITLE_FONT, bold: true, align } },
    { text: after, options: { ...base, align } },
  ];
}

/** Bullets with accent-colored markers (pptxgenjs text runs). */
function bulletRuns(bullets: string[], c: ReturnType<typeof C>, fontSize = 20): any[] {
  const out: any[] = [];
  bullets.forEach((b, i) => {
    if (i > 0) out.push({ text: '\n', options: { fontSize, fontFace: TITLE_FONT } });
    out.push({ text: '\u2022  ', options: { fontSize, color: c.accent, fontFace: TITLE_FONT } });
    out.push({ text: b, options: { fontSize, color: c.ink, fontFace: TITLE_FONT } });
  });
  return out;
}

function addNotes(slide: any, notes?: string): void {
  if (notes) {
    try {
      slide.addNotes(notes);
    } catch {
      // notes are a nice-to-have; never fail the export for them
    }
  }
}

function alignOf(s: DeckSlide): 'left' | 'center' {
  return s.align ?? defaultSlideAlign(s.layout);
}

function kicker(slide: any, text: string, c: ReturnType<typeof C>, align: 'left' | 'center'): void {
  slide.addText(text.toUpperCase(), {
    x: 0.7, y: 0.4, w: 11.9, h: 0.4, align,
    fontSize: 13, bold: true, color: c.accent, fontFace: TITLE_FONT, charSpacing: 2,
  });
}

function paintTitleSlide(pres: PptxGenJS, deck: SlideDeck, c: ReturnType<typeof C>, img?: string | null): void {
  const slide: any = pres.addSlide();
  slide.background = { color: c.bg };
  const tw = img ? 7.2 : 11.5;
  slide.addText(deck.subtitle ? deck.subtitle.toUpperCase() : 'SEMESTRA  STUDY  DECK', {
    x: 0.9, y: 1.9, w: tw, h: 0.5, align: 'left',
    fontSize: 14, bold: true, color: c.accent, fontFace: TITLE_FONT, charSpacing: 3,
  });
  slide.addText(titleRuns(deck.title, undefined, 44, c, 'left'), {
    x: 0.9, y: 2.5, w: tw, h: 2.2, valign: 'top',
  });
  slide.addShape('rect', { x: 0.9, y: 4.9, w: 1.2, h: 0.1, fill: { color: c.accent }, line: { color: c.accent } });
  slide.addText('Made with Semestra AI Tutor', {
    x: 0.9, y: 6.7, w: tw, h: 0.4, fontSize: 12, color: c.muted, fontFace: TITLE_FONT,
  });
  if (img) paintImagePanel(slide, img);
}

function paintSectionSlide(pres: PptxGenJS, s: DeckSlide, c: ReturnType<typeof C>): void {
  const slide: any = pres.addSlide();
  slide.background = { color: c.bgDim };
  slide.addShape('rect', { x: 6.15, y: 2.1, w: 1.0, h: 0.12, fill: { color: c.accent }, line: { color: c.accent } });
  slide.addText(titleRuns(s.title, s.highlight, 38, c, 'center'), {
    x: 1.0, y: 2.5, w: 11.33, h: 1.8, valign: 'top',
  });
  if (s.subtitle) {
    slide.addText(s.subtitle, {
      x: 1.0, y: 4.4, w: 11.33, h: 0.8, align: 'center',
      fontSize: 18, color: c.muted, fontFace: TITLE_FONT,
    });
  }
  addNotes(slide, s.notes);
}

function paintBulletsSlide(pres: PptxGenJS, s: DeckSlide, c: ReturnType<typeof C>, img?: string | null): void {
  const slide: any = pres.addSlide();
  const align = alignOf(s);
  slide.background = { color: c.bg };
  const tw = img ? 7.3 : 11.9;
  if (s.subtitle) kicker(slide, s.subtitle, c, align);
  else if (s.eyebrow) kicker(slide, s.eyebrow, c, align);
  slide.addText(titleRuns(s.title, s.highlight, 32, c, align), {
    x: 0.7, y: s.subtitle || s.eyebrow ? 0.85 : 0.5, w: tw, h: 1.2, valign: 'top',
  });
  slide.addShape('rect', {
    x: align === 'center' ? 6.2 : 0.7, y: 2.0, w: 0.9, h: 0.08,
    fill: { color: c.accent }, line: { color: c.accent },
  });
  if (s.bullets && s.bullets.length > 0) {
    slide.addText(bulletRuns(s.bullets, c, 20), { x: 0.7, y: 2.35, w: tw, h: 4.6, valign: 'top', align });
  }
  if (img) paintImagePanel(slide, img);
  addNotes(slide, s.notes);
}

function paintTwoColumnSlide(pres: PptxGenJS, s: DeckSlide, c: ReturnType<typeof C>): void {
  const slide: any = pres.addSlide();
  const align = alignOf(s);
  slide.background = { color: c.bg };
  kicker(slide, s.eyebrow ?? 'Comparison', c, align);
  slide.addText(titleRuns(s.title, s.highlight, 32, c, align), {
    x: 0.7, y: 0.85, w: 11.9, h: 1.1, valign: 'top',
  });
  const cols = [
    { title: s.leftTitle, bullets: s.leftBullets, x: 0.7 },
    { title: s.rightTitle, bullets: s.rightBullets, x: 6.85 },
  ];
  for (const col of cols) {
    slide.addShape('roundRect', {
      x: col.x, y: 2.1, w: 5.8, h: 4.8, rectRadius: 0.12,
      fill: { color: c.bgDim }, line: { color: c.line },
    });
    let y = 2.45;
    if (col.title) {
      slide.addText(col.title, {
        x: col.x + 0.4, y, w: 5.0, h: 0.6, align,
        fontSize: 18, bold: true, color: c.accent, fontFace: TITLE_FONT,
      });
      y += 0.65;
    }
    if (col.bullets && col.bullets.length > 0) {
      slide.addText(bulletRuns(col.bullets, c, 18), { x: col.x + 0.4, y, w: 5.0, h: 3.9, valign: 'top', align });
    }
  }
  addNotes(slide, s.notes);
}

function paintQuoteSlide(pres: PptxGenJS, s: DeckSlide, c: ReturnType<typeof C>): void {
  const slide: any = pres.addSlide();
  slide.background = { color: c.bgDim };
  slide.addText('\u201C', {
    x: 0.8, y: 1.0, w: 1.5, h: 1.5,
    fontSize: 80, bold: true, color: c.accent, fontFace: TITLE_FONT,
  });
  slide.addText(s.quote || (s.bullets ?? []).join(' ') || s.title, {
    x: 1.7, y: 2.3, w: 10.0, h: 2.6, align: 'center',
    fontSize: 26, italic: true, color: c.ink, fontFace: TITLE_FONT, valign: 'top',
  });
  if (s.author) {
    slide.addText(`\u2014 ${s.author}`, {
      x: 1.7, y: 5.0, w: 10.0, h: 0.6, align: 'center',
      fontSize: 16, color: c.muted, fontFace: TITLE_FONT,
    });
  }
  addNotes(slide, s.notes);
}

function paintStatsSlide(pres: PptxGenJS, s: DeckSlide, c: ReturnType<typeof C>): void {
  const slide: any = pres.addSlide();
  const align = alignOf(s);
  slide.background = { color: c.bg };
  kicker(slide, s.eyebrow ?? 'By the numbers', c, align);
  slide.addText(titleRuns(s.title, s.highlight, 32, c, align), {
    x: 0.7, y: 0.85, w: 11.9, h: 1.1, valign: 'top',
  });
  const stats = s.stats ?? [];
  const n = Math.max(1, stats.length);
  const gap = 0.4;
  const w = (11.9 - gap * (n - 1)) / n;
  stats.forEach((st, i) => {
    const x = 0.7 + i * (w + gap);
    slide.addShape('roundRect', {
      x, y: 2.2, w, h: 4.6, rectRadius: 0.12,
      fill: { color: c.bgDim }, line: { color: c.line },
    });
    slide.addText(st.value, {
      x: x + 0.3, y: 2.9, w: w - 0.6, h: 1.4, align: 'center',
      fontSize: 36, bold: true, color: c.accent, fontFace: TITLE_FONT,
    });
    slide.addText(st.label, {
      x: x + 0.3, y: 4.4, w: w - 0.6, h: 1.9, align: 'center',
      fontSize: 15, color: c.muted, fontFace: TITLE_FONT, valign: 'top',
    });
  });
  addNotes(slide, s.notes);
}

function paintStepsSlide(pres: PptxGenJS, s: DeckSlide, c: ReturnType<typeof C>): void {
  const slide: any = pres.addSlide();
  const align = alignOf(s);
  slide.background = { color: c.bg };
  kicker(slide, s.eyebrow ?? 'How it happens', c, align);
  slide.addText(titleRuns(s.title, s.highlight, 32, c, align), {
    x: 0.7, y: 0.85, w: 11.9, h: 1.1, valign: 'top',
  });
  const steps = s.steps ?? [];
  let y = 2.25;
  const rowH = Math.min(1.05, 4.8 / Math.max(1, steps.length));
  steps.forEach((st, i) => {
    slide.addShape('ellipse', {
      x: 0.7, y, w: 0.55, h: 0.55,
      fill: { color: c.accent }, line: { color: c.accent },
    });
    slide.addText(String(i + 1), {
      x: 0.7, y, w: 0.55, h: 0.55, align: 'center',
      fontSize: 18, bold: true, color: 'FFFFFF', fontFace: TITLE_FONT, valign: 'middle',
    });
    slide.addText(st.title, {
      x: 1.5, y, w: 11.1, h: 0.45, align,
      fontSize: 19, bold: true, color: c.ink, fontFace: TITLE_FONT,
    });
    if (st.desc) {
      slide.addText(st.desc, {
        x: 1.5, y: y + 0.42, w: 11.1, h: Math.max(0.3, rowH - 0.45), align,
        fontSize: 15, color: c.muted, fontFace: TITLE_FONT, valign: 'top',
      });
    }
    y += rowH + 0.08;
  });
  addNotes(slide, s.notes);
}

export async function buildDeckPptxBytes(deck: SlideDeck, theme?: DeckTheme): Promise<Uint8Array> {
  // require() inside the function keeps the heavy library out of app startup
  // (evaluated only when the user taps Export) and works under jest CJS,
  // where dynamic import() is unavailable.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('pptxgenjs');
  const Pptx = (mod as any).default ?? mod;
  const pres = new Pptx() as PptxGenJS;
  pres.defineLayout({ name: 'WIDE16x9', width: 13.33, height: 7.5 });
  (pres as any).layout = 'WIDE16x9';
  const c = C(themeFor({ theme: theme ?? deck.theme ?? null }));
  try {
    (pres as any).author = 'Semestra AI Tutor';
    (pres as any).title = deck.title;
    (pres as any).subject = deck.subtitle || deck.title;
  } catch {
    // metadata is cosmetic
  }

  // Pre-fetch stock photos (best effort — a missing photo just means a
  // typographic slide, never a failed export).
  const imgData = new Map<string, string>();
  const urls = [
    ...new Set(
      deck.slides
        .filter((s) => (s.layout === 'title' || s.layout === 'bullets') && s.image?.url)
        .map((s) => (s.image as { url: string }).url),
    ),
  ];
  await Promise.all(
    urls.map(async (u) => {
      const d = await fetchImageDataUri(u);
      if (d) imgData.set(u, d);
    }),
  );
  const imgFor = (s: DeckSlide | undefined): string | null =>
    s?.image?.url ? (imgData.get(s.image.url) ?? null) : null;

  paintTitleSlide(pres, deck, c, imgFor(deck.slides[0]));
  deck.slides.forEach((s, idx) => {
    // Slide 1 is already the cover — don't duplicate it as a section slide.
    if (idx === 0 && s.layout === 'title') return;
    const img = (s.layout === 'title' || s.layout === 'bullets') ? imgFor(s) : null;
    switch (s.layout) {
      case 'section':
        paintSectionSlide(pres, s, c);
        break;
      case 'two-column':
        paintTwoColumnSlide(pres, s, c);
        break;
      case 'quote':
        paintQuoteSlide(pres, s, c);
        break;
      case 'stats':
        paintStatsSlide(pres, s, c);
        break;
      case 'steps':
        paintStepsSlide(pres, s, c);
        break;
      case 'title':
        paintSectionSlide(pres, s, c);
        break;
      case 'bullets':
      default:
        paintBulletsSlide(pres, s, c, img);
        break;
    }
  });

  const base64 = (await (pres as any).write({ outputType: 'base64' })) as string;
  if (!base64 || typeof base64 !== 'string') throw new Error('Empty presentation output');
  return base64ToUint8(base64);
}
