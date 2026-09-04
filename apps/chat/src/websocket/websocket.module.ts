import { Module } from '@nestjs/common';
import { WebsocketGateway } from './websocket.gateway';
import { MessagesModule } from '../messages/messages.module';
import { WebsocketService } from './websocket.service';
import { RedisModule } from '@app/lib';

@Module({
  imports: [MessagesModule, RedisModule],
  providers: [WebsocketGateway, WebsocketService]
})
export class WebsocketModule {}
