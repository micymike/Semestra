import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS disabled - Mobile apps don't need CORS headers
  // Mobile apps (React Native) don't implement same-origin policy
  // Removing CORS eliminates unnecessary overhead and complexity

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