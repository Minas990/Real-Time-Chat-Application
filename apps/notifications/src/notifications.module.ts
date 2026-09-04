import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { ConfigModule } from '@nestjs/config';
import { SqsModule } from '@app/lib';

@Module({
  imports: [ConfigModule.forRoot({
    isGlobal:true,
    envFilePath:['.env','./apps/notifications/.env'],
  }),
  SqsModule.registerConsumer()
],
  controllers: [],
  providers: [NotificationsService],
})
export class NotificationsModule {}
