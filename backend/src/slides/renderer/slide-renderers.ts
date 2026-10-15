/**
 * slide-renderers.ts — one function per slide type, plus the shared visual
 * helpers (accent-disc icons, charts, stat callouts, timelines).
 *
 * Hard rules enforced here (spec section 4 + gotchas in section 5):
 * - Fresh options object per add* call (pptxgenjs mutates them).
 * - isTextBox: true on every placeholder-less addText; margin: 0 where
 *   text must align with shapes.
 * - Bullets via `bullet: true` per item, breakLine on all but last,
 *   paraSpaceAfter for rhythm — never literal bullets or lineSpacing.
 * - No accent lines/bars, no single-side card borders, no cream backgrounds.
 * - Body >= 14pt, captions >= 10pt. Cut or split instead of shrinking.
 * - Left-aligned body; centered titles only.
 */
import PptxGenJS from 'pptxgenjs';
import type { SlideSpec } from '../slide-spec';
import { BODY_FONT, CONTENT_W, HEAD_FONT, LAYOUT_H, LAYOUT_W, MARGIN, hx } from '../theme';
import { iconDataUri, iconKeyFor } from './icons';

export interface ResolvedTheme {
  dark: string;
  light: string;
  primary: string;
  secondary: string;
  accent: string;
  headFont: string;
  bodyFont: string;
}

type Slide = any;

function titleBox(
  slide: Slide,
  text: string,
  opts: { x?: number; y?: number; w?: number; h?: number; fontSize?: number; color?: string; align?: 'left' | 'center'; fontFace?: string; bold?: boolean },
): void {
  slide.addText(text, {
    x: opts.x ?? MARGIN,
    y: opts.y ?? 0.4,
    w: opts.w ?? CONTENT_W,
    h: opts.h ?? 1.0,
    align: opts.align ?? 'left',
    fontSize: opts.fontSize ?? 32,
    bold: opts.bold ?? true,
    color: opts.color,
    fontFace: opts.fontFace ?? HEAD_FONT,
    valign: 'top',
    isTextBox: true,
    margin: 0,
  });
}

function bulletBlock(
  slide: Slide,
  items: string[],
  opts: { x?: number; y?: number; w?: number; h?: number; fontSize?: number; color?: string; bulletColor?: string },
): void {
  if (items.length === 0) return;
  slide.addText(
    items.map((text, i) => ({
      text,
      options: {
        fontSize: opts.fontSize ?? 16,
        color: opts.color,
        fontFace: BODY_FONT,
        bullet: true,
        breakLine: i < items.length - 1,
        paraSpaceAfter: 10,
      },
    })),
    {
      x: opts.x ?? MARGIN,
      y: opts.y ?? 1.5,
      w: opts.w ?? CONTENT_W,
      h: opts.h ?? 3.4,
      valign: 'top',
      isTextBox: true,
      margin: 0,
    },
  );
}

/** Accent disc + white glyph. The single visual motif across the deck. */
export async function iconDisc(
  slide: Slide,
  x: number,
  y: number,
  d: number,
  accentHex: string,
  iconKey: string,
): Promise<void> {
  slide.addShape('ellipse', {
    x, y, w: d, h: d,
    fill: { color: hx(accentHex) },
  });
  const uri = await iconDataUri(iconKey, '#FFFFFF', 256);
  if (uri) {
    slide.addImage({
      data: uri,
      x: x + d * 0.22,
      y: y + d * 0.22,
      w: d * 0.56,
      h: d * 0.56,
      sizing: { type: 'contain', w: d * 0.56, h: d * 0.56 },
    });
  }
}

function slideNotes(slide: Slide, notes?: string): void {
  if (notes) {
    try {
      slide.addNotes(notes);
    } catch {
      // notes are a nice-to-have
    }
  }
}

function card(slide: Slide, x: number, y: number, w: number, h: number, fill: string, border: string): void {
  slide.addShape('ROUNDED_RECTANGLE', {
    x, y, w, h, rectRadius: 0.12,
    fill: { color: hx(fill) },
    line: { color: hx(border), width: 1 },
  });
}

export async function renderTitle(slide: Slide, spec: SlideSpec, t: ResolvedTheme, extra: { deckTitle: string; level: string }): Promise<void> {
  slide.background = { color: hx(t.dark) };
  await iconDisc(slide, MARGIN, 0.7, 0.85, t.accent, iconKeyFor(spec.title, { name: 'star' }));
  slide.addText(extra.level.toUpperCase(), {
    x: MARGIN + 1.05, y: 0.78, w: 7.0, h: 0.4,
    fontSize: 13, bold: true, color: hx(t.accent), fontFace: BODY_FONT, charSpacing: 2,
    isTextBox: true, margin: 0,
  });
  slide.addText(spec.title, {
    x: MARGIN, y: 1.7, w: CONTENT_W, h: 2.2, align: 'left',
    fontSize: 44, bold: true, color: 'FFFFFF', fontFace: HEAD_FONT,
    valign: 'top', isTextBox: true, margin: 0,
  });
  slide.addText(extra.deckTitle, {
    x: MARGIN, y: 4.1, w: CONTENT_W, h: 0.6,
    fontSize: 16, color: hx(t.accent), fontFace: BODY_FONT,
    isTextBox: true, margin: 0,
  });
  slideNotes(slide, spec.notes);
}

