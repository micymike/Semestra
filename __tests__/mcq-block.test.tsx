import { getMCQPreamble, hasAnswerInputPair, parseMCQ, parseOpenQuizQuestion, sanitizeQuizResponse, sanitizeTutorFinalResponse, countQuestionHeaders } from '@/components/ai/mcq-block';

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

  it('parses an explicit batch into one entry per question', () => {
    const response = `Here are 3 questions:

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

Q3: Is {0} a subspace?
A) Yes
B) No
C) Only sometimes
D) Only in R^n`;
    expect(countQuestionHeaders(response)).toBe(3);
    expect(parseMCQ(response)).toHaveLength(1);
    expect(parseMCQ(response, 3)).toHaveLength(3);
    expect(parseMCQ(response, 2)).toHaveLength(2);
    expect(parseMCQ(response, 3)?.[2].question).toContain('{0}');
  });

  it('keeps a requested batch while still stripping a leaked answer key', () => {
    const raw = `Try these:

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
    const safe = sanitizeQuizResponse(raw, false, 2);
    expect(safe).toContain('Q1: Is the zero vector in every subspace?');
    expect(safe).toContain('Q2: Is every line a subspace?');
    expect(safe).not.toContain('Answer Key');
    expect(safe).not.toContain('Q1: A');
    expect(parseMCQ(safe, 2)).toHaveLength(2);
  });

  it('removes answer sketches from malformed non-MCQ quiz output', () => {    const safe = sanitizeQuizResponse(`Question 1 – Zero-vector test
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

  it('does not infer a response field from conversational prose alone', () => {
    expect(parseOpenQuizQuestion('Would you like me to explain further?')).toBeNull();
  });
});

describe('hasAnswerInputPair', () => {
  it('detects a well-formed pair', () => {
    expect(hasAnswerInputPair('[ACTION: ASK]\n[ANSWER_INPUT]What is your next step?[/ANSWER_INPUT]')).toBe(true);
  });

  it('rejects a dangling open marker (mid-stream partial output)', () => {
    expect(hasAnswerInputPair('Let me check: [ANSWER_INPUT]What is')).toBe(false);
  });
});

describe('sanitizeTutorFinalResponse', () => {
  const guidedPre = (text: string) => text.replace(/\[ACTION:[^\]]*\]/gi, '').trim();

  it('keeps an [ANSWER_INPUT] question intact on a quiz turn triggered by a submitted answer', () => {
    // Turn N: student submitted "My answers:\nFree response: x = 3" -> turn N is a quiz turn,
    // and the tutor's reply is the next answerable practice question.
    const response = guidedPre('[ACTION: ASK][ANSWER_INPUT]What is the derivative at x = 2?[/ANSWER_INPUT]');
    const result = sanitizeTutorFinalResponse(response, true, false);
    expect(result).toContain('[ANSWER_INPUT]What is the derivative at x = 2?[/ANSWER_INPUT]');
    expect(result).not.toContain('could not find a question');
  });

  it('keeps the pair intact even when the student explicitly requested a quiz', () => {
    const response = guidedPre('[ACTION: ASK][ANSWER_INPUT]Explain what happens to the exponent?[/ANSWER_INPUT]');
    expect(sanitizeTutorFinalResponse(response, true, true)).toBe(response);
  });

  it('lets a complete MCQ block win so answer keys are still stripped', () => {
    const response = `Quick quiz:
Q1: Is 4 prime?
A) No
B) Yes
C) 2
D) 9

Answer:
C`;
    const result = sanitizeTutorFinalResponse(response, true, true);
    expect(result).toContain('Q1: Is 4 prime?');
    expect(result).not.toContain('Answer:');
    expect(result).not.toContain('[ANSWER_INPUT]');
  });

  it('still forces a question on quiz turns without structured output', () => {
    const result = sanitizeTutorFinalResponse('Quick check below.\nPlease compute 7 x 8?', true, true);
    expect(result).toContain('Question: Quick check below.\nPlease compute 7 x 8?');
  });

  it('returns ordinary prose unchanged on non-quiz turns', () => {
    const text = 'Nice work — that reasoning holds.';
    expect(sanitizeTutorFinalResponse(text, false, false)).toBe(text);
  });
});
