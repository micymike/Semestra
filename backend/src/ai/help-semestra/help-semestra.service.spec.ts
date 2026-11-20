import { EmbeddingService } from '../../embedding/embedding.service';
import { HelpSemestraService } from './help-semestra.service';
import { createHelpSemestraTool, HELP_SEMESTRA_TOOL_NAME } from './help-semestra.tool';

function buildService() {
  const embeddings = {
    generateBatchEmbeddings: jest.fn().mockRejectedValue(new Error('embeddings unavailable in unit test')),
    generateEmbedding: jest.fn(),
    calculateCosineSimilarity: jest.fn(),
  } as unknown as EmbeddingService;
  return { service: new HelpSemestraService(embeddings), embeddings };
}

describe('HelpSemestraService', () => {
  it('retrieves grounded AI Tutor instructions with keyword fallback', async () => {
    const { service } = buildService();

    const result = JSON.parse(await service.search('Where do I find the AI Tutor?'));

    expect(result.found).toBe(true);
    expect(result.matches[0].source).toBe('Using the AI Tutor');
    expect(result.matches[0].guidance).toContain('Study Hub');
  });

  it('returns the getting-started guide for a broad Semestra how-to question', async () => {
    const { service } = buildService();

    const result = JSON.parse(await service.search('How do I use Semestra?'));

    expect(result.found).toBe(true);
    expect(result.matches[0].source).toBe('Getting started in Semestra');
  });

  it('does not invent product guidance for an unrelated query', async () => {
    const { service } = buildService();

    const result = JSON.parse(await service.search('What is the weather on Jupiter?'));

    expect(result.found).toBe(false);
    expect(result.message).toContain('Do not guess product steps');
  });

  it('exposes help_semestra as a LangChain structured tool', async () => {
    const { service } = buildService();
    const tool = createHelpSemestraTool(service);

    expect(tool.name).toBe(HELP_SEMESTRA_TOOL_NAME);
    const result = JSON.parse(await tool.invoke({ question: 'How do I use Semestra?' }));
    expect(result.matches[0].source).toBe('Getting started in Semestra');
  });
});
