export interface SummaryClipboardContent {
  sourceTitle: string;
  mainIdea: string;
  keyPoints: string[];
  definitions: Record<string, string>;
  detailedSummary?: string;
}

export function formatSummaryForClipboard(result: SummaryClipboardContent): string {
  const sections = [`# ${result.sourceTitle}`];
  const detailedSummary = result.detailedSummary?.trim();
  if (detailedSummary) sections.push(`## Detailed Summary\n\n${detailedSummary}`);
  if (result.mainIdea?.trim()) sections.push(`## Main Idea\n\n${result.mainIdea.trim()}`);

  const keyPoints = result.keyPoints.filter(point =>
    point.trim() && !(detailedSummary && point.trim().toLowerCase() === 'see detailed summary below'),
  );
  if (keyPoints.length > 0) {
    sections.push(`## Key Points\n\n${keyPoints.map((point, i) => `${i + 1}. ${point}`).join('\n')}`);
  }

  const definitions = Object.entries(result.definitions).map(([term, definition]) => `- **${term}**: ${definition}`);
  if (definitions.length > 0) sections.push(`## Key Terms\n\n${definitions.join('\n')}`);

  return sections.join('\n\n');
}
