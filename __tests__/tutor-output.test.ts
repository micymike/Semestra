import { encodeReportBlock } from '@/lib/artifacts';
import {
  ANSWER_INPUT_CLOSE,
  ANSWER_INPUT_OPEN,
  parseTutorOutputSegments,
} from '@/lib/tutor-output';

describe('tutor output protocol composition', () => {
  it('preserves mixed prose, visuals, challenges, rubrics, and reports in order', () => {
    const response = [
      'Intro.',
      '[VISUAL]{"type":"diagram","nodes":[{"id":"a","label":"A","x":0.2,"y":0.5},{"id":"b","label":"B","x":0.8,"y":0.5}],"edges":[{"from":"a","to":"b"}]}[/VISUAL]',
      'Try this:',
      '[CHALLENGE]\ntitle: Practice\nmarks: 2\nquestion: Explain your answer.\n[/CHALLENGE]',
      '[MARKING]\nscore: 1\nmax: 1\ncriterion: 1 | Reasoning | 1/1 | correct | Clear reasoning.\n[/MARKING]',
      encodeReportBlock('# Summary\nA short report.'),
      'Done.',
    ].join('\n');

    const segments = parseTutorOutputSegments(response);

    expect(segments.map((segment) => segment.type)).toEqual([
      'text',
      'visual',
      'text',
      'challenge',
      'marking',
      'document',
      'text',
    ]);
    expect(segments[1]).toMatchObject({ type: 'visual', visual: { type: 'diagram' } });
    expect(segments[3]).toMatchObject({ type: 'challenge', challenge: { title: 'Practice' } });
    expect(segments[4]).toMatchObject({ type: 'marking', marking: { score: 1, max: 1 } });
    expect(segments[5]).toMatchObject({ type: 'document', doc: { title: 'Summary' } });
  });

  it('turns explicitly answerable questions into input segments alongside prose', () => {
    const segments = parseTutorOutputSegments(
      `Explanation. ${ANSWER_INPUT_OPEN}What changes if the exponent is negative?${ANSWER_INPUT_CLOSE} Afterward.`,
    );

    expect(segments).toEqual([
      { type: 'text', text: 'Explanation. ' },
      { type: 'answerInput', question: 'What changes if the exponent is negative?' },
      { type: 'text', text: ' Afterward.' },
    ]);
  });

  it('shows unfinished answer input text during streaming without leaking tags', () => {
    const segments = parseTutorOutputSegments(
      `Question: ${ANSWER_INPUT_OPEN}Explain the next step`,
    );

    expect(segments).toEqual([{ type: 'text', text: 'Question: Explain the next step' }]);
  });

  it('keeps an explicit answer field adjacent to prose and other structured output', () => {
    const response = [
      'Use the derivative rule.',
      '[VISUAL]{"type":"diagram","nodes":[{"id":"a","label":"Input","x":0.2,"y":0.5},{"id":"b","label":"Output","x":0.8,"y":0.5}],"edges":[{"from":"a","to":"b"}]}[/VISUAL]',
      `[ACTION: ASK]${ANSWER_INPUT_OPEN}What is the derivative at x = 2?${ANSWER_INPUT_CLOSE}`,
    ].join('\n');

    expect(parseTutorOutputSegments(response).map((segment) => segment.type)).toEqual([
      'text',
      'visual',
      'text',
      'answerInput',
    ]);
  });

  it('does not interpret ordinary conversational questions as answer inputs', () => {
    expect(parseTutorOutputSegments('Would you like me to explain further?')).toEqual([
      { type: 'text', text: 'Would you like me to explain further?' },
    ]);
  });
});
