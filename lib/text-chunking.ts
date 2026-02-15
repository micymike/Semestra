// Text Chunking Utilities for RAG Processing
// Optimized for academic documents and semantic search

interface ChunkOptions {
  maxChunkSize: number;
  minChunkSize: number;
  overlapSize: number;
  respectParagraphs: boolean;
  respectSentences: boolean;
}

interface TextChunk {
  id: string;
  text: string;
  index: number;
  startChar: number;
  endChar: number;
  metadata: {
    wordCount: number;
    sentenceCount: number;
    paragraphCount: number;
    hasHeaders: boolean;
    hasLists: boolean;
    hasCode: boolean;
  };
}

interface ChunkingResult {
  chunks: TextChunk[];
  totalChunks: number;
  totalCharacters: number;
  averageChunkSize: number;
  metadata: {
    originalWordCount: number;
    originalSentenceCount: number;
    originalParagraphCount: number;
    documentType: 'academic' | 'slides' | 'notes' | 'other';
  };
}

class TextChunker {
  private defaultOptions: ChunkOptions = {
    maxChunkSize: 1000,
    minChunkSize: 200,
    overlapSize: 100,
    respectParagraphs: true,
    respectSentences: true,
  };

  constructor(private options: Partial<ChunkOptions> = {}) {
    this.options = { ...this.defaultOptions, ...options };
  }

  // Main chunking method
  chunkText(text: string, documentType?: string): ChunkingResult {
    const cleanedText = this.preprocessText(text);
    const metadata = this.analyzeDocument(cleanedText, documentType);
    
    let chunks: TextChunk[];
    
    // Choose chunking strategy based on document type
    switch (metadata.documentType) {
      case 'slides':
        chunks = this.chunkSlides(cleanedText);
        break;
      case 'academic':
        chunks = this.chunkAcademic(cleanedText);
        break;
      case 'notes':
        chunks = this.chunkNotes(cleanedText);
        break;
      default:
        chunks = this.chunkGeneric(cleanedText);
    }

    const totalCharacters = chunks.reduce((sum, chunk) => sum + chunk.text.length, 0);
    const averageChunkSize = totalCharacters / chunks.length;

    return {
      chunks,
      totalChunks: chunks.length,
      totalCharacters,
      averageChunkSize,
      metadata,
    };
  }

  // Preprocess text for better chunking
  private preprocessText(text: string): string {
    return text
      // Normalize whitespace
      .replace(/\s+/g, ' ')
      // Fix line breaks
      .replace(/\n\s*\n/g, '\n\n')
      // Remove excessive spaces
      .replace(/[ \t]+/g, ' ')
      // Preserve important formatting markers
      .replace(/([.!?])\s+/g, '$1\n')
      .trim();
  }

  // Analyze document characteristics
  private analyzeDocument(text: string, documentType?: string): ChunkingResult['metadata'] {
    const words = text.split(/\s+/);
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
    const paragraphs = text.split(/\n\n+/).filter(p => p.trim().length > 0);
    
    // Detect document type if not provided
    let detectedType: 'academic' | 'slides' | 'notes' | 'other' = 'other';
    
    if (documentType) {
      detectedType = this.mapDocumentType(documentType);
    } else {
      detectedType = this.detectDocumentType(text);
    }

    return {
      originalWordCount: words.length,
      originalSentenceCount: sentences.length,
      originalParagraphCount: paragraphs.length,
      documentType: detectedType,
    };
  }

  // Map file type to document type
  private mapDocumentType(fileType: string): 'academic' | 'slides' | 'notes' | 'other' {
    const type = fileType.toLowerCase();
    if (type.includes('slide') || type.includes('ppt') || type.includes('presentation')) {
      return 'slides';
    }
    if (type.includes('pdf') || type.includes('paper') || type.includes('journal')) {
      return 'academic';
    }
    if (type.includes('note') || type.includes('txt')) {
      return 'notes';
    }
    return 'other';
  }

  // Auto-detect document type from content
  private detectDocumentType(text: string): 'academic' | 'slides' | 'notes' | 'other' {
    const slideIndicators = ['Slide', 'Figure', 'Diagram', 'Chart', 'Graph'];
    const academicIndicators = ['Abstract', 'Introduction', 'Methodology', 'Results', 'Conclusion', 'References'];
    const noteIndicators = ['TODO', 'NOTE', 'REMEMBER', 'IMPORTANT', 'FIXME'];
    
    const textLower = text.toLowerCase();
    
    if (slideIndicators.some(indicator => textLower.includes(indicator.toLowerCase()))) {
      return 'slides';
    }
    if (academicIndicators.some(indicator => textLower.includes(indicator.toLowerCase()))) {
      return 'academic';
    }
    if (noteIndicators.some(indicator => textLower.includes(indicator.toLowerCase()))) {
      return 'notes';
    }
    
    return 'other';
  }

