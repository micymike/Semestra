import { Injectable, Logger } from '@nestjs/common';
import { Document } from '@langchain/core/documents';
import { BaseRetriever } from '@langchain/core/retrievers';
import { EmbeddingService } from '../../embedding/embedding.service';
import {
  SEMESTRA_HELP_KNOWLEDGE_VERSION,
  SEMESTRA_HELP_PASSAGES,
  SemestraHelpPassage,
} from './semestra-help.knowledge';

const MAX_QUERY_CHARS = 500;
const MAX_RESULTS = 3;
const MIN_VECTOR_SCORE = 0.27;
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'can', 'do', 'does', 'for', 'how', 'i', 'in', 'is', 'it',
  'me', 'my', 'of', 'on', 'please', 'the', 'to', 'use', 'using', 'what', 'when',
  'where', 'which', 'who', 'why', 'with', 'you', 'your', 'semestra',
]);

type IndexedPassage = SemestraHelpPassage & { embedding?: number[] };
type HelpMetadata = { sourceId: string; title: string; relevance: number };

function tokens(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !STOP_WORDS.has(word)))];
}

function lexicalScore(query: string, passage: SemestraHelpPassage): number {
  const queryTerms = tokens(query);
  if (!queryTerms.length) return 0;
  const titleAndKeywords = new Set(tokens(`${passage.title} ${passage.keywords.join(' ')}`));
  const body = new Set(tokens(passage.content));
  const matched = queryTerms.reduce((score, term) =>
    score + (titleAndKeywords.has(term) ? 2 : body.has(term) ? 1 : 0), 0);
  return matched / (queryTerms.length * 2);
}

@Injectable()
export class HelpSemestraService extends BaseRetriever<HelpMetadata> {
  private readonly logger = new Logger(HelpSemestraService.name);
  private indexPromise: Promise<IndexedPassage[]> | null = null;

  get lc_namespace(): string[] {
    return ['semestra', 'help'];
  }

  constructor(private readonly embeddings: EmbeddingService) {
    super({ tags: ['semestra', 'product-help', 'rag'] });
  }

  async search(question: string): Promise<string> {
    const query = (question || '').trim().slice(0, MAX_QUERY_CHARS);
    if (query.length < 3) return this.noResults(query);

    const documents = await this.invoke(query);
    if (!documents.length) return this.noResults(query);

    return JSON.stringify({
      found: true,
      knowledgeVersion: SEMESTRA_HELP_KNOWLEDGE_VERSION,
      matches: documents.map((document) => ({
        source: document.metadata.title,
        relevance: document.metadata.relevance,
        guidance: document.pageContent,
      })),
    });
  }

  async _getRelevantDocuments(query: string): Promise<Document<HelpMetadata>[]> {
    const passages = await this.getIndex();
    let queryEmbedding: number[] | undefined;
    if (passages.some((passage) => passage.embedding?.length)) {
      try {
        queryEmbedding = await this.embeddings.generateEmbedding(query);
      } catch (error) {
        this.logger.warn(`Query embedding unavailable; using keyword fallback (${error instanceof Error ? error.message : 'unknown error'})`);
      }
    }

    const ranked = passages
      .map((passage) => {
        const vectorScore = queryEmbedding && passage.embedding
          ? this.embeddings.calculateCosineSimilarity(queryEmbedding, passage.embedding)
          : 0;
        const keywordScore = lexicalScore(query, passage);
        const score = queryEmbedding && passage.embedding
          ? vectorScore * 0.8 + keywordScore * 0.2
          : keywordScore;
        return { passage, score, vectorScore, keywordScore };
      })
      .filter(({ score, keywordScore }) => score >= MIN_VECTOR_SCORE || keywordScore >= 0.4)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RESULTS);

    let relevant = ranked;
    if (!relevant.length) {
      const broadGettingStartedQuestion = /\b(how.*\b(use|start|begin)|getting started|what is semestra)\b/i.test(query);
      const gettingStarted = broadGettingStartedQuestion
        ? passages.find((passage) => passage.id === 'getting-started')
        : undefined;
      if (gettingStarted) {
        relevant = [{ passage: gettingStarted, score: 1, vectorScore: 1, keywordScore: 1 }];
      }
    }

    return relevant.map(({ passage, score }) => new Document({
      pageContent: passage.content,
      metadata: {
        sourceId: passage.id,
        title: passage.title,
        relevance: Number(score.toFixed(3)),
      },
    }));
  }

  private noResults(query: string): string {
    return JSON.stringify({
      found: false,
      knowledgeVersion: SEMESTRA_HELP_KNOWLEDGE_VERSION,
      query,
      message: 'No sufficiently relevant official Semestra help passage was found. Do not guess product steps; ask what screen or feature the student means.',
    });
  }

  private getIndex(): Promise<IndexedPassage[]> {
    if (!this.indexPromise) {
      this.indexPromise = this.buildIndex().catch((error) => {
        this.indexPromise = null;
        this.logger.warn(`Could not build Semestra help vector index; using keyword retrieval (${error instanceof Error ? error.message : 'unknown error'})`);
        return SEMESTRA_HELP_PASSAGES.map((passage) => ({ ...passage }));
      });
    }
    return this.indexPromise;
  }

  private async buildIndex(): Promise<IndexedPassage[]> {
    try {
      const texts = SEMESTRA_HELP_PASSAGES.map((passage) =>
        `${passage.title}\nKeywords: ${passage.keywords.join(', ')}\n${passage.content}`,
      );
      const vectors = await this.embeddings.generateBatchEmbeddings(texts);
      return SEMESTRA_HELP_PASSAGES.map((passage, index) => ({ ...passage, embedding: vectors[index] }));
    } catch (error) {
      this.logger.warn(`Semestra help embeddings unavailable; using keyword retrieval (${error instanceof Error ? error.message : 'unknown error'})`);
      return SEMESTRA_HELP_PASSAGES.map((passage) => ({ ...passage }));
    }
  }
}
