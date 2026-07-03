import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  app.enableCors({ origin: true });
  app.useWebSocketAdapter(new WsAdapter(app));

  const requested = Number(process.env.LFVE_PORT ?? 0);
  await app.listen(requested, '127.0.0.1');
  const url = new URL(await app.getUrl());
  // The desktop shell parses this exact line to learn the bound port.
  console.log(`LFVE_SERVER_PORT=${url.port}`);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