  // Chunk academic papers with section awareness
  private chunkAcademic(text: string): TextChunk[] {
    const chunks: TextChunk[] = [];
    const sections = this.splitIntoSections(text);
    let chunkIndex = 0;
    let currentChar = 0;

    for (const section of sections) {
      const sectionChunks = this.createChunksFromText(
        section.text,
        chunkIndex,
        currentChar,
        section.title
      );
      chunks.push(...sectionChunks);
      chunkIndex += sectionChunks.length;
      currentChar += section.text.length;
    }

    return chunks;
  }

  // Chunk slides by slide content
  private chunkSlides(text: string): TextChunk[] {
    const chunks: TextChunk[] = [];
    const slides = this.splitIntoSlides(text);
    let chunkIndex = 0;
    let currentChar = 0;

    for (const slide of slides) {
      if (slide?.text && slide.text.trim().length > this.options.minChunkSize) {
        const chunk: TextChunk = {
          id: `chunk_${chunkIndex}`,
          text: slide?.text.trim() || '',
          index: chunkIndex,
          startChar: currentChar,
          endChar: currentChar + (slide?.text?.length || 0),
          metadata: this.analyzeChunkMetadata(slide?.text || ''),
        };
        chunks.push(chunk);
        chunkIndex++;
        currentChar += slide?.text?.length || 0;
      }
    }

    return chunks;
  }

  // Chunk notes with bullet point awareness
  private chunkNotes(text: string): TextChunk[] {
    const chunks: TextChunk[] = [];
    const bulletPoints = this.extractBulletPoints(text);
    let currentChunk = '';
    let chunkIndex = 0;
    let currentChar = 0;

    for (const point of bulletPoints) {
      if (currentChunk.length + (point?.text?.length || 0) > this.options.maxChunkSize) {
        if (currentChunk.trim() && currentChunk.length > 0) {
          chunks.push(this.createChunk(currentChunk, chunkIndex, currentChar));
          chunkIndex++;
          currentChar += currentChunk.length;
          currentChunk = '';
        }
      }
      currentChunk += (currentChunk ? '\n\n' : '') + (point?.text || '');
    }

    if (currentChunk.trim() && currentChunk.length > 0) {
      chunks.push(this.createChunk(currentChunk, chunkIndex, currentChar));
    }

    return chunks;
  }

  // Generic chunking with overlap
  private chunkGeneric(text: string): TextChunk[] {
    const chunks: TextChunk[] = [];
    let position = 0;
    let chunkIndex = 0;

    while (position < text.length) {
      let chunkSize = Math.min(this.options.maxChunkSize, text.length - position);
      let chunkText = text.substring(position || 0, (position || 0) + chunkSize);

      // Try to break at sentence boundaries
      if (this.options.respectSentences && chunkSize === this.options.maxChunkSize) {
        const lastSentenceEnd = Math.max(
          chunkText.lastIndexOf('.'),
          chunkText.lastIndexOf('!'),
          chunkText.lastIndexOf('?')
        );
        
        if (lastSentenceEnd && lastSentenceEnd > 0 && lastSentenceEnd > this.options.minChunkSize) {
          chunkText = chunkText.substring(0, lastSentenceEnd + 1);
          chunkSize = chunkText.length;
        }
      }

      // Try to break at paragraph boundaries
      if (this.options.respectParagraphs && chunkSize === this.options.maxChunkSize) {
        const lastParagraphEnd = chunkText.lastIndexOf('\n\n');
        if (lastParagraphEnd && lastParagraphEnd > 0 && lastParagraphEnd > this.options.minChunkSize) {
          chunkText = chunkText.substring(0, lastParagraphEnd);
          chunkSize = chunkText.length;
        }
      }

      position += chunkSize - this.options.overlapSize;
    }

    return chunks;
  }

  // Split text into academic sections
  private splitIntoSections(text: string): Array<{ title: string; text: string }> {
    const sections: Array<{ title: string; text: string }> = [];
    const sectionHeaders = [
      'Abstract', 'Introduction', 'Background', 'Methodology', 'Methods',
      'Results', 'Discussion', 'Conclusion', 'References', 'Bibliography',
      'Appendix', 'Acknowledgments'
    ];

    let currentSection = { title: 'Introduction', text: '' };
    let currentText = text;

    for (const header of sectionHeaders) {
      const regex = new RegExp(`\\b${header}\\b[:\\s]*\\n`, 'i');
      const match = currentText.match(regex);
      
      if (match) {
        if (currentSection.text.trim()) {
          sections.push({ ...currentSection });
        }
        
        const index = match.index!;
        currentSection.text = currentText.substring(0, index).trim();
        currentText = currentText.substring(index + match[0]!.length);
        currentSection.title = header;
      }
    }

    if (currentText.trim()) {
      currentSection.text = currentText.trim();
    }
    
    if (currentSection.text.trim()) {
      sections.push(currentSection);
    }

    return sections.length > 0 ? sections : [{ title: 'Content', text }];
  }

