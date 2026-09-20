// Strip markdown formatting from text
export function stripMarkdown(text: string): string {
  if (!text) return text;

  // Preserve LaTeX math spans verbatim so formatting rules don't corrupt them
  const mathSpans: string[] = [];
  text = text.replace(
    /\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\$(?!\s)[^$\n]*[^\s$]\$/g,
    (match) => {
      mathSpans.push(match);
      return `\uE000${mathSpans.length - 1}\uE001`;
    },
  );

  // Preserve code blocks verbatim (```code```)
  const codeBlocks: string[] = [];
  text = text.replace(/```[\s\S]*?```/g, (match) => {
    codeBlocks.push(match);
    return `\uE002${codeBlocks.length - 1}\uE003`;
  });

  // Remove bold (**text** or __text__)
  text = text.replace(/\*\*(.+?)\*\*/g, '$1');
  text = text.replace(/__(.+?)__/g, '$1');

  // Remove italic (*text* only — leave _text_ alone to avoid corrupting snake_case)
  text = text.replace(/\*(.+?)\*/g, '$1');

  // Remove headers (# ## ### etc)
  text = text.replace(/^#+\s+/gm, '');

  // Remove inline code (`code`)
  text = text.replace(/`(.+?)`/g, '$1');

  // Remove links [text](url)
  text = text.replace(/\[(.+?)\]\(.+?\)/g, '$1');

  // Remove blockquotes (> text)
  text = text.replace(/^>\s+/gm, '');

  // Convert bullet lists to • prefix (keep numbered lists intact)
  text = text.replace(/^[\s]*[-*+]\s+/gm, '• ');

  // Convert <br> tags to newlines
  text = text.replace(/<br\s*\/?>/gi, '\n');

  // Restore preserved code blocks (strip only the ``` fences, keep content)
  text = text.replace(/\uE002(\d+)\uE003/g, (_, i) => {
    const block = codeBlocks[Number(i)];
    // Extract content between ``` lines
    const inner = block.replace(/^```[\w]*\n?/, '').replace(/\n?```$/, '');
    return inner;
  });

  // Restore preserved LaTeX math spans
  text = text.replace(/\uE000(\d+)\uE001/g, (_, i) => mathSpans[Number(i)]);

  return text.trim();
}