export async function renderObjectives(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  const items = spec.body.slice(0, 5);
  let y = 1.65;
  for (let i = 0; i < items.length; i++) {
    slide.addShape('ellipse', {
      x: MARGIN, y, w: 0.5, h: 0.5,
      fill: { color: hx(t.primary) },
    });
    slide.addText(String(i + 1), {
      x: MARGIN, y, w: 0.5, h: 0.5, align: 'center',
      fontSize: 16, bold: true, color: 'FFFFFF', fontFace: BODY_FONT,
      valign: 'middle', isTextBox: true, margin: 0,
    });
    slide.addText(items[i], {
      x: MARGIN + 0.7, y: y - 0.06, w: CONTENT_W - 0.7, h: 0.7,
      fontSize: 16, color: hx(t.dark), fontFace: BODY_FONT,
      valign: 'top', isTextBox: true, margin: 0,
    });
    y += 0.68;
  }
  slideNotes(slide, spec.notes);
}

export async function renderConcept(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  bulletBlock(slide, spec.body.slice(0, 5), { y: 1.6, w: 6.4, color: hx(t.dark) });
  await iconDisc(slide, 7.6, 2.2, 1.7, t.accent, iconKeyFor(spec.title, spec.visual?.spec as any));
  slideNotes(slide, spec.notes);
}

export async function renderExample(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  card(slide, MARGIN, 1.55, CONTENT_W, 3.1, t.light === '#FFFFFF' ? '#F1F5F9' : t.light, t.primary);
  slide.addText('WORKED EXAMPLE', {
    x: MARGIN + 0.35, y: 1.7, w: 8.0, h: 0.35,
    fontSize: 11, bold: true, color: hx(t.primary), fontFace: BODY_FONT, charSpacing: 2,
    isTextBox: true, margin: 0,
  });
  bulletBlock(slide, spec.body.slice(0, 5), { x: MARGIN + 0.35, y: 2.1, w: CONTENT_W - 0.7, h: 2.4, color: hx(t.dark) });
  slideNotes(slide, spec.notes);
}

export async function renderComparison(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  const items = spec.body.slice(0, 6);
  const mid = Math.ceil(items.length / 2);
  const left = items.slice(0, mid);
  const right = items.slice(mid);
  const cols = [
    { head: 'ONE SIDE', items: left, x: MARGIN },
    { head: 'THE OTHER', items: right, x: MARGIN + 4.65 },
  ];
  for (const col of cols) {
    card(slide, col.x, 1.55, 4.35, 3.1, t.light === '#FFFFFF' ? '#F1F5F9' : t.light, t.primary);
    slide.addText(col.head, {
      x: col.x + 0.35, y: 1.68, w: 3.6, h: 0.35,
      fontSize: 11, bold: true, color: hx(t.primary), fontFace: BODY_FONT, charSpacing: 2,
      isTextBox: true, margin: 0,
    });
    bulletBlock(slide, col.items, { x: col.x + 0.35, y: 2.1, w: 3.65, h: 2.4, fontSize: 15, color: hx(t.dark) });
  }
  slideNotes(slide, spec.notes);
}

export async function renderProcess(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  const steps = spec.body.slice(0, 5);
  const n = Math.max(1, steps.length);
  const gap = 0.4;
  const w = (CONTENT_W - gap * (n - 1)) / n;
  steps.forEach((step, i) => {
    const x = MARGIN + i * (w + gap);
    slide.addShape('ellipse', {
      x: x + w / 2 - 0.3, y: 1.9, w: 0.6, h: 0.6,
      fill: { color: hx(t.accent) },
    });
    slide.addText(String(i + 1), {
      x: x + w / 2 - 0.3, y: 1.9, w: 0.6, h: 0.6, align: 'center',
      fontSize: 18, bold: true, color: 'FFFFFF', fontFace: BODY_FONT,
      valign: 'middle', isTextBox: true, margin: 0,
    });
    if (i < n - 1) {
      slide.addShape('rect', {
        x: x + w + 0.05, y: 2.17, w: gap - 0.1, h: 0.06,
        fill: { color: hx(t.primary) },
      });
    }
    slide.addText(step, {
      x, y: 2.7, w, h: 2.2, align: 'center',
      fontSize: 14, color: hx(t.dark), fontFace: BODY_FONT,
      valign: 'top', isTextBox: true, margin: 0,
    });
  });
  slideNotes(slide, spec.notes);
}

