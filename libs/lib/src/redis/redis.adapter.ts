import { INestApplicationContext } from "@nestjs/common";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { RedisService } from "./redis.service";
import { createAdapter } from '@socket.io/redis-adapter';

export class RedisIoAdapter extends IoAdapter
{
    constructor(private readonly app: INestApplicationContext,
        private readonly redisService: RedisService) 
     {
        super(app);
    }

    createIOServer(port: number, options?: any) {
        const server = super.createIOServer(port, options);
        const pubClient = this.redisService.getPublisher();
        const subClient = this.redisService.getSubscriber();
        server.adapter(createAdapter(pubClient, subClient));
        return server;
    }
}