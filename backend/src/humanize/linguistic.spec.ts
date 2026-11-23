import { analyzeLinguistics, combineLinguistic, splitSentences } from './linguistic';

// Deliberately flat, repetitive, tell-packed prose (what raw model output looks like).
const AI_FLAT = [
  'Furthermore, the results of the experiment were significant and robust.',
  'Moreover, the data showcases a seamless relationship between the variables.',
  'In conclusion, the findings delve into a tapestry of vibrant insights.',
  'Additionally, it is important to note that the methodology was cutting-edge and comprehensive.',
  'Consequently, the study unleashes a myriad of opportunities for future research and development.',
  'Finally, the analysis underscores the pivotal role of seamless integration in modern systems.',
].join(' ');

// Varied human prose: mixed lengths, concrete diction, one idea per breath.
const HUMAN_VARIED = [
  'The titration took all afternoon.',
  'I overshot the endpoint twice because the burette tap sticks when the lab gets hot, and nobody has logged a maintenance request since March.',
  'No.',
  'We re-ran the last three samples after recalibrating, then plotted the corrected curve on graph paper because the printer was jammed again.',
  'Sleep.',
].join(' ');

describe('linguistic signals', () => {
  it('splits sentences and counts words sanely', () => {
    const parts = splitSentences('Hello world. This is Dr. Smith speaking. Really? Yes!');
    expect(parts.length).toBeGreaterThanOrEqual(3);
    expect(parts[0].words).toBe(2);
  });

  it('rates metronomic AI-like rhythm as highly uniform', () => {
    const { signals } = analyzeLinguistics(AI_FLAT);
    const u = signals.find((s) => s.name === 'uniformity')!;
    expect(u.score).not.toBeNull();
    expect(u.score!).toBeGreaterThan(0.5);
  });

  it('rates varied human rhythm as non-uniform', () => {
    const { signals } = analyzeLinguistics(HUMAN_VARIED);
    const u = signals.find((s) => s.name === 'uniformity')!;
    expect(u.score).not.toBeNull();
    expect(u.score!).toBeLessThan(0.4);
  });

  it('detects AI-tell phrases and names evidence', () => {
    const { signals } = analyzeLinguistics(AI_FLAT);
    const p = signals.find((s) => s.name === 'ai_phrases')!;
    expect(p.score!).toBeGreaterThan(0.3);
    expect(p.evidence.join(' ').toLowerCase()).toContain('delve');
  });

  it('finds no tells in plain human text', () => {
    const { signals } = analyzeLinguistics(HUMAN_VARIED);
    const p = signals.find((s) => s.name === 'ai_phrases')!;
    expect(p.score).toBe(0);
  });

  it('flags em-dash-heavy sentences individually', () => {
    const text = 'The result was clear\u2014the model had memorised the answers\u2014so we discarded that run entirely and started over with fresh data.';
    const { signals, sentenceFlags } = analyzeLinguistics(`${text} ${HUMAN_VARIED}`);
    const d = signals.find((s) => s.name === 'em_dashes')!;
    expect(d.score!).toBeGreaterThan(0.5);
    expect(sentenceFlags.length).toBeGreaterThan(0);
    expect(sentenceFlags[0].reasons.join(' ')).toMatch(/em-dash/i);
  });

  it('abstains (null) on too-short text instead of guessing', () => {
    const { signals } = analyzeLinguistics('Short text here.');
    expect(signals.find((s) => s.name === 'uniformity')!.score).toBeNull();
    expect(signals.find((s) => s.name === 'repetition')!.score).toBeNull();
  });

  it('combineLinguistic returns null when every signal abstains', () => {
    expect(combineLinguistic([
      { name: 'a', score: null, weight: 1, evidence: [] },
    ]).score).toBeNull();
  });

  it('combineLinguistic weights present signals and skips abstentions', () => {
    const { score } = combineLinguistic([
      { name: 'a', score: 0.8, weight: 3, evidence: [] },
      { name: 'b', score: null, weight: 1, evidence: [] },
      { name: 'c', score: 0.2, weight: 1, evidence: [] },
    ]);
    // (0.8*3 + 0.2*1) / 4 = 0.65 — the abstention must not drag it toward 0.
    expect(score!).toBeCloseTo(0.65, 5);
  });
});