  // Split text into slides
  private splitIntoSlides(text: string): Array<{ title: string; text: string }> {
    const slides: Array<{ title: string; text: string }> = [];
    
    // Try to detect slide boundaries
    const slidePatterns = [
      /Slide\s*\d+/gi,
      /^\d+\.\s*/gm,
      /---\s*Slide\s*\d+---/gi,
      /\[Slide\s*\d+\]/gi
    ];

    let currentText = text;
    
    for (const pattern of slidePatterns) {
      const matches = Array.from(currentText.matchAll(pattern));
      
      if (matches.length > 1) {
        for (let i = 0; i < matches.length; i++) {
          const start = matches[i].index!;
          const end = i < matches.length - 1 ? matches[i + 1].index! : currentText.length;
          
          const slideText = currentText.substring(start, end).trim();
          const title = matches[i][0]!.trim();
          
          if (slideText) {
            slides.push({ title, text: slideText });
          }
        }
        return slides;
      }
    }

    // Fallback: split by double line breaks
    const paragraphs = text.split(/\n\n+/);
    return paragraphs.map((para, index) => ({
      title: `Slide ${index + 1}`,
      text: para.trim()
    })).filter(slide => slide.text.length > 50);
  }

  // Extract bullet points and numbered lists
  private extractBulletPoints(text: string): Array<{ text: string; type: 'bullet' | 'number' }> {
    const points: Array<{ text: string; type: 'bullet' | 'number' }> = [];
    
    // Bullet points
    const bulletRegex = /^[•\-*]\s+(.+)$/gm;
    let match;
    while ((match = bulletRegex.exec(text)) !== null) {
      points.push({ text: match[1]!.trim(), type: 'bullet' });
    }

    // Numbered lists
    const numberRegex = /^\d+\.\s+(.+)$/gm;
    while ((match = numberRegex.exec(text)) !== null) {
      points.push({ text: match[1]!.trim(), type: 'number' });
    }

    return points;
  }

  // Create chunk from text
  private createChunk(text: string, index: number, startChar: number): TextChunk {
    return {
      id: `chunk_${index}`,
      text: text.trim(),
      index,
      startChar,
      endChar: startChar + text.length,
      metadata: this.analyzeChunkMetadata(text),
    };
  }

  // Create chunks from text with overlap
  private createChunksFromText(text: string, startIndex: number, startChar: number, context?: string): TextChunk[] {
    const chunks: TextChunk[] = [];
    let position = 0;
    let chunkIndex = startIndex;

    while (position < text.length) {
      let chunkSize = Math.min(this.options.maxChunkSize, text.length - position);
      let chunkText = text.substring(position || 0, (position || 0) + chunkSize);

      // Respect sentence boundaries
      if (this.options.respectSentences && chunkSize === this.options.maxChunkSize) {
        const lastSentenceEnd = Math.max(
          chunkText.lastIndexOf('.'),
          chunkText.lastIndexOf('!'),
          chunkText.lastIndexOf('?')
        );
        
        if (lastSentenceEnd && lastSentenceEnd > 0 && lastSentenceEnd > this.options.minChunkSize) {
          chunkText = chunkText.substring(0, lastSentenceEnd + 1);
          chunkSize = chunkText.length;
        }
      }

      if (chunkText.trim()) {
        // Add context if provided
        if (context && chunkIndex === startIndex) {
          chunkText = `${context}\n\n${chunkText}`;
        }
        
        chunks.push(this.createChunk(chunkText, chunkIndex, startChar + (position || 0)));
        chunkIndex++;
      }

      position += chunkSize - this.options.overlapSize;
    }

    return chunks;
  }

  // Analyze chunk metadata
  private analyzeChunkMetadata(text: string): TextChunk['metadata'] {
    const words = text.split(/\s+/);
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
    const paragraphs = text.split(/\n\n+/).filter(p => p.trim().length > 0);
    
    // Detect features
    const hasHeaders = /^#+\s|^[A-Z][A-Z\s]*$/m.test(text);
    const hasLists = /^[•\-*]\s+|^\d+\.\s+/m.test(text);
    const hasCode = /```[\s\S]*```|`[^`]+`/.test(text);

    return {
      wordCount: words.length,
      sentenceCount: sentences.length,
      paragraphCount: paragraphs.length,
      hasHeaders,
      hasLists,
      hasCode,
    };
  }
}

// Export singleton instance
export const textChunker = new TextChunker();

// Export types
export type { ChunkingResult, ChunkOptions, TextChunk };

