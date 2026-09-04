import { Injectable, OnModuleInit } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Message } from './message.model';
import { InjectRepository } from '@nestjs/typeorm';
import { SqsConsumerService } from '@app/lib/sqs/sqs.consumer.service';
import { SqsMessagePayload } from '@app/lib';
import { MessageStatus } from './message.status';

@Injectable()
export class MessagesService implements OnModuleInit
{
    constructor(
        @InjectRepository(Message)  private readonly messageRepository: Repository<Message>,
        private readonly sqsConsumerService: SqsConsumerService
    ) {}

    onModuleInit() 
    {    
        this.sqsConsumerService.startConsume((msg) => this.processSqsMessage(msg));
    }

    private async  processSqsMessage(message: SqsMessagePayload) 
    {
        if(message.eventType == 'USER_DELETED')
        {
            const userId = message.data.id;
            if(!userId) {
                console.error('Invalid user ID');
                return;
            }

            const result = await this.messageRepository.update(
                [
                { senderId: userId },
                { receiverId: userId }
                ],
                { status: MessageStatus.DELETED }
            );
            
            console.log(`Updated ${result.affected} messages to DELETED status for user with ID: ${userId}`);
            console.log(`Deleted messages for user with ID: ${userId}`);
        }
        else 
        {
            console.log(`Unhandled event type: ${message.eventType}`);
        }
    }
    async createMessage( senderId: string, receiverId: string,content: string): Promise<Message>
    {
        const message = this.messageRepository.create({ content, senderId, receiverId });
        return this.messageRepository.save(message);
    }

    async getMessagesBetweenUsers(userId1: string, userId2: string): Promise<Message[]> 
    {
        return this.messageRepository.find({
            where: [
                { senderId: userId1, receiverId: userId2 },
                { senderId: userId2, receiverId: userId1 }
            ],
        });
    }

}
