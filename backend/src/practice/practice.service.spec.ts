import { BadRequestException, BadGatewayException } from '@nestjs/common';
import { PracticeService } from './practice.service';

function responseFor(count: number, type: string, offset = 0) {
  return {
    choices: [{
      message: {
        content: JSON.stringify({
          problems: Array.from({ length: count }, (_, index) => ({
            id: `p${index + 1}`,
            type,
            topic: 'Life tables',
            difficulty: 2,
            question: type.includes('blank') || type.includes('blank')
              ? `The central death rate question ${offset + index} is _____.`
              : `Question ${offset + index}: define a life table term.`,
            options: type === 'mcq' ? ['A', 'B', 'C', 'D'] : undefined,
            correctAnswer: type === 'mcq' ? 'A' : 'answer',
            acceptableAnswers: [],
            workedSolution: 'The answer follows from the source material.',
            hints: ['Review the definition.'],
            estimatedTimeMin: 2,
            sourceConcepts: ['mortality'],
          })),
        }),
      },
    }],
  };
}

describe('PracticeService generation', () => {
  const sourceContent = 'Life tables organize mortality and survival measures by age. '.repeat(8);
  let complete: jest.Mock;
  let service: PracticeService;

  beforeEach(() => {
    complete = jest.fn();
    service = new PracticeService({} as any, { complete } as any);
  });

  it('splits a 30-question fill-blank request into complete, correctly typed batches', async () => {
    let sequence = 0;
    complete.mockImplementation(({ messages }: any) => {
      const prompt = messages[0].content as string;
      const count = Number(prompt.match(/Generate exactly (\d+) complete problems/)?.[1]);
      sequence += count;
      return responseFor(count, 'fill in the blank', sequence - count);
    });

    const result = await service.generate('user-1', {
      sourceId: 'source-1', sourceTitle: 'Life tables', sourceContent,
      problemTypes: ['fill-blank'], count: 30,
    });

    expect(result.problems).toHaveLength(30);
    expect(result.problems.every((problem) => problem.type === 'fill-blank')).toBe(true);
    expect(new Set(result.problems.map((problem) => problem.id)).size).toBe(30);
    expect(complete).toHaveBeenCalledTimes(6);
  });

  it('retries only the missing remainder of a short model batch', async () => {
    complete
      .mockResolvedValueOnce(responseFor(2, 'fill-blank'))
      .mockResolvedValueOnce(responseFor(3, 'fill-blank', 10));

    const result = await service.generate('user-1', {
      sourceId: 'source-1', sourceTitle: 'Life tables', sourceContent,
      problemTypes: ['fill-blank'], count: 5,
    });

    expect(result.problems).toHaveLength(5);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1][0].messages[0].content).toContain('Generate exactly 3 complete problems');
  });

  it('rejects title-only sources before calling the model', async () => {
    await expect(service.generate('user-1', {
      sourceId: 'source-1', sourceTitle: 'Week 5', sourceContent: 'STA_2190_Life_Table_Week_5-1.pdf', count: 5,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(complete).not.toHaveBeenCalled();
  });

  it('does not silently return an incomplete set after retrying', async () => {
    complete.mockResolvedValue(responseFor(1, 'mcq'));
    await expect(service.generate('user-1', {
      sourceId: 'source-1', sourceTitle: 'Life tables', sourceContent,
      problemTypes: ['mcq'], count: 5,
    })).rejects.toBeInstanceOf(BadGatewayException);
  });
});
