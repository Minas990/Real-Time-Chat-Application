import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { RedisIoAdapter, RedisService } from '@app/lib';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const redisService = app.get(RedisService);
  const redisAdapter = new RedisIoAdapter(
    app,
    redisService
  );
  app.useWebSocketAdapter(redisAdapter);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
