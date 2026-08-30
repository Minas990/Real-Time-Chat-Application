import { Injectable, Logger } from "@nestjs/common";
import {SendMessageCommand, SQSClient} from '@aws-sdk/client-sqs'
import { ConfigService } from "@nestjs/config";
import { SqsMessagePayload } from "./sqs.types";
@Injectable()
export class SqsProducerService 
{
    private readonly logger = new Logger(SqsProducerService.name);
    private readonly client: SQSClient;
    private readonly queues: Record<string, string> ;//like { "queueName": "queueUrl" }
    constructor(
        private readonly configService:ConfigService
    )
    {
        const region = this.configService.get<string>('AWS_REGION',"us-east-1");

        this.client = new SQSClient({
            region,
        })
        const queues = this.configService.get<string>('AWS_SQS_QUEUES');
        if(queues)
            this.queues = JSON.parse(queues);
        console.log("all SQS Queues(from producer):",this.queues);
    }
    
    async sendMessage<T>(queueName:string,data:T,eventType:string)
    {
        const payload:SqsMessagePayload = {
            data: data,
            eventType: eventType,
            timestamp: new Date().toISOString()
        }
        const QueueUrl = this.queues[queueName];
        if(!QueueUrl)
            throw new Error(`Queue ${queueName} not found in the queues list`);
        const command = new SendMessageCommand({
            QueueUrl,
            MessageBody: JSON.stringify(payload)
        });
        await this.client.send(command);
        this.logger.log(`Message sent to queue ${queueName} with eventType ${eventType}`);
    }
}