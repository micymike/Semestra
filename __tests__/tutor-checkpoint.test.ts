import {
  CHECKPOINT_HEADINGS,
  CHECKPOINT_TEMPLATE,
  buildCheckpointUpdatePrompt,
  validateCheckpoint,
  checkpointNudge,
} from '@/lib/tutor-context';

describe('checkpoint engine (borrowed from OpenCode compaction)', () => {
  test('template has all headings in order', () => {
    const idx = CHECKPOINT_HEADINGS.map((h) => CHECKPOINT_TEMPLATE.indexOf(h));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  test('history comes BEFORE the instruction (or model answers old questions)', () => {
    const prompt = buildCheckpointUpdatePrompt(null, [
      { role: 'user', content: 'what is photosynthesis?' },
    ]);
    const historyAt = prompt.indexOf('what is photosynthesis?');
    const instructionAt = prompt.indexOf('Output exactly the Markdown structure');
    expect(historyAt).toBeGreaterThanOrEqual(0);
    expect(instructionAt).toBeGreaterThan(historyAt);
    expect(prompt).toMatch(/End of conversation history/);
    expect(prompt).toMatch(/reference material only/);
  });

  test('previous checkpoint is merged, not stacked', () => {
    const prev = '## Topic & Goal\n- Algebra\n' + CHECKPOINT_HEADINGS.slice(1).map((h) => `${h}\n- (none)`).join('\n');
    const prompt = buildCheckpointUpdatePrompt(prev, [{ role: 'user', content: 'now quadratics' }]);
    expect(prompt).toMatch(/Update the checkpoint below/);
    expect(prompt).toMatch(/Algebra/);
  });

  test('validator catches missing sections, nudge names them', () => {
    const good = CHECKPOINT_HEADINGS.join('\n');
    expect(validateCheckpoint(good)).toEqual([]);
    const bad = '## Topic & Goal\n- x';
    const missing = validateCheckpoint(bad);
    expect(missing.length).toBe(CHECKPOINT_HEADINGS.length - 1);
    expect(checkpointNudge(missing)).toMatch(missing[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 20));
  });
});
