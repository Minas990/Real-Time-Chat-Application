export interface SqsMessagePayload<T = any> {
  eventType: string;
  data: T;
  timestamp: string;
}
