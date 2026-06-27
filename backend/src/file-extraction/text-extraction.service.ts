import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as pdfParse from 'pdf-parse';
import * as mammoth from 'mammoth';
import * as fs from 'fs';
import * as path from 'path';
import * as JSZip from 'jszip';
import { createCanvas } from 'canvas';

@Injectable()
export class TextExtractionService {
  private groqKey: string;

  constructor(private configService: ConfigService) {
    this.groqKey = this.configService.get<string>('GROQ_API_KEY') ?? '';
  }

  async extractTextFromFile(filePath: string, mimeType: string): Promise<string> {
    try {
      const normalizedMime = mimeType.toLowerCase();

      if (normalizedMime.includes('pdf')) {
        return await this.extractFromPDF(filePath);
      }
      if (normalizedMime.includes('presentation') || normalizedMime.includes('pptx') || normalizedMime.includes('ppt')) {
        return await this.extractFromPptx(filePath);
      }
      if (normalizedMime.includes('wordprocessingml') || normalizedMime.includes('docx') || normalizedMime.includes('doc')) {
        return await this.extractFromDocx(filePath);
      }
      if (normalizedMime.includes('text') || normalizedMime.includes('txt')) {
        return await this.extractFromTxt(filePath);
      }

      // Unknown type — try by extension
      const ext = path.extname(filePath).toLowerCase();
      switch (ext) {
        case '.pdf': return await this.extractFromPDF(filePath);
        case '.pptx': case '.ppt': return await this.extractFromPptx(filePath);
        case '.docx': case '.doc': return await this.extractFromDocx(filePath);
        case '.txt': return await this.extractFromTxt(filePath);
        default: throw new BadRequestException(`Unsupported file type: ${mimeType}`);
      }
    } catch (error) {
      console.error('Text extraction error:', error);
      throw new BadRequestException(`Failed to extract text: ${error.message}`);
    }
  }

  private async extractFromPDF(filePath: string): Promise<string> {
    const dataBuffer = fs.readFileSync(filePath);

    // Tier 1: pdf-parse (fastest)
    const parser = (pdfParse as any).default ?? pdfParse;
    const parsed = await parser(dataBuffer);
    const text1 = parsed?.text ?? '';
    if (text1.trim().length >= 100) return text1;
    console.log(`[TextExtraction] pdf-parse returned short text (${text1.length} chars), trying pdfjs-dist...`);

    // Tier 2: pdfjs-dist (more thorough text extraction)
    try {
      const pdfjsLib = require('pdfjs-dist/legacy/build/pdf');
      const doc = await pdfjsLib.getDocument({ data: new Uint8Array(dataBuffer) }).promise;
      let text2 = '';
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        text2 += content.items.map((item: any) => item.str).join(' ') + '\n';
      }
      await doc.destroy();
      if (text2.trim().length >= 100) return text2;
      console.log(`[TextExtraction] pdfjs-dist returned short text (${text2.length} chars), trying Gemini vision...`);
    } catch (err) {
      console.warn(`[TextExtraction] pdfjs-dist failed: ${err.message}`);
    }

    // Tier 3: Groq Vision (handles scanned / image-based PDFs via page rendering)
    if (this.groqKey) {
      try {
        const pdfjsLib = require('pdfjs-dist/legacy/build/pdf');
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(dataBuffer) }).promise;
        const maxPages = Math.min(doc.numPages, 10);
        console.log(`[TextExtraction] Rendering ${maxPages}/${doc.numPages} pages for Groq Vision...`);

        const pageImages: string[] = [];
        for (let i = 1; i <= maxPages; i++) {
          const page = await doc.getPage(i);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = createCanvas(viewport.width, viewport.height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, viewport.width, viewport.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          pageImages.push(canvas.toBuffer('image/png').toString('base64'));
        }
        await doc.destroy();

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 120000);

        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          signal: controller.signal,
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'llama-3.2-90b-vision-preview',
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: 'Extract ALL text content from these PDF page images. Return every word you can see, preserving the document structure. If there are images with text, describe what they say.' },
                ...pageImages.map(b64 => ({
                  type: 'image_url' as const,
                  image_url: { url: `data:image/png;base64,${b64}` },
                })),
              ],
            }],
            max_tokens: 4096,
          }),
        });
        clearTimeout(timeout);

        if (!response.ok) {
          const body = await response.text();
          throw new Error(`Groq ${response.status}: ${body}`);
        }

        const json = await response.json();
        const groqText = json?.choices?.[0]?.message?.content ?? '';
        if (groqText.trim().length >= 50) {
          console.log(`[TextExtraction] Groq Vision extracted ${groqText.length} chars`);
          return groqText;
        }
        console.warn(`[TextExtraction] Groq Vision returned too short: ${groqText.length} chars`);
      } catch (err) {
        console.warn(`[TextExtraction] Groq Vision failed: ${err.message}`);
      }
    }

    return text1;
  }

  private async extractFromPptx(filePath: string): Promise<string> {
    const data = fs.readFileSync(filePath);
    const zip = await JSZip.loadAsync(data);
    const slideFiles = Object.keys(zip.files).filter(name => name.match(/ppt\/slides\/slide\d+\.xml/)).sort();
    
    if (slideFiles.length === 0) {
      throw new BadRequestException('No slides found in PPTX');
    }

    let text = '';
    for (const slideFile of slideFiles) {
      const content = await zip.files[slideFile].async('text');
      // Extract text from XML: content between <a:t>...</a:t> tags
      const matches = content.match(/<a:t[^>]*>([^<]+)<\/a:t>/g) ?? [];
      for (const match of matches) {
        const inner = match.replace(/<\/?a:t[^>]*>/g, '');
        text += inner + ' ';
      }
      text += '\n';
    }

    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 50) {
      throw new BadRequestException(`Extracted too little text from PPTX (${cleaned.length} chars)`);
    }

    return cleaned;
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