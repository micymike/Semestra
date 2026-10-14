/**
 * slide-pptx.ts — render a SlideDeck to a real editable .pptx (OOXML) with
 * pptxgenjs, then hand it to the platform delivery pipeline (share sheet on
 * native, download on web — same as the essay PDF export).
 *
 * RN notes: only text/shapes are used (no SVG images, which need DOM canvas)
 * and output goes through write({ outputType: 'base64' }) — no Blob/anchor
 * code paths. The library is dynamically imported so app startup never pays
 * for it; every failure surfaces as a thrown Error for the UI to explain.
 */

import type PptxGenJS from 'pptxgenjs';
import type { SlideDeck, DeckSlide } from './slide-deck';

declare const require: any;

const BG = '060606';
const PANEL = '0B0B0B';
const GREEN = '10B981';
const WHITE = 'FFFFFF';
const MUTED = '9CA3AF';

const TITLE_FONT = 'Calibri';

/** base64 → bytes without atob (which may not exist in RN/Hermes). */
function base64ToUint8(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Map<string, number>();
  for (let i = 0; i < chars.length; i++) lookup.set(chars[i], i);
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(((clean.length * 3) / 4) - pad);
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

function bulletsToRuns(bullets: string[]): string {
  return bullets.map((b) => `•  ${b}`).join('\n');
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

function paintTitleSlide(pres: PptxGenJS, deck: SlideDeck): void {
  const slide: any = pres.addSlide();
  slide.background = { color: BG };
  slide.addShape('rect', { x: 0, y: 3.4, w: 0.45, h: 0.9, fill: { color: GREEN }, line: { color: GREEN } });
  slide.addText(deck.title, {
    x: 0.9, y: 2.2, w: 11.5, h: 1.6,
    fontSize: 40, bold: true, color: WHITE, fontFace: TITLE_FONT, valign: 'bottom',
  });
  if (deck.subtitle) {
    slide.addText(deck.subtitle, {
      x: 0.9, y: 3.9, w: 11.5, h: 0.8,
      fontSize: 20, color: MUTED, fontFace: TITLE_FONT,
    });
  }
  slide.addText('Made with Semestra AI Tutor', {
    x: 0.9, y: 6.8, w: 11.5, h: 0.4, fontSize: 12, color: GREEN, fontFace: TITLE_FONT,
  });
}

function paintSectionSlide(pres: PptxGenJS, slide_: DeckSlide): void {
  const slide: any = pres.addSlide();
  slide.background = { color: PANEL };
  slide.addShape('rect', { x: 6.15, y: 2.2, w: 1.0, h: 0.12, fill: { color: GREEN }, line: { color: GREEN } });
  slide.addText(slide_.title, {
    x: 1.0, y: 2.6, w: 11.33, h: 1.6, align: 'center',
    fontSize: 36, bold: true, color: WHITE, fontFace: TITLE_FONT,
  });
  if (slide_.subtitle) {
    slide.addText(slide_.subtitle, {
      x: 1.0, y: 4.3, w: 11.33, h: 0.8, align: 'center',
      fontSize: 18, color: MUTED, fontFace: TITLE_FONT,
    });
  }
  addNotes(slide, slide_.notes);
}

function paintBulletsSlide(pres: PptxGenJS, s: DeckSlide): void {
  const slide: any = pres.addSlide();
  slide.background = { color: BG };
  slide.addShape('rect', { x: 0.6, y: 0.45, w: 1.1, h: 0.1, fill: { color: GREEN }, line: { color: GREEN } });
  slide.addText(s.title, {
    x: 0.6, y: 0.7, w: 12.1, h: 1.0,
    fontSize: 30, bold: true, color: WHITE, fontFace: TITLE_FONT,
  });
  const body: string[] = [];
  if (s.subtitle) body.push(s.subtitle);
  if (s.bullets && s.bullets.length > 0) {
    if (body.length > 0) body.push('');
    body.push(bulletsToRuns(s.bullets));
  }
  if (body.length > 0) {
    slide.addText(body.join('\n'), {
      x: 0.6, y: 1.9, w: 12.1, h: 5.0,
      fontSize: 18, color: 'E5E7EB', fontFace: TITLE_FONT, valign: 'top',
    });
  }
  addNotes(slide, s.notes);
}

function paintTwoColumnSlide(pres: PptxGenJS, s: DeckSlide): void {
  const slide: any = pres.addSlide();
  slide.background = { color: BG };
  slide.addShape('rect', { x: 0.6, y: 0.45, w: 1.1, h: 0.1, fill: { color: GREEN }, line: { color: GREEN } });
  slide.addText(s.title, {
    x: 0.6, y: 0.7, w: 12.1, h: 1.0,
    fontSize: 30, bold: true, color: WHITE, fontFace: TITLE_FONT,
  });
  const left: string[] = [];
  if (s.leftTitle) left.push(s.leftTitle);
  if (s.leftBullets && s.leftBullets.length > 0) left.push(bulletsToRuns(s.leftBullets));
  const right: string[] = [];
  if (s.rightTitle) right.push(s.rightTitle);
  if (s.rightBullets && s.rightBullets.length > 0) right.push(bulletsToRuns(s.rightBullets));
  slide.addShape('roundRect', {
    x: 0.6, y: 1.9, w: 5.9, h: 5.0, rectRadius: 0.15,
    fill: { color: PANEL }, line: { color: '1A1A1A' },
  });
  slide.addShape('roundRect', {
    x: 6.85, y: 1.9, w: 5.9, h: 5.0, rectRadius: 0.15,
    fill: { color: PANEL }, line: { color: '1A1A1A' },
  });
  if (left.length > 0) {
    slide.addText(left.join('\n'), {
      x: 1.0, y: 2.2, w: 5.1, h: 4.4,
      fontSize: 17, color: 'E5E7EB', fontFace: TITLE_FONT, valign: 'top',
    });
  }
  if (right.length > 0) {
    slide.addText(right.join('\n'), {
      x: 7.25, y: 2.2, w: 5.1, h: 4.4,
      fontSize: 17, color: 'E5E7EB', fontFace: TITLE_FONT, valign: 'top',
    });
  }
  addNotes(slide, s.notes);
}

function paintQuoteSlide(pres: PptxGenJS, s: DeckSlide): void {
  const slide: any = pres.addSlide();
  slide.background = { color: PANEL };
  slide.addText('\u201C', {
    x: 0.8, y: 1.2, w: 1.5, h: 1.5,
    fontSize: 72, bold: true, color: GREEN, fontFace: TITLE_FONT,
  });
  slide.addText(s.quote || (s.bullets ?? []).join(' ') || s.title, {
    x: 1.6, y: 2.4, w: 10.1, h: 2.6,
    fontSize: 26, italic: true, color: WHITE, fontFace: TITLE_FONT, valign: 'top',
  });
  if (s.author) {
    slide.addText(`\u2014 ${s.author}`, {
      x: 1.6, y: 5.1, w: 10.1, h: 0.6,
      fontSize: 16, color: MUTED, fontFace: TITLE_FONT,
    });
  }
  addNotes(slide, s.notes);
}

export async function buildDeckPptxBytes(deck: SlideDeck): Promise<Uint8Array> {
  // require() inside the function keeps the heavy library out of app startup
  // (evaluated only when the user taps Export) and works under jest CJS,
  // where dynamic import() is unavailable.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('pptxgenjs');
  const Pptx = (mod as any).default ?? mod;
  const pres = new Pptx() as PptxGenJS;
  pres.defineLayout({ name: 'WIDE16x9', width: 13.33, height: 7.5 });
  (pres as any).layout = 'WIDE16x9';
  if (typeof (pres as any).author !== 'undefined') {
    try {
      (pres as any).author = 'Semestra AI Tutor';
      (pres as any).title = deck.title;
    } catch {
      // metadata is cosmetic
    }
  }

  paintTitleSlide(pres, deck);
  for (const s of deck.slides) {
    switch (s.layout) {
      case 'section':
        paintSectionSlide(pres, s);
        break;
      case 'two-column':
        paintTwoColumnSlide(pres, s);
        break;
      case 'quote':
        paintQuoteSlide(pres, s);
        break;
      case 'title':
        paintSectionSlide(pres, s);
        break;
      case 'bullets':
      default:
        paintBulletsSlide(pres, s);
        break;
    }
  }

  const base64 = (await (pres as any).write({ outputType: 'base64' })) as string;
  if (!base64 || typeof base64 !== 'string') throw new Error('Empty presentation output');
  return base64ToUint8(base64);
}
