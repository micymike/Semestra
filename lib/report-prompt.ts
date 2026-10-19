/**
 * report-prompt.ts — prompt builder for structured study reports.
 *
 * Extracted from slide-deck.ts when slide generation was removed.
 * Pure logic (no React Native imports).
 */

export function buildReportPrompt(topic: string, context?: string): string {
  const ctx = context && context.trim() ? `\nGround the report in this course material:\n${context.trim().slice(0, 8000)}` : '';
  return `You write structured study reports for university students. Topic: "${topic}".${ctx}

Return the report as Markdown with this exact structure:

# <Report title>
<One-paragraph executive summary>

## Key Findings
- <finding>
- <finding>
- <finding>

## <Section heading>
<2-4 paragraphs or bullets with the substance>

## <Section heading>
<2-4 paragraphs or bullets with the substance>

| <Column> | <Column> |
|---|---|
| <cell> | <cell> |

## Conclusion
<Closing paragraph with takeaways>

RULES:
- 3-5 ## sections plus Key Findings and Conclusion. A comparison table where it genuinely helps (at most one).
- Substantive and specific to the topic — definitions, mechanisms, examples, dates/figures where relevant.
- Markdown only: #, ##, bullets, **bold**, tables. No LaTeX, no code fences, no preamble before the # title.`;
}