import { Injectable, BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as pdfParse from 'pdf-parse';
import * as mammoth from 'mammoth';
import * as fs from 'fs';
import * as path from 'path';
import * as JSZip from 'jszip';
import { createCanvas } from '@napi-rs/canvas'; // npm install canvas (needs native build deps, see notes)
import { estimateCostKes } from '../ai/model-pricing';
import { SupabaseService } from '../supabase/supabase.service';

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100MB — tune to your real ceiling
const MAX_OCR_FALLBACK_PAGES = 10; // cap how many PDF pages get rasterized + sent to vision
const ALLOWED_UPLOAD_ROOT = path.resolve(process.env.UPLOAD_ROOT || '/tmp/uploads');

const SUPPORTED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

interface VisionImagePayload {
  base64: string;
  mimeType: string; // e.g. 'image/png'
}

@Injectable()
export class TextExtractionService {
  private readonly logger = new Logger(TextExtractionService.name);

  private azureKey: string;
  private azureEndpoint: string;
  private azureDeployment: string;
  private azureVisionDeployment: string;

  constructor(
    private configService: ConfigService,
    private supabaseService: SupabaseService,
  ) {
    // Fall back to EXPO_PUBLIC_ variants — same pattern as ai-gateway.service.ts
    // and flashcard.service.ts, so a single .env with only the prefixed names works.
    this.azureKey =
      this.configService.get<string>('AZURE_API_KEY') ||
      this.configService.get<string>('EXPO_PUBLIC_AZURE_API_KEY') ||
      '';
    this.azureEndpoint =
      this.configService.get<string>('AZURE_BASE_URL') ||
      this.configService.get<string>('EXPO_PUBLIC_AZURE_BASE_URL') ||
      '';
    this.azureDeployment =
      this.configService.get<string>('AZURE_DEPLOYMENT_NAME') ||
      this.configService.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME') ||
      '';
    // Falls back to the main deployment if you haven't set up a separate vision
    // deployment — but confirm whatever AZURE_DEPLOYMENT_NAME points at actually
    // supports image input (e.g. gpt-4o, gpt-4o-mini), or vision calls will 400.
    this.azureVisionDeployment =
      this.configService.get<string>('AZURE_VISION_DEPLOYMENT_NAME') ||
      this.configService.get<string>('EXPO_PUBLIC_AZURE_VISION_DEPLOYMENT_NAME') ||
      this.azureDeployment;

    if (!this.azureKey || !this.azureEndpoint || !this.azureVisionDeployment) {
      this.logger.warn('Azure vision fallback is not fully configured; image/OCR features will be unavailable.');
    } else {
      this.logger.log(`Azure vision ready — deployment "${this.azureVisionDeployment}" at ${this.azureEndpoint}`);
    }
  }

  // ---------------------------------------------------------------------
  // Public entry points
  // ---------------------------------------------------------------------

  async extractTextFromFile(
    filePath: string,
    mimeType: string,
    opts?: { preview?: boolean },
  ): Promise<string> {
    this.assertSafePath(filePath);
    this.assertFileSizeWithinLimit(filePath);

    try {
      const normalizedMime = (mimeType || '').toLowerCase();
      const ext = path.extname(filePath).toLowerCase();
      // Preview mode (smart-route): only ~800 chars are ever used, so cap
      // slow per-page work. Full mode (default) keeps existing behavior.
      const preview = opts?.preview === true;

      if (normalizedMime.includes('pdf') || ext === '.pdf') {
        return await this.extractFromPDF(filePath, preview);
      }
      if (normalizedMime.includes('presentation') || normalizedMime.includes('pptx') || ext === '.pptx') {
        return await this.extractFromPptx(filePath);
      }
      if (normalizedMime.includes('wordprocessingml') || normalizedMime.includes('docx') || ext === '.docx') {
        return await this.extractFromDocx(filePath);
      }
      if (normalizedMime.includes('msword') || ext === '.doc') {
        throw new BadRequestException('Legacy .doc files are not supported. Please convert to .docx.');
      }
      if (normalizedMime.startsWith('image/') || SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
        return await this.extractTextFromImage(filePath);
      }
      if (normalizedMime.includes('text') || ext === '.txt') {
        return await this.extractFromTxt(filePath);
      }

      const detected = await this.detectAndExtract(filePath, preview);
      if (detected !== null) return detected;

      throw new BadRequestException(`Unsupported file type: ${mimeType || ext}`);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(`Text extraction failed for ${filePath}: ${err.message}`, err.stack);
      throw new InternalServerErrorException('Failed to extract text from file');
    }
  }

  private async detectAndExtract(filePath: string, preview = false): Promise<string | null> {
    try {
      const header = Buffer.alloc(8);
      const fd = fs.openSync(filePath, 'r');
      fs.readSync(fd, header, 0, 8, 0);
      fs.closeSync(fd);

      if (header.subarray(0, 4).toString('ascii') === '%PDF') {
        return await this.extractFromPDF(filePath, preview);
      }
      if (header[0] === 0x50 && header[1] === 0x4b) {
        const ext = path.extname(filePath).toLowerCase();
        if (ext === '.pptx') return await this.extractFromPptx(filePath);
        if (ext === '.docx') return await this.extractFromDocx(filePath);

        const zipData = await fs.promises.readFile(filePath);
        const zip = await JSZip.loadAsync(zipData);
        if (zip.file('word/document.xml')) {
          return await this.extractFromDocx(filePath);
        }
        if (zip.file('ppt/presentation.xml')) {
          return await this.extractFromPptx(filePath);
        }
        if (zip.file('xl/workbook.xml')) {
          throw new BadRequestException('Excel (.xlsx) files are not supported for text extraction.');
        }
        const textFile = Object.keys(zip.files).find((name) => name.endsWith('.txt'));
        if (textFile) {
          const content = await zip.file(textFile).async('string');
          return content.replace(/<[^>]*>/g, '').trim();
        }
      }
      if (header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 && header[3] === 0xe0) {
        throw new BadRequestException('Legacy .doc files are not supported. Please convert to .docx.');
      }
      if (header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47) {
        return await this.extractTextFromImage(filePath);
      }
      if (header[0] === 0xff && header[1] === 0xd8) {
        return await this.extractTextFromImage(filePath);
      }

      const isPrintable = header.every((b) => b === 0x0a || b === 0x0d || b === 0x09 || (b >= 0x20 && b <= 0x7e));
      if (isPrintable) {
        return await this.extractFromTxt(filePath);
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      this.logger.warn(`Magic-byte detection failed for ${filePath}: ${error instanceof Error ? error.message : 'unknown'}`);
    }
    return null;
  }

  /**
   * OCR-style extraction: returns the text found in the image, nothing else.
   * Use for receipts, scanned documents, screenshots of text, IDs, etc.
   */
  async extractTextFromImage(filePath: string): Promise<string> {
    this.assertSafePath(filePath);
    this.assertFileSizeWithinLimit(filePath);
    this.assertVisionConfigured();

    const image = await this.loadImageForVision(filePath);
    const prompt =
      'Extract ALL text visible in this image, exactly as written, preserving line breaks and structure. ' +
      'If there is no readable text, respond with exactly: NO_TEXT_FOUND.';

    const result = await this.callAzureVision([image], prompt);
    if (result.trim() === 'NO_TEXT_FOUND') {
      throw new BadRequestException('No readable text found in image');
    }
    return result;
  }

  /**
   * General-purpose image analysis: "what's in this picture", "what's wrong with
   * this diagram", "describe this screenshot", etc. Caller supplies the question.
   */
  async analyzeImage(filePath: string, question: string): Promise<string> {
    this.assertSafePath(filePath);
    this.assertFileSizeWithinLimit(filePath);
    this.assertVisionConfigured();

    if (!question || !question.trim()) {
      throw new BadRequestException('A question/prompt is required to analyze an image');
    }

    const image = await this.loadImageForVision(filePath);
    return await this.callAzureVision([image], question);
  }

  /**
   * Same as analyzeImage, but for images that arrive as raw bytes (e.g. pasted
   * directly into a chat input rather than uploaded as a file). Skips the
   * filesystem/path checks entirely since there's no file on disk.
   */
  async analyzePastedImage(buffer: Buffer, mimeType: string, question: string): Promise<string> {
    this.assertVisionConfigured();
    if (!mimeType.startsWith('image/')) {
      throw new BadRequestException(`Expected an image MIME type, got: ${mimeType}`);
    }
    if (buffer.length > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Pasted image is too large');
    }
    if (!question || !question.trim()) {
      throw new BadRequestException('A question/prompt is required to analyze an image');
    }

    const image: VisionImagePayload = { base64: buffer.toString('base64'), mimeType };
    return await this.callAzureVision([image], question);
  }

  // ---------------------------------------------------------------------
  // PDF extraction (tiered: pdf-parse -> pdfjs -> vision OCR on rasterized pages)
  // ---------------------------------------------------------------------

  /**
   * Encrypted PDFs can't be read by ANY tier (pdf-parse, pdfjs, OCR all need
   * decryption), so we fail fast with a message the uploader can act on —
   * otherwise the file silently lands in the library as an unreadable note.
   * (Empty-user-password "permissions-only" PDFs decrypt transparently and
   * never hit this path — they extract normally.)
   */
  private assertNotPasswordProtected(err: unknown): void {
    const name = (err as any)?.name || '';
    const message = err instanceof Error ? err.message : String(err ?? '');
    if (name === 'PasswordException' || /password|encrypt/i.test(message)) {
      this.logger.warn(`Rejecting password-protected PDF: ${message}`);
      throw new BadRequestException(
        'This PDF is password-protected, so its text cannot be read. Please remove the password from the PDF and upload it again.',
      );
    }
  }

  private async extractFromPDF(filePath: string, preview = false): Promise<string> {
    const dataBuffer = fs.readFileSync(filePath);

    // Tier 1: pdf-parse (fastest)
    let text1 = '';
    try {
      const parser = (pdfParse as any).default ?? pdfParse;
      const parsed = await parser(dataBuffer);
      text1 = parsed?.text ?? '';
      if (text1.trim().length >= 100) return text1;
    } catch (err) {
      this.assertNotPasswordProtected(err);
      // Corrupt/edge-case PDFs make pdf-parse throw (e.g. bad XRef). Don't 500 —
      // fall through to pdfjs-dist, which may still salvage the file.
      this.logger.warn(`pdf-parse failed (${err instanceof Error ? err.message : String(err)}), trying pdfjs-dist...`);
    }
    this.logger.log(`pdf-parse produced ${text1.length} chars, trying pdfjs-dist...`);

    // Tier 2: pdfjs-dist (more thorough text-layer extraction)
    let loadingTask: any = null;
    let pdfjsDoc: any = null;
    const safeDestroy = async () => {
      try {
        if (loadingTask?.destroy) await loadingTask.destroy();
        else if (pdfjsDoc?.destroy) await pdfjsDoc.destroy();
      } catch (err) {
        this.logger.warn(`pdfjs destroy failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    try {
      // any: under node10 module resolution the v6 .mjs build types as a
      // default-only namespace, hiding the named getDocument the runtime
      // namespace actually carries. Consistent with the anys around it.
      const pdfjsLib: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const opts: any = { data: new Uint8Array(dataBuffer) };
      // pdfjs-dist v6 needs the bundled standard fonts for reliable glyph
      // mapping in non-embedded-font PDFs.
      try {
        const distDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
        opts.standardFontDataUrl = `${distDir}/standard_fonts/`;
      } catch {
        /* fonts dir unavailable — pdfjs warns but still attempts extraction */
      }
      loadingTask = pdfjsLib.getDocument(opts);
      pdfjsDoc = await loadingTask.promise;
      let text2 = '';
      // Preview mode only feeds an 800-char snippet to the router, so stop
      // after the first pages / 2500 chars instead of walking a 200-page doc.
      const maxPdfjsPages = preview ? Math.min(pdfjsDoc.numPages, 5) : pdfjsDoc.numPages;
      for (let i = 1; i <= maxPdfjsPages; i++) {
        const page = await pdfjsDoc.getPage(i);
        const content = await page.getTextContent();
        text2 += content.items.map((item: any) => item.str).join(' ') + '\n';
        if (preview && text2.length >= 2500) break;
      }
      if (text2.trim().length >= 100) {
        await safeDestroy();
        return text2;
      }
      this.logger.log(`pdfjs-dist returned short text (${text2.length} chars) — likely a scanned PDF, trying vision OCR...`);
    } catch (err) {
      this.assertNotPasswordProtected(err);
      this.logger.warn(`pdfjs-dist failed: ${err instanceof Error ? err.message : String(err)}`);
    }

    // Tier 3: real OCR via vision model on rasterized pages.
    // This replaces the old placeholder that re-fed short text back into a text
    // model (which risked fabricating content for scanned PDFs). This tier only
    // runs when there is genuinely little/no text layer, i.e. likely a scan.
    if (this.isVisionConfigured() && pdfjsDoc) {
      try {
        const ocrText = await this.ocrPdfPagesWithVision(pdfjsDoc, preview);
        if (ocrText.trim().length > 0) {
          await safeDestroy();
          return ocrText;
        }
      } catch (err) {
        this.logger.warn(`Vision OCR fallback failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    await safeDestroy();

    return text1;
  }

  private async ocrPdfPagesWithVision(pdfjsDoc: any, preview = false): Promise<string> {
    // Preview mode (routing) only needs a snippet: 2 pages max. Full mode
    // keeps the 10-page bound for real document ingestion.
    const ocrCap = preview ? 2 : MAX_OCR_FALLBACK_PAGES;
    const pageCount = Math.min(pdfjsDoc.numPages, ocrCap);
    if (pdfjsDoc.numPages > ocrCap) {
      this.logger.warn(
        `PDF has ${pdfjsDoc.numPages} pages; only OCR-ing the first ${ocrCap} to bound cost/latency.`,
      );
    }

    let combined = '';
    for (let i = 1; i <= pageCount; i++) {
      const page = await pdfjsDoc.getPage(i);
      const viewport = page.getViewport({ scale: 2.0 }); // higher scale = sharper OCR input
      const canvas = createCanvas(viewport.width, viewport.height);
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx as any, viewport }).promise;

      const base64 = canvas.toBuffer('image/png').toString('base64');
      const prompt =
        'Extract ALL text visible in this document page, exactly as written, preserving line breaks and ' +
        'reading order. If there is no readable text, respond with exactly: NO_TEXT_FOUND.';

      try {
        const pageText = await this.callAzureVision([{ base64, mimeType: 'image/png' }], prompt);
        if (pageText.trim() !== 'NO_TEXT_FOUND') {
          combined += pageText + '\n\n';
        }
      } catch (err) {
        this.logger.warn(`Vision OCR failed on page ${i}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return combined.trim();
  }

  // ---------------------------------------------------------------------
  // Other formats
  // ---------------------------------------------------------------------

  private async extractFromPptx(filePath: string): Promise<string> {
    const data = fs.readFileSync(filePath);
    const zip = await JSZip.loadAsync(data);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => name.match(/ppt\/slides\/slide\d+\.xml/))
      .sort((a, b) => this.extractSlideNumber(a) - this.extractSlideNumber(b));

    if (slideFiles.length === 0) {
      throw new BadRequestException('No slides found in PPTX');
    }

    let text = '';
    for (const slideFile of slideFiles) {
      const content = await zip.files[slideFile].async('text');
      const matches = content.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) ?? [];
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

  private extractSlideNumber(slidePath: string): number {
    const match = slidePath.match(/slide(\d+)\.xml/);
    return match ? parseInt(match[1], 10) : 0;
  }

  private async extractFromDocx(filePath: string): Promise<string> {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }

  private async extractFromTxt(filePath: string): Promise<string> {
    return fs.readFileSync(filePath, 'utf8');
  }

  // ---------------------------------------------------------------------
  // Vision plumbing
  // ---------------------------------------------------------------------

  private assertVisionConfigured(): void {
    if (!this.isVisionConfigured()) {
      throw new InternalServerErrorException('Image analysis is not configured on this server');
    }
  }

  private isVisionConfigured(): boolean {
    return !!(this.azureKey && this.azureEndpoint && this.azureVisionDeployment);
  }

  private async loadImageForVision(filePath: string): Promise<VisionImagePayload> {
    const ext = path.extname(filePath).toLowerCase();
    if (!SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
      throw new BadRequestException(`Unsupported image type: ${ext}`);
    }
    const buffer = fs.readFileSync(filePath);
    const mimeType = ext === '.jpg' ? 'image/jpeg' : `image/${ext.slice(1)}`;
    return { base64: buffer.toString('base64'), mimeType };
  }

  /**
   * Sends one or more images plus a text prompt to the Azure OpenAI multimodal
   * chat-completions endpoint and returns the model's text response.
   *
   * NOTE: does not resize/downscale images before sending — very large source
   * images (e.g. 6000px camera photos) will cost more tokens and add latency.
   * If that becomes an issue, add a resize step (e.g. via `sharp`) capping the
   * longer edge before base64-encoding.
   */
  private async callAzureVision(images: VisionImagePayload[], promptText: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    const startTime = Date.now();

    try {
      const content: any[] = [{ type: 'text', text: promptText }];
      for (const img of images) {
        content.push({
          type: 'image_url',
          image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
        });
      }

      // GPT-5 / o-series reject `max_tokens`; older multimodal models reject `max_completion_tokens`.
      // Oct 10: nano needs ~10k (reasoning eats ~3k before emitting — verified
      // on prod). Older vision models stay at 4k.
      const isNanoFamily = /^gpt-5|^o[1-4]/i.test(this.azureVisionDeployment);
      const tokenLimitParam = isNanoFamily ? 'max_completion_tokens' : 'max_tokens';
      const tokenBudget = isNanoFamily ? 10000 : 4096;

      const response = await fetch(`${this.azureEndpoint.replace(/\/$/, '')}/chat/completions`, {
        signal: controller.signal,
        method: 'POST',
        headers: {
          'api-key': this.azureKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.azureVisionDeployment,
          messages: [{ role: 'user', content }],
          [tokenLimitParam]: tokenBudget,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Azure vision call failed (${response.status}): ${body}`);
      }

      const json = await response.json();
      const text = json?.choices?.[0]?.message?.content ?? '';
      if (!text.trim()) {
        throw new Error('Azure vision call returned empty content');
      }

      // Log usage
      const latencyMs = Date.now() - startTime;
      const inputTokens = json?.usage?.prompt_tokens || 0;
      const outputTokens = json?.usage?.completion_tokens || Math.ceil(text.length / 4);
      const totalTokens = json?.usage?.total_tokens || (inputTokens + outputTokens);
      const costKes = estimateCostKes({ provider: 'azure', model: this.azureVisionDeployment, inputTokens, outputTokens });
      this.logVisionUsage(this.azureVisionDeployment, inputTokens, outputTokens, totalTokens, latencyMs, true, costKes).catch(() => {});

      return text;
    } catch (err) {
      const latencyMs = Date.now() - startTime;
      this.logVisionUsage(this.azureVisionDeployment, 0, 0, 0, latencyMs, false, 0).catch(() => {});
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async logVisionUsage(
    model: string,
    inputTokens: number,
    outputTokens: number,
    totalTokens: number,
    latencyMs: number,
    success: boolean,
    estimatedCostKes: number,
  ): Promise<void> {
    try {
      const client = this.supabaseService.getClient();
      await client.from('ai_usage_logs').insert({
        user_id: null,
        user_email: null,
        feature: 'ocr_vision',
        model: model || null,
        provider: 'azure',
        input_tokens: inputTokens || 0,
        output_tokens: outputTokens || 0,
        total_tokens: totalTokens || 0,
        latency_ms: latencyMs || 0,
        success,
        fallback_used: false,
        estimated_cost_kes: estimatedCostKes || 0,
      });
    } catch (err) {
      this.logger.debug(`logVisionUsage failed (non-critical): ${err}`);
    }
  }

  // ---------------------------------------------------------------------
  // Shared helpers
  // ---------------------------------------------------------------------

  private assertSafePath(filePath: string): void {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(ALLOWED_UPLOAD_ROOT + path.sep) && resolved !== ALLOWED_UPLOAD_ROOT) {
      throw new BadRequestException('Invalid file path');
    }
    if (!fs.existsSync(resolved)) {
      throw new BadRequestException('File not found');
    }
  }

  private assertFileSizeWithinLimit(filePath: string): void {
    const { size } = fs.statSync(filePath);
    if (size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File too large (${(size / (1024 * 1024)).toFixed(1)}MB). Max is ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB.`,
      );
    }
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

    return chunks.filter((chunk) => chunk.length > 0);
  }

  cleanText(text: string): string {
    if (!text) return '';
    return text
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') // strip control chars incl NUL
      .replace(/\s+/g, ' ')
      .replace(/\n+/g, '\n')
      .trim();
  }
}