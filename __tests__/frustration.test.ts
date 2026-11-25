/**
 * Frustration meter tier transitions + bile/gallbladder fridge example.
 * Spec (immediate roast): the meter still maps 0: teach (0-30), 31: light
 * (31-60), 61: roast (61-90), 91: savage (91-100) for logging, but
 * getRoastForWrong serves Roast energy on the FIRST wrong (servedTierForMeter).
 * Roast the ANSWER not the person, ≤2 sentences / ≤200 chars for TTS,
 * campus peer voice, bans: "moron", slurs, personal attacks.
 * Fridge analogy appears ONLY for bile/gallbladder workedSolutions —
 * never hardcoded in banks, never on non-biology topics.
 */
jest.mock('@/lib/storage', () => {
  const store: Record<string, string> = {};
  return {
    storage: {
      saveRawData: jest.fn(async (k: string, v: unknown) => { store[k] = JSON.stringify(v); }),
      getRawData: jest.fn(async (k: string) => {
        const raw = store[k];
        return raw ? JSON.parse(raw) : null;
      }),
      __store: store,
    },
  };
});

import {
  getTier,
  getMeterSync,
  recordWrong,
  recordRight,
  getRoastForWrong,
  previewRoastForWrong,
  pickLine,
  buildAnalogy,
  isSafeLine,
  toSpokenRoastLine,
  FRUSTRATION_BANKS,
  clearMetersForTest,
  _frustrationInternals,
  _setMeterForTest,
} from '@/lib/frustration';

const TOPIC = 'bile-where-made';

beforeEach(async () => {
  await clearMetersForTest();
  jest.clearAllMocks();
});

describe('frustration tier transitions', () => {
  it('maps meter 0-30 to TEACH (0), 31-60 to LIGHT (1), 61-90 to ROAST (2), 91-100 to SAVAGE (3)', () => {
    expect(getTier(0)).toBe(0);
    expect(getTier(15)).toBe(0);
    expect(getTier(30)).toBe(0);
    expect(getTier(31)).toBe(1);
    expect(getTier(45)).toBe(1);
    expect(getTier(60)).toBe(1);
    expect(getTier(61)).toBe(2);
    expect(getTier(75)).toBe(2);
    expect(getTier(90)).toBe(2);
    expect(getTier(91)).toBe(3);
    expect(getTier(100)).toBe(3);
  });

  it('increments +15 per wrong and caps at 100, resets on right', () => {
    const r1 = recordWrong(TOPIC, 15);
    expect(r1.meter).toBe(15);
    expect(r1.tier).toBe(0);

    const r2 = recordWrong(TOPIC, 15);
    expect(r2.meter).toBe(30);
    expect(r2.tier).toBe(0);

    const r3 = recordWrong(TOPIC, 15);
    expect(r3.meter).toBe(45);
    expect(r3.tier).toBe(1); // crossed 31

    const r4 = recordWrong(TOPIC, 15);
    expect(r4.meter).toBe(60);
    expect(r4.tier).toBe(1);

    const r5 = recordWrong(TOPIC, 15);
    expect(r5.meter).toBe(75);
    expect(r5.tier).toBe(2); // crossed 61

    const r6 = recordWrong(TOPIC, 15);
    expect(r6.meter).toBe(90);
    expect(r6.tier).toBe(2);

    const r7 = recordWrong(TOPIC, 15);
    expect(r7.meter).toBe(100); // 105 capped
    expect(r7.tier).toBe(3);

    const reset = recordRight(TOPIC);
    expect(reset.meter).toBe(0);
    expect(reset.tier).toBe(0);
  });

  it('per-topic isolation: meter stays per-topic, served tier is always Roast+', () => {
    recordWrong('topic-A', 15);
    recordWrong('topic-A', 15);
    const a = getRoastForWrong({ topicId: 'topic-A', topicLabel: 'A', correctAnswer: 'x' });
    const b = getRoastForWrong({ topicId: 'topic-B', topicLabel: 'B', correctAnswer: 'y' });
    // topic-A has 30+15=45, topic-B has 15 — meters differ (logging)
    expect(a.meter).toBe(45);
    expect(b.meter).toBe(15);
    // but the SERVED tier is Roast on the first wrong for both
    expect(a.tier).toBe(2);
    expect(b.tier).toBe(2);
  });
});

