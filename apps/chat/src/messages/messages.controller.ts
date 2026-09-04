import { Controller, Get, Param } from '@nestjs/common';
import { MessagesService } from './messages.service';

@Controller('messages')
export class MessagesController 
{
    constructor(private readonly messagesService: MessagesService) {}
    @Get('/sender/:userId1/receiver/:userId2')
    async getMessagesBetweenUsers(@Param('userId1') userId1: string, @Param('userId2') userId2: string) {
        return this.messagesService.getMessagesBetweenUsers(userId1, userId2);
    }
}
