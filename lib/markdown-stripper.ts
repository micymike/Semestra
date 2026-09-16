// Strip markdown formatting from text
export function stripMarkdown(text: string): string {
  if (!text) return text;

  // Preserve LaTeX math spans verbatim so formatting rules don't corrupt them
  // (e.g. subscripts like \(a_n\) must not be treated as italic).
  const mathSpans: string[] = [];
  text = text.replace(
    /\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\$(?!\s)[^$\n]*[^\s$]\$/g,
    (match) => {
      mathSpans.push(match);
      return `\uE000${mathSpans.length - 1}\uE001`;
    },
  );

  // Remove bold (**text** or __text__)
  text = text.replace(/\*\*(.+?)\*\*/g, '$1');
  text = text.replace(/__(.+?)__/g, '$1');

  // Remove italic (*text* or _text_)
  text = text.replace(/\*(.+?)\*/g, '$1');
  text = text.replace(/_(.+?)_/g, '$1');

  // Remove headers (# ## ### etc)
  text = text.replace(/^#+\s+/gm, '');

  // Remove code blocks (```code```)
  text = text.replace(/```[\s\S]*?```/g, '');

  // Remove inline code (`code`)
  text = text.replace(/`(.+?)`/g, '$1');

  // Remove links [text](url)
  text = text.replace(/\[(.+?)\]\(.+?\)/g, '$1');

  // Remove blockquotes (> text)
  text = text.replace(/^>\s+/gm, '');

  // Remove list markers (-, *, +, or numbers)
  text = text.replace(/^[\s]*[-*+]\s+/gm, '• ');
  text = text.replace(/^[\s]*\d+\.\s+/gm, '');

  // Convert <br> tags to newlines
  text = text.replace(/<br\s*\/?>/gi, '\n');

  // Restore preserved LaTeX math spans
  text = text.replace(/\uE000(\d+)\uE001/g, (_, i) => mathSpans[Number(i)]);

  return text.trim();
}
