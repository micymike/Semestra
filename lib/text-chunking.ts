// Advanced Text Chunking Utilities for RAG Processing
// Token-aware, semantic splitting, hierarchical structures
// Compatible with LangChain/LlamaIndex and vector databases

export type DocumentType = 'academic' | 'slides' | 'notes' | 'other';
export type TokenizerType = 'openai' | 'gemini' | 'character';
export type ChunkStrategy = 'token' | 'semantic' | 'hierarchical' | 'hybrid';

export interface TokenizerConfig {
  readonly type: TokenizerType;
  readonly modelName?: string; // e.g., 'gpt-4', 'text-embedding-3-large', 'gemini-pro'
  readonly tokensPerChunk: number;
  readonly chunkOverlap: number;
}

export interface SemanticConfig {
  readonly enabled: boolean;
  readonly similarityThreshold: number;
  readonly minSemanticSize: number;
  readonly maxSemanticSize: number;
  readonly embeddingModel?: string;
}

export interface HierarchicalConfig {
  readonly enabled: boolean;
  readonly preserveStructure: boolean;
  readonly levelHeaders: string[];
  readonly createParentChunks: boolean;
  readonly maxParentSize: number;
}

export interface ChunkOptions {
  readonly maxChunkSize: number;
  readonly minChunkSize: number;
  readonly overlapSize: number;
  readonly respectParagraphs: boolean;
  readonly respectSentences: boolean;
  readonly tokenizer: TokenizerConfig;
  readonly semantic: SemanticConfig;
  readonly hierarchical: HierarchicalConfig;
  readonly strategy: ChunkStrategy;
  readonly enableScoring: boolean;
}

export interface TextChunkMetadata {
  readonly wordCount: number;
  readonly sentenceCount: number;
  readonly paragraphCount: number;
  readonly hasHeaders: boolean;
  readonly hasLists: boolean;
  readonly hasCode: boolean;
  readonly tokenCount: number;
  readonly semanticScore?: number;
  readonly retrievalScore?: number;
  readonly hierarchyLevel?: number;
  readonly parentChunkId?: string;
  readonly childChunkIds?: string[];
  readonly language?: string;
  readonly density: number; // tokens per character
  readonly complexity: number; // avg sentence length
}

export interface TextChunk {
  readonly id: string;
  readonly text: string;
  readonly index: number;
  readonly startChar: number;
  readonly endChar: number;
  readonly startToken: number;
  readonly endToken: number;
  readonly metadata: TextChunkMetadata;
  readonly embedding?: number[];
  readonly vectorId?: string; // For vector DB compatibility
  readonly langChainDocument?: any; // LangChain compatibility
  readonly llamaIndexNode?: any; // LlamaIndex compatibility
}

export interface ChunkingResultMetadata {
  readonly originalWordCount: number;
  readonly originalSentenceCount: number;
  readonly originalParagraphCount: number;
  readonly documentType: DocumentType;
  readonly totalTokens: number;
  readonly averageTokenDensity: number;
  readonly processingTime: number;
  readonly strategy: ChunkStrategy;
  readonly tokenizerUsed: TokenizerType;
}

export interface ChunkingResult {
  readonly chunks: TextChunk[];
  readonly totalChunks: number;
  readonly totalCharacters: number;
  readonly averageChunkSize: number;
  readonly metadata: ChunkingResultMetadata;
  readonly hierarchicalChunks?: {
    parent: TextChunk[];
    children: TextChunk[];
  };
  readonly semanticGroups?: {
    groupId: string;
    chunks: TextChunk[];
    similarity: number;
  }[];
}

type Section = { title: string; text: string };
type Slide = { title: string; text: string };
type BulletPoint = { text: string; type: 'bullet' | 'number' };

export class TextChunker {
  private readonly options: ChunkOptions;

  private static readonly DEFAULT_OPTIONS: ChunkOptions = {
    maxChunkSize: 1000,
    minChunkSize: 200,
    overlapSize: 100,
    respectParagraphs: true,
    respectSentences: true,
    tokenizer: {
      type: 'openai',
      modelName: 'text-embedding-3-large',
      tokensPerChunk: 8192,
      chunkOverlap: 512,
    },
    semantic: {
      enabled: true,
      similarityThreshold: 0.7,
      minSemanticSize: 100,
      maxSemanticSize: 2000,
      embeddingModel: 'text-embedding-3-large',
    },
    hierarchical: {
      enabled: true,
      preserveStructure: true,
      levelHeaders: ['Abstract', 'Introduction', 'Methodology', 'Results', 'Conclusion', 'References'],
      createParentChunks: true,
      maxParentSize: 4000,
    },
    strategy: 'hybrid',
    enableScoring: true,
  };

