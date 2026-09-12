/**
 * Shared "study-dense" content extraction used by flashcard and quiz generation.
 *
 * Feeding a whole 100KB+ lecture PDF to the model burns tokens and trips Azure
 * TPM rate limits (429). Instead, keep the document's opening context plus the
 * highest-signal lines (formulas, definitions, theorems, worked examples, …)
 * capped at ~12k chars — enough for high-quality questions without throttling.
 */
export function selectStudyDenseContent(content: string): string {
  const cleaned = content
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length <= 12000) return cleaned;

  const lines = cleaned.split('\n').map((line) => line.trim()).filter(Boolean);
  const scoredLines = lines
    .map((line, index) => ({
      line,
      index,
      score:
        (/[=+\-*/^√∑∫≈≤≥<>]/.test(line) ? 5 : 0) +
        (/\b(formula|theorem|solve|calculate|derive|proof|example|question|answer|method|steps?|equation|function|matrix|probability|variance|mean|limit|differentiat|integrat)\b/i.test(line) ? 4 : 0) +
        (/\d/.test(line) ? 2 : 0) +
        (line.length > 25 && line.length < 220 ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 90)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.line)
    .join('\n');

  const intro = cleaned.substring(0, 2500);
  return `${intro}\n\n--- HIGH-VALUE EXTRACTS ---\n${scoredLines}`.substring(0, 12000);
}
