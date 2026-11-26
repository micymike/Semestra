import { Controller, Post, Body, Get, Param, Query, HttpException, HttpStatus, UseInterceptors, UploadedFile, UploadedFiles, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody, ApiConsumes, ApiQuery } from '@nestjs/swagger';
import { FileExtractionService } from './file-extraction.service';
import { EmbeddingCronService } from './embedding-cron.service';
import { TextExtractionService } from './text-extraction.service';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { IsString, IsNotEmpty, IsUrl, IsOptional } from 'class-validator';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { safePublicMessage } from '../common/safe-error';

class ProcessFileDto {
  @IsString()
  @IsNotEmpty()
  fileId: string;

  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsUrl()
  @IsNotEmpty()
  fileUrl: string;

  @IsString()
  @IsNotEmpty()
  unitId: string;

  @IsString()
  @IsNotEmpty()
  mimeType: string;

  @IsString()
  @IsOptional()
  uploaderId?: string;

  @IsString()
  @IsOptional()
  uploaderEmail?: string;
}

class ExtractTextDto {
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsString()
  @IsNotEmpty()
  base64Data: string;

  @IsString()
  @IsOptional()
  mimeType?: string;
}

@ApiTags('file-extraction')
@Controller('file-extraction')
export class FileExtractionController {
  constructor(
    private readonly fileExtractionService: FileExtractionService,
    private readonly embeddingCronService: EmbeddingCronService,
    private readonly textExtractionService: TextExtractionService,
    private readonly aiGatewayService: AiGatewayService,
  ) {}

