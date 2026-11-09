import { Body, Controller, Get, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { ImageService, type ImageSize } from './image.service';

@ApiTags('image')
@Controller('image')
export class ImageController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly imageService: ImageService,
  ) {}

  @Post('generate')
  @ApiOperation({ summary: 'Generate a coursework visual (FLUX, ~30-60s)' })
  async generate(
    @Body() body: { prompt: string; size?: ImageSize },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.imageService.generate(user.id, body.prompt, body.size ?? '1024x1024');
  }

  @Get('quota')
  @ApiOperation({ summary: "Today's image generation allowance" })
  async quota(@Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.imageService.quota(user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List my generated visuals' })
  async list(@Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.imageService.listImages(user.id);
  }
}