  constructor(options?: Partial<ChunkOptions>) {
    this.options = { ...TextChunker.DEFAULT_OPTIONS, ...(options ?? {}) };
  }

  // Tokenizer implementations
  private async countTokens(text: string, tokenizerType: TokenizerType): Promise<number> {
    switch (tokenizerType) {
      case 'openai':
        return this.countOpenAITokens(text);
      case 'gemini':
        return this.countGeminiTokens(text);
      case 'character':
      default:
        return Math.ceil(text.length / 4); // Rough estimate
    }
  }

  private countOpenAITokens(text: string): number {
    // Approximate OpenAI tokenization (GPT-4/3.5)
    // In production, use tiktoken library
    const words = text.split(/\s+/);
    let tokens = 0;
    
    for (const word of words) {
      // Rough approximation: ~1.3 tokens per word
      tokens += Math.ceil(word.length / 4) + 1;
    }
    
    return Math.ceil(tokens * 0.75); // Adjust for OpenAI's tokenizer
  }

  private countGeminiTokens(text: string): number {
    // Approximate Gemini tokenization
    // In production, use Google's tokenizer
    return Math.ceil(text.length / 3.5); // Rough estimate
  }

  private async splitByTokens(text: string, maxTokens: number, overlap: number): Promise<string[]> {
    const chunks: string[] = [];
    const tokens = text.split(/\s+/);
    let currentTokens: string[] = [];
    let currentCount = 0;
    
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const tokenLength = await this.countTokens(token, this.options.tokenizer.type);
      
      if (currentCount + tokenLength > maxTokens && currentTokens.length > 0) {
        chunks.push(currentTokens.join(' '));
        
        // Handle overlap
        const overlapTokens = Math.min(overlap, currentTokens.length);
        currentTokens = currentTokens.slice(-overlapTokens);
        currentCount = await this.countTokens(currentTokens.join(' '), this.options.tokenizer.type);
      }
      
      currentTokens.push(token);
      currentCount += tokenLength;
    }
    
    if (currentTokens.length > 0) {
      chunks.push(currentTokens.join(' '));
    }
    
