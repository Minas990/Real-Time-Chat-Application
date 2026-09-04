// dynamodb.module.ts
import { Module, Global } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DynamoDBClient, DynamoDBClientConfig } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export const DYNAMODB_DOC_CLIENT = 'DYNAMODB_DOC_CLIENT';

@Global()
@Module({
  providers: [
    {
      provide: DYNAMODB_DOC_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const region = configService.get<string>('AWS_REGION', 'us-east-1');

        const clientConfig: DynamoDBClientConfig = { region, };

        const client = new DynamoDBClient(clientConfig);
        return DynamoDBDocumentClient.from(client, {
          marshallOptions: {
            removeUndefinedValues: true,
          },
        });
      },
    },
  ],
  exports: [DYNAMODB_DOC_CLIENT],
})
export class DynamoDBModule {}