import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { RedisModule, SqsModule } from '@app/lib';
import { ConfigModule } from '@nestjs/config';
import { DynamoDBModule } from './dynamodb/dynamodb.module';

@Module({
  imports: [RedisModule,ConfigModule.forRoot({
    isGlobal: true,
    envFilePath: ['.env', './apps/users/.env'],
  }), DynamoDBModule,
  SqsModule.registerProducer()
],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