    return chunks;
  }

  // =============================
  // Public API
  // =============================

  public async chunkText(input: unknown, documentType?: string): Promise<ChunkingResult> {
    const startTime = Date.now();
    const text = typeof input === 'string' ? input : '';
    const cleaned = this.preprocessText(text);

    if (!cleaned) {
      return this.emptyResult();
    }

    const metadata = await this.analyzeDocument(cleaned, documentType);
    let chunks: TextChunk[];

    switch (this.options.strategy) {
      case 'token':
        chunks = await this.chunkByTokens(cleaned);
        break;
      case 'semantic':
        chunks = await this.chunkBySemantic(cleaned);
        break;
      case 'hierarchical':
        chunks = await this.chunkHierarchical(cleaned);
        break;
      case 'hybrid':
      default:
        chunks = await this.chunkHybrid(cleaned, metadata.documentType);
        break;
    }

    // Apply scoring if enabled
    if (this.options.enableScoring) {
      chunks = await this.scoreChunks(chunks);
    }

    // Generate vector IDs for database compatibility
    chunks = chunks.map(chunk => ({
      ...chunk,
      vectorId: `vec_${chunk.id}`,
    }));

    const totalCharacters = chunks.reduce((s, c) => s + c.text.length, 0);
    const processingTime = Date.now() - startTime;

    return {
      chunks,
      totalChunks: chunks.length,
      totalCharacters,
      averageChunkSize: chunks.length ? totalCharacters / chunks.length : 0,
      metadata: {
        ...metadata,
        processingTime,
        strategy: this.options.strategy,
        tokenizerUsed: this.options.tokenizer.type,
      },
    };
  }

  // =============================
  // Preprocessing
  // =============================

  private preprocessText(text: string): string {
    if (!text) return '';

    return text
      .replace(/\r\n/g, '\n')
      .replace(/\s+/g, ' ')
      .replace(/\n\s*\n/g, '\n\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/([.!?])\s+/g, '$1\n')
      .trim();
  }

  // =============================
  // Document Analysis
  // =============================

  private async analyzeDocument(text: string, docType?: string): Promise<ChunkingResultMetadata> {
    const words = this.safeSplit(text, /\s+/);
    const sentences = this.safeSplit(text, /[.!?]+/);
    const paragraphs = this.safeSplit(text, /\n\n+/);
    const totalTokens = await this.countTokens(text, this.options.tokenizer.type);

    const detectedType = docType
      ? this.mapDocumentType(docType)
      : this.detectDocumentType(text);

    return {
      originalWordCount: words.length,
      originalSentenceCount: sentences.length,
      originalParagraphCount: paragraphs.length,
      documentType: detectedType,
      totalTokens,
      averageTokenDensity: totalTokens / text.length,
      processingTime: 0, // Will be set in main method
      strategy: this.options.strategy,
      tokenizerUsed: this.options.tokenizer.type,
    };
  }

  private mapDocumentType(fileType: string): DocumentType {
    const t = fileType.toLowerCase();

    if (/(slide|ppt|presentation)/.test(t)) return 'slides';
    if (/(pdf|paper|journal)/.test(t)) return 'academic';
    if (/(note|txt)/.test(t)) return 'notes';

    return 'other';
  }

  private detectDocumentType(text: string): DocumentType {
    const t = text.toLowerCase();

    if (/(abstract|introduction|methodology|references)/.test(t)) return 'academic';
    if (/(slide|figure|diagram|chart)/.test(t)) return 'slides';
    if (/(todo|note|important|fixme)/.test(t)) return 'notes';

    return 'other';
  }

  // =============================
  // Advanced Chunk Strategies
  // =============================

  private async chunkByTokens(text: string): Promise<TextChunk[]> {
    const chunks: TextChunk[] = [];
    const textChunks = await this.splitByTokens(
      text,
      this.options.tokenizer.tokensPerChunk,
      this.options.tokenizer.chunkOverlap
    );

    let index = 0;
    let charPos = 0;
    let tokenPos = 0;

    for (const chunkText of textChunks) {
      const actualCharPos = text.indexOf(chunkText, charPos);
      const tokenCount = await this.countTokens(chunkText, this.options.tokenizer.type);

      chunks.push(this.createAdvancedChunk(
        chunkText,
        index,
        actualCharPos,
        tokenPos,
        tokenPos + tokenCount
      ));

      index++;
      charPos = actualCharPos + chunkText.length;
      tokenPos += tokenCount;
    }

    return chunks;
  }

  private async chunkBySemantic(text: string): Promise<TextChunk[]> {
    if (!this.options.semantic.enabled) {
      return this.chunkGeneric(text);
    }

    // Generate embeddings for semantic analysis
    const sentences = this.safeSplit(text, /[.!?]+/).filter(s => s.trim());
    const embeddings: number[][] = [];

    // In production, use actual embedding service
    for (const sentence of sentences) {
      // Mock embedding for now - replace with actual embedding generation
      embeddings.push(this.generateMockEmbedding(sentence));
    }

    // Group sentences by semantic similarity
    const semanticGroups = this.groupBySemanticSimilarity(sentences, embeddings);
    const chunks: TextChunk[] = [];

    let index = 0;
    let charPos = 0;
    let tokenPos = 0;

    for (const group of semanticGroups) {
      const groupText = group.sentences.join('. ');
      const tokenCount = await this.countTokens(groupText, this.options.tokenizer.type);

      if (groupText.length >= this.options.semantic.minSemanticSize) {
        chunks.push(this.createAdvancedChunk(
          groupText,
          index,
          charPos,
          tokenPos,
          tokenPos + tokenCount,
          { semanticScore: group.similarity }
        ));

        index++;
        charPos += groupText.length;
        tokenPos += tokenCount;
      }
    }

    return chunks;
  }

  private async chunkHierarchical(text: string): Promise<TextChunk[]> {
    if (!this.options.hierarchical.enabled) {
      return this.chunkGeneric(text);
    }

    const sections = this.splitIntoSections(text);
    const chunks: TextChunk[] = [];
    const parentChunks: TextChunk[] = [];

    let index = 0;
    let charPos = 0;
    let tokenPos = 0;

    for (const section of sections) {
      // Create parent chunk if enabled
      if (this.options.hierarchical.createParentChunks && section.text.length <= this.options.hierarchical.maxParentSize) {
        const tokenCount = await this.countTokens(section.text, this.options.tokenizer.type);
        const parentChunk = this.createAdvancedChunk(
          section.text,
          index,
          charPos,
          tokenPos,
          tokenPos + tokenCount,
          { hierarchyLevel: 0 }
        );

        parentChunks.push(parentChunk);
        chunks.push(parentChunk);

        index++;
        charPos += section.text.length;
        tokenPos += tokenCount;
      } else {
        // Split section into smaller chunks
        const sectionChunks = await this.createChunksFromTextAdvanced(
          section.text,
          index,
          charPos,
          tokenPos,
          section.title
        );

        chunks.push(...sectionChunks);

        index += sectionChunks.length;
        charPos += section.text.length;
        tokenPos += await this.countTokens(section.text, this.options.tokenizer.type);
      }
    }

    return chunks;
  }

  private async chunkHybrid(text: string, documentType: DocumentType): Promise<TextChunk[]> {
    // Combine multiple strategies based on document type
    switch (documentType) {
      case 'academic':
        return this.chunkHierarchical(text);
      case 'slides':
        return this.chunkSlides(text);
      case 'notes':
        return this.chunkNotes(text);
      default:
        // Use token-based chunking with semantic enhancement
        if (this.options.semantic.enabled) {
          return this.chunkBySemantic(text);
        }
        return this.chunkByTokens(text);
    }
  }

  private async scoreChunks(chunks: TextChunk[]): Promise<TextChunk[]> {
    return chunks.map(chunk => ({
      ...chunk,
      metadata: {
        ...chunk.metadata,
        retrievalScore: this.calculateRetrievalScore(chunk),
      },
    }));
  }

  private calculateRetrievalScore(chunk: TextChunk): number {
    let score = 0.5; // Base score

    // Favor chunks with headers
    if (chunk.metadata.hasHeaders) score += 0.2;

    // Favor chunks with balanced length
    const idealLength = 500;
    const lengthDiff = Math.abs(chunk.text.length - idealLength);
    score += Math.max(0, 0.3 - (lengthDiff / idealLength) * 0.3);

    // Favor chunks with higher token density
    score += Math.min(0.2, chunk.metadata.density * 10);

    // Penalize very short or very long chunks
    if (chunk.text.length < 100) score -= 0.2;
    if (chunk.text.length > 2000) score -= 0.1;

    return Math.max(0, Math.min(1, score));
  }

  private generateMockEmbedding(text: string): number[] {
    // Mock embedding generation - replace with actual embedding service
    const embedding = new Array(1536).fill(0);
    for (let i = 0; i < text.length; i++) {
      embedding[i % embedding.length] = text.charCodeAt(i) / 255;
    }
    return embedding;
  }

  private groupBySemanticSimilarity(
    sentences: string[],
    embeddings: number[][],
    threshold: number = 0.7
  ): { sentences: string[]; similarity: number }[] {
    const groups: { sentences: string[]; similarity: number }[] = [];
    const visited = new Set<number>();

    for (let i = 0; i < sentences.length; i++) {
      if (visited.has(i)) continue;

      const group = [sentences[i]];
      let totalSimilarity = 0;
      let comparisons = 0;

      for (let j = i + 1; j < sentences.length; j++) {
        if (visited.has(j)) continue;

        const similarity = this.cosineSimilarity(embeddings[i], embeddings[j]);
        
        if (similarity > threshold) {
          group.push(sentences[j]);
          visited.add(j);
          totalSimilarity += similarity;
          comparisons++;
        }
      }

      visited.add(i);
      groups.push({
        sentences: group,
        similarity: comparisons > 0 ? totalSimilarity / comparisons : 1.0,
      });
    }

    return groups;
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  private chunkAcademic(text: string): TextChunk[] {
    const sections = this.splitIntoSections(text);

    let index = 0;
    let charPos = 0;
    const out: TextChunk[] = [];

    for (const s of sections) {
      const parts = this.createChunksFromText(s.text, index, charPos, s.title);
      out.push(...parts);

      index += parts.length;
      charPos += s.text.length;
    }

    return out;
  }

  private chunkSlides(text: string): TextChunk[] {
    const slides = this.splitIntoSlides(text);

    let index = 0;
    let charPos = 0;
    const out: TextChunk[] = [];

    for (const s of slides) {
      const t = s.text.trim();

      if (t.length < this.options.minChunkSize) continue;

      out.push(this.createChunk(t, index, charPos));

      index++;
      charPos += s.text.length;
    }

    return out;
  }

  private chunkNotes(text: string): TextChunk[] {
    const points = this.extractBulletPoints(text);

    let buffer = '';
    let index = 0;
    let charPos = 0;
    const out: TextChunk[] = [];

    for (const p of points) {
      if (buffer.length + p.text.length > this.options.maxChunkSize) {
        if (buffer.trim()) {
          out.push(this.createChunk(buffer, index++, charPos));
          charPos += buffer.length;
          buffer = '';
        }
      }

      buffer += (buffer ? '\n\n' : '') + p.text;
    }

    if (buffer.trim()) out.push(this.createChunk(buffer, index, charPos));

    return out;
  }

  private chunkGeneric(text: string): TextChunk[] {
    const out: TextChunk[] = [];

    let pos = 0;
    let index = 0;

    while (pos < text.length) {
      let size = Math.min(this.options.maxChunkSize, text.length - pos);
      let part = text.slice(pos, pos + size);

      if (this.options.respectSentences && size === this.options.maxChunkSize) {
        const i = Math.max(part.lastIndexOf('.'), part.lastIndexOf('!'), part.lastIndexOf('?'));
        if (i > this.options.minChunkSize) {
          part = part.slice(0, i + 1);
          size = part.length;
        }
      }

      if (this.options.respectParagraphs && size === this.options.maxChunkSize) {
        const p = part.lastIndexOf('\n\n');
        if (p > this.options.minChunkSize) {
          part = part.slice(0, p);
          size = part.length;
        }
      }

      out.push(this.createChunk(part, index++, pos));

      pos += Math.max(1, size - this.options.overlapSize);
    }

    return out;
  }

  // =============================
  // Helpers
  // =============================

  private splitIntoSections(text: string): Section[] {
    const headers = ['Abstract', 'Introduction', 'Methodology', 'Results', 'Conclusion', 'References'];

    const sections: Section[] = [];
    let current: Section = { title: 'Content', text: text };

    for (const h of headers) {
      const r = new RegExp(`\\b${h}\\b[:\\s]*\\n`, 'i');
      const m = text.match(r);

      if (!m || m.index === undefined) continue;

      const before = text.slice(0, m.index).trim();
      const after = text.slice(m.index + m[0].length).trim();

      if (before) sections.push({ ...current, text: before });

      current = { title: h, text: after };
    }

    if (current.text.trim()) sections.push(current);

    return sections.length ? sections : [{ title: 'Content', text }];
  }

  private splitIntoSlides(text: string): Slide[] {
    const parts = text.split(/\n\n+/);

    return parts
      .map((t, i) => ({ title: `Slide ${i + 1}`, text: t.trim() }))
      .filter(s => s.text.length > 50);
  }

  private extractBulletPoints(text: string): BulletPoint[] {
    const out: BulletPoint[] = [];

    const bullets = text.matchAll(/^[•\-*]\s+(.+)$/gm);
    for (const m of bullets) {
      if (m[1]) out.push({ text: m[1].trim(), type: 'bullet' });
    }

    const numbers = text.matchAll(/^\d+\.\s+(.+)$/gm);
    for (const m of numbers) {
      if (m[1]) out.push({ text: m[1].trim(), type: 'number' });
    }

    return out;
  }

  private createAdvancedChunk(
    text: string,
    index: number,
    startChar: number,
    startToken: number,
    endToken: number,
    additionalMetadata?: Partial<TextChunkMetadata>
  ): TextChunk {
    const t = text.trim();
    const tokenCount = endToken - startToken;

    return {
      id: `chunk_${index}_${Date.now()}`,
      text: t,
      index,
      startChar,
      endChar: startChar + t.length,
      startToken,
      endToken,
      metadata: {
        ...this.analyzeChunkMetadata(t),
        tokenCount,
        density: tokenCount / t.length,
        complexity: this.calculateComplexity(t),
        ...additionalMetadata,
      },
    };
  }

  private async createChunksFromTextAdvanced(
    text: string,
    startIndex: number,
    startChar: number,
    startToken: number,
    context?: string
  ): Promise<TextChunk[]> {
    const out: TextChunk[] = [];

    let pos = 0;
    let index = startIndex;
    let tokenPos = startToken;

    while (pos < text.length) {
      const size = Math.min(this.options.maxChunkSize, text.length - pos);
      let part = text.slice(pos, pos + size);

      if (context && index === startIndex) {
        part = `${context}\n\n${part}`;
      }

      const tokenCount = await this.countTokens(part, this.options.tokenizer.type);

      out.push(this.createAdvancedChunk(
        part,
        index,
        startChar + pos,
        tokenPos,
        tokenPos + tokenCount
      ));

      index++;
      pos += Math.max(1, size - this.options.overlapSize);
      tokenPos += tokenCount;
    }

    return out;
  }

  private calculateComplexity(text: string): number {
    const sentences = this.safeSplit(text, /[.!?]+/);
    if (sentences.length === 0) return 0;

    const avgSentenceLength = sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0) / sentences.length;
    return Math.min(1, avgSentenceLength / 30); // Normalize to 0-1
  }

  private createChunk(text: string, index: number, startChar: number): TextChunk {
    const t = text.trim();
    const tokenCount = this.countOpenAITokens(t); // Synchronous for backward compatibility

    return {
      id: `chunk_${index}`,
      text: t,
      index,
      startChar,
      endChar: startChar + t.length,
      startToken: 0, // Will be calculated in async methods
      endToken: tokenCount,
      metadata: {
        ...this.analyzeChunkMetadata(t),
        tokenCount,
        density: tokenCount / t.length,
        complexity: this.calculateComplexity(t),
      },
    };
  }

  private createChunksFromText(
    text: string,
    startIndex: number,
    startChar: number,
    context?: string
  ): TextChunk[] {
    const out: TextChunk[] = [];

    let pos = 0;
    let index = startIndex;

    while (pos < text.length) {
      const size = Math.min(this.options.maxChunkSize, text.length - pos);
      let part = text.slice(pos, pos + size);

      if (context && index === startIndex) {
        part = `${context}\n\n${part}`;
      }

      out.push(this.createChunk(part, index++, startChar + pos));

      pos += Math.max(1, size - this.options.overlapSize);
    }

    return out;
  }

  private analyzeChunkMetadata(text: string): TextChunkMetadata {
    const words = this.safeSplit(text, /\s+/);
    const sentences = this.safeSplit(text, /[.!?]+/);
    const paragraphs = this.safeSplit(text, /\n\n+/);
    const tokenCount = this.countOpenAITokens(text);

    return {
      wordCount: words.length,
      sentenceCount: sentences.length,
      paragraphCount: paragraphs.length,
      hasHeaders: /^#+\s|^[A-Z][A-Z\s]*$/m.test(text),
      hasLists: /^[•\-*]\s+|^\d+\.\s+/m.test(text),
      hasCode: /```[\s\S]*```|`[^`]+`/.test(text),
      tokenCount,
      density: tokenCount / text.length,
      complexity: this.calculateComplexity(text),
    };
  }

  private safeSplit(text: string, pattern: RegExp): string[] {
    return text
      .split(pattern)
      .map(s => s.trim())
      .filter(Boolean);
  }

  private async emptyResult(): Promise<ChunkingResult> {
    return {
      chunks: [],
      totalChunks: 0,
      totalCharacters: 0,
      averageChunkSize: 0,
      metadata: {
        originalWordCount: 0,
        originalSentenceCount: 0,
        originalParagraphCount: 0,
        documentType: 'other',
        totalTokens: 0,
        averageTokenDensity: 0,
        processingTime: 0,
        strategy: this.options.strategy,
        tokenizerUsed: this.options.tokenizer.type,
      },
    };
  }
}

// Singleton export
export const textChunker = new TextChunker();

// =============================
// LangChain Compatibility Layer
// =============================

export class LangChainAdapter {
  static toLangChainDocuments(chunks: TextChunk[]): any[] {
    // In production, import actual LangChain Document class
    return chunks.map(chunk => ({
      pageContent: chunk.text,
      metadata: {
        ...chunk.metadata,
        chunk_id: chunk.id,
        start_char: chunk.startChar,
        end_char: chunk.endChar,
        start_token: chunk.startToken,
        end_token: chunk.endToken,
        vector_id: chunk.vectorId,
      },
    }));
  }

  static fromLangChainDocuments(documents: any[]): TextChunk[] {
    return documents.map((doc, index) => ({
      id: doc.metadata?.chunk_id || `lc_chunk_${index}`,
      text: doc.pageContent,
      index,
      startChar: doc.metadata?.start_char || 0,
      endChar: doc.metadata?.end_char || doc.pageContent.length,
      startToken: doc.metadata?.start_token || 0,
      endToken: doc.metadata?.end_token || 0,
      metadata: {
        wordCount: doc.pageContent.split(/\s+/).length,
        sentenceCount: doc.pageContent.split(/[.!?]+/).length,
        paragraphCount: doc.pageContent.split(/\n\n+/).length,
        hasHeaders: /^#+\s|^[A-Z][A-Z\s]*$/m.test(doc.pageContent),
        hasLists: /^[•\-*]\s+|^\d+\.\s+/m.test(doc.pageContent),
        hasCode: /```[\s\S]*```|`[^`]+`/.test(doc.pageContent),
        tokenCount: doc.metadata?.token_count || 0,
        density: doc.metadata?.density || 0,
        complexity: doc.metadata?.complexity || 0,
        ...doc.metadata,
      },
      vectorId: doc.metadata?.vector_id,
    }));
  }
}

