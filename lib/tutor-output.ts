import {
  parseArtifactSegments,
  type ArtifactSegment,
  type DocumentPayload,
} from './artifacts';
import {
  parseChallengeSegments,
  type ChallengeData,
  type ChallengeSegment,
} from './challenge-protocol';
import {
  parseMarkingSegments,
  type MarkingData,
  type MarkingSegment,
} from './marking-protocol';
import {
  parseTutorVisualSegments,
  type TutorVisual,
  type TutorVisualSegment,
} from './tutor-visual-protocol';

export type TutorOutputSegment =
  | { type: 'text'; text: string }
  | { type: 'document'; doc: DocumentPayload }
  | { type: 'visual'; visual: TutorVisual }
  | { type: 'challenge'; challenge: ChallengeData }
  | { type: 'marking'; marking: MarkingData }
  | { type: 'answerInput'; question: string };

export const ANSWER_INPUT_OPEN = '[ANSWER_INPUT]';
export const ANSWER_INPUT_CLOSE = '[/ANSWER_INPUT]';

type ParsedSegment = ArtifactSegment | TutorVisualSegment | MarkingSegment | ChallengeSegment;

const PARSERS = [
  parseArtifactSegments,
  parseTutorVisualSegments,
  parseMarkingSegments,
  parseChallengeSegments,
] as const;

function parseAnswerInputSegments(content: string): TutorOutputSegment[] | null {
  if (!content.includes(ANSWER_INPUT_OPEN)) return null;

  const segments: TutorOutputSegment[] = [];
  const pattern = /\[ANSWER_INPUT\]([\s\S]*?)\[\/ANSWER_INPUT\]/gi;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(content)) !== null) {
    const precedingText = content.slice(cursor, match.index);
    if (precedingText) segments.push({ type: 'text', text: precedingText });

    const question = match[1].trim();
    if (question && question.length <= 2000) {
      segments.push({ type: 'answerInput', question });
    } else if (question) {
      segments.push({ type: 'text', text: question });
    }
    cursor = pattern.lastIndex;
  }

  const trailingText = content.slice(cursor);
  if (trailingText) {
    const danglingMarker = trailingText.indexOf(ANSWER_INPUT_OPEN);
    if (danglingMarker === -1) {
      segments.push({ type: 'text', text: trailingText });
    } else {
      const prefix = trailingText.slice(0, danglingMarker);
      if (prefix) segments.push({ type: 'text', text: prefix });
      const incompleteQuestion = trailingText
        .slice(danglingMarker + ANSWER_INPUT_OPEN.length)
        .replaceAll(ANSWER_INPUT_CLOSE, '')
        .trim();
      if (incompleteQuestion) segments.push({ type: 'text', text: incompleteQuestion });
    }
  }

  return segments;
}

function normalizeSegment(segment: ParsedSegment): TutorOutputSegment {
  if (segment.type === 'document') return segment;
  if (segment.type === 'visual') return segment;
  if (segment.type === 'challenge') return segment;
  if (segment.type === 'marking') return segment;
  return { type: 'text', text: segment.text };
}

function mergeAdjacentText(segments: TutorOutputSegment[]): TutorOutputSegment[] {
  return segments.reduce<TutorOutputSegment[]>((merged, segment) => {
    const previous = merged[merged.length - 1];
    if (segment.type === 'text' && previous?.type === 'text') {
      merged[merged.length - 1] = { type: 'text', text: previous.text + segment.text };
    } else {
      merged.push(segment);
    }
    return merged;
  }, []);
}

/**
 * Parse output protocols in layers so text surrounding one block can still
 * contain another supported block.
 */
export function parseTutorOutputSegments(
  content: string,
  parserIndex = 0,
): TutorOutputSegment[] {
  if (parserIndex >= PARSERS.length) {
    const answerInputSegments = parseAnswerInputSegments(content);
    const fallbackSegments = answerInputSegments ?? (content ? [{ type: 'text' as const, text: content }] : []);
    return mergeAdjacentText(fallbackSegments.map((segment) =>
      segment.type === 'text'
        ? { ...segment, text: segment.text.replace(/\[\/?ANSWER_INPUT\]/gi, '') }
        : segment,
    ));
  }

  const parsed = PARSERS[parserIndex](content);
  if (!parsed) return parseTutorOutputSegments(content, parserIndex + 1);

  return parsed.flatMap((segment) => {
    if (segment.type === 'text') {
      return parseTutorOutputSegments(segment.text, parserIndex + 1);
    }
    return [normalizeSegment(segment)];
  });
}
