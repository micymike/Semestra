// Strip markdown formatting from text
export function stripMarkdown(text: string): string {
  if (!text) return text;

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

  // Remove horizontal rules (---, ***, ___)
  text = text.replace(/^(\-{3,}|\*{3,}|_{3,})$/gm, '');

  // Remove blockquotes (> text)
  text = text.replace(/^>\s+/gm, '');

  // Remove list markers (-, *, +, or numbers)
  text = text.replace(/^[\s]*[-*+]\s+/gm, '• ');
  text = text.replace(/^[\s]*\d+\.\s+/gm, '');

  return text.trim();
}
