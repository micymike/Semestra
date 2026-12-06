import { buildWrap, formatAppTime, reportingEnd, validateEvidence, WRAP_START, WRAP_END } from './wrap-story';

const now = new Date('2026-12-05T09:00:00Z');
const row = (count: number) => ({ count, firstAt: count ? '2026-09-28T12:00:00Z' : null });
const evidence = { visits: row(38), messages: row(20), notes: row(12), podcasts: row(5) };

describe('Wrap story contracts', () => {
  it('builds deterministic, evidence-backed full stories', () => {
    const wrap = buildWrap(evidence, now);
    expect(wrap).toEqual(buildWrap(evidence, now));
    expect(wrap.variant).toBe('full');
    expect(wrap.cards.map((card) => card.id)).toEqual(['opening', 'visits', 'messages', 'notes', 'podcasts', 'signature', 'next']);
    expect(wrap.persona?.title).toBe('The Conversation Starter');
    expect(wrap.facts.find((fact) => fact.id === 'podcasts')?.label).toContain('library');
    expect(JSON.stringify(wrap)).not.toMatch(/hours studied|minutes listened|top 1%|firstAt/);
  });
  it('uses the Nairobi year boundaries and marks a live preview', () => {
    expect(buildWrap(evidence, now).period).toEqual({ start: WRAP_START, end: now.toISOString(), preview: true, timeZone: 'Africa/Nairobi' });
    expect(reportingEnd(new Date('2027-02-01T00:00:00Z'))).toBe(WRAP_END);
    expect(buildWrap(evidence, new Date(WRAP_END)).period.preview).toBe(false);
    expect(buildWrap(evidence, new Date('2026-12-31T20:59:59Z')).period.preview).toBe(true);
  });
  it('celebrates small histories without a forced persona', () => {
    const wrap = buildWrap({ visits: row(1), messages: row(1), notes: row(0), podcasts: row(0) }, now);
    expect(wrap.variant).toBe('mini');
    expect(wrap.persona).toBeNull();
    expect(wrap.cards).toHaveLength(4);
  });
  it('does not add zero cards or invent a retrospective for new users', () => {
    const wrap = buildWrap({ visits: row(0), messages: row(0), notes: row(0), podcasts: row(0) }, now);
    expect(wrap.variant).toBe('welcome');
    expect(wrap.facts).toEqual([]);
    expect(wrap.cards).toHaveLength(2);
    expect(wrap.cards[0].headline).toBe('Your plot twist starts here.');
  });
  it('omits unavailable sources and avoids a persona based on incomplete comparisons', () => {
    const wrap = buildWrap({ notes: row(10) }, now);
    expect(wrap.unavailableSources).toEqual(['visits', 'messages', 'podcasts', 'appTime']);
    expect(wrap.facts).toEqual([{ id: 'notes', value: 10, label: 'notes saved in your collection' }]);
    expect(wrap.persona).toBeNull();
  });
  it('has fixed tie-breaking and requires repeated activity', () => {
    expect(buildWrap({ visits: row(2), notes: row(3), podcasts: row(3), messages: row(3) }, now).persona?.title).toBe('The Note Architect');
    expect(buildWrap({ visits: row(2), notes: row(0), podcasts: row(4), messages: row(0) }, now).persona?.title).toBe('The Audio Explorer');
  });
  it.each([null, {}, { count: -1, firstAt: null }, { count: 1.5, firstAt: null }, { count: '2', firstAt: null }, { count: 2, firstAt: 'invalid' }, { count: Infinity, firstAt: null }])('rejects invalid aggregate %p', (data) => {
    expect(() => validateEvidence(data)).toThrow('Invalid aggregate');
  });
  it('accepts a true measured zero', () => expect(validateEvidence(row(0))).toEqual(row(0)));
  it('reveals app time early, with seconds kept separate from display minutes', () => {
    const wrap = buildWrap({ ...evidence, appTime: row(9300) }, now);
    expect(wrap.version).toBe(2);
    expect(wrap.cards[1]).toMatchObject({ id: 'appTime', value: '2h 35m', caption: 'RECORDED APP TIME', scene: 'clock' });
    expect(wrap.facts.find((fact) => fact.id === 'appTime')).toMatchObject({ value: 9300, displayValue: '2h 35m', label: 'recorded app time' });
    expect(wrap.cards[1].body).toContain('Not every minute is verified studying');
  });
  it.each([[10, '<1m'], [60, '1m'], [3600, '1h'], [3660, '1h 1m']])('formats %s seconds without rounding up', (seconds, expected) => expect(formatAppTime(seconds as number)).toBe(expected));
});
