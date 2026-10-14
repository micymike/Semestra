import {
  makeArtifact,
  artifactFileBase,
  parseArtifactSegments,
  encodeSlidesBlock,
  encodeReportBlock,
  isSlidesPayload,
  isDocumentPayload,
  extractReportTopic,
} from '@/lib/artifacts';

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
});
