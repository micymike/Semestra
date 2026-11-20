import {
  TUTOR_NOTE_SOURCE_LIMIT,
  collectNoteSources,
  extractCitedNumbers,
  parseNoteSources,
  stripDeadMarkers,
  toExcerpt,
  verifyNoteSources,
  type SourceEvidence,
  type TutorNoteSource,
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

  it('preserves valid citation numbers and drops bad ones', () => {
    expect(parseNoteSources([{ id: 'a', title: 'A', via: 'vault', n: 3 }])).toEqual([
      { id: 'a', title: 'A', via: 'vault', n: 3 },
    ]);
    expect(parseNoteSources([{ id: 'a', title: 'A', via: 'vault', n: 0 }])).toEqual([
      { id: 'a', title: 'A', via: 'vault' },
    ]);
    expect(parseNoteSources([{ id: 'a', title: 'A', via: 'vault', n: 'x' }])).toEqual([
      { id: 'a', title: 'A', via: 'vault' },
    ]);
  });
});

describe('extractCitedNumbers', () => {
  it('collects unique in-range markers, sorted', () => {
    expect(extractCitedNumbers('a [2] b [1] c [2]', 5)).toEqual([1, 2]);
  });

  it('drops out-of-range numbers', () => {
    expect(extractCitedNumbers('a [9] b [0] c [3]', 5)).toEqual([3]);
  });

  it('ignores markdown links, code spans and math spans', () => {
    expect(extractCitedNumbers('see [guide](https://x) and [3]', 5)).toEqual([3]);
    expect(extractCitedNumbers('use `[1]` here and [2]', 5)).toEqual([2]);
    expect(extractCitedNumbers('math $x[1]$ and [2]', 5)).toEqual([2]);
    expect(extractCitedNumbers('display $$a[1]$$ and [2]', 5)).toEqual([2]);
  });

  it('returns [] without sources', () => {
    expect(extractCitedNumbers('a [1]', 0)).toEqual([]);
    expect(extractCitedNumbers('', 5)).toEqual([]);
  });
});

describe('stripDeadMarkers', () => {
  it('removes dead in-range markers and cleans spacing', () => {
    expect(stripDeadMarkers('Energy comes from notes [1] and [2].', new Set([1]), 2)).toBe(
      'Energy comes from notes [1] and.',
    );
    expect(stripDeadMarkers('[2] Photosynthesis rocks.', new Set([1]), 2)).toBe(
      'Photosynthesis rocks.',
    );
  });

  it('keeps verified markers and leaves out-of-range numbers alone', () => {
    expect(stripDeadMarkers('Keep [1] drop [2] keep [1].', new Set([1]), 2)).toBe(
      'Keep [1] drop keep [1].',
    );
    expect(stripDeadMarkers('Out of range [9] stays.', new Set(), 2)).toBe(
      'Out of range [9] stays.',
    );
    expect(stripDeadMarkers('A [link](https://x) stays.', new Set(), 2)).toBe(
      'A [link](https://x) stays.',
    );
  });

  it('leaves [N] inside math spans untouched (chat-with-documents math)', () => {
    // Array-index notation and display blocks must survive dead-marker stripping.
    expect(stripDeadMarkers('The entry $a[1]$ equals 5 [2].', new Set([2]), 2)).toBe(
      'The entry $a[1]$ equals 5 [2].',
    );
    expect(stripDeadMarkers('Since $$x[1] = 1$$ holds [2].', new Set(), 2)).toBe(
      'Since $$x[1] = 1$$ holds.',
    );
    expect(stripDeadMarkers('Given \\(v[1]\\) and \\[w[2]\\] plus [1].', new Set(), 2)).toBe(
      'Given \\(v[1]\\) and \\[w[2]\\] plus.',
    );
  });

  it('leaves [N] inside code spans and fenced blocks untouched', () => {
    expect(stripDeadMarkers('Use `[1]` here and [2].', new Set(), 2)).toBe(
      'Use `[1]` here and.',
    );
    expect(stripDeadMarkers('```\nidx [1]\n```\nSee [2].', new Set(), 2)).toBe(
      '```\nidx [1]\n```\nSee.',
    );
  });

  it('still strips dead prose markers around protected regions', () => {
    expect(stripDeadMarkers('[2] The value $x$ [1] end.', new Set([1]), 2)).toBe(
      'The value $x$ [1] end.',
    );
    expect(stripDeadMarkers('See [1](https://x) and [2].', new Set(), 2)).toBe(
      'See [1](https://x) and.',
    );
  });
});

