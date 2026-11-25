import { Controller, Post, Get, Delete, Body, Param, HttpException, HttpStatus, Headers, UploadedFile, UploadedFiles, UseInterceptors, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { FlashcardService } from './flashcard.service';
import { safePublicMessage } from '../common/safe-error';

@ApiTags('flashcards')
@Controller('flashcards')
export class FlashcardController {
  constructor(private readonly flashcardService: FlashcardService) {}

  @Post('generate')
  @ApiOperation({ summary: 'Generate flashcards from text using AI' })
  async generateFlashcards(
    @Body('text') text: string,
    @Body('numQuestions') numQuestions: number,
    @Body('title') title: string,
    @Headers('authorization') auth: string,
  ) {
    try {
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const result = await this.flashcardService.generateFlashcards(
        userId,
        text,
        numQuestions || 10,
        title || 'Study Material',
      );
      return { success: true, flashcards: result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('generate-from-file')
  @ApiOperation({ summary: 'Upload a PDF/DOCX and generate flashcards directly via AI (no JS extraction)' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 100 * 1024 * 1024 } }))
  async generateFromFile(
    @UploadedFile() file: Express.Multer.File,
    @Body('numQuestions') numQuestions: number,
    @Headers('authorization') auth: string,
  ) {
    try {
      if (!file) throw new BadRequestException('No file provided');

      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const result = await this.flashcardService.generateFromFile(
        userId,
        file,
        numQuestions || 10,
      );
      return { success: true, flashcards: result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('generate-from-photos')
  @ApiOperation({ summary: 'Upload 1-5 note photos and generate flashcards via vision OCR + AI' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('photos', 5, { limits: { fileSize: 10 * 1024 * 1024 } }))
  async generateFromPhotos(
    @UploadedFiles() files: Express.Multer.File[],
    @Body('numQuestions') numQuestions: number,
    @Body('title') title: string,
    @Headers('authorization') auth: string,
  ) {
    try {
      if (!files || files.length === 0) throw new BadRequestException('No photos provided');
      for (const file of files) {
        if (!file.mimetype || !file.mimetype.startsWith('image/')) {
          throw new BadRequestException('Only image files are supported');
        }
      }

      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const result = await this.flashcardService.generateFromPhotos(
        userId,
        files,
        numQuestions || 10,
        title,
      );
      return { success: true, flashcards: result.flashcards, skippedCount: result.skippedCount };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('generate-from-vault')
  @ApiOperation({ summary: 'Generate flashcards from an already-processed vault file (no upload)' })
  async generateFromVault(
    @Body('fileId') fileId: string,
    @Body('numQuestions') numQuestions: number,
    @Headers('authorization') auth: string,
  ) {
    try {
      if (!fileId) throw new BadRequestException('fileId is required');
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const result = await this.flashcardService.generateFromVault(
        userId,
        fileId,
        numQuestions || 10,
      );
      return { success: true, title: result.title, flashcards: result.flashcards };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('save')
  @ApiOperation({ summary: 'Save a flashcard to the database' })
  async saveFlashcard(
    @Body('front') front: string,
    @Body('back') back: string,
    @Body('difficulty') difficulty: string,
    @Body('tags') tags: string[],
    @Body('deckId') deckId: string,
    @Body('sourceNoteId') sourceNoteId: string,
    @Headers('authorization') auth: string,
  ) {
    try {
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const result = await this.flashcardService.saveFlashcard(userId, {
        front,
        back,
        difficulty,
        tags,
        deckId,
        sourceNoteId,
      });
      return { success: true, data: result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get()
  @ApiOperation({ summary: 'Get all saved flashcards for the user' })
  async getFlashcards(@Headers('authorization') auth: string) {
    try {
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const flashcards = await this.flashcardService.getFlashcards(userId);
      return { success: true, data: flashcards };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a flashcard' })
  async deleteFlashcard(
    @Param('id') id: string,
    @Headers('authorization') auth: string,
  ) {
    try {
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      await this.flashcardService.deleteFlashcard(id, userId);
      return { success: true };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('score')
  @ApiOperation({ summary: 'Save a flashcard game score' })
  async saveScore(
    @Body('score') score: number,
    @Body('numQuestions') numQuestions: number,
    @Body('bonus') bonus: number,
    @Body('correctCount') correctCount: number,
    @Body('deckId') deckId: string,
    @Headers('authorization') auth: string,
  ) {
    try {
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const result = await this.flashcardService.saveScore(userId, {
        score,
        numQuestions,
        bonus,
        correctCount,
        deckId,
      });
      return { success: true, data: result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get('scores')
  @ApiOperation({ summary: 'Get flashcard game scores' })
  async getScores(@Headers('authorization') auth: string) {
    try {
      const userId = await this.flashcardService.getUserIdFromAuth(auth);
      const scores = await this.flashcardService.getScores(userId);
      return { success: true, data: scores };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Something went wrong. Please try again.', 'flashcards') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
