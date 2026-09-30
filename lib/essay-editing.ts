export type EssayEditAction = 'add' | 'edit' | 'title';

export interface EssayEdit {
  action: EssayEditAction;
  paragraph?: number;
  text: string;
}

export interface EssayEditResponse {
  edits: EssayEdit[];
  message?: string;
}

function parseJsonCandidate(candidate: string): unknown | null {
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

function normaliseEdit(value: unknown): EssayEdit | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const text = typeof item.text === 'string' ? item.text.trim() : '';
  if (!text) return null;

  const action = item.action;
  if (action !== 'add' && action !== 'edit' && action !== 'title') return null;

  const paragraph = typeof item.paragraph === 'number' && Number.isInteger(item.paragraph)
    ? item.paragraph
    : undefined;

  if (action === 'edit' && (!paragraph || paragraph < 1)) return null;
  if (action === 'add' && paragraph !== undefined && paragraph < 1) return null;

  return { action, paragraph, text };
}

/**
 * Reads the structured edit protocol even when a provider adds a short
 * explanation or wraps the JSON in a Markdown fence.
 */
export function parseEssayEditResponse(response: string): EssayEditResponse | null {
  const cleaned = response
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const candidates = [cleaned];
  const arrayStart = cleaned.indexOf('[');
  const arrayEnd = cleaned.lastIndexOf(']');
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    candidates.push(cleaned.slice(arrayStart, arrayEnd + 1));
  }
  const objectStart = cleaned.indexOf('{');
  const objectEnd = cleaned.lastIndexOf('}');
  if (objectStart >= 0 && objectEnd > objectStart) {
    candidates.push(cleaned.slice(objectStart, objectEnd + 1));
  }

  for (const candidate of candidates) {
    const parsed = parseJsonCandidate(candidate);
    const rawEdits = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { edits?: unknown }).edits)
        ? (parsed as { edits: unknown[] }).edits
        : null;
    if (!rawEdits) continue;

    const edits = rawEdits
      .map(normaliseEdit)
      .filter((edit): edit is EssayEdit => edit !== null);
    const message = parsed && !Array.isArray(parsed) && typeof parsed === 'object'
      ? (parsed as { message?: unknown }).message
      : undefined;
    return {
      edits,
      message: typeof message === 'string' && message.trim() ? message.trim() : undefined,
    };
  }

  return null;
}

export function parseEssayEdits(response: string): EssayEdit[] {
  return parseEssayEditResponse(response)?.edits || [];
}

export interface ApplyEssayEditsResult {
  title: string;
  bodyText: string;
  applied: EssayEdit[];
  highlightedParagraphs: number[];
  titleChanged: boolean;
}

/** Applies only valid, in-range edits so an invalid model response cannot damage a draft. */
export function applyEssayEdits(
  title: string,
  bodyText: string,
  edits: EssayEdit[],
): ApplyEssayEditsResult {
  const paragraphs = bodyText
    .split(/\n\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  let nextTitle = title;
  const appliedIndexes = new Set<number>();
  const additions = new Map<number, string[]>();
  const editedParagraphIndexes = new Set<number>();

  // Replace original paragraphs before inserting any new ones. This preserves
  // the paragraph numbers supplied to the model, even if it returns an ADD
  // action before an EDIT action.
  edits.forEach((edit, index) => {
    if (edit.action === 'title') {
      nextTitle = edit.text;
      appliedIndexes.add(index);
    } else if (edit.action === 'edit') {
      const paragraphIndex = (edit.paragraph || 0) - 1;
      if (paragraphIndex >= 0 && paragraphIndex < paragraphs.length) {
        paragraphs[paragraphIndex] = edit.text;
        appliedIndexes.add(index);
        editedParagraphIndexes.add(paragraphIndex);
      }
    }
  });

  edits.forEach((edit, index) => {
    if (edit.action === 'add') {
      const insertionPoint = edit.paragraph === undefined ? paragraphs.length : edit.paragraph;
      if (insertionPoint >= 0 && insertionPoint <= paragraphs.length) {
        const atPoint = additions.get(insertionPoint) || [];
        atPoint.push(edit.text);
        additions.set(insertionPoint, atPoint);
        appliedIndexes.add(index);
      }
    }
  });

  const nextParagraphs: string[] = [];
  const highlightedParagraphs: number[] = [];
  for (let index = 0; index < paragraphs.length; index += 1) {
    nextParagraphs.push(paragraphs[index]);
    if (editedParagraphIndexes.has(index)) highlightedParagraphs.push(nextParagraphs.length);
    const newParagraphs = additions.get(index + 1) || [];
    newParagraphs.forEach((paragraph) => {
      nextParagraphs.push(paragraph);
      highlightedParagraphs.push(nextParagraphs.length);
    });
  }
  if (paragraphs.length === 0) {
    (additions.get(0) || []).forEach((paragraph) => {
      nextParagraphs.push(paragraph);
      highlightedParagraphs.push(nextParagraphs.length);
    });
  }

  const applied = edits.filter((_, index) => appliedIndexes.has(index));

  return {
    title: nextTitle,
    bodyText: nextParagraphs.join('\n\n'),
    applied,
    highlightedParagraphs,
    titleChanged: nextTitle !== title,
  };
}
