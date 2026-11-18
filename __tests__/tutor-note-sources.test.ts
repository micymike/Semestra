import {
  TUTOR_NOTE_SOURCE_LIMIT,
  collectNoteSources,
  parseNoteSources,
  toExcerpt,
} from '@/lib/tutor-note-sources';

describe('toExcerpt', () => {
  it('collapses whitespace and trims', () => {
    expect(toExcerpt('  hello\n  world\t!  ')).toBe('hello world !');
  });

  it('caps long passages at 300 chars with an ellipsis', () => {
    const long = 'x'.repeat(400);
    const out = toExcerpt(long)!;
    expect(out).toHaveLength(301);
    expect(out.endsWith('…')).toBe(true);
  });

  it('returns undefined for empty input', () => {
    expect(toExcerpt('')).toBeUndefined();
    expect(toExcerpt('   ')).toBeUndefined();
    expect(toExcerpt(null)).toBeUndefined();
    expect(toExcerpt(undefined)).toBeUndefined();
  });
});

describe('collectNoteSources', () => {
  const vault = (id: string) => ({ id, title: `Note ${id}`, via: 'vault' as const });

  it('orders explicit references before vault retrievals', () => {
    const out = collectNoteSources({
      mentioned: [{ id: 'm1', title: 'Mentioned' }],
      attached: { id: 'attached:doc.pdf', title: 'doc.pdf' },
      vault: [vault('v1')],
    });
    expect(out.map((s) => s.via)).toEqual(['mention', 'attached', 'vault']);
    expect(out[0]).toMatchObject({ id: 'm1', title: 'Mentioned' });
  });

  it('dedupes by id, first mention wins', () => {
    const out = collectNoteSources({
      mentioned: [{ id: 'same', title: 'Mentioned title', excerpt: 'e1' }],
      vault: [{ id: 'same', title: 'Vault title', via: 'vault' as const }],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'same', title: 'Mentioned title', via: 'mention' });
  });

  it('caps the list so chips stay readable', () => {
    const out = collectNoteSources({
      vault: Array.from({ length: 10 }, (_, i) => vault(`v${i}`)),
    });
    expect(out).toHaveLength(TUTOR_NOTE_SOURCE_LIMIT);
  });

  it('returns [] when nothing was consulted', () => {
    expect(collectNoteSources({})).toEqual([]);
    expect(collectNoteSources({ mentioned: [], attached: null, vault: [] })).toEqual([]);
  });
});

describe('parseNoteSources', () => {
  it('passes valid rows through', () => {
    const rows = [
      { id: 'm1', title: 'Bio Ch.3', excerpt: 'cells…', via: 'mention' },
      { id: 'attached:x.pdf', title: 'x.pdf', via: 'attached' },
    ];
    expect(parseNoteSources(rows)).toEqual(rows);
  });

  it('drops malformed entries instead of throwing', () => {
    expect(
      parseNoteSources([
        null,
        'nope',
        { id: '', title: 'empty id', via: 'vault' },
        { id: 'x', title: '', via: 'vault' },
        { id: 'x', title: 'bad via', via: 'web' },
        { id: 'ok', title: 'Good', via: 'vault' },
      ]),
    ).toEqual([{ id: 'ok', title: 'Good', via: 'vault' }]);
  });

  it('returns [] for non-array storage values', () => {
    expect(parseNoteSources(undefined)).toEqual([]);
    expect(parseNoteSources(null)).toEqual([]);
    expect(parseNoteSources({})).toEqual([]);
    expect(parseNoteSources('junk')).toEqual([]);
  });

  it('caps excerpts and count on the way in', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      id: `v${i}`,
      title: `N${i}`,
      excerpt: 'y'.repeat(600),
      via: 'vault',
    }));
    const out = parseNoteSources(rows);
    expect(out).toHaveLength(TUTOR_NOTE_SOURCE_LIMIT);
    expect(out[0].excerpt).toHaveLength(500);
  });
});
