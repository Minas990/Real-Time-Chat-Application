import { DynamicModule, Module } from '@nestjs/common';
import { SqsProducerService } from './sqs.producer.service';
import { SqsConsumerService } from './sqs.consumer.service';

@Module({})
export class SqsModule {
  static registerProducer(): DynamicModule {
    return {
      module: SqsModule,
      providers: [SqsProducerService],
      exports: [SqsProducerService],
    };
  }

  static registerConsumer(): DynamicModule {
    return {
      module: SqsModule,
      providers: [
        SqsConsumerService,
      ],
      exports: [SqsConsumerService],
    };
  }
}