import { SqsMessagePayload } from '@app/lib';
import { SqsConsumerService } from '@app/lib/sqs/sqs.consumer.service';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class NotificationsService implements OnModuleInit
{
    private transporter: nodemailer.Transporter;
  constructor(private cs: ConfigService,private sqsService: SqsConsumerService) 
  {

  }
  async onModuleInit()
  {
    this.transporter = nodemailer.createTransport({
      host: this.cs.getOrThrow('SMTP_HOST'),
      port: this.cs.getOrThrow('SMTP_PORT'),
      auth:{
        user: this.cs.getOrThrow('SMTP_USER'),
        pass: this.cs.getOrThrow('SMTP_PASS')
      }
    });
    this.sqsService.startConsume((msg) => this.sendEmail(msg));
  }

  async sendEmail(msg:SqsMessagePayload)
  {
    if(msg.eventType === 'USER_CREATED')
    {
      const {email,welcomeMessage} = msg.data;
      
      console.log(msg.data,`Sending welcome email to ${email}`);
      await this.transporter.sendMail({
        from: this.cs.getOrThrow('SMTP_FROM'),
        to: email,
        subject: 'Welcome to our service!',
        text: welcomeMessage
      });
      console.log(`Sent welcome email to ${email}`);
    }
    else if(msg.eventType === 'USER_DELETED')
    {
      const {email,farewellMessage} = msg.data;
      console.log(msg.data,`Sending account deletion email to ${email}`);
      await this.transporter.sendMail({
        from: this.cs.getOrThrow('SMTP_FROM'),
        to: email,
        subject: 'Account Deletion Confirmation',
        text: farewellMessage
      });
      console.log(`Sent account deletion email to ${email}`);
    }
  }
}
