import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // nginx terminates TLS on the same host and forwards client addresses via
  // X-Forwarded-For. Trust only loopback proxies so req.ip (and the global
  // rate limiter built on it) sees real client addresses, not 127.0.0.1.
  app.set('trust proxy', 'loopback');

  // Single boundary every response passes through: preserves response shapes,
  // sanitizes all text fields, logs full errors under a correlation id.
  // Students never see stacks, SQL, or upstream (Azure/nginx) bodies.
  app.useGlobalFilters(new AllExceptionsFilter());

  // Timetable/vision requests carry images as base64 JSON — allow up to 15MB
  // so real camera photos don't hit the default 100KB body limit.
  app.useBodyParser('json', { limit: '15mb' });

  // CORS: React Native clients ignore same-origin policy, but the web app is a
  // real browser origin and must be explicitly allow-listed. Origins come from
  // CORS_ORIGINS (comma-separated). Localhost/127.0.0.1 origins are always
  // allowed so `expo start --web` can hit the API during development without a
  // proxy — they're only reachable from the same machine, so this is safe.
  const configuredOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const isLocalDevOrigin = (origin: string) =>
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  const allowedOrigins = [
    ...configuredOrigins,
    'https://app.semestra.co.ke',
  ];
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || isLocalDevOrigin(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Origin', 'X-Requested-With', 'Range', 'If-Range'],
    exposedHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges', 'Content-Type'],
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });
  console.log(
    `🌐 CORS enabled for: ${configuredOrigins.join(', ') || '(none configured)'} + localhost dev origins`,
  );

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
