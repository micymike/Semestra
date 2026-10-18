import {
  makeArtifact,
  artifactFileBase,
  parseArtifactSegments,
  encodeReportBlock,
  isDocumentPayload,
  extractReportTopic,
  withoutLeadingH1,
} from '@/lib/artifacts';

describe('artifacts', () => {
  it('builds artifacts with ids and titles', () => {
    const a = makeArtifact('document', 'My Report', { flavor: 'report', title: 'My Report', body: 'Body' });
    expect(a.kind).toBe('document');
    expect(a.id.length).toBeGreaterThan(0);
    expect(isDocumentPayload(a.payload)).toBe(true);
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
});
