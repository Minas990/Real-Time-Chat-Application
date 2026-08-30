import { DeleteMessageCommand, Message, ReceiveMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import {  Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SqsMessagePayload } from "./sqs.types";

@Injectable()
export class SqsConsumerService implements OnModuleDestroy
{
    private readonly logger = new Logger(SqsConsumerService.name);
    private readonly client: SQSClient;
    private isPolling: boolean = false;
    private readonly queues: Record<string, string> ;//like { "queueName": "queueUrl" }

    constructor(
        private configService: ConfigService,
    )
    {
        const region = this.configService.get<string>('AWS_REGION',"us-east-1");
        this.client = new SQSClient({
            region,
        });
        const queues = this.configService.get<string>('AWS_SQS_QUEUES');
        if(queues)
            this.queues = JSON.parse(queues);
        console.log("all SQS Queues(from consumer):",this.queues);
    }

    onModuleDestroy() {
        this.stopPolling();
    }


    public stopPolling() {
        this.isPolling = false;
    }

    public startConsume(
        handler: (message: SqsMessagePayload) => Promise<void>
    )
    {
        if(this.isPolling) return ;
        this.isPolling = true;
        this.logger.log(`Starting SQS Consumer for: ${Object.keys(this.queues).join(', ')}`);
        Promise.all(
            Object.entries(this.queues).map(([queueName, queueUrl]) => {
                this.logger.log(`Polling queue: ${queueName} at URL: ${queueUrl}`);
                return this.pollLoop(handler, queueUrl);
            })
        ).catch(err => this.logger.error(`Error in poll loop: ${err.message}`, err.stack));
    }

    private async pollLoop(handler: (message: SqsMessagePayload) => Promise<void>, queueUrl: string) 
    {
        while(this.isPolling)
        {
            try 
            {
                const command = new ReceiveMessageCommand({
                    QueueUrl: queueUrl,
                    MaxNumberOfMessages: 10,
                    WaitTimeSeconds: 10,
                    VisibilityTimeout:40
                });
                const response = await this.client.send(command);
                if(!response.Messages || response.Messages.length === 0)
                    continue;
                
                console.log(`Received ${response.Messages.length} messages from queue ${queueUrl}`);
                await Promise.all(
                response.Messages.map((msg) => this.processAndAck(msg, handler, queueUrl)),
                ); 
            }
            catch(err)
            {
                this.logger.error('Error receiving messages from SQS', err);
                await new Promise((res) => setTimeout(res, 3000)); 
            }
        }
    }

    private async processAndAck(msg: Message, handler: (message: SqsMessagePayload) => Promise<void>, queueUrl: string)
    {
        try 
        {
            console.log(`Processing message ID: ${msg.MessageId} from queue ${queueUrl}`);
            if (!msg.Body) return;
            const payload: SqsMessagePayload = JSON.parse(msg.Body);
            await handler(payload);
            await this.client.send(new DeleteMessageCommand({
                QueueUrl: queueUrl, 
                ReceiptHandle: msg.ReceiptHandle
            }));
        }
        catch (error) {
            this.logger.error(`Failed processing message ID: ${msg.MessageId}`, error);
            }
    }
}