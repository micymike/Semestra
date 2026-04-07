import { Controller, Post, Body, Get, Param, HttpException, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { FileExtractionService } from './file-extraction.service';
import { IsString, IsNotEmpty, IsUrl } from 'class-validator';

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
}

@ApiTags('file-extraction')
@Controller('file-extraction')
export class FileExtractionController {
  constructor(private readonly fileExtractionService: FileExtractionService) {}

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
      throw new HttpException(
        {
          success: false,
          message: 'Failed to process file',
          error: error.message,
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
          error: error.message,
        },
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
}