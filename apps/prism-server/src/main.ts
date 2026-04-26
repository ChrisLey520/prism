import './env-bootstrap';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import express from 'express';
import helmet from 'helmet';
import { raw } from 'body-parser';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.use(helmet());
  const jsonParser = express.json({ limit: '2mb' });
  const rawParser = raw({ type: 'application/json', limit: '2mb' });
  // ingest：根据 content-encoding 选择解析器，避免重复读取 stream
  app.use('/v1/ingest/batch', (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ce = String(req.headers['content-encoding'] ?? '').toLowerCase();
    if (ce === 'gzip') return rawParser(req, res, next);
    return jsonParser(req, res, next);
  });
  // 其他路由使用 json 解析；跳过 ingest/batch（已单独处理）
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.url.startsWith('/v1/ingest/batch')) return next();
    return jsonParser(req, res, next);
  });
  app.use((err: unknown, _req: unknown, res: express.Response, next: (e?: unknown) => void) => {
    const anyErr = err as { type?: string; status?: number; statusCode?: number; message?: string };
    if (anyErr?.type === 'entity.too.large' || anyErr?.status === 413 || anyErr?.statusCode === 413) {
      return res.status(413).json({ code: 'PRISM_REQUEST_TOO_LARGE', message: 'request body too large' });
    }
    return next(err);
  });

  const corsOrigin = process.env['PRISM_CORS_ORIGIN'];
  if (corsOrigin === '*' || corsOrigin === undefined) {
    app.enableCors({ origin: true, credentials: false });
  } else {
    const list = corsOrigin.split(',').map((s) => s.trim());
    app.enableCors({
      origin: list,
      credentials: false,
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  const port = parseInt(process.env['PRISM_PORT'] ?? '3030', 10);
  await app.listen(port);
  logger.log(`Prism ingest at http://localhost:${port}/v1/ingest/batch`);
  logger.log(`Health at http://localhost:${port}/health`);
}

bootstrap().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
