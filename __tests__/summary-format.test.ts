import { formatSummaryForClipboard } from '@/lib/summary-format';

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
