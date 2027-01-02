import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as zlib from 'zlib';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { validateJwtSecret } from './common/utils/crypto.util';

async function bootstrap() {
  const logger = new Logger('AffordzBackend');
  const isProduction =
    process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production';

  // Strict startup configuration validation for production
  if (isProduction) {
    logger.log('Validating production environment configuration...');
    if (!process.env.DATABASE_URL) {
      throw new Error('FATAL: DATABASE_URL environment variable is strictly required in production mode');
    }
    validateJwtSecret();
  }

  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Harden HTTP response headers (helmet-equivalent baseline without extra runtime dependency)
  const httpAdapter = app.getHttpAdapter();
  const expressInstance = httpAdapter?.getInstance?.();
  if (expressInstance?.disable) {
    expressInstance.disable('x-powered-by');
  }

  // Lightweight gzip compression for JSON/text responses >= 1 KB
  app.use((req: any, res: any, next: () => void) => {
    const acceptEncoding = String(req.headers?.['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEncoding)) {
      return next();
    }
    res.setHeader('Vary', 'Accept-Encoding');
    const origJson = res.json.bind(res);
    res.json = (body: any) => {
      if (res.headersSent) return origJson(body);
      try {
        const serialized = JSON.stringify(body);
        if (Buffer.byteLength(serialized, 'utf8') < 1024) {
          return origJson(body);
        }
        const compressed = zlib.gzipSync(serialized, { level: 6 });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', String(compressed.length));
        return res.send(compressed);
      } catch {
        return origJson(body);
      }
    };
    next();
  });

  app.use((_req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Explicit permitted browser origins (Admin, Vendor web applications)
  const defaultDevOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
    'http://localhost:3002',
    'http://127.0.0.1:3002',
    'http://localhost:8081',
    'http://127.0.0.1:8081',
    'http://localhost:8082',
    'http://127.0.0.1:8082',
    'http://localhost:19006',
  ];

  const defaultProdOrigins = [
    'https://kudicart.com',
    'https://admin.kudicart.com',
    'https://vendor.kudicart.com',
    'https://affordz.com',
    'https://admin.affordz.com',
    'https://vendor.affordz.com',
  ];

  const configuredOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean)
    : [];

  const permittedOrigins = new Set(
    configuredOrigins.length > 0
      ? configuredOrigins
      : isProduction
        ? defaultProdOrigins
        : defaultDevOrigins,
  );

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Requests without an Origin header (native mobile apps, server-to-server, cURL) are permitted
      if (!origin) {
        return callback(null, true);
      }
      if (permittedOrigins.has(origin)) {
        return callback(null, true);
      }
      // Allow localhost and private LAN dev servers in non-production environments
      if (
        !isProduction &&
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/.test(
          origin,
        )
      ) {
        return callback(null, true);
      }
      logger.warn(`CORS blocked browser request from unauthorized origin: ${origin}`);
      return callback(new Error(`Origin ${origin} is not permitted by CORS policy`), false);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Global standard exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global logging interceptor with strict PII & credential redaction
  app.useGlobalInterceptors(new LoggingInterceptor());

  // Global validation pipe for strict DTO payload checking
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // OpenAPI / Swagger UI (enabled outside strict prod unless explicitly requested)
  if (!isProduction || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Affordz API')
      .setDescription('Affordz Unified Order Management, Marketplace & Fulfillment API')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT || 3001;
  await app.listen(port);
  logger.log(`Affordz Backend REST API running on http://localhost:${port}`);
  logger.log(`Swagger docs available at http://localhost:${port}/api/docs`);
}
bootstrap();