// =============================
// LlamaIndex Compatibility Layer
// =============================

export class LlamaIndexAdapter {
  static toLlamaIndexNodes(chunks: TextChunk[]): any[] {
    // In production, import actual LlamaIndex Node class
    return chunks.map(chunk => ({
      text: chunk.text,
      metadata: {
        ...chunk.metadata,
        chunk_id: chunk.id,
        start_char: chunk.startChar,
        end_char: chunk.endChar,
        start_token: chunk.startToken,
        end_token: chunk.endToken,
        vector_id: chunk.vectorId,
      },
      id: chunk.id,
    }));
  }

  static fromLlamaIndexNodes(nodes: any[]): TextChunk[] {
    return nodes.map((node, index) => ({
      id: node.id || `li_node_${index}`,
      text: node.text,
      index,
      startChar: node.metadata?.start_char || 0,
      endChar: node.metadata?.end_char || node.text.length,
      startToken: node.metadata?.start_token || 0,
      endToken: node.metadata?.end_token || 0,
      metadata: {
        wordCount: node.text.split(/\s+/).length,
        sentenceCount: node.text.split(/[.!?]+/).length,
        paragraphCount: node.text.split(/\n\n+/).length,
        hasHeaders: /^#+\s|^[A-Z][A-Z\s]*$/m.test(node.text),
        hasLists: /^[•\-*]\s+|^\d+\.\s+/m.test(node.text),
        hasCode: /```[\s\S]*```|`[^`]+`/.test(node.text),
        tokenCount: node.metadata?.token_count || 0,
        density: node.metadata?.density || 0,
        complexity: node.metadata?.complexity || 0,
        ...node.metadata,
      },
      vectorId: node.metadata?.vector_id,
    }));
  }
}

// =============================
// Vector Database Utilities
// =============================

export class VectorDBUtils {
  static generateChunkId(fileId: string, chunkIndex: number): string {
    return `${fileId}_chunk_${chunkIndex}`;
  }

  static generateVectorId(chunkId: string): string {
    return `vec_${chunkId}`;
  }

  static prepareForVectorDB(chunks: TextChunk[], fileId?: string): Array<{
    id: string;
    vector: number[];
    metadata: Record<string, any>;
  }> {
    return chunks.map(chunk => ({
      id: chunk.vectorId || VectorDBUtils.generateVectorId(chunk.id),
      vector: chunk.embedding || [],
      metadata: {
        chunk_id: chunk.id,
        text: chunk.text,
        file_id: fileId || 'unknown',
        chunk_index: chunk.index,
        start_char: chunk.startChar,
        end_char: chunk.endChar,
        start_token: chunk.startToken,
        end_token: chunk.endToken,
        word_count: chunk.metadata.wordCount,
        token_count: chunk.metadata.tokenCount,
        semantic_score: chunk.metadata.semanticScore,
        retrieval_score: chunk.metadata.retrievalScore,
        hierarchy_level: chunk.metadata.hierarchyLevel,
        document_type: 'other', // Will be set from context
        has_headers: chunk.metadata.hasHeaders,
        has_lists: chunk.metadata.hasLists,
        has_code: chunk.metadata.hasCode,
        density: chunk.metadata.density,
        complexity: chunk.metadata.complexity,
      },
    }));
  }

  static createUpsertBatch(chunks: TextChunk[], batchSize: number = 100, fileId?: string): Array<{
    id: string;
    vector: number[];
    metadata: Record<string, any>;
  }[]> {
    const vectors = VectorDBUtils.prepareForVectorDB(chunks, fileId);
    const batches: Array<{
      id: string;
      vector: number[];
      metadata: Record<string, any>;
    }[]> = [];
    
    for (let i = 0; i < vectors.length; i += batchSize) {
      batches.push(vectors.slice(i, i + batchSize));
    }
    
    return batches;
  }
}

// =============================
// Preset Configurations
// =============================

export const CHUNKING_PRESETS = {
  // Optimized for OpenAI models
  OPENAI: {
    tokenizer: {
      type: 'openai' as const,
      modelName: 'text-embedding-3-large',
      tokensPerChunk: 8192,
      chunkOverlap: 512,
    },
    semantic: {
      enabled: true,
      similarityThreshold: 0.75,
      minSemanticSize: 200,
      maxSemanticSize: 2000,
      embeddingModel: 'text-embedding-3-large',
    },
    hierarchical: {
      enabled: true,
      preserveStructure: true,
      levelHeaders: ['Abstract', 'Introduction', 'Methodology', 'Results', 'Conclusion', 'References'],
      createParentChunks: true,
      maxParentSize: 4000,
    },
    strategy: 'hybrid' as const,
    enableScoring: true,
  },

  // Optimized for Gemini models
  GEMINI: {
    tokenizer: {
      type: 'gemini' as const,
      modelName: 'gemini-pro',
      tokensPerChunk: 4096,
      chunkOverlap: 256,
    },
    semantic: {
      enabled: true,
      similarityThreshold: 0.7,
      minSemanticSize: 150,
      maxSemanticSize: 1500,
      embeddingModel: 'gemini-pro',
    },
    hierarchical: {
      enabled: true,
      preserveStructure: true,
      levelHeaders: ['Abstract', 'Introduction', 'Methodology', 'Results', 'Conclusion', 'References'],
      createParentChunks: true,
      maxParentSize: 3000,
    },
    strategy: 'hybrid' as const,
    enableScoring: true,
  },

  // Fast processing for large documents
  FAST: {
    tokenizer: {
      type: 'character' as const,
      tokensPerChunk: 1000,
      chunkOverlap: 100,
    },
    semantic: {
      enabled: false,
      similarityThreshold: 0.7,
      minSemanticSize: 100,
      maxSemanticSize: 1000,
    },
    hierarchical: {
      enabled: false,
      preserveStructure: false,
      levelHeaders: [],
      createParentChunks: false,
      maxParentSize: 2000,
    },
    strategy: 'token' as const,
    enableScoring: false,
  },

  // High quality for research papers
  RESEARCH: {
    tokenizer: {
      type: 'openai' as const,
      modelName: 'text-embedding-3-large',
      tokensPerChunk: 6144,
      chunkOverlap: 768,
    },
    semantic: {
      enabled: true,
      similarityThreshold: 0.8,
      minSemanticSize: 300,
      maxSemanticSize: 2500,
      embeddingModel: 'text-embedding-3-large',
    },
    hierarchical: {
      enabled: true,
      preserveStructure: true,
      levelHeaders: ['Abstract', 'Introduction', 'Methodology', 'Results', 'Discussion', 'Conclusion', 'References', 'Appendix'],
      createParentChunks: true,
      maxParentSize: 5000,
    },
    strategy: 'hierarchical' as const,
    enableScoring: true,
  },
};

// Export preset creator
export function createTextChunker(preset: keyof typeof CHUNKING_PRESETS): TextChunker {
  const presetConfig = CHUNKING_PRESETS[preset];
  return new TextChunker({
    maxChunkSize: 1000,
    minChunkSize: 200,
    overlapSize: 100,
    respectParagraphs: true,
    respectSentences: true,
    tokenizer: presetConfig.tokenizer,
    semantic: presetConfig.semantic,
    hierarchical: {
      ...presetConfig.hierarchical,
      levelHeaders: [...presetConfig.hierarchical.levelHeaders], // Create mutable copy
    },
    strategy: presetConfig.strategy,
    enableScoring: presetConfig.enableScoring,
  });
}