  @Post('process')
  @ApiOperation({ summary: 'Process a file for text extraction and embedding' })
  @ApiBody({ type: ProcessFileDto })
  @ApiResponse({ status: 200, description: 'File processed successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async processFile(@Body() processFileDto: ProcessFileDto) {
    try {
      const result = await this.fileExtractionService.processFile(processFileDto);
      return {
        success: true,
        message: 'File processed successfully',
        data: result,
      };
    } catch (error) {
      const safeError = safePublicMessage(
        error,
        'Something went wrong while processing this file. Please try again.',
        'file-extraction',
      );
      throw new HttpException(
        {
          success: false,
          message: safeError,
          error: safeError,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('reprocess/:fileId')
  @ApiOperation({ summary: 'Reprocess an existing file' })
  @ApiResponse({ status: 200, description: 'File reprocessed successfully' })
  @ApiResponse({ status: 404, description: 'File not found' })
  async reprocessFile(@Param('fileId') fileId: string) {
    try {
      const result = await this.fileExtractionService.reprocessFile(fileId);
      return {
        success: true,
        message: 'File reprocessed successfully',
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to reprocess file',
          error: safePublicMessage(error, 'Something went wrong while processing this file. Please try again.', 'file-extraction'),
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('reindex-embeddings')
  @ApiOperation({ summary: 'Re-embed all files that have extracted text (batch backfill)' })
  @ApiQuery({ name: 'unitId', required: false, description: 'Optional: restrict to a specific unit' })
  @ApiResponse({ status: 200, description: 'Batch reindex completed' })
  async reindexAllEmbeddings(@Query('unitId') unitId?: string) {
    try {
      const result = await this.fileExtractionService.reindexAllEmbeddings(unitId);
      return {
        success: true,
        message: `Reindexed ${result.succeeded} files${result.failed > 0 ? `, ${result.failed} failed` : ''}`,
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        { success: false, message: 'Failed to reindex embeddings', error: safePublicMessage(error, 'Reindexing failed. Please try again.', 'file-extraction') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('reindex-embeddings/:fileId')
  @ApiOperation({ summary: 'Re-embed a single file using its stored extracted text' })
  @ApiResponse({ status: 200, description: 'File reindexed successfully' })
  @ApiResponse({ status: 404, description: 'File not found' })
  async reindexFileEmbeddings(@Param('fileId') fileId: string) {
    try {
      const result = await this.fileExtractionService.reindexFileEmbeddings(fileId);
      return {
        success: true,
        message: 'File reindexed successfully',
        data: result,
      };
    } catch (error) {
      throw new HttpException(
        { success: false, message: 'Failed to reindex file', error: safePublicMessage(error, 'Reindexing failed. Please try again.', 'file-extraction') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get('health')
  @ApiOperation({ summary: 'Health check endpoint' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  healthCheck() {
    return {
      success: true,
      message: 'File extraction service is running',
      timestamp: new Date().toISOString(),
    };
  }

  @Post('backfill')
  @ApiOperation({ summary: 'Manually trigger embedding backfill for failed/unprocessed files' })
  @ApiResponse({ status: 200, description: 'Backfill triggered' })
  async triggerBackfill() {
    // Fire and forget — don't await, let it run in background
    this.embeddingCronService.triggerNow();
    return {
      success: true,
      message: 'Embedding backfill triggered — check logs for progress',
    };
  }

  @Post('extract-text')
  @ApiOperation({ summary: 'Extract text from PDF or DOCX (temporary, no DB storage)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 100 * 1024 * 1024 } }))
  @ApiResponse({ status: 200, description: 'Text extracted successfully' })
  @ApiResponse({ status: 400, description: 'Invalid file or extraction failed' })
  async extractText(@UploadedFile() file: Express.Multer.File) {
    try {
      if (!file) {
        throw new BadRequestException('No file provided');
      }

      // Validate file size (100MB max — matches nginx client_max_body_size,
      // text-extraction MAX_FILE_SIZE_BYTES, and the client-side picker gate)
      const maxSize = 100 * 1024 * 1024;
      if (file.size > maxSize) {
        throw new BadRequestException('File too large. Maximum size is 100MB');
      }

      // Validate file type
      const allowedTypes = [
        'application/pdf',
        'application/pdf;base64',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ];
      const fileName = file.originalname || 'upload.pdf';
      const mimeType = file.mimetype || 'application/pdf';
      const isPdf = allowedTypes.includes(mimeType) || fileName.toLowerCase().endsWith('.pdf');
      const isDocx = mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' 
        || fileName.toLowerCase().endsWith('.docx');

      if (!isPdf && !isDocx) {
        throw new BadRequestException('Only PDF and DOCX files are allowed');
      }

      // Extract text using the service
      const detectedMimeType = isDocx 
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' 
        : 'application/pdf';
      
      const extractedText = await this.fileExtractionService.extractTextOnly(
        file.buffer,
        fileName,
        detectedMimeType,
      );

      if (!extractedText || extractedText.trim().length === 0) {
        throw new BadRequestException('No text could be extracted from this PDF');
      }

      return {
        success: true,
        message: 'Text extracted successfully',
        data: {
          fileName,
          extractedText,
          textLength: extractedText.length,
          wordCount: extractedText.split(/\s+/).filter(w => w.length > 0).length,
        },
      };
    } catch (error) {
      // `message` carries the specific, already-sanitized cause (e.g.
      // "This PDF is password-protected...") — clients surface it via
      // apiErrorMessage, which reads `message` before `error`.
      const safeError = safePublicMessage(
        error,
        'Something went wrong while processing this file. Please try again.',
        'file-extraction',
      );
      throw new HttpException(
        {
          success: false,
          message: safeError,
          error: safeError,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('extract-text-from-photos')
  @ApiOperation({ summary: 'Extract text from 1-5 note photos via vision OCR (temporary, no DB storage)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('photos', 5, { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiResponse({ status: 200, description: 'Text extracted successfully' })
  @ApiResponse({ status: 400, description: 'No readable text in the photos' })
  async extractTextFromPhotos(@UploadedFiles() files: Express.Multer.File[]) {
    try {
      if (!files || files.length === 0) {
        throw new BadRequestException('No photos provided');
      }
      for (const file of files) {
        if (!file.mimetype || !file.mimetype.startsWith('image/')) {
          throw new BadRequestException('Only image files are supported');
        }
      }

      const fs = require('fs');
      const path = require('path');
      const tempDir = path.resolve(process.env.UPLOAD_ROOT || '/tmp/uploads');
      if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

      const readableTexts: string[] = [];
      let skippedCount = 0;
      const tempPaths: string[] = [];

      try {
        for (const file of files) {
          const extMatch = /^image\/([a-zA-Z0-9+.-]+)$/.exec(file.mimetype || '');
          const ext = extMatch ? `.${extMatch[1].replace('jpeg', 'jpg')}` : '.jpg';
          const filePath = path.join(
            tempDir,
            `photo_ocr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`,
          );
          tempPaths.push(filePath);
          fs.writeFileSync(filePath, file.buffer);
          try {
            const text = await this.textExtractionService.extractTextFromImage(filePath);
            if (text && text.trim().length >= 50) {
              readableTexts.push(text.trim());
            } else {
              skippedCount++;
            }
          } catch {
            skippedCount++;
          }
        }

        if (readableTexts.length === 0) {
          throw new BadRequestException(
            "We couldn't read any notes in these photos. Try clearer, well-lit images.",
          );
        }

        const extractedText = readableTexts.join('\n\n---\n\n');
        return {
          success: true,
          message: 'Text extracted successfully',
          data: {
            extractedText,
            textLength: extractedText.length,
            processedCount: readableTexts.length,
            skippedCount,
          },
        };
      } finally {
        for (const tempPath of tempPaths) {
          try { fs.rmSync(tempPath, { force: true }); } catch {}
        }
      }
    } catch (error) {
      const safeError = safePublicMessage(
        error,
        'Something went wrong while processing these photos. Please try again.',
        'file-extraction',
      );
      throw new HttpException(
        {
          success: false,
          message: safeError,
          error: safeError,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('smart-route')
  @ApiOperation({ summary: 'Extract text from multiple files and route each to the best matching unit via LLM' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 20, { limits: { fileSize: 100 * 1024 * 1024 } }))
  @ApiResponse({ status: 200, description: 'Routing suggestions returned' })
  async smartRoute(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('units') unitsJson: string,
    @Body('userId') userId: string,
  ) {
    try {
      if (!files || files.length === 0) {
        throw new BadRequestException('No files provided');
      }
      if (!unitsJson) {
        throw new BadRequestException('Units list is required');
      }

      const units: Array<{ id: string; name: string; code?: string }> = JSON.parse(unitsJson);
      if (!Array.isArray(units) || units.length === 0) {
        throw new BadRequestException('Units must be a non-empty array');
      }

      const unitList = units.map((u, i) => `${i + 1}. ${u.code ? u.code + ' - ' : ''}${u.name}`).join('\n');

      const notePreviews: Array<{ label: string; fileName: string; preview: string }> = [];
      const extractionErrors: Array<{ fileName: string; error: string }> = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fileName = file.originalname || `file_${i + 1}`;
        const mimeType = file.mimetype || 'application/pdf';
        const isPdf = mimeType.includes('pdf') || fileName.toLowerCase().endsWith('.pdf');
        const isDocx = mimeType.includes('wordprocessing') || fileName.toLowerCase().endsWith('.docx');
        const isTxt = mimeType.includes('text') || fileName.toLowerCase().endsWith('.txt');
        const isPptx = mimeType.includes('presentation') || fileName.toLowerCase().endsWith('.pptx');

        if (!isPdf && !isDocx && !isTxt && !isPptx) {
          extractionErrors.push({ fileName, error: 'Unsupported file type' });
          continue;
        }

        try {
          const detectedMimeType = isDocx
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : isPptx
              ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
              : isTxt
                ? 'text/plain'
                : 'application/pdf';

          const extractedText = await this.fileExtractionService.extractTextOnly(
            file.buffer,
            fileName,
            detectedMimeType,
            // Routing only uses an 800-char preview: cap slow per-page work
            // (pdfjs walk + vision OCR) instead of processing the whole doc.
            { preview: true },
          );

          const preview = (extractedText || '').trim().slice(0, 800);
          if (!preview) {
            extractionErrors.push({ fileName, error: 'No text could be extracted' });
            continue;
          }

          notePreviews.push({
            label: String.fromCharCode(65 + i),
            fileName,
            preview,
          });
        } catch (err) {
          extractionErrors.push({
            fileName,
            error: safePublicMessage(err, 'Could not extract text from this file.', 'smart-route'),
          });
        }
      }

      if (notePreviews.length === 0) {
        return {
          success: true,
          routes: [],
          errors: extractionErrors,
          message: 'No files could be processed for routing',
        };
      }

      const notesSection = notePreviews
        .map((n) => `${n.label}) "${n.fileName}": ${n.preview}`)
        .join('\n\n');

      const routingPrompt = `You are an intelligent note routing assistant for a university class rep. Route each note to the best matching unit.

Units:
${unitList}

Notes to route:
${notesSection}

For each note, determine the best matching unit. Respond as a JSON array:
[{"note": "A", "unit": 1, "confidence": 0.92, "reason": "brief reason"}]

Rules:
- "note" is the letter label (A, B, C, ...)
- "unit" is the unit number (1, 2, 3, ...) from the list above
- "confidence" is between 0 and 1
- If no unit matches well, set unit to 0 and confidence to 0
- Respond with ONLY the JSON array, no other text`;

      const response = await this.aiGatewayService.complete({
        // No user context on this system call. A non-UUID value here used to
        // make the ai_usage_logs insert fail silently — use '' so the row
        // lands with user_id = NULL and is counted as background traffic.
        userId: userId || '',
        action: 'smart_route',
        messages: [
          { role: 'system', content: routingPrompt },
          { role: 'user', content: 'Route the notes to the best matching units.' },
        ],
        options: { temperature: 0.1, maxTokens: 2000 },
      });

      const rawContent = response?.choices?.[0]?.message?.content || '';
      const jsonMatch = rawContent.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        throw new Error('LLM did not return valid JSON');
      }

      const llmRoutes: Array<{ note: string; unit: number; confidence: number; reason: string }> =
        JSON.parse(jsonMatch[0]);

      const routes = notePreviews.map((note) => {
        const match = llmRoutes.find((r) => r.note === note.label);
        if (!match || match.unit === 0 || match.unit > units.length) {
          return {
            fileName: note.fileName,
            unitId: null,
            unitName: null,
            confidence: match?.confidence || 0,
            reason: match?.reason || 'No matching unit found',
            needsReview: true,
          };
        }
        const unit = units[match.unit - 1];
        return {
          fileName: note.fileName,
          unitId: unit.id,
          unitName: unit.name,
          unitCode: unit.code,
          confidence: match.confidence,
          reason: match.reason,
          needsReview: match.confidence < 0.6,
        };
      });

      return {
        success: true,
        routes,
        errors: extractionErrors,
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: 'Failed to route notes',
          error: safePublicMessage(error, 'Something went wrong while processing this file. Please try again.', 'file-extraction'),
        },
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}