/**
 * Spec §10 — conversation summaries must preserve the EDUCATIONAL state,
 * not merely recount the discussion. Another session should be able to
 * continue teaching without repeating itself or losing misconceptions.
 */

import { buildEducationalSummaryPrompt } from '../lib/tutor-context';

describe('educational summary prompt', () => {
  const messages = [
    { role: 'user', content: 'Explain unbiasedness of estimators' },
    { role: 'assistant', content: 'An estimator is unbiased when E[X̂] = θ...' },
    { role: 'user', content: 'So bias of X̄ + 2 is zero right?' },
    { role: 'assistant', content: 'Actually E[X̄ + 2] = μ + 2, so the bias is 2.' },
  ];

  it('asks for demonstrated understanding with evidence', () => {
    const prompt = buildEducationalSummaryPrompt(messages);
    expect(prompt).toMatch(/demonstrated understanding/i);
    expect(prompt).toMatch(/evidence/i);
  });

  it('asks for precisely named misconceptions, not vague impressions', () => {
    const prompt = buildEducationalSummaryPrompt(messages);
    expect(prompt).toMatch(/misconception/i);
    expect(prompt).toMatch(/confuses bias with unbiasedness/);
    expect(prompt).not.toMatch(/struggled with estimators(?!\")/);
  });

  it('asks for the next recommended learning action', () => {
    expect(buildEducationalSummaryPrompt(messages)).toMatch(/next learning action/i);
  });

  it('truncates long messages to bound the token budget', () => {
    const long = [{ role: 'user', content: 'x'.repeat(5000) }];
    const prompt = buildEducationalSummaryPrompt(long);
    // 300-char truncation per message (spec §3C: bounded context budget)
    expect(prompt).not.toContain('x'.repeat(301));
  });

  it('includes the conversation itself in order', () => {
    const prompt = buildEducationalSummaryPrompt(messages);
    const firstIdx = prompt.indexOf('Explain unbiasedness');
    const lastIdx = prompt.indexOf('bias is 2');
    expect(firstIdx).toBeGreaterThan(-1);
    expect(lastIdx).toBeGreaterThan(firstIdx);
    expect(prompt).toContain('user: ');
    expect(prompt).toContain('assistant: ');
  });
});
