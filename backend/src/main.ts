import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { config } from './common/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ['warn', 'error'] });
  app.use(cookieParser());
  app.enableCors({ origin: true, credentials: true });
  app.enableShutdownHooks();
  // Every public route lives under /api so the same paths work locally (Next.js
  // proxy) and on Vercel (top-level "/api/(.*)" rewrite to the backend service).
  app.setGlobalPrefix('api');
  // Vercel Functions assign PORT; API_PORT remains the local dev default.
  const port = Number(process.env.PORT ?? config.apiPort);
  await app.listen(port, '0.0.0.0');
  console.log(`StockGifts API on :${port} | settlement chain ${config.settlementChainId} | catalog chain ${config.catalogChainId}`);
}
bootstrap();
