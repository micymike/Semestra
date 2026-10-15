import {
  makeArtifact,
  artifactFileBase,
  parseArtifactSegments,
  encodeSlidesBlock,
  encodeReportBlock,
  isSlidesPayload,
  isDocumentPayload,
  extractReportTopic,
  withoutLeadingH1,
} from '@/lib/artifacts';
import { splitHighlight, themeFor } from '@/lib/slide-theme';

const deck = {
  title: 'D',
  slides: [
    { layout: 'bullets' as const, title: 'A', bullets: ['x'] },
    { layout: 'bullets' as const, title: 'B', bullets: ['y'] },
    { layout: 'bullets' as const, title: 'C', bullets: ['z'] },
  ],
};

describe('artifacts', () => {
  it('builds artifacts with ids and titles', () => {
    const a = makeArtifact('slides', 'My Deck', { deck });
    expect(a.kind).toBe('slides');
    expect(a.id.length).toBeGreaterThan(0);
    expect(isSlidesPayload(a.payload)).toBe(true);
    expect(isDocumentPayload(a.payload)).toBe(false);
  });

  it('round-trips a deck through a chat message', () => {
    const content = `Here you go:\n${encodeSlidesBlock(deck)}\nEnjoy!`;
    const segs = parseArtifactSegments(content);
    expect(segs).not.toBeNull();
    expect(segs!.map((s) => s.type)).toEqual(['text', 'slides', 'text']);
    const slide = segs!.find((s) => s.type === 'slides');
    expect(slide && slide.type === 'slides' && slide.deck.title).toBe('D');
  });

  it('round-trips a report through a chat message', () => {
    const content = `Report ready:\n${encodeReportBlock('# Mitosis Report\n\n## Findings\n\n- a')}\nDone.`;
    const segs = parseArtifactSegments(content);
    expect(segs).not.toBeNull();
    expect(segs!.map((s) => s.type)).toEqual(['text', 'document', 'text']);
    const doc = segs!.find((s) => s.type === 'document');
    expect(doc && doc.type === 'document' && doc.doc.title).toContain('Mitosis');
  });

  it('returns null without artifact fences', () => {
    expect(parseArtifactSegments('plain reply')).toBeNull();
  });

  it('makes file-safe export names', () => {
    expect(artifactFileBase('Mitosis: A Report!')).toBe('Mitosis__A_Report_');
  });

  it('extracts clean report topics', () => {
    expect(extractReportTopic('write me a lab report on titration')).toBe('titration');
    expect(extractReportTopic('research report about accounting ethics')).toBe('accounting ethics');
  });

  it('strips a leading H1 for display/export', () => {
    expect(withoutLeadingH1('# Mitosis Report\n\nBody here')).toBe('Body here');
    expect(withoutLeadingH1('No heading\n\nBody')).toBe('No heading\n\nBody');
  });

  it('splits highlight phrases for accent rendering', () => {
    expect(splitHighlight('Welcome to Semestra', 'Semestra')).toEqual(['Welcome to ', 'Semestra', '']);
    expect(splitHighlight('The Fragmented Student Life', 'Fragmented')).toEqual([
      'The ',
      'Fragmented',
      ' Student Life',
    ]);
    expect(splitHighlight('Plain title')).toEqual(['Plain title', '', '']);
    expect(splitHighlight('Plain title', 'missing')).toEqual(['Plain title', '', '']);
  });

  it('resolves the default white+blue theme', () => {
    expect(themeFor({})).toMatchObject({ bg: '#FFFFFF', ink: '#0F172A', accent: '#2563EB' });
    expect(themeFor({ theme: { mode: 'dark', accent: '#10B981' } })).toMatchObject({
      bg: '#060606',
      accent: '#10B981',
    });
  });
});
