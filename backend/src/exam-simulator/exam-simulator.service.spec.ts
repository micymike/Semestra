import { BadRequestException } from '@nestjs/common';
import { ExamSimulatorService } from './exam-simulator.service';

describe('ExamSimulatorService topic mode', () => {
  const complete = jest.fn();
  const getFileById = jest.fn();

  function buildService() {
    return new ExamSimulatorService(
      {} as any,
      { complete } as any,
      { getFileById } as any,
      {} as any,
    );
  }

  const validExamJson = JSON.stringify({
    questions: [
      {
        id: 'q1', type: 'short-answer', question: 'Question ONE (30 MARKS)',
        section: 'A', isCompulsory: true, marks: 30,
        subParts: [{ label: '(a)', question: 'Define X', marks: 30 }],
        correctAnswer: 'model', acceptableAnswers: [],
      },
    ],
  });

  beforeEach(() => {
    jest.clearAllMocks();
    complete.mockResolvedValue({ choices: [{ message: { content: validExamJson } }] });
    getFileById.mockResolvedValue(null);
  });

  it('generates from notes as before (study-material prompt, 200-char minimum)', async () => {
    const service = buildService();
    const content = 'x'.repeat(500);
    const result = await service.generate('u1', 'src', 'Notes', content, 2, ['long-answer'], 60);

    expect(result.questions).toHaveLength(1);
    const [call] = complete.mock.calls;
    const system = call[0].messages.find((m: any) => m.role === 'system').content as string;
    expect(system).toContain('Based on the provided study material');
    expect(getFileById).not.toHaveBeenCalled();
  });

  it('rejects thin notes without a file fallback', async () => {
    const service = buildService();
    await expect(
      service.generate('u1', 'src', 'Notes', 'too short', 2, ['long-answer'], 60),
    ).rejects.toThrow(BadRequestException);
    expect(getFileById).toHaveBeenCalledWith('src');
    expect(complete).not.toHaveBeenCalled();
  });

  it('generates from a short typed brief in topic mode (no file lookup)', async () => {
    const service = buildService();
    const result = await service.generate(
      'u1', 'topic-1', 'Newton-Raphson', 'Newton-Raphson method with examples',
      2, ['long-answer'], 60, 'topic',
    );

    expect(result.questions).toHaveLength(1);
    expect(getFileById).not.toHaveBeenCalled();
    const [call] = complete.mock.calls;
    const system = call[0].messages.find((m: any) => m.role === 'system').content as string;
    const user = call[0].messages.find((m: any) => m.role === 'user').content as string;
    expect(system).toContain('No study notes were provided');
    expect(user).toContain('<<<TOPIC>>>');
    expect(user).toContain('Newton-Raphson method with examples');
  });

  it('rejects an empty topic brief', async () => {
    const service = buildService();
    await expect(
      service.generate('u1', 'topic-1', 'Custom topic', '  ', 2, ['long-answer'], 60, 'topic'),
    ).rejects.toThrow(BadRequestException);
    expect(complete).not.toHaveBeenCalled();
  });
});
