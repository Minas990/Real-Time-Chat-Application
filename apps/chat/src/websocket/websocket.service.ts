import { Injectable } from '@nestjs/common';
import { MessagesService } from '../messages/messages.service';
import { Socket } from 'socket.io';
import { RedisService } from '@app/lib';


@Injectable()
export class WebsocketService {

    constructor(
        private readonly messageService: MessagesService
    ) {}

    async handleConnection(socket: Socket) {
        const userId = socket.handshake.headers.auth
        console.log(`User connected: ${userId} on the server`);
        await socket.join(`user:${userId}`);
    }

    async sendMessage(
        senderId: string,
        receiverId: string,
        content: string
    ) {
        const message = await this.messageService.createMessage(
            senderId,
            receiverId,
            content
        );

        return message;
    }
}