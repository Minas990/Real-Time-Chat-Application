import { ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { WebsocketService } from './websocket.service';
import { RedisService } from '@app/lib';

@WebSocketGateway({
  cors:{
    origin: '*',
  },
})

export class WebsocketGateway implements OnGatewayConnection
{
  @WebSocketServer()
  server:Server

  constructor(
    private readonly websocketService: WebsocketService,
    private readonly redisService: RedisService
  ) {}

  async handleConnection(socket:Socket) {
    const userId = socket.handshake.headers.auth;
    if(!userId) 
      return ;
    
    if(typeof userId != 'string' || await this.redisService.isUserDeleted(userId))
    {
      console.log(`User ${userId} is deleted. Disconnecting socket.`);
      socket.disconnect();
      return;
    }
    this.websocketService.handleConnection(socket);
  }
  
  @SubscribeMessage('sendMessage')
  async handleMessage(@ConnectedSocket() socket:Socket , 
  @MessageBody() msg:any
  ) {
    const senderId = socket.handshake.headers.auth;
    if(!senderId) 
      return ;

    const isDeleted = await this.redisService.isUserDeleted(msg.receiverId);
    if(isDeleted) 
    {
      console.log(`User ${msg.receiverId} is deleted. Cannot send message.`);
      socket.emit('error', { message: 'Receiver is deleted' });
      return;
    }

    const message = await this.websocketService.sendMessage(senderId.toString(), msg.receiverId, msg.content);

        const receiverRoom = `user:${msg.receiverId}`;
        this.server
            .to(receiverRoom)
            .emit('message_received', message);
  }
}
