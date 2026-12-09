import { formatSummaryForClipboard, formatSummaryForNote } from '@/lib/summary-format';

describe('formatSummaryForClipboard', () => {
  it('copies the detailed summary and every useful section, not a placeholder', () => {
    const output = formatSummaryForClipboard({
      sourceTitle: 'Life tables',
      detailedSummary: 'A life table describes survival by age.\n\nIt records deaths and exposure.',
      mainIdea: 'Life tables describe mortality across ages.',
      keyPoints: ['Deaths are summarized by age.', 'See detailed summary below'],
      definitions: { 'Central death rate': 'Deaths divided by exposure.' },
    });

    expect(output).toContain('A life table describes survival by age.');
    expect(output).toContain('Life tables describe mortality across ages.');
    expect(output).toContain('Deaths are summarized by age.');
    expect(output).toContain('Central death rate');
    expect(output).not.toContain('See detailed summary below');
  });
});

describe('formatSummaryForNote', () => {
  it('converts LaTeX math to readable Unicode instead of saving raw commands', () => {
    const output = formatSummaryForNote({
      sourceTitle: 'Quadratic formula',
      detailedSummary: 'For $ax^2+bx+c=0$, use $$x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}$$',
      mainIdea: 'Quadratics have at most two roots.',
      keyPoints: ['The discriminant is $\\Delta=b^2-4ac$'],
      definitions: { 'Coefficient': 'The number multiplying $x^2$.' },
    });

    expect(output).not.toContain('\\frac');
    expect(output).not.toContain('\\sqrt');
    expect(output).toContain('²');
    expect(output).toContain('√');
    expect(output).toContain('±');
  });
});
