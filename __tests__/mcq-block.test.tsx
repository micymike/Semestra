import { getMCQPreamble, parseMCQ, parseOpenQuizQuestion, sanitizeQuizResponse } from '@/components/ai/mcq-block';

describe('parseMCQ', () => {
  it('parses one chat-answerable question with four radio options', () => {
    expect(parseMCQ(`Here is one question:

Q1: Is W = {(x,y) in R^2 | x + y = 5} a subspace?
A) Yes, because every line is a subspace
B) No, because the zero vector is not in W
C) Yes, because it is closed under addition
D) No, because it contains too many vectors`)).toEqual([
      {
        question: 'Is W = {(x,y) in R^2 | x + y = 5} a subspace?',
        options: [
          'Yes, because every line is a subspace',
          'No, because the zero vector is not in W',
          'Yes, because it is closed under addition',
          'No, because it contains too many vectors',
        ],
        correctIndex: null,
      },
    ]);
  });

  it('does not render a prose question without four options as a radio quiz', () => {
    expect(parseMCQ('Question: Is this set a subspace?')).toBeNull();
  });

  it('accepts a descriptive Question heading and options with period labels', () => {
    const response = `A quick check:

Question 1 – Zero-vector test
Is W = {(x,y) in R^2 | x + y = 5} a subspace?
A. Yes, because it is a line
B. No, because it does not contain the zero vector
C. Yes, because it is closed under addition
D. No, because it is not a set`;
    expect(getMCQPreamble(response)).toBe('A quick check:');
    expect(parseMCQ(response)).toEqual([
      {
        question: 'Zero-vector test\nIs W = {(x,y) in R^2 | x + y = 5} a subspace?',
        options: [
          'Yes, because it is a line',
          'No, because it does not contain the zero vector',
          'Yes, because it is closed under addition',
          'No, because it is not a set',
        ],
        correctIndex: null,
      },
    ]);
  });

  it('parses common model formatting with a bold Question heading and bold options', () => {
    expect(parseMCQ(`**Question:** Which condition must every subspace satisfy?
**A)** It must contain the zero vector
**B)** It must be finite
**C)** It must contain every vector in the ambient space
**D)** It must be closed under multiplication by positive scalars only`)).toEqual([
      {
        question: 'Which condition must every subspace satisfy?',
        options: [
          'It must contain the zero vector',
          'It must be finite',
          'It must contain every vector in the ambient space',
          'It must be closed under multiplication by positive scalars only',
        ],
        correctIndex: null,
      },
    ]);
  });

  it('parses a complete A-D quiz even when the model omits its question number', () => {
    const response = `Quick check:

Which condition must every subspace satisfy?

A. It must contain the zero vector
B. It must be finite
C. It must contain every vector in the ambient space
D. It must be closed under multiplication by positive scalars only`;

    expect(getMCQPreamble(response)).toBe('Quick check:');
    expect(parseMCQ(response)?.[0].question).toBe('Which condition must every subspace satisfy?');
  });

  it('keeps one question and removes answer keys and subsequent questions', () => {
    const raw = `Try this:

Q1: Is the zero vector in every subspace?
A) Yes
B) No
C) Only sometimes
D) Only in R^n

Q2: Is every line a subspace?
A) Yes
B) No
C) Only sometimes
D) It depends

Answer Key:
Q1: A
Q2: C`;
    const safe = sanitizeQuizResponse(raw);

    expect(safe).toContain('Q1: Is the zero vector in every subspace?');
    expect(safe).toContain('D) Only in R^n');
    expect(safe).not.toContain('Q2:');
    expect(safe).not.toContain('Answer Key');
    expect(safe).not.toContain('Q1: A');
    expect(parseMCQ(safe)).toHaveLength(1);
  });

  it('removes answer sketches from malformed non-MCQ quiz output', () => {
    const safe = sanitizeQuizResponse(`Question 1 – Zero-vector test
Is W a subspace?

Answer sketch
Zero is not in W, so no.

Question 2 – Closure
Is V closed under addition?`);

    expect(safe).toContain('Is W a subspace?');
    expect(safe).not.toContain('Answer sketch');
    expect(safe).not.toContain('Zero is not in W');
    expect(safe).not.toContain('Question 2');
  });

  it('keeps a malformed multiple-choice request answerable with a free-response input', () => {
    const safe = sanitizeQuizResponse('Question 1: Is W a subspace?\nAnswer: No.', true);

    expect(safe).toBe('Question 1: Is W a subspace?');
    expect(parseMCQ(safe)).toBeNull();
    expect(parseOpenQuizQuestion(safe)?.question).toBe('Is W a subspace?');
  });

  it('marks a headerless free-response quiz prompt for the in-chat answer field', () => {
    const safe = sanitizeQuizResponse('Quick check:\n\nIs the zero vector in every subspace?', true);

    expect(safe).toBe('Question: Is the zero vector in every subspace?');
    expect(parseOpenQuizQuestion(safe)?.question).toBe('Is the zero vector in every subspace?');
  });
});
