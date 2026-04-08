import { Injectable, BadRequestException } from '@nestjs/common';
import * as pdfParse from 'pdf-parse';
import * as mammoth from 'mammoth';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class TextExtractionService {
  
  async extractTextFromFile(filePath: string, mimeType: string): Promise<string> {
    try {
      switch (mimeType) {
        case 'application/pdf':
          return await this.extractFromPDF(filePath);
        case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
          return await this.extractFromDocx(filePath);
        case 'text/plain':
          return await this.extractFromTxt(filePath);
        default:
          throw new BadRequestException(`Unsupported file type: ${mimeType}`);
      }
    } catch (error) {
      console.error('Text extraction error:', error);
      throw new BadRequestException(`Failed to extract text: ${error.message}`);
    }
  }

  private async extractFromPDF(filePath: string): Promise<string> {
    const dataBuffer = fs.readFileSync(filePath);
    const parser = (pdfParse as any).default ?? pdfParse;
    const data = await parser(dataBuffer);
    return data?.text ?? '';
  }

  private async extractFromDocx(filePath: string): Promise<string> {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }

  private async extractFromTxt(filePath: string): Promise<string> {
    return fs.readFileSync(filePath, 'utf8');
  }

  chunkText(text: string, chunkSize: number = 1000, overlap: number = 200): string[] {
    if (!text || text.length === 0) return [];
    
    const chunks: string[] = [];
    let start = 0;
    
    while (start < text.length) {
      let end = start + chunkSize;
      
      // If we're not at the end, try to break at a sentence or word boundary
      if (end < text.length) {
        const sentenceEnd = text.lastIndexOf('.', end);
        const wordEnd = text.lastIndexOf(' ', end);
        
        if (sentenceEnd > start + chunkSize * 0.5) {
          end = sentenceEnd + 1;
        } else if (wordEnd > start + chunkSize * 0.5) {
          end = wordEnd;
        }
      }
      
      chunks.push(text.slice(start, end).trim());
      start = end - overlap;
      
      if (start >= text.length) break;
    }
    
    return chunks.filter(chunk => chunk.length > 0);
  }

  cleanText(text: string): string {
    if (!text) return '';
    return text
      .replace(/\s+/g, ' ')
      .replace(/\n+/g, '\n')
      .trim();
  }
}