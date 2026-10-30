import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { SummaryService } from './summary.service';

describe('SummaryService', () => {
  let complete: jest.Mock;
  let service: SummaryService;

  beforeEach(() => {
    complete = jest.fn();
    service = new SummaryService({} as any, { complete } as any);
  });

  it('rejects file-name-only input instead of asking the model to summarize metadata', async () => {
    await expect(service.generate('user-1', 'file-1', 'STA_2190_Life_Table_Week_5-1.pdf', 'Life tables', 'bullet'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(complete).not.toHaveBeenCalled();
  });

  it('rejects an apology/refusal instead of rendering it as the main idea', async () => {
    complete.mockResolvedValue({
      model: 'test-model',
      choices: [{ message: { content: JSON.stringify({
        mainIdea: "I'm sorry—I don't have the ability to extract the PDF contents.",
        keyPoints: ['See detailed summary below'],
        definitions: {},
        detailedSummary: 'Could you please paste the text from the PDF?',
      }) } }],
    });

    await expect(service.generate(
      'user-1', 'file-1', 'Actual readable study content. '.repeat(10), 'Life tables', 'bullet',
    )).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('returns a grounded structured summary for readable source text', async () => {
    complete.mockResolvedValue({
      model: 'test-model',
      choices: [{ message: { content: JSON.stringify({
        mainIdea: 'Life tables summarize survival and mortality by age.',
        keyPoints: ['The table records deaths in each age interval.'],
        definitions: { 'Central death rate': 'Deaths divided by exposure.' },
      }) } }],
    });

    const result = await service.generate(
      'user-1', 'file-1', 'Actual readable study content. '.repeat(10), 'Life tables', 'bullet',
    );

    expect(result.mainIdea).toContain('Life tables');
    expect(result.sourceId).toBe('file-1');
  });
});
