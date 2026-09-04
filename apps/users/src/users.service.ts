import { RedisService } from '@app/lib/redis/redis.service';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DYNAMODB_DOC_CLIENT } from './dynamodb/dynamodb.module';
import { ConfigService } from '@nestjs/config';
import { UserEntity } from './user.entity';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  ScanCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'crypto';
import { QueryCommand } from '@aws-sdk/client-dynamodb';
import { SqsProducerService } from '@app/lib/sqs/sqs.producer.service';
import { UserCreatedMessage, UserDeletedMessage } from '@app/lib';

@Injectable()
export class UsersService {
  private readonly tableName: string;

  constructor(
    private readonly redisService: RedisService,
    @Inject(DYNAMODB_DOC_CLIENT)
    private readonly dynamoDBClient: DynamoDBDocumentClient,
    private readonly configService: ConfigService,
    protected readonly sqsProducerService: SqsProducerService
  ) {
    this.tableName = this.configService.getOrThrow<string>('DYNAMODB_USER_TABLE');
  }

  async create(user: UserEntity)
  {
    user.id = user.id || randomUUID();
    user.createdAt = user.createdAt || new Date().toISOString();


    if (await this.isTheEmailExists(user.email)) {
      throw new BadRequestException(`User with email ${user.email} already exists`);
    }

    await this.dynamoDBClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: user,
      }),
    );

    console.log(`User created with ID: ${user.id}`);

    const eventType = 'USER_CREATED';
    const queueName = this.configService.getOrThrow<string>('AWS_SQS_NOTIFICATION_QUEUE');
    const message: UserCreatedMessage = {
      ...user,
      welcomeMessage: `Welcome ${user.name}! Your account has been created successfully.`,
    }
    await this.sqsProducerService.sendMessage(queueName, message, eventType);
    return user;
  }

  async isTheEmailExists(email: string): Promise<boolean> 
  {
    const res = await this.dynamoDBClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'EmailIndex',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: {
          ':email': {S: email},
        },
      }),
    );

    if (!res.Items || res.Items.length === 0) return false;
    return true;
  }

  async getUserById(id: string): Promise<UserEntity | null> {
    console.log(`Retrieving user with ID: ${id}`);
    const res = await this.dynamoDBClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { id },
      }),
    );

    if (!res.Item) throw new NotFoundException(`User with ID ${id} not found`);
    console.log(`User retrieved with ID: ${id}`);
    return res.Item as UserEntity;
  }

  async getAllUsers(): Promise<UserEntity[]> {
    const res = await this.dynamoDBClient.send(
      new ScanCommand({
        TableName: this.tableName,
      }),
    );

    if (!res.Items) return [];
    console.log(`Users retrieved`);
    return res.Items as UserEntity[];
  }

  async deleteUserById(id: string): Promise<boolean> 
  {
    const user = await this.getUserById(id);
    if (!user) throw new NotFoundException(`User with ID ${id} not found`);

    await this.redisService.markUserAsDeleted(id);

    await this.dynamoDBClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: { id },
      }),
    );

    console.log(`User deleted with ID: ${id}`);
    
    const eventType = 'USER_DELETED';

    const queueName1 = this.configService.getOrThrow<string>('AWS_SQS_NOTIFICATION_QUEUE');
    const queueName2 = this.configService.getOrThrow<string>('AWS_CHAT_QUEUE_NAME');

    const message:UserDeletedMessage = {
      ...user,
      farewellMessage: `User with ID ${id} has been deleted.`
    }
    await Promise.all(
      [
        this.sqsProducerService.sendMessage(queueName1, message, eventType),
        this.sqsProducerService.sendMessage(queueName2, message, eventType)
      ]
    );
    return true;
  }
}