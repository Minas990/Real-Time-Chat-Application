import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MessagesModule } from './messages/messages.module';
import { WebsocketModule } from './websocket/websocket.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal:true,
      envFilePath:['.env','./apps/chat/.env'],
    })
    ,
    TypeOrmModule.forRootAsync({
      useFactory:(cs:ConfigService) => {
        return {
          type:'postgres',
          host:cs.get('DB_HOST'),
          username:cs.get('DB_USERNAME'),
          password:cs.get('DB_PASSWORD'),
          database:cs.get('DB_NAME'),
          port:cs.get('DB_PORT') || 5432,
          synchronize:true,
          autoLoadEntities:true,
          ssl:{
            rejectUnauthorized:false
          }
        }
      },
      inject: [ConfigService]
    }),
    MessagesModule,
    WebsocketModule
    ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
