import JSZip from 'jszip';
import { renderDeckToBuffer } from './renderer/deck-renderer';
import { renderSimpleDeckToBuffer } from './renderer/simple-renderer';
import { validateOoxml } from './qa';
import type { DeckSpec } from './slide-spec';

function goldenDeck(): DeckSpec {
  return {
    title: 'Photosynthesis Basics',
    audience_level: 'Form 2',
    theme: {
      name: 'Bio Green',
      head_font: 'Cambria',
      body_font: 'Calibri',
      colors: { dark: '#052E16', light: '#FFFFFF', primary: '#15803D', secondary: '#166534', accent: '#84CC16' },
    },
    slides: [
      { type: 'title', title: 'Photosynthesis feeds the world', body: [], visual: { kind: 'icon', spec: { name: 'leaf' } }, notes: 'Opener: how plants make food from sunlight.' },
      { type: 'objectives', title: 'You will write the word equation', body: ['State the inputs', 'Name the products'], notes: 'Two goals keep us focused.' },
      { type: 'concept', title: 'Chlorophyll traps light like a solar panel', body: ['Green pigment in leaves', 'Lives in chloroplasts'], visual: { kind: 'icon', spec: { name: 'leaf' } }, notes: 'Analogy: maize leaf solar panel.' },
      {
        type: 'chart', title: 'Rate rises with light, then levels off', body: ['Dim light limits the rate', 'Saturation follows'],
        visual: { kind: 'chart', spec: { chartType: 'bar', labels: ['Dim', 'Medium', 'Bright'], series: [{ name: 'Rate', values: [2, 6, 7] }] } },
        notes: 'Read the bars left to right with the class.',
      },
      { type: 'stat', title: 'One leaf does enormous work', body: [], visual: { kind: 'stat', spec: { value: '90%', label: 'of dry mass comes from air' } }, notes: 'Pause on this number.' },
      { type: 'process', title: 'Energy flows in four moves', body: ['Light is captured', 'Water splits', 'Carbon is fixed', 'Sugar is built'], notes: 'Walk the timeline slowly.' },
      { type: 'check_understanding', title: 'Quick check before we close', body: ['Name the gas taken in', 'Where does oxygen go'], notes: 'Cold-call two students.' },
      { type: 'summary', title: 'You can now explain the equation', body: ['Light plus water plus carbon dioxide', 'Stored as sugar'], notes: 'Recap and preview respiration.' },
    ],
  };
}

describe('deck renderer (golden path)', () => {
  it('builds a valid .pptx with all slide types', async () => {
    const { buffer, slideCount } = await renderDeckToBuffer(goldenDeck(), 'Photosynthesis in green plants');
    expect(slideCount).toBe(8);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);

    const validation = await validateOoxml(buffer);
    expect(validation.ok).toBe(true);
    expect(validation.slideCount).toBe(8);
    const allText = validation.slideTexts.flat().join(' ');
    expect(allText).toMatch(/Photosynthesis feeds the world/);
    expect(allText).toMatch(/Rate rises with light/);
  }, 120000);

  it('embeds real chart XML on chart slides', async () => {
    const { buffer } = await renderDeckToBuffer(goldenDeck(), 'Photosynthesis');
    const zip = await JSZip.loadAsync(buffer);
    const charts = Object.keys(zip.files).filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n));
    expect(charts.length).toBeGreaterThanOrEqual(1);
  }, 120000);

  it('simple fallback renderer always produces a deck', async () => {
    const { buffer, slideCount } = await renderSimpleDeckToBuffer(goldenDeck(), 'Anything');
    expect(slideCount).toBe(8);
    expect((await validateOoxml(buffer)).ok).toBe(true);
  }, 120000);
});
