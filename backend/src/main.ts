import 'dotenv/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const express = app.getHttpAdapter().getInstance();
  express.disable('x-powered-by');
  app.use((_request: import('express').Request, response: import('express').Response, next: import('express').NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Trust forwarded IPs only when the operator explicitly configures a trusted proxy.
  const proxyHops = process.env.TRUST_PROXY_HOPS;
  if (proxyHops !== undefined) {
    const hops = Number(proxyHops);
    if (!Number.isInteger(hops) || hops < 0 || hops > 5) {
      throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 5.');
    }
    app.getHttpAdapter().getInstance().set('trust proxy', hops);
  }

  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  const enforceCors = process.env.CORS_ENFORCE_ALLOWLIST === 'true';
  if (enforceCors && (!allowedOrigins.length || allowedOrigins.includes('*'))) {
    throw new Error('CORS_ENFORCE_ALLOWLIST requires explicit CORS_ORIGINS.');
  }
  app.enableCors({
    origin: enforceCors ? allowedOrigins : '*',
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: '*',
    optionsSuccessStatus: 204,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidUnknownValues: true,
    }),
  );
  app.setGlobalPrefix('api');

  const portValue = process.env.BACKEND_PORT ?? '3000';
  const port = Number(portValue);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid BACKEND_PORT value: ${portValue}`);
  }

  await app.listen(port, '0.0.0.0');
  logger.log(`Backend listening on http://0.0.0.0:${port}/api`);
}

void bootstrap();