describe('verifyNoteSources', () => {
  const NOTE_BIO =
    'Photosynthesis occurs in the chloroplast of plant cells. ' +
    'Chlorophyll a absorbs red and blue light most strongly, reflecting green light. ' +
    'The light-dependent reactions take place in the thylakoid membranes, producing ATP and NADPH. ' +
    'The Calvin cycle then fixes carbon dioxide in the stroma to build glucose.';
  const NOTE_FRENCH =
    'The French Revolution began in 1789 with the storming of the Bastille. ' +
    'The National Assembly adopted the Declaration of the Rights of Man, proclaiming liberty, equality and fraternity as founding ideals.';

  const bio: TutorNoteSource = { id: 'm1', title: 'Bio Ch.3', excerpt: 'stale head', via: 'mention' };
  const french: TutorNoteSource = { id: 'v9', title: 'French Rev', via: 'vault' };
  const evidence: SourceEvidence[] = [
    { id: 'm1', text: NOTE_BIO },
    { id: 'v9', text: NOTE_FRENCH },
  ];

  it('keeps the note the answer draws on and drops the unrelated one', () => {
    const answer =
      'According to your note Bio Ch.3, photosynthesis occurs in the chloroplast, ' +
      'where chlorophyll a absorbs red and blue light. The light-dependent reactions ' +
      'in the thylakoid membranes produce ATP and NADPH.';
    const out = verifyNoteSources(answer, [bio, french], evidence);
    expect(out.map((s) => s.id)).toEqual(['m1']);
    expect(out[0].via).toBe('mention');
  });

  it('replaces the generic excerpt with the matched passage', () => {
    const answer =
      'Photosynthesis occurs in the chloroplast, where chlorophyll a absorbs red and blue light.';
    const out = verifyNoteSources(answer, [bio], evidence);
    expect(out).toHaveLength(1);
    expect(out[0].excerpt).toMatch(/chlorophyll a absorbs red and blue light/i);
    expect(out[0].excerpt).not.toBe('stale head');
  });

  it('drops a note whose title is named but whose content is unused', () => {
    const answer = 'I looked at your note French Rev but it does not cover that topic.';
    expect(verifyNoteSources(answer, [french], evidence)).toEqual([]);
  });

  it('drops topically related answers with no shared phrasing', () => {
    const answer = 'Plants use sunlight to make food.';
    expect(verifyNoteSources(answer, [bio], evidence)).toEqual([]);
  });

  it('verifies across LaTeX-vs-Unicode notation differences', () => {
    const latexEvidence: SourceEvidence[] = [
      { id: 'q1', text: 'Recall that $f(x) = x^2 + 2x + 1$ is a quadratic polynomial with a double root.' },
    ];
    const latexSource: TutorNoteSource = { id: 'q1', title: 'Quadratics', via: 'vault' };
    const answer = 'Since f(x) = x² + 2x + 1 is a quadratic polynomial, it has a double root.';
    const out = verifyNoteSources(answer, [latexSource], latexEvidence);
    expect(out.map((s) => s.id)).toEqual(['q1']);
  });

  it('returns [] for empty answers and never crashes on empty evidence', () => {
    expect(verifyNoteSources('', [bio], evidence)).toEqual([]);
    expect(verifyNoteSources('   ', [bio], evidence)).toEqual([]);
    expect(verifyNoteSources('photosynthesis occurs in the chloroplast of plant cells', [bio], [])).toEqual([]);
    expect(verifyNoteSources('photosynthesis occurs in the chloroplast of plant cells', [bio], [{ id: 'm1', text: '' }])).toEqual([]);
  });

  it('preserves consulted order and caps verified count', () => {
    const many: TutorNoteSource[] = Array.from({ length: 8 }, (_, i) => ({
      id: `n${i}`,
      title: `Note ${i}`,
      via: 'vault' as const,
    }));
    const manyEvidence: SourceEvidence[] = many.map((s) => ({ id: s.id, text: NOTE_BIO }));
    const answer =
      'Photosynthesis occurs in the chloroplast, where chlorophyll a absorbs red and blue light.';
    const out = verifyNoteSources(answer, many, manyEvidence);
    expect(out).toHaveLength(TUTOR_NOTE_SOURCE_LIMIT);
    expect(out.map((s) => s.id)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
  });

  it('assigns stable 1-based numbers from consulted positions', () => {
    const answer =
      'Photosynthesis occurs in the chloroplast, where chlorophyll a absorbs red and blue light.';
    const out = verifyNoteSources(answer, [french, bio], evidence);
    expect(out.map((s) => s.id)).toEqual(['m1']);
    expect(out[0].n).toBe(2);
  });

  it('falls back to carried content/excerpt when no evidence entry exists', () => {
    const carried: TutorNoteSource = { id: 'c1', title: 'Carried', content: NOTE_BIO, via: 'vault' };
    const answer =
      'Photosynthesis occurs in the chloroplast, where chlorophyll a absorbs red and blue light.';
    expect(verifyNoteSources(answer, [carried]).map((s) => s.id)).toEqual(['c1']);
    const thin: TutorNoteSource = {
      id: 'c2',
      title: 'Thin',
      excerpt: 'chlorophyll a absorbs red and blue light most strongly',
      via: 'vault',
    };
    const thinAnswer = 'Leaves look green because chlorophyll a absorbs red and blue light most strongly.';
    expect(verifyNoteSources(thinAnswer, [thin]).map((s) => s.id)).toEqual(['c2']);
  });

  describe('cited mode', () => {
    const noted: TutorNoteSource[] = [
      { id: 'a', title: 'Alpha', content: NOTE_BIO, via: 'vault' },
      { id: 'b', title: 'Beta', content: NOTE_FRENCH, via: 'vault' },
      { id: 'c', title: 'Gamma', content: NOTE_BIO, via: 'vault' },
    ];

    it('keeps a cited source backed by a quotable phrase', () => {
      const answer =
        'Photosynthesis occurs in the chloroplast [1]. The revolution stuff is unrelated [2].';
      const out = verifyNoteSources(answer, noted, undefined, new Set([1, 2]));
      expect(out.map((s) => s.id)).toEqual(['a']);
      expect(out[0].n).toBe(1);
      expect(out[0].excerpt).toMatch(/photosynthesis occurs in the chloroplast/i);
    });

    it('drops cited sources with no shared phrasing (hallucinated markers)', () => {
      const answer = 'Something entirely different holds here [2].';
      expect(verifyNoteSources(answer, noted, undefined, new Set([2]))).toEqual([]);
    });

    it('drops uncited sources even with strong overlap', () => {
      const answer =
        'Photosynthesis occurs in the chloroplast, where chlorophyll a absorbs red and blue light [3].';
      const out = verifyNoteSources(answer, noted, undefined, new Set([3]));
      expect(out.map((s) => s.id)).toEqual(['c']);
      expect(out[0].n).toBe(3);
    });
  });
});
