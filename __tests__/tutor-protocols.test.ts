/**
 * Regression tests for the tutor protocol parsers, validation, context
 * assembly, and prompt building.
 *
 * Covers: mathematical accuracy, direct solutions, guided learning, tone
 * adaptation, missing context, malformed output, and variable marking rubrics.
 */

import {
  parseMarkingSegments,
  validateMarking,
  sanitizeMarking,
  type MarkingData,
} from '@/lib/marking-protocol';
import {
  parseChallengeSegments,
  validateChallenge,
} from '@/lib/challenge-protocol';
import {
  buildTutorInstructions,
  buildTutorContextFromQuery,
  mapIntentToTutor,
  TASK_INSTRUCTIONS,
  QUIZ_INSTRUCTIONS,
  quizInstructions,
  extractRequestedCount,
  isExplicitQuizRequest,
  EMPTY_CONTEXT,
  SEMESTRA_CORE_RULES,
  SITUATIONAL_AWARENESS,
  type TutorContext,
} from '@/lib/tutor-context';
import { TEACHING_STYLE, CHALLENGE_PROTOCOL, MARKING_PROTOCOL } from '@/lib/tutor-persona';

// ---------------------------------------------------------------------------
// Marking protocol — parser
// ---------------------------------------------------------------------------

describe('parseMarkingSegments', () => {
  const validMarking = `[MARKING]
score: 3
max: 5
verdict: Good start
encouragement: You're getting the setup right. Keep going.
criterion: 1 | Applying expectation | 1/1 | correct | You correctly started.
criterion: 2 | Linearity | 1/1 | correct | Good application.
criterion: 3 | Algebra | 0/1 | incorrect | The algebra doesn't follow.
criterion: 4 | Conclusion | 0/1 | incorrect | Didn't calculate bias.
criterion: 5 | Insight | 1/1 | correct | Good observation about convergence.
[/MARKING]

Let's fix your working...`;

  it('parses a valid marking block', () => {
    const segments = parseMarkingSegments(validMarking);
    expect(segments).not.toBeNull();
    expect(segments!.length).toBe(2);
    expect(segments![0].type).toBe('marking');
    if (segments![0].type === 'marking') {
      const m = segments![0].marking;
      expect(m.score).toBe(3);
      expect(m.max).toBe(5);
      expect(m.verdict).toBe('Good start');
      expect(m.criteria.length).toBe(5);
      expect(m.criteria[0].name).toBe('Applying expectation');
      expect(m.criteria[0].score).toBe(1);
      expect(m.criteria[0].max).toBe(1);
      expect(m.criteria[0].correct).toBe(true);
      expect(m.criteria[2].correct).toBe(false);
    }
    expect(segments![1].type).toBe('text');
  });

  it('returns null when no marking markers present', () => {
    expect(parseMarkingSegments('Just a regular response')).toBeNull();
  });

  it('handles empty string', () => {
    expect(parseMarkingSegments('')).toBeNull();
  });

  it('handles marking with weighted criteria (2/3)', () => {
    const weighted = `[MARKING]
score: 4
max: 5
verdict: Solid
encouragement: Good work.
criterion: 1 | Setup | 1/1 | correct | Good.
criterion: 2 | Derivation | 2/3 | correct | Mostly correct.
criterion: 3 | Conclusion | 1/1 | correct | Right.
[/MARKING]`;
    const segments = parseMarkingSegments(weighted);
    expect(segments).not.toBeNull();
    if (segments![0].type === 'marking') {
      expect(segments![0].marking.criteria[1].score).toBe(2);
      expect(segments![0].marking.criteria[1].max).toBe(3);
    }
  });

  it('handles streaming case (dangling open marker)', () => {
    const streaming = `Some text [MARKING]
score: 3
max: 5
verdict: Good`;
    const segments = parseMarkingSegments(streaming);
    expect(segments).not.toBeNull();
    // Should not crash, should produce text segments
    expect(segments!.length).toBeGreaterThan(0);
    // The whole point of this path: raw markers must never reach the student.
    expect(JSON.stringify(segments)).not.toContain('[MARKING]');
    expect(segments!.every((s) => s.type === 'text')).toBe(true);
  });

  it('handles multiple marking blocks', () => {
    const double = `[MARKING]
score: 1
max: 2
verdict: Needs work
encouragement: Try again.
criterion: 1 | Setup | 1/1 | correct | Good.
criterion: 2 | Finish | 0/1 | incorrect | Incomplete.
[/MARKING]

Second attempt:

[MARKING]
score: 2
max: 2
verdict: Solid work
encouragement: Better!
criterion: 1 | Setup | 1/1 | correct | Good.
criterion: 2 | Finish | 1/1 | correct | Complete.
[/MARKING]`;
    const segments = parseMarkingSegments(double);
    expect(segments).not.toBeNull();
    const markings = segments!.filter((s) => s.type === 'marking');
    expect(markings.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Marking validation
// ---------------------------------------------------------------------------

describe('validateMarking', () => {
  it('accepts valid marking', () => {
    const m: MarkingData = {
      score: 3, max: 5, verdict: 'Good', encouragement: 'Nice',
      criteria: [
        { number: 1, name: 'A', score: 1, max: 1, correct: true, feedback: 'ok' },
        { number: 2, name: 'B', score: 1, max: 1, correct: true, feedback: 'ok' },
        { number: 3, name: 'C', score: 1, max: 1, correct: true, feedback: 'ok' },
        { number: 4, name: 'D', score: 0, max: 1, correct: false, feedback: 'no' },
        { number: 5, name: 'E', score: 0, max: 1, correct: false, feedback: 'no' },
      ],
    };
    expect(validateMarking(m)).toBe(true);
  });

  it('rejects score > max', () => {
    expect(validateMarking({ score: 6, max: 5, verdict: '', encouragement: '', criteria: [] })).toBe(false);
  });

  it('rejects negative score', () => {
    expect(validateMarking({ score: -1, max: 5, verdict: '', encouragement: '', criteria: [] })).toBe(false);
  });

  it('rejects max = 0', () => {
    expect(validateMarking({ score: 0, max: 0, verdict: '', encouragement: '', criteria: [] })).toBe(false);
  });

  it('rejects criterion score > criterion max', () => {
    const m: MarkingData = {
      score: 1, max: 1, verdict: '', encouragement: '',
      criteria: [{ number: 1, name: 'A', score: 2, max: 1, correct: true, feedback: '' }],
    };
    expect(validateMarking(m)).toBe(false);
  });

  it('rejects criteria max sum != total max', () => {
    const m: MarkingData = {
      score: 1, max: 5, verdict: '', encouragement: '',
      criteria: [
        { number: 1, name: 'A', score: 1, max: 1, correct: true, feedback: '' },
        { number: 2, name: 'B', score: 0, max: 1, correct: false, feedback: '' },
      ],
    };
    expect(validateMarking(m)).toBe(false);
  });

  it('accepts weighted criteria where sum matches', () => {
    const m: MarkingData = {
      score: 4, max: 5, verdict: '', encouragement: '',
      criteria: [
        { number: 1, name: 'A', score: 1, max: 1, correct: true, feedback: '' },
        { number: 2, name: 'B', score: 2, max: 3, correct: true, feedback: '' },
        { number: 3, name: 'C', score: 1, max: 1, correct: true, feedback: '' },
      ],
    };
    expect(validateMarking(m)).toBe(true);
  });

  it('rejects criterion scores that do not sum to the total score', () => {
    // Regression: the header used to be able to show "3/5" above a breakdown
    // of five full-mark green ticks.
    const m: MarkingData = {
      score: 3, max: 5, verdict: '', encouragement: '',
      criteria: [
        { number: 1, name: 'A', score: 1, max: 1, correct: true, feedback: '' },
        { number: 2, name: 'B', score: 1, max: 1, correct: true, feedback: '' },
        { number: 3, name: 'C', score: 1, max: 1, correct: true, feedback: '' },
        { number: 4, name: 'D', score: 1, max: 1, correct: true, feedback: '' },
        { number: 5, name: 'E', score: 1, max: 1, correct: true, feedback: '' },
      ],
    };
    expect(validateMarking(m)).toBe(false);
  });
});

describe('sanitizeMarking', () => {
  it('clamps score to max', () => {
    const result = sanitizeMarking({ score: 10, max: 5, verdict: '', encouragement: '', criteria: [] });
    expect(result.score).toBe(5);
  });

  it('clamps negative score to 0', () => {
    const result = sanitizeMarking({ score: -3, max: 5, verdict: '', encouragement: '', criteria: [] });
    expect(result.score).toBe(0);
  });

  it('provides default verdict', () => {
    const result = sanitizeMarking({ score: 0, max: 5, verdict: '', encouragement: '', criteria: [] });
    expect(result.verdict).toBe('Needs work');
  });

  it('preserves partial credit on weighted criteria', () => {
    // Regression: `correct: score >= max` flattened 2/3 to a red X.
    const result = sanitizeMarking({
      score: 2, max: 3, verdict: 'Almost there', encouragement: '',
      criteria: [
        { number: 1, name: 'Derivation', score: 2, max: 3, correct: true, feedback: 'Mostly right' },
      ],
    });
    expect(result.criteria[0].correct).toBe(true);
    expect(result.score).toBe(2);
    expect(result.max).toBe(3);
  });

  it('overrides a full-mark criterion the model called incorrect', () => {
    const result = sanitizeMarking({
      score: 1, max: 1, verdict: '', encouragement: '',
      criteria: [{ number: 1, name: 'A', score: 1, max: 1, correct: false, feedback: '' }],
    });
    expect(result.criteria[0].correct).toBe(true);
  });

  it('overrides a zero-mark criterion the model called correct', () => {
    const result = sanitizeMarking({
      score: 0, max: 1, verdict: '', encouragement: '',
      criteria: [{ number: 1, name: 'A', score: 0, max: 1, correct: true, feedback: '' }],
    });
    expect(result.criteria[0].correct).toBe(false);
  });

  it('derives the total score from the criteria, not the stated total', () => {
    const result = sanitizeMarking({
      score: 3, max: 5, verdict: '', encouragement: '',
      criteria: [
        { number: 1, name: 'A', score: 1, max: 1, correct: true, feedback: '' },
        { number: 2, name: 'B', score: 1, max: 1, correct: true, feedback: '' },
        { number: 3, name: 'C', score: 1, max: 1, correct: true, feedback: '' },
        { number: 4, name: 'D', score: 1, max: 1, correct: true, feedback: '' },
        { number: 5, name: 'E', score: 1, max: 1, correct: true, feedback: '' },
      ],
    });
    expect(result.score).toBe(5);
    expect(result.max).toBe(5);
  });

  it('always returns a rubric that passes validateMarking', () => {
    const broken: MarkingData = {
      score: 99, max: 0, verdict: '', encouragement: '',
      criteria: [
        { number: 1, name: 'A', score: 4, max: 2, correct: false, feedback: '' },
        { number: 2, name: 'B', score: -1, max: 3, correct: true, feedback: '' },
      ],
    };
    expect(validateMarking(broken)).toBe(false);
    expect(validateMarking(sanitizeMarking(broken))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Challenge protocol — parser
// ---------------------------------------------------------------------------

describe('parseChallengeSegments', () => {
  const validChallenge = `Here's a question for you.

[CHALLENGE]
title: Unbiasedness
marks: 5
hint: Start with E[X̂] = ...
question: Let $X_1, \\ldots, X_n$ be a random sample. Is $\\hat\\mu$ unbiased?
[/CHALLENGE]

Good luck!`;

  it('parses a valid challenge', () => {
    const segments = parseChallengeSegments(validChallenge);
    expect(segments).not.toBeNull();
    const challenge = segments!.find((s) => s.type === 'challenge');
    expect(challenge).toBeDefined();
    if (challenge?.type === 'challenge') {
      expect(challenge.challenge.title).toBe('Unbiasedness');
      expect(challenge.challenge.marks).toBe(5);
      expect(challenge.challenge.hint).toContain('E[X̂]');
      expect(challenge.challenge.question).toContain('random sample');
    }
  });

  it('returns null when no challenge markers present', () => {
    expect(parseChallengeSegments('Just teaching text')).toBeNull();
  });

  it('handles empty string', () => {
    expect(parseChallengeSegments('')).toBeNull();
  });

  it('handles streaming case (dangling open marker)', () => {
    const streaming = `Teaching text [CHALLENGE]
title: Test
marks: 5
question: What is 2+2?`;
    const segments = parseChallengeSegments(streaming);
    expect(segments).not.toBeNull();
    // The whole point of this path: raw markers must never reach the student.
    expect(JSON.stringify(segments)).not.toContain('[CHALLENGE]');
    // A dangling block with a real question salvages to a card — a card
    // beats prose for an answerable question.
    const challenge = segments!.find((s) => s.type === 'challenge');
    expect(challenge).toBeDefined();
    if (challenge?.type === 'challenge') {
      expect(challenge.challenge.question).toContain('2+2');
    }
  });

  it('handles challenge without hint', () => {
    const noHint = `[CHALLENGE]
title: Test
marks: 3
question: Solve for x: 2x = 6
[/CHALLENGE]`;
    const segments = parseChallengeSegments(noHint);
    expect(segments).not.toBeNull();
    if (segments![0].type === 'challenge') {
      expect(segments![0].challenge.hint).toBeUndefined();
    }
  });
});

describe('validateChallenge', () => {
  it('accepts valid challenge', () => {
    expect(validateChallenge({ question: 'Solve 2x=6', marks: 5, title: 'Test' })).toBe(true);
  });

  it('rejects empty question', () => {
    expect(validateChallenge({ question: '', marks: 5 })).toBe(false);
  });

  it('rejects whitespace-only question', () => {
    expect(validateChallenge({ question: '   ', marks: 5 })).toBe(false);
  });

  it('rejects zero marks', () => {
    expect(validateChallenge({ question: 'Solve 2x=6', marks: 0 })).toBe(false);
  });

  it('accepts challenge without marks', () => {
    expect(validateChallenge({ question: 'Solve 2x=6' })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Tutor context — assembly and serialization
// ---------------------------------------------------------------------------

describe('buildTutorContextFromQuery', () => {
  it('returns empty context for no input', () => {
    const ctx = buildTutorContextFromQuery({});
    expect(ctx.course.name).toBeUndefined();
    expect(ctx.course.currentTopic).toBeUndefined();
  });

  it('maps courseName to course.name', () => {
    const ctx = buildTutorContextFromQuery({ courseName: 'Statistics 101' });
    expect(ctx.course.name).toBe('Statistics 101');
  });

  it('maps unitName to course.currentTopic', () => {
    const ctx = buildTutorContextFromQuery({ unitName: 'Theory of Estimation' });
    expect(ctx.course.currentTopic).toBe('Theory of Estimation');
  });

  it('prefers unitName over currentUnit', () => {
    const ctx = buildTutorContextFromQuery({ unitName: 'Unit A', currentUnit: 'Unit B' });
    expect(ctx.course.currentTopic).toBe('Unit A');
  });

  it('extracts academic context fields', () => {
    const ctx = buildTutorContextFromQuery({
      academicContext: { subject: 'Mathematics', academicLevel: 'Year 2', examFormat: 'Written' },
    });
    expect(ctx.course.subject).toBe('Mathematics');
    expect(ctx.course.academicLevel).toBe('Year 2');
    expect(ctx.course.examFormat).toBe('Written');
  });
});

// ---------------------------------------------------------------------------
// Intent mapping
// ---------------------------------------------------------------------------

describe('mapIntentToTutor', () => {
  it('maps math to solve', () => {
    expect(mapIntentToTutor('math')).toBe('solve');
  });

  it('maps quiz to practice', () => {
    expect(mapIntentToTutor('quiz')).toBe('practice');
  });

  it('maps guided_learning to guided_learning', () => {
    expect(mapIntentToTutor('guided_learning')).toBe('guided_learning');
  });

  it('maps exam_tips to revise', () => {
    expect(mapIntentToTutor('exam_tips')).toBe('revise');
  });

  it('maps general to explain', () => {
    expect(mapIntentToTutor('general')).toBe('explain');
  });

  it('maps explain to explain', () => {
    expect(mapIntentToTutor('explain')).toBe('explain');
  });
});

describe('interactive quiz instructions', () => {
  it('asks one question and withholds the answer until the student responds', () => {
    expect(QUIZ_INSTRUCTIONS).toContain('exactly ONE multiple-choice question');
    expect(QUIZ_INSTRUCTIONS).toContain('Do NOT include an answer key');
    expect(QUIZ_INSTRUCTIONS).toContain("Wait for the student's selection");
    expect(TASK_INSTRUCTIONS.practice).toContain('Use the task-specific question format when one is provided');
    expect(CHALLENGE_PROTOCOL).toContain('use that format instead of a challenge card');
    expect(SITUATIONAL_AWARENESS).toContain('"My answers:" responses to a multiple-choice question');
    expect(SITUATIONAL_AWARENESS).toContain('Never reveal later answers');
    expect(QUIZ_INSTRUCTIONS).not.toContain('Generate 3-5 multiple choice questions');
    expect(QUIZ_INSTRUCTIONS).not.toContain('After all questions, provide an answer key');
  });

  it('recognizes explicit question-generation requests without matching general questions', () => {
    expect(isExplicitQuizRequest('give me some questions based on the above')).toBe(true);
    expect(isExplicitQuizRequest('Can you quiz me on vector spaces?')).toBe(true);
    expect(isExplicitQuizRequest('I have a question about vector spaces')).toBe(false);
  });

  it('recognizes numbered batch requests without matching statements of fact', () => {
    expect(isExplicitQuizRequest('give me 5 questions')).toBe(true);
    expect(isExplicitQuizRequest('generate 3 mcqs on thermodynamics')).toBe(true);
    expect(isExplicitQuizRequest('I have 5 questions about vector spaces')).toBe(false);
    expect(isExplicitQuizRequest('ask IT a question')).toBe(false);
  });

  it('extracts an explicit question count and clamps it to a sane batch', () => {
    expect(extractRequestedCount('give me 5 questions')).toBe(5);
    expect(extractRequestedCount('generate three mcqs')).toBe(3);
    expect(extractRequestedCount('give me 5 more questions')).toBe(5);
    expect(extractRequestedCount('give me 20 questions')).toBe(10);
    expect(extractRequestedCount('give me questions')).toBeNull();
    expect(extractRequestedCount('quiz me on vector spaces')).toBeNull();
  });

  it('keeps the default single-question prompt byte-identical without a count', () => {
    expect(quizInstructions()).toBe(QUIZ_INSTRUCTIONS);
    expect(quizInstructions(1)).toBe(QUIZ_INSTRUCTIONS);
    expect(quizInstructions(null)).toBe(QUIZ_INSTRUCTIONS);
  });

  it('emits an explicit batch prompt with headers and no answer key', () => {
    const batch = quizInstructions(5);
    expect(batch).toContain('exactly 5 multiple-choice questions');
    expect(batch).toContain('Q1:');
    expect(batch).toContain('Q5:');
    expect(batch).not.toContain('Q6:');
    expect(batch).toContain('Do NOT include an answer key');
    expect(batch).toContain('say which are correct');
  });

  it('forbids repeating the same equation in plain and formatted notation', () => {
    expect(SEMESTRA_CORE_RULES).toContain('Write each mathematical expression only once');
  });
});

// ---------------------------------------------------------------------------
// Prompt assembly
// ---------------------------------------------------------------------------

describe('buildTutorInstructions', () => {
  it('produces non-empty prompt for every intent', () => {
    const intents: Array<keyof typeof TASK_INSTRUCTIONS> = [
      'explain', 'solve', 'guided_learning', 'practice', 'mark', 'debug', 'revise',
    ];
    for (const intent of intents) {
      const prompt = buildTutorInstructions({
        context: EMPTY_CONTEXT,
        intent,
      });
      expect(prompt.length).toBeGreaterThan(100);
      expect(prompt).toContain('TEACHING PRINCIPLES');
      expect(prompt).toContain('TASK:');
    }
  });

  it('includes challenge and marking protocols', () => {
    const prompt = buildTutorInstructions({
      context: EMPTY_CONTEXT,
      intent: 'practice',
    });
    expect(prompt).toContain('[CHALLENGE]');
    expect(prompt).toContain('[/CHALLENGE]');
    expect(prompt).toContain('[MARKING]');
    expect(prompt).toContain('[/MARKING]');
  });

  it('includes context when provided', () => {
    const ctx: TutorContext = {
      student: { preferredTone: 'professional' },
      course: { name: 'Statistics', currentTopic: 'Estimation' },
      learning: {},
      session: {},
    };
    const prompt = buildTutorInstructions({ context: ctx, intent: 'explain' });
    expect(prompt).toContain('Statistics');
    expect(prompt).toContain('Estimation');
    expect(prompt).toContain('professional');
  });

  it('omits context section when empty', () => {
    const prompt = buildTutorInstructions({
      context: EMPTY_CONTEXT,
      intent: 'explain',
    });
    expect(prompt).not.toContain('LEARNER CONTEXT');
  });

  it('includes instruction precedence policy', () => {
    const prompt = buildTutorInstructions({
      context: EMPTY_CONTEXT,
      intent: 'explain',
    });
    expect(prompt).toContain('INSTRUCTION PRECEDENCE');
    expect(prompt).toContain('Explicit instructions');
  });

  it('includes task-specific instructions', () => {
    const prompt = buildTutorInstructions({
      context: EMPTY_CONTEXT,
      intent: 'solve',
      taskSpecificInstructions: 'Show all steps in LaTeX.',
    });
    expect(prompt).toContain('Show all steps in LaTeX.');
  });

  it('omits card protocols when disabled (essay path)', () => {
    // Regression: the `intent === "essay"` exclusion was dropped in the
    // refactor, so essay prompts started carrying both card protocols.
    const prompt = buildTutorInstructions({
      context: EMPTY_CONTEXT,
      intent: 'solve',
      protocols: { challenge: false, marking: false },
    });
    expect(prompt).not.toContain('[CHALLENGE]');
    expect(prompt).not.toContain('[MARKING]');
    expect(prompt).toContain('TEACHING PRINCIPLES');
    expect(prompt).toContain('TASK:');
  });

  it('can disable one protocol independently', () => {
    const prompt = buildTutorInstructions({
      context: EMPTY_CONTEXT,
      intent: 'practice',
      protocols: { marking: false },
    });
    expect(prompt).toContain('[CHALLENGE]');
    expect(prompt).not.toContain('[MARKING]');
  });
});

// ---------------------------------------------------------------------------
// Persona — backward compatibility
// ---------------------------------------------------------------------------

describe('tutor-persona exports', () => {
  it('TEACHING_STYLE is non-empty and universal', () => {
    expect(TEACHING_STYLE.length).toBeGreaterThan(100);
    expect(TEACHING_STYLE).toContain('TEACHING PRINCIPLES');
    expect(TEACHING_STYLE).toContain('Adapt');
  });

  it('does not mandate specific slang', () => {
    // The universal persona should not hardcode specific Kenyan slang
    // as mandatory behavior (it can mention it as optional)
    expect(TEACHING_STYLE).not.toContain('MANDATORY');
    expect(TEACHING_STYLE).not.toContain('ALWAYS use');
  });

  it('CHALLENGE_PROTOCOL has correct markers', () => {
    expect(CHALLENGE_PROTOCOL).toContain('[CHALLENGE]');
    expect(CHALLENGE_PROTOCOL).toContain('[/CHALLENGE]');
  });

  it('MARKING_PROTOCOL has correct markers', () => {
    expect(MARKING_PROTOCOL).toContain('[MARKING]');
    expect(MARKING_PROTOCOL).toContain('[/MARKING]');
  });

  it('MARKING_PROTOCOL supports weighted criteria', () => {
    expect(MARKING_PROTOCOL).toContain('2/3');
    expect(MARKING_PROTOCOL).toContain('different weights');
  });
});
describe('single-line protocol blocks (model emits whole card on one line)', () => {
  it('parses a single-line challenge into a card', async () => {
    const { parseChallengeSegments } = await import('@/lib/challenge-protocol');
    const raw = 'Teaching. [CHALLENGE] title: Exact trig marks: 4 hint: Use triangles question: Find tan 60. [/CHALLENGE] Done.';
    const segs = parseChallengeSegments(raw);
    expect(segs).not.toBeNull();
    const card = segs!.find((s) => s.type === 'challenge');
    expect(card).toBeDefined();
    if (card?.type === 'challenge') {
      expect(card.challenge.question).toContain('tan 60');
      expect(card.challenge.marks).toBe(4);
    }
    expect(JSON.stringify(segs)).not.toContain('[CHALLENGE]');
  });

  it('parses a single-line marking rubric', async () => {
    const { parseMarkingSegments } = await import('@/lib/marking-protocol');
    const raw = '[MARKING] score: 4 max: 5 verdict: Good encouragement: Keep going criterion: 1 | Method | 2/2 | correct | Well done [/MARKING]';
    const segs = parseMarkingSegments(raw);
    expect(segs).not.toBeNull();
    const m = segs!.find((s) => s.type === 'marking');
    expect(m).toBeDefined();
    if (m?.type === 'marking') {
      expect(m.marking.score).toBe(4);
      expect(m.marking.criteria.length).toBeGreaterThan(0);
    }
  });
});
