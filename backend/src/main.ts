import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Timetable/vision requests carry images as base64 JSON — allow up to 15MB
  // so real camera photos don't hit the default 100KB body limit.
  app.useBodyParser('json', { limit: '15mb' });

  // CORS: React Native clients ignore same-origin policy, but the web app is a
  // real browser origin and must be explicitly allow-listed. Origins come from
  // CORS_ORIGINS (comma-separated); an empty value keeps CORS off entirely.
  const corsOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (corsOrigins.length > 0) {
    app.enableCors({
      origin: corsOrigins,
      credentials: true,
    });
    console.log(`🌐 CORS enabled for: ${corsOrigins.join(', ')}`);
  } else {
    console.warn(
      '⚠️  CORS_ORIGINS is empty — browser clients (the web app) will be blocked.',
    );
  }

  // Global validation pipe
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));

  // Swagger documentation
  const config = new DocumentBuilder()
    .setTitle('File Extraction & Embedding Service')
    .setDescription('API for extracting text from documents and generating embeddings')
    .setVersion('1.0')
    .addTag('file-extraction')
    .addTag('embeddings')
    .addTag('flashcards')
    .build();
  
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`🚀 File Extraction Service running on port ${port}`);
  console.log(`📚 API Documentation available at http://localhost:${port}/api`);
}

bootstrap();