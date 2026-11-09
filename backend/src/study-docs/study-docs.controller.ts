import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { StudyDocsService } from './study-docs.service';

@ApiTags('study-docs')
@Controller('study-docs')
export class StudyDocsController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly studyDocsService: StudyDocsService,
  ) {}

  @Post('ingest')
  @ApiOperation({ summary: 'Upload a document for grounded Q&A (embeds in background)' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 100 * 1024 * 1024 } }))
  async ingest(@UploadedFile() file: Express.Multer.File, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    if (!file?.buffer?.length) {
      throw new BadRequestException('Attach a PDF, DOCX, or text file.');
    }
    return this.studyDocsService.ingest(user.id, {
      buffer: file.buffer,
      originalname: file.originalname,
      mimetype: file.mimetype,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List my study documents' })
  async list(@Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.studyDocsService.listDocuments(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one study document (for ingest polling)' })
  async getOne(@Param('id') id: string, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.studyDocsService.getDocument(user.id, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a study document and its chunks' })
  async remove(@Param('id') id: string, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.studyDocsService.deleteDocument(user.id, id);
  }

  @Post('ask')
  @ApiOperation({ summary: 'Ask a grounded question about one document' })
  async ask(
    @Body() body: { documentId: string; question: string },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.studyDocsService.ask(user.id, body.documentId, body.question);
  }
}
