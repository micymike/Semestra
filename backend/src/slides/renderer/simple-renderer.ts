/**
 * simple-renderer.ts — fallback renderer: every slide becomes a clean
 * title-and-bullets frame. Used ONLY when the full renderer throws (config
 * SLIDES_SIMPLE_FALLBACK=1) so the student still receives a deck.
 */
import PptxGenJS from 'pptxgenjs';
import type { DeckSpec } from '../slide-spec';
import { BODY_FONT, CONTENT_W, defineMasters, HEAD_FONT, hx, LAYOUT_H, LAYOUT_W, MARGIN, themeForTopic } from '../theme';

export async function renderSimpleDeckToBuffer(
  deck: DeckSpec,
  topic: string,
): Promise<{ buffer: Buffer; slideCount: number }> {
  const pres = new PptxGenJS();
  const theme = themeForTopic(topic, deck.theme);
  defineMasters(pres, theme);
  void LAYOUT_H;
  void LAYOUT_W;

  for (const spec of deck.slides) {
    const dark = spec.type === 'title' || spec.type === 'section' || spec.type === 'summary';
    const slide = pres.addSlide({ masterName: dark ? 'TITLE_COVER' : 'CONTENT_LIGHT' }) as any;
    slide.background = { color: hx(dark ? theme.colors.dark : theme.colors.light) };
    const ink = dark ? 'FFFFFF' : hx(theme.colors.dark);
    const titleSize = spec.type === 'title' ? 40 : 30;
    slide.addText(spec.title, {
      x: MARGIN, y: dark ? 1.8 : 0.5, w: CONTENT_W, h: 1.4,
      align: dark ? 'center' : 'left',
      fontSize: titleSize, bold: true, color: ink, fontFace: HEAD_FONT,
      valign: 'top', isTextBox: true, margin: 0,
    });
    if (spec.body.length > 0) {
      slide.addText(
        spec.body.slice(0, 6).map((text, i, arr) => ({
          text,
          options: {
            fontSize: 16, color: dark ? 'F1F5F9' : ink, fontFace: BODY_FONT,
            bullet: true, breakLine: i < arr.length - 1, paraSpaceAfter: 10,
          },
        })),
        {
          x: MARGIN, y: dark ? 3.4 : 2.0, w: CONTENT_W, h: 2.8,
          valign: 'top', isTextBox: true, margin: 0,
        },
      );
    }
    if (spec.notes) {
      try {
        slide.addNotes(spec.notes);
      } catch {
        // ignore
      }
    }
  }

  const out = (await (pres as any).write({ outputType: 'nodebuffer' })) as unknown;
  if (!Buffer.isBuffer(out) || out.length === 0) throw new Error('Simple renderer produced empty output');
  return { buffer: out, slideCount: deck.slides.length };
}
