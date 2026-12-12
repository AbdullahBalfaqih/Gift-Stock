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
  await app.listen(config.apiPort, '0.0.0.0');
  console.log(`StockGifts API on :${config.apiPort} | settlement chain ${config.settlementChainId} | catalog chain ${config.catalogChainId}`);
}
bootstrap();