describe('line banks — safe, analogy-first, answer-focused', () => {
  it('provides ~8 lines per tier (7-9 allowed)', () => {
    for (const tier of [0, 1, 2, 3] as const) {
      const bank = FRUSTRATION_BANKS[tier];
      expect(bank.length).toBeGreaterThanOrEqual(7);
      expect(bank.length).toBeLessThanOrEqual(9);
      for (const line of bank) {
        expect(isSafeLine(line)).toBe(true);
        expect(line.toLowerCase()).not.toContain('moron');
      }
    }
  });

  it('tier 0 is gentle teach (no roast verbs)', () => {
    const line = pickLine(0, 'Photosynthesis', 'chlorophyll');
    expect(line.toLowerCase()).toContain('chlorophyll');
    expect(line.toLowerCase()).not.toContain('again?');
    expect(line.toLowerCase()).not.toContain('savage');
  });

  it('tiers 1-3 are campus-voiced, safe, answer-focused, within TTS budget (no hardcoded fridge)', () => {
    const bileWorked = 'Bile is made in the liver and stored in the gallbladder.';
    const light = pickLine(1, 'Bile', 'liver', bileWorked, undefined);
    const roast = pickLine(2, 'Bile', 'liver', bileWorked, undefined, 'gallbladder');
    const savage = pickLine(3, 'Bile', 'liver', bileWorked, undefined, 'gallbladder');
    const all = [light, roast, savage];
    for (const line of all) {
      expect(line.length).toBeGreaterThan(0);
      expect(line.length).toBeLessThanOrEqual(200);
      expect(line.split(/[.!?]+/).filter(s => s.trim().length > 0).length).toBeLessThanOrEqual(2);
      expect(isSafeLine(line)).toBe(true);
      expect(line.toLowerCase()).toContain('liver');
      // bans — never personal
      expect(line.toLowerCase()).not.toContain('moron');
      expect(line.toLowerCase()).not.toContain('idiot');
      expect(line.toLowerCase()).not.toContain('dumb');
      expect(line.toLowerCase()).not.toContain('stupid');
    }
    // bile topic with bile workedSolution DOES carry the fridge analogy
    for (const line of [roast, savage, light]) {
      expect(line.toLowerCase()).toContain('fridge');
    }
    // first-person peer voice in roast/savage (never flat read, never kindergarten)
    expect(roast.toLowerCase()).toMatch(/\b(i|we|i'm|we're|i've)\b/);
    expect(savage.toLowerCase()).toMatch(/\b(i|we|i'm|we're|i've)\b/);
  });

  it('generic topic with NO workedSolution gets NO fridge/liver (topic-neutral fallback)', () => {
    for (const tier of [1, 2, 3] as const) {
      const line = pickLine(tier, 'Photosynthesis', 'chlorophyll');
      const lower = line.toLowerCase();
      expect(line.length).toBeLessThanOrEqual(200);
      expect(line.split(/[.!?]+/).filter(s => s.trim().length > 0).length).toBeLessThanOrEqual(2);
      expect(lower).toContain('chlorophyll');
      expect(lower).not.toContain('fridge');
      expect(lower).not.toContain('liver');
      expect(isSafeLine(line)).toBe(true);
    }
  });

  it('buildAnalogy extracts first sentence of workedSolution (teach fallback)', () => {
    const analogy = buildAnalogy('Bile is made in the liver and stored in the gallbladder. Extra sentence here.', undefined);
    expect(analogy.toLowerCase()).toContain('liver');
    // stays short (first sentence only)
    expect(analogy).not.toContain('Extra sentence');
  });
});

/**
 * DOCUMENTED UNIT TEST — bile/gallbladder fridge example (required).
 * Q: Where is bile made? User: "Gallbladder." (the fridge)
 * Correct: LIVER (the kitchen).
 * Roast must roast the ANSWER, contain "fridge" + "liver" + "cook",
 * reference the wrong pick, ≤2 sentences, ≤200 chars for TTS.
 */
describe('bile/gallbladder fridge example (documented)', () => {
  const workedSolution = 'Bile is made in the liver and stored in the gallbladder, which is like a fridge storing lunchboxes the liver prepared in the kitchen.';
  const correctAnswer = 'Liver';

  it('a SINGLE wrong on a fresh topic is already a Roast-tier fridge/liver roast', async () => {
    await clearMetersForTest();
    const { meter, tier, roastLine } = getRoastForWrong({
      topicId: TOPIC,
      topicLabel: correctAnswer,
      correctAnswer,
      workedSolution,
      hint: 'The gallbladder stores bile; it does not make it.',
      userAnswer: 'Gallbladder',
    });
    expect(meter).toBe(15); // first wrong
    expect(tier).toBe(2); // roast tier immediately, not Teach
    const lower = roastLine.toLowerCase();
    expect(lower).toContain('fridge');
    expect(lower).toContain('liver');
    expect(lower).toContain('cook'); // fridge/cook analogy in the spoken line
    // references the actual wrong pick ("The answer is X. You picked Y.")
    expect(lower).toContain('gallbladder');
    expect(roastLine).toContain('Liver');
    // spoken line: ≤2 sentences, ≤200 chars for TTS
    const sentences = roastLine.split(/[.!?]+/).filter(s => s.trim().length > 0);
    expect(sentences.length).toBeLessThanOrEqual(2);
    expect(roastLine.length).toBeLessThanOrEqual(200);
    // first-person peer voice, not a flat read, not kindergarten
    expect(lower).toMatch(/\b(i|we|i'm|we're)\b/);
    expect(lower).not.toContain("we're at the fridge again");
    expect(lower).not.toContain('keep going');
    expect(isSafeLine(roastLine)).toBe(true);
    // bans
    expect(lower).not.toContain('moron');
  });

  it('light tier already uses fridge analogy with "liver" correction', () => {
    const line = pickLine(1, 'Liver', correctAnswer, workedSolution, 'stores vs makes', 'Gallbladder');
    expect(line.toLowerCase()).toContain('fridge');
    expect(line.toLowerCase()).toContain('liver');
    // analogy format from workedSolution is used (kitchen vs fridge)
    expect(buildAnalogy(workedSolution).toLowerCase()).toContain('fridge');
  });

  it('correct answer resets the meter (served roast stays immediate)', () => {
    for (let i = 0; i < 3; i++) recordWrong(TOPIC, 15); // 45
    const reset = recordRight(TOPIC);
    expect(reset.meter).toBe(0);
    expect(reset.tier).toBe(0);
    // meter cleared, but next wrong is Roast energy again — not Teach
    const next = getRoastForWrong({ topicId: TOPIC, topicLabel: 'Liver', correctAnswer, workedSolution, userAnswer: 'Gallbladder' });
    expect(next.meter).toBe(15);
    expect(next.tier).toBe(2);
    expect(next.roastLine.toLowerCase()).toContain('fridge');
  });
});

/**
 * ANALOGY RULE — fridge applies ONLY to bile topics.
 * Assembly (and any non-biology topic) must NEVER contain "liver"/"fridge",
 * even when the user picks a compiler-related wrong answer (screenshot case).
 */
describe('analogy rule — fridge only for bile (assembly screenshot case)', () => {
  it('banks (tiers 1-3) never hardcode liver/fridge — analogy comes from workedSolution only', () => {
    for (const tier of [1, 2, 3] as const) {
      for (const line of FRUSTRATION_BANKS[tier]) {
        expect(line.toLowerCase()).not.toContain('fridge');
        expect(line.toLowerCase()).not.toContain('liver');
        // no sing-song markers from the old banks
        expect(line.toLowerCase()).not.toContain("we're at the fridge again");
        expect(line.toLowerCase()).not.toContain('keep going');
      }
    }
  });

  it('assembly topic NEVER contains liver/fridge and references the actual wrong pick', async () => {
    await clearMetersForTest();
    const workedSolution = 'It uses mnemonic codes that correspond one-to-one with machine instructions.';
    const correctAnswer = 'It uses mnemonic codes that correspond one-to-one with machine instructions';
    const userAnswer = 'It requires a high-level compiler to translate the code';
    const { meter, tier, roastLine } = getRoastForWrong({
      topicId: 'assembly-language',
      topicLabel: 'Assembly language',
      correctAnswer,
      workedSolution,
      userAnswer,
    });
    expect(meter).toBe(15);
    expect(tier).toBe(2);
    const lower = roastLine.toLowerCase();
    expect(lower).not.toContain('liver');
    expect(lower).not.toContain('fridge');
    expect(lower).not.toContain('gallbladder');
    // analogy is about assembly (from workedSolution), not bile
    expect(lower).toMatch(/mnemonic|machine|binary|instruction/);
    // "The answer is X. You picked Y." — references the actual wrong choice
    expect(roastLine.toLowerCase()).toMatch(/picked|pick was/);
    expect(lower).toContain('compiler');
    // correct answer is stated (truncated form still contains the key phrase)
    expect(lower).toContain('mnemonic');
    const sentences = roastLine.split(/[.!?]+/).filter(s => s.trim().length > 0);
    expect(sentences.length).toBeLessThanOrEqual(2);
    expect(roastLine.length).toBeLessThanOrEqual(200);
    expect(isSafeLine(roastLine)).toBe(true);
  });

  it('assembly pickLine (all served tiers) NEVER contains liver/fridge', () => {
    const workedSolution = 'It uses mnemonic codes that correspond one-to-one with machine instructions.';
    const correctAnswer = 'It uses mnemonic codes that correspond one-to-one with machine instructions';
    const userAnswer = 'It requires a high-level compiler to translate the code';
    for (const tier of [1, 2, 3] as const) {
      const line = pickLine(tier, 'Assembly language', correctAnswer, workedSolution, undefined, userAnswer);
      const lower = line.toLowerCase();
      expect(lower).not.toContain('liver');
      expect(lower).not.toContain('fridge');
      expect(line.length).toBeLessThanOrEqual(200);
      expect(line.split(/[.!?]+/).filter(s => s.trim().length > 0).length).toBeLessThanOrEqual(2);
      expect(isSafeLine(line)).toBe(true);
    }
  });

  it('bile topic DOES contain fridge+liver (with workedSolution)', async () => {
    await clearMetersForTest();
    const workedSolution = 'Bile is made in the liver and stored in the gallbladder.';
    const { roastLine } = getRoastForWrong({
      topicId: 'bile-where-made-2',
      topicLabel: 'Liver & bile',
      correctAnswer: 'Liver',
      workedSolution,
      userAnswer: 'Gallbladder',
    });
    const lower = roastLine.toLowerCase();
    expect(lower).toContain('fridge');
    expect(lower).toContain('liver');
    expect(lower).toContain('cook');
  });

  it('without userAnswer the roast falls back to generic "that" (never crashes, never bile on CS)', () => {
    const line = pickLine(2, 'Assembly language', 'MOV', 'MOV moves data between registers; ADD does arithmetic.');
    const lower = line.toLowerCase();
    expect(lower).not.toContain('fridge');
    expect(lower).not.toContain('liver');
    expect(line.length).toBeLessThanOrEqual(200);
  });
});

/**
 * FROZEN golden lines — campus-voice tone lock (one per SERVED tier).
 *
 * Served tiers are Roast (2, the immediate tier) and Savage (3, meter >= 91).
 * These exact strings pin the banks' tone: dry peer voice, first-person,
 * no kindergarten markers ("keep going", exclamation stacks, emojis).
 * If a bank template changes and this fails, read the new line against the
 * campus-voice bar before updating the golden — never update it to make a
 * childish line pass.
 * Context (same for both tiers): bile topic, correct "Liver",
 * wrong pick "Gallbladder" (fridge analogy from workedSolution).
 */
describe('frozen campus-voice golden lines', () => {
  const GOLDEN = {
    2: "I can't believe this shit — you picked Gallbladder, but it's Liver. The gallbladder is just the fridge, LIVER cooks.",
    3: "I'm sorry, but what the fuck — you picked Gallbladder? It's Liver, the gallbladder is just the fridge, LIVER cooks.",
  } as const;
  const worked = 'Bile is made in the liver and stored in the gallbladder.';

  it.each([2, 3] as const)('tier %i matches the golden line exactly', (tier) => {
    expect(pickLine(tier, 'Liver & bile', 'Liver', worked, undefined, 'Gallbladder')).toBe(GOLDEN[tier]);
  });

  it('golden lines stay in the campus bar: dry, peer-voiced, no kindergarten markers', () => {
    for (const golden of Object.values(GOLDEN)) {
      expect(isSafeLine(golden)).toBe(true);
      expect(golden.length).toBeLessThanOrEqual(200);
      expect(golden).not.toContain('keep going');
      expect(golden).not.toContain('!');
      expect(golden).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
      expect(golden.toLowerCase()).toMatch(/\b(i|we|i'm|we're)\b/);
    }
  });

  it('toSpokenRoastLine sheds the teaching sentence only when over the TTS budget', () => {
    expect(toSpokenRoastLine(GOLDEN[2])).toBe(GOLDEN[2]); // already ≤200
    const longLine = GOLDEN[2] + ' ' + 'x'.repeat(120);
    expect(longLine.length).toBeGreaterThan(200);
    const tight = toSpokenRoastLine(longLine);
    expect(tight).toBe("I can't believe this shit — you picked Gallbladder, but it's Liver.");
    expect(tight.length).toBeLessThanOrEqual(200);
    expect(tight).not.toContain('fridge'); // teaching sentence gone
    expect(tight).toContain('Liver');
  });
});

/**
 * Served-line contract: every template in the served tiers states the
 * answer, names the pick, keeps first-person voice, and fits the TTS
 * budget — across many seeds, so no single template can hide a violation.
 * Also proves real variety (not one Mad-Libs shape) and clean truncation.
 */
describe('served-line contract across seeds', () => {
  const worked = 'The problem requires handling both continuous analog inputs and performing digital calculations for the simulation.';
  const countSentences = (l: string) => l.split(/[.!?]+/).filter((s) => s.trim().length > 0).length;

  it.each([2, 3] as const)('tier %i: every seed holds the contract', (tier) => {
    const seen = new Set<string>();
    for (let i = 0; i < 48; i++) {
      const line = pickLine(tier, `seed-topic-${i}`, 'Hybrid computer', worked, undefined, 'Supercomputer');
      seen.add(line);
      const lower = line.toLowerCase();
      expect(line.length).toBeLessThanOrEqual(200);
      expect(countSentences(line)).toBeLessThanOrEqual(2);
      expect(line).toContain('Hybrid computer');
      expect(lower).toContain('supercomputer');
      expect(lower).toMatch(/picked|pick was/);
      expect(lower).toMatch(/\b(i|we|i'm|we're|i've)\b/);
      expect(isSafeLine(line)).toBe(true);
      expect(line).not.toContain('….'); // ellipsis swallows the template period
    }
    // All 8 templates surface — consecutive wrongs read differently.
    expect(seen.size).toBeGreaterThanOrEqual(7);
    if (tier === 3) {
      expect([...seen].some((l) => l.includes('seed-topic-'))).toBe(true);
    }
  });

  it('long topic stamps never blow the 200-char budget', () => {
    const longTopic = 'Introduction to Computer Architecture and Organization, Semester Two '.repeat(3).trim();
    for (let i = 0; i < 32; i++) {
      const line = pickLine(3, `${longTopic} #${i}`, 'Hybrid computer', worked, undefined, 'Supercomputer');
      expect(line.length).toBeLessThanOrEqual(200);
    }
  });

  it('teaching clause flows mid-sentence (lowercase) without breaking acronyms', () => {
    for (let i = 0; i < 32; i++) {
      const asm = pickLine(2, `asm-${i}`, 'Register transfer', 'MOV moves data between registers; ADD does arithmetic.', undefined, 'JMP');
      expect(asm).toContain('MOV'); // acronym lead intact (only the analogy carries it here)
      const line = pickLine(2, `types-${i}`, 'Hybrid', 'The problem requires handling both continuous analog inputs.', undefined, 'Analog');
      expect(line).not.toMatch(/— The problem|because The problem|so The problem/);
    }
  });
});

/**
 * Answer-aware teaching clause: the roast must explain the ANSWER, not
 * parrot the question's first sentence (which for "NOT belong" questions
 * describes the wrong context). Fixture is the reported Compilation case.
 */
describe('answer-aware teaching clause', () => {
  const COMPILED_WORKED =
    'For compiled languages the source code is first compiled into assembly (or directly into machine code). ' +
    'The assembly is then assembled into machine code, and finally a linker combines object modules into an executable. ' +
    'Interpretation, i.e., translating and executing statements one-by-one at run time, is characteristic of interpreted languages, not of the compiled translation pipeline. ' +
    'Therefore the stage that does NOT belong is Interpretation.';
  const lineFor = (seed: string) =>
    pickLine(2, seed, 'Interpretation', COMPILED_WORKED, undefined, 'Compilation');

  it('teaches from the sentence that names the answer, not the first sentence', () => {
    for (let i = 0; i < 16; i++) {
      const line = lineFor(`compile-${i}`);
      expect(line.toLowerCase()).toContain('translating and executing');
      expect(line.toLowerCase()).not.toContain('linker');
    }
  });

  it('strips a leading restatement instead of stuttering the answer', () => {
    for (let i = 0; i < 16; i++) {
      const line = lineFor(`compile-${i}`);
      expect(line).not.toMatch(/Interpretation,\s+[Ii]nterpretation/);
      expect(line.match(/interpretation/gi)).toHaveLength(1);
    }
  });

  it('falls back to the first substantial sentence when nothing names the answer', () => {
    const line = pickLine(2, 'Proc', 'X', 'Alpha process runs first every time. Beta process runs second.', undefined, 'Y');
    expect(line.toLowerCase()).toContain('alpha process');
    const frag = pickLine(2, 'Proc', 'X', 'See e.g. the appendix. Real teaching lives here instead.', undefined, 'Y');
    expect(frag.toLowerCase()).toContain('real teaching');
  });

  it('never teaches from a conclusion sentence', () => {
    const line = pickLine(2, 'Sky', 'Blue', 'The sky scatters short wavelengths. Therefore the answer is Blue.', undefined, 'Red');
    expect(line.toLowerCase()).toContain('scatters');
    expect(line.toLowerCase()).not.toContain('therefore');
  });
});

describe('shorten (clause-aware truncation)', () => {
  const { shorten } = _frustrationInternals();

  it('clips at a clause edge instead of mid-phrase', () => {
    expect(shorten('The quick brown fox jumps over things, and then keeps running far away today', 50)).toBe(
      'The quick brown fox jumps over things…',
    );
  });

  it('never splits a decimal-style comma', () => {
    expect(shorten('Value 3,14 is the ratio used here for all cases daily', 30)).toBe(
      'Value 3,14 is the ratio used…',
    );
  });

  it('falls back to word and hard cuts without commas', () => {
    expect(shorten('abcdefghijklmnopqrstuvwxyz abcdefghij', 20)).toBe('abcdefghijklmnopqrs…');
    expect(shorten('short', 20)).toBe('short');
  });
});

describe('previewRoastForWrong (TTS prefetch parity)', () => {
  const PARAMS = {
    topicId: 'physics-newton',
    topicLabel: 'Newton laws',
    correctAnswer: 'F equals m a',
    workedSolution: 'Force equals mass times acceleration.',
    hint: 'Think mass.',
  };

  it('predicts the exact line the next wrong will serve, without touching the meter', () => {
    const preview = previewRoastForWrong({ ...PARAMS, userAnswer: 'F equals m v' });
    expect(preview.tier).toBe(2);
    expect(getMeterSync(PARAMS.topicId)).toBe(0);
    const actual = getRoastForWrong({ ...PARAMS, userAnswer: 'F equals m v' });
    expect(actual.tier).toBe(preview.tier);
    expect(actual.roastLine).toBe(preview.roastLine);
    expect(getMeterSync(PARAMS.topicId)).toBe(15);
  });

  it('predicts the savage line once the meter is already there', () => {
    _setMeterForTest(PARAMS.topicId, 95);
    const preview = previewRoastForWrong({ ...PARAMS, userAnswer: 'nope' });
    expect(preview.tier).toBe(3);
    const actual = getRoastForWrong({ ...PARAMS, userAnswer: 'nope' });
    expect(actual.roastLine).toBe(preview.roastLine);
  });

  it('mirrors the safety fallback identically when the pick is banned', () => {
    const nasty = { ...PARAMS, userAnswer: 'dumb luck' };
    const preview = previewRoastForWrong(nasty);
    const actual = getRoastForWrong(nasty);
    expect(actual.roastLine).toBe(preview.roastLine);
    expect(isSafeLine(actual.roastLine)).toBe(true);
    expect(actual.roastLine).not.toContain('dumb luck');
  });
});
