import 'reflect-metadata';
import { BeforeApplicationShutdown, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ApiController } from './controller.js';
import { attachRealtime } from './realtime.js';
import { Store } from './store.js';

@Module({ controllers: [ApiController], providers: [Store] })
class ServerModule implements BeforeApplicationShutdown {
  closeRealtime?: () => void;

  beforeApplicationShutdown() {
    this.closeRealtime?.();
  }
}

async function start() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est requis');
  const app = await NestFactory.create(ServerModule);
  app.enableShutdownHooks();
  const options = new DocumentBuilder()
    .setTitle('TiceConnect Radio Suite')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, options));
  app.get(ServerModule).closeRealtime = attachRealtime(app.getHttpServer(), app.get(Store));
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}

start().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
