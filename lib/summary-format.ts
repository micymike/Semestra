import { renderLatex } from './latex-renderer';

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

/**
 * Plain-text version for saved notes. My Notes renders plain text, so raw
 * markdown (`**`, `##`, backticks) would show up as litter. This keeps the
 * exact same sections/order but strips the markers: headers become
 * ALL-CAPS labels, bold/italic/code become plain words, `- ` becomes `•`.
 * LaTeX math is converted to readable Unicode for the same reason — raw
 * `\frac{...}` commands would otherwise show as litter in My Notes.
 */
export function formatSummaryForNote(result: SummaryClipboardContent): string {
  const stripInline = (t: string): string =>
    renderLatex(
      t
        .replace(/(\*\*|__)(.*?)\1/g, '$2') // **bold** / __bold__
        .replace(/(^|[\s(>"'])\*([^*]+?)\*/g, '$1$2') // *italic*
        .replace(/`([^`]*)`/g, '$1') // `code`
        .replace(/^#{1,6}\s+/gm, '') // ## headers inside AI text
        .replace(/^>\s?/gm, '') // quotes
        .replace(/^[ \t]*---+[ \t]*$/gm, '') // rules
        .replace(/[ \t]{2,}/g, ' ')
        .trim(),
      { displayIndent: '' },
    );

  const sections: string[] = [result.sourceTitle.trim(), ''];
  const detailedSummary = result.detailedSummary?.trim();
  if (detailedSummary) sections.push('DETAILED SUMMARY', '', stripInline(detailedSummary), '');
  if (result.mainIdea?.trim()) sections.push('MAIN IDEA', '', stripInline(result.mainIdea), '');

  const keyPoints = result.keyPoints.filter(point =>
    point.trim() && !(detailedSummary && point.trim().toLowerCase() === 'see detailed summary below'),
  );
  if (keyPoints.length > 0) {
    sections.push('KEY POINTS', '');
    keyPoints.forEach((point, i) => sections.push(`${i + 1}. ${stripInline(point)}`));
    sections.push('');
  }

  const entries = Object.entries(result.definitions);
  if (entries.length > 0) {
    sections.push('KEY TERMS', '');
    entries.forEach(([term, definition]) =>
      sections.push(`• ${stripInline(term)} — ${stripInline(definition)}`),
    );
    sections.push('');
  }

  return sections.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