export async function renderStat(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont, fontSize: 30 });
  const statSpec = (spec.visual?.spec ?? {}) as { value?: string; label?: string };
  const value = String(statSpec.value ?? spec.body[0] ?? '');
  const label = String(statSpec.label ?? spec.body[1] ?? '');
  slide.addText(value, {
    x: MARGIN, y: 1.7, w: CONTENT_W, h: 1.5, align: 'center',
    fontSize: 66, bold: true, color: hx(t.accent), fontFace: HEAD_FONT,
    valign: 'top', isTextBox: true, margin: 0,
  });
  if (label) {
    slide.addText(label, {
      x: MARGIN, y: 3.3, w: CONTENT_W, h: 0.7, align: 'center',
      fontSize: 18, color: hx(t.dark), fontFace: BODY_FONT,
      valign: 'top', isTextBox: true, margin: 0,
    });
  }
  const rest = spec.body.slice(label ? 2 : 1, 5);
  if (rest.length > 0) {
    bulletBlock(slide, rest, { y: 4.05, h: 1.0, fontSize: 14, color: hx(t.dark) });
  }
  slideNotes(slide, spec.notes);
}

interface ChartSpec {
  chartType?: string;
  labels?: string[];
  series?: Array<{ name?: string; values?: number[] }>;
}

export async function renderChart(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  const chart = ((spec.visual?.spec ?? {}) as ChartSpec) || {};
  const kind = (chart.chartType || 'bar').toLowerCase();
  // String literals (not PptxGenJS.ChartType): the CJS build does not attach
  // the enum statics, but the wire values are identical.
  const chartType: 'bar' | 'line' | 'pie' = kind === 'line' ? 'line' : kind === 'pie' ? 'pie' : 'bar';
  const labels = Array.isArray(chart.labels) && chart.labels.length > 0 ? chart.labels.map(String) : ['A', 'B', 'C'];
  const series = Array.isArray(chart.series) && chart.series.length > 0
    ? chart.series
    : [{ name: 'Series 1', values: labels.map(() => 1) }];
  const data = series.slice(0, 3).map((s) => ({
    name: String(s?.name ?? 'Series'),
    labels,
    values: labels.map((_, i) => Number((s?.values ?? [])[i] ?? 0)),
  }));
  slide.addChart(chartType, data, {
    x: MARGIN, y: 1.55, w: 5.6, h: 3.15,
    showTitle: true,
    title: spec.title.slice(0, 60),
    titleFontSize: 12,
    showValue: true,
    showLegend: chartType === 'pie',
    dataLabelPosition: 'ctr',
    chartColors: [hx(t.primary), hx(t.secondary), hx(t.accent)],
  } as any);
  bulletBlock(slide, spec.body.slice(0, 4), { x: 6.5, y: 1.7, w: 3.0, fontSize: 15, color: hx(t.dark) });
  slideNotes(slide, spec.notes);
}

export async function renderCheckUnderstanding(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.light) };
  titleBox(slide, spec.title, { color: hx(t.dark), fontFace: t.headFont });
  card(slide, MARGIN, 1.55, CONTENT_W, 3.1, t.light === '#FFFFFF' ? '#F1F5F9' : t.light, t.accent);
  await iconDisc(slide, MARGIN + 0.35, 1.85, 0.7, t.accent, 'question');
  slide.addText('PAUSE AND ANSWER', {
    x: MARGIN + 1.25, y: 1.9, w: 7.0, h: 0.35,
    fontSize: 11, bold: true, color: hx(t.accent), fontFace: BODY_FONT, charSpacing: 2,
    isTextBox: true, margin: 0,
  });
  bulletBlock(slide, spec.body.slice(0, 4), { x: MARGIN + 0.35, y: 2.65, w: CONTENT_W - 0.7, h: 1.9, fontSize: 16, color: hx(t.dark) });
  slideNotes(slide, spec.notes);
}

export async function renderSummary(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.dark) };
  titleBox(slide, spec.title, { color: 'FFFFFF', fontFace: t.headFont });
  bulletBlock(slide, spec.body.slice(0, 5), { y: 1.6, color: 'F1F5F9' });
  await iconDisc(slide, LAYOUT_W - MARGIN - 0.9, LAYOUT_H - 1.15, 0.7, t.accent, 'check');
  slideNotes(slide, spec.notes);
}

export async function renderSection(slide: Slide, spec: SlideSpec, t: ResolvedTheme): Promise<void> {
  slide.background = { color: hx(t.dark) };
  await iconDisc(slide, LAYOUT_W / 2 - 0.35, 1.55, 0.7, t.accent, iconKeyFor(spec.title, undefined));
  slide.addText(spec.title, {
    x: 1.0, y: 2.5, w: 8.0, h: 1.4, align: 'center',
    fontSize: 24, bold: true, color: 'FFFFFF', fontFace: HEAD_FONT,
    valign: 'top', isTextBox: true, margin: 0,
  });
  slideNotes(slide, spec.notes);
}

export const RENDERERS: Record<SlideSpec['type'], (slide: Slide, spec: SlideSpec, t: ResolvedTheme, extra: { deckTitle: string; level: string }) => Promise<void>> = {
  title: renderTitle,
  objectives: renderObjectives,
  concept: renderConcept,
  example: renderExample,
  comparison: renderComparison,
  process: renderProcess,
  stat: renderStat,
  chart: renderChart,
  check_understanding: renderCheckUnderstanding,
  summary: renderSummary,
  section: renderSection,
};
