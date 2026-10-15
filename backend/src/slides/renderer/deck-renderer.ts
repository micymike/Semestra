/**
 * deck-renderer.ts — Stage B: deterministic rendering (no LLM).
 *
 * One `new pptxgen()` per output file. Layout is set BEFORE adding slides.
 * Masters give every frame a consistent shell; painters fill content.
 * Sections group the narrative (Parts I/II/… split on section slides).
 * Output is a Node Buffer (nodebuffer) for upload or local QA.
 */
import PptxGenJS from 'pptxgenjs';
import type { DeckSpec } from '../slide-spec';
import { defineMasters, LAYOUT_H, LAYOUT_W, themeForTopic } from '../theme';
import { RENDERERS } from './slide-renderers';

export interface RenderedDeck {
  buffer: Buffer;
  slideCount: number;
}

function masterFor(type: string): string {
  if (type === 'title') return 'TITLE_COVER';
  if (type === 'section') return 'SECTION_DIVIDER';
  return 'CONTENT_LIGHT';
}

/**
 * Render a validated DeckSpec to a .pptx Buffer. Throws on render failure
 * (caller falls back to a simpler layout per config).
 */
export async function renderDeckToBuffer(deck: DeckSpec, topic: string): Promise<RenderedDeck> {
  const pres = new PptxGenJS();
  const theme = themeForTopic(topic, deck.theme);
  defineMasters(pres, theme);

  const t = {
    dark: theme.colors.dark,
    light: theme.colors.light,
    primary: theme.colors.primary,
    secondary: theme.colors.secondary,
    accent: theme.colors.accent,
    headFont: theme.head_font,
    bodyFont: theme.body_font,
  };

  let sectionIdx = 0;
  for (let i = 0; i < deck.slides.length; i++) {
    const spec = deck.slides[i];
    if (spec.type === 'section') {
      sectionIdx += 1;
      try {
        pres.addSection({ title: `Part ${sectionIdx}: ${spec.title.slice(0, 60)}` });
      } catch {
        // sections are organizational metadata; never fail the render
      }
    }
    const slide = pres.addSlide({ masterName: masterFor(spec.type) }) as any;
    const render = RENDERERS[spec.type];
    await render(slide, spec, t, { deckTitle: deck.title, level: deck.audience_level });
  }

  const out = (await (pres as any).write({ outputType: 'nodebuffer' })) as unknown;
  if (!Buffer.isBuffer(out) || out.length === 0) {
    throw new Error('Renderer produced empty output');
  }
  return { buffer: out, slideCount: deck.slides.length };
}

export { LAYOUT_W, LAYOUT_H };
