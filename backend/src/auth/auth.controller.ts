import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, Matches } from 'class-validator';
import { AuthService } from './auth.service';

export class ForgotPasswordDto {
  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @Matches(/^(semestra:\/\/|https?:\/\/)/i, {
    message: 'redirectTo must be an app (semestra://) or web (https://) URL',
  })
  redirectTo?: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Step 1 of forgot-password: email a recovery link (delivery via Resend). */
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email, dto.redirectTo);
  }
}
