import { Module } from '@nestjs/common';
import { MessagesService } from './messages.service';
import { Message } from './message.model';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MessagesController } from './messages.controller';
import { SqsModule } from '@app/lib/sqs/sqs.module';

@Module({
  imports:[
    TypeOrmModule.forFeature([Message]),
    SqsModule.registerConsumer()
  ],
  providers: [MessagesService],
  controllers: [MessagesController],
  exports: [MessagesService]
})
export class MessagesModule {}
