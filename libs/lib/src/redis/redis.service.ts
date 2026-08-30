import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, RedisClientType } from 'redis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy 
{
    private readonly pubClient: RedisClientType;
    private readonly subClient: RedisClientType;

    constructor(
        private readonly cs:ConfigService,
    ) {
        this.pubClient = createClient({
            url: this.cs.get<string>('REDIS_URL'),
        });
        this.subClient = createClient({
            url: this.cs.get<string>('REDIS_URL'),
        });
        this.pubClient.on('error', (err) => console.error('Redis Pub Client Error', err));
        this.subClient.on('error', (err) => console.error('Redis Sub Client Error', err));
    }

    async onModuleInit() {
        await this.pubClient.connect();
        await this.subClient.connect();
    }

    async onModuleDestroy() {
        await this.pubClient.quit();
        await this.subClient.quit();
    }

    getPublisher() {
        return this.pubClient;
    }

    getSubscriber() {
        return this.subClient;
    }

    async markUserAsDeleted(userId: string): Promise<void> {
        await this.pubClient.sAdd('deleted_users', userId);
    }

    async isUserDeleted(userId: string): Promise<boolean> {
        const isMember = await this.pubClient.sIsMember('deleted_users', userId);
        ///@ts-ignore
        return isMember === 1 || isMember === true;
    }
    
}
