import { parseMCQ } from '@/components/ai/mcq-block';

describe('parseMCQ', () => {
  it('parses one chat-answerable question with four radio options', () => {
    expect(parseMCQ(`Here is one question:

Q1: Is W = {(x,y) in R^2 | x + y = 5} a subspace?
A) Yes, because every line is a subspace
B) No, because the zero vector is not in W
C) Yes, because it is closed under addition
D) No, because it contains too many vectors`)).toEqual([
      {
        question: 'Q1: Is W = {(x,y) in R^2 | x + y = 5} a subspace?',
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
});
