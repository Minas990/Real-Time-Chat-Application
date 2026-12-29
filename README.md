# 💬 Real-Time Chat Application — Distributed Microservices (`distrubuted_mini`)

A **distributed real-time chat platform** built with **NestJS** (monorepo), **Socket.IO**, **PostgreSQL**, **DynamoDB**, **Redis**, and **AWS SQS** (with local **ElasticMQ** and **DynamoDB Local** support).

> **Note:** This documentation covers the **`distrubuted_mini`** branch only.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Microservices & Shared Library](#microservices--shared-library)
  - [Chat Service (`apps/chat`)](#chat-service-appschat)
  - [Users Service (`apps/users`)](#users-service-appsusers)
  - [Notifications Service (`apps/notifications`)](#notifications-service-appsnotifications)
  - [Shared Library (`libs/lib`)](#shared-library-libslib)
- [Event-Driven Workflows (SQS)](#event-driven-workflows-sqs)
- [Prerequisites](#prerequisites)
- [Environment Variables](#environment-variables)
- [Running Locally (Development)](#running-locally-development)
- [Running on Local Kubernetes (`k8s/local`)](#running-on-local-kubernetes-k8slocal)
- [Deploying with Helm (`k8s/helm/template`)](#deploying-with-helm-k8shelmtemplate)
- [Docker Builds](#docker-builds)
- [Scripts & Testing](#scripts--testing)
- [Known Branch Notes](#known-branch-notes)

---

## Architecture Overview

```mermaid
flowchart LR
    Client["Client (HTTP / WebSocket)"] --> Ingress["Ingress (nginx)"]
    Ingress -->|"users.local"| Users["Users Service (:3001)"]
    Ingress -->|"chat.local"| Chat["Chat Service (:3000, scaled)"]

    Users --> DynamoDB[("DynamoDB (Users)")]
    Users -->|"deleted_users set"| Redis[("Redis")]
    Users -->|"USER_CREATED / USER_DELETED"| SQS_Notif[("SQS: notification-queue")]
    Users -->|"USER_DELETED"| SQS_Chat[("SQS: chat-queue")]

    Chat <-->|"Socket.IO Adapter + deleted_users"| Redis
    Chat --> Postgres[("PostgreSQL (Message)")]
    SQS_Chat --> Chat

    SQS_Notif --> Notifications["Notifications Service (:3002)"]
    Notifications --> SMTP["SMTP Server (e.g. Mailtrap)"]
```

A visual architecture diagram is also available at [diagrams/architecture.svg](diagrams/architecture.svg).

---

## Project Structure

```text
.
├── apps/
│   ├── chat/                  # Real-time messaging (WebSocket + REST + PostgreSQL + SQS consumer)
│   │   ├── Dockerfile
│   │   ├── src/
│   │   │   ├── messages/      # Message entity, status enum, controller, service
│   │   │   └── websocket/     # Socket.IO gateway & service (Redis-backed)
│   │   └── test/
│   ├── users/                 # User CRUD (DynamoDB + Redis + SQS producer)
│   │   ├── Dockerfile
│   │   ├── src/
│   │   │   ├── dynamodb/      # Global DynamoDBDocumentClient module
│   │   │   └── user-table.json
│   │   └── test/
│   └── notifications/         # Email worker (SQS consumer + Nodemailer SMTP)
│       ├── Dockerfile
│       ├── src/
│       └── test/
├── libs/
│   └── lib/                   # Shared @app/lib library (Redis adapter/service, SQS producer/consumer)
├── k8s/
│   ├── local/                 # Raw Kubernetes manifests for Docker Desktop / Minikube
│   └── helm/template/         # Helm chart (chatty) for EKS / cloud deployments
├── diagrams/                  # Architecture diagrams
├── docker-compose.yml         # Local infrastructure (Postgres, Redis, DynamoDB Local, ElasticMQ)
├── nest-cli.json              # NestJS monorepo configuration
└── package.json
```

---

## Tech Stack

- **Framework:** NestJS 11 (Monorepo)
- **Real-Time:** Socket.IO 4 + `@socket.io/redis-adapter`
- **Databases:**
  - **PostgreSQL 15** (via TypeORM) — chat messages
  - **Amazon DynamoDB** (via AWS SDK v3) — user records
- **Cache / Pub-Sub:** Redis 7 (Socket.IO multi-replica scaling + `deleted_users` set)
- **Messaging:** Amazon SQS (local emulation via **ElasticMQ**)
- **Email:** Nodemailer (SMTP)
- **Container & Orchestration:** Docker, Kubernetes, Helm
- **Validation:** `class-validator`, `class-transformer`

---

## Microservices & Shared Library

### Chat Service (`apps/chat`)

Default port: `3000` (from `PORT`, fallback `3000`). Uses `RedisIoAdapter` so multiple replicas broadcast Socket.IO events across pods via Redis Pub/Sub.

- **REST Endpoints**
  | Method | Path | Description |
  | ------ | ---- | ----------- |
  | `GET` | `/` | Health / hello check |
  | `GET` | `/messages/sender/:userId1/receiver/:userId2` | Fetch message history between two users |

- **WebSocket Gateway (`Socket.IO`, CORS `*`)**
  - **Connection:** Reads user ID from handshake header `auth`. Rejects and disconnects users present in Redis `deleted_users` set. On success, joins room `user:<userId>`.
  - **Event `sendMessage` (client → server):**
    - Payload: `{ receiverId: string, content: string }`
    - Verifies `receiverId` is not in Redis `deleted_users` (emits `error` with `{ message: 'Receiver is deleted' }` otherwise).
    - Persists message in PostgreSQL and emits **`message_received`** to room `user:<receiverId>`.

- **Database Schema (`Message` entity — PostgreSQL)**
  - Indexed on `(senderId, receiverId)`
  - Fields: `id` (auto-increment PK), `content`, `senderId`, `receiverId`, `createdAt`, `status` (`sent` | `delivered` | `read` | `deleted`, default `sent`)

- **SQS Consumer**
  - Listens on `CHAT_QUEUE`. On `USER_DELETED`, updates all messages where `senderId = id` or `receiverId = id` to `status = "deleted"`.

### Users Service (`apps/users`)

Port: `PORT` env var (required via `getOrThrow`; configured as `3001` in Kubernetes/Helm). Global `ValidationPipe` enabled (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).

- **REST Endpoints**
  | Method | Path | Description |
  | ------ | ---- | ----------- |
  | `GET` | `/` | List all users (DynamoDB `Scan`) |
  | `GET` | `/:id` | Get user by ID (`404` if not found) |
  | `POST` | `/` | Create user (`email`, `name`, optional `createdAt`; `id` is generated UUID; rejects duplicate emails via `EmailIndex` GSI) |
  | `DELETE` | `/:id` | Mark user deleted in Redis (`deleted_users`), remove from DynamoDB, and publish `USER_DELETED` to both notification and chat queues |

- **DynamoDB Table Schema (`Users`)**
  - Definition: [apps/users/src/user-table.json](apps/users/src/user-table.json)
  - Primary Key: `id` (`S`, `HASH`)
  - Global Secondary Index: `EmailIndex` with partition key `email` (`S`, `HASH`), projection `ALL`
  - Billing mode: `PAY_PER_REQUEST`

### Notifications Service (`apps/notifications`)

Port: `process.env.port ?? 3000` (configured as `3002` in Kubernetes/Helm). No HTTP routes — operates as an SQS consumer worker using Nodemailer.

- **Handled Events (on `NOTIFICATION_QUEUE`)**
  - `USER_CREATED`: Sends welcome email to `data.email` with `data.welcomeMessage`.
  - `USER_DELETED`: Sends account deletion confirmation email to `data.email` with `data.farewellMessage`.

### Shared Library (`libs/lib`)

Imported as `@app/lib`:

- **`RedisModule` / `RedisService` / `RedisIoAdapter`**: Manages Redis `pubClient` and `subClient` connections (`REDIS_URL`), provides the Socket.IO Redis adapter, and exposes `markUserAsDeleted(userId)` / `isUserDeleted(userId)` backed by the `deleted_users` Redis set.
- **`SqsModule`**: Dynamic module with `SqsModule.registerProducer()` and `SqsModule.registerConsumer()`.
- **`SqsProducerService`**: Sends `{ eventType, data, timestamp }` JSON payloads to a named queue looked up in `AWS_SQS_QUEUES`.
- **`SqsConsumerService`**: Long-polls every queue in `AWS_SQS_QUEUES` (`MaxNumberOfMessages: 10`, `WaitTimeSeconds: 10`, `VisibilityTimeout: 40`), invokes the handler, and deletes processed messages on success.

---

## Event-Driven Workflows (SQS)

Standard SQS payload envelope (`SqsMessagePayload`):

```json
{
  "eventType": "USER_CREATED | USER_DELETED",
  "data": {},
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

| Event | Producer | Queue(s) | Consumer(s) | Action |
| ----- | -------- | -------- | ----------- | ------ |
| `USER_CREATED` | `users` | `NOTIFICATION_QUEUE` | `notifications` | Send welcome email |
| `USER_DELETED` | `users` | `NOTIFICATION_QUEUE`, `CHAT_QUEUE` | `notifications`, `chat` | Send farewell email; mark user's chat messages as `deleted` |

---

## Prerequisites

- **Node.js** (20+ recommended; Dockerfiles use `node:24-alpine`) & **npm**
- **Docker** & **Docker Compose** (for local infrastructure / image builds)
- **Kubernetes** (Docker Desktop or Minikube) with **NGINX Ingress Controller** (for `k8s/local`)
- **Helm 3** (for `k8s/helm/template`)

---

## Environment Variables

Each service loads `.env` from the repository root and its own `apps/<service>/.env`.

### Shared

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `AWS_REGION` | AWS region for SDK clients | `us-east-1` |
| `AWS_ACCESS_KEY_ID` | AWS credentials (use `test` locally) | `test` |
| `AWS_SECRET_ACCESS_KEY` | AWS credentials (use `test` locally) | `test` |
| `AWS_SQS_QUEUES` | JSON map of logical queue name to queue URL | `{"NOTIFICATION_QUEUE":"http://sqs:9324/000000000000/notification-queue","CHAT_QUEUE":"http://sqs:9324/000000000000/chat-queue"}` |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379` |

### `apps/chat`

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `PORT` | HTTP / WebSocket listen port | `3000` |
| `DB_HOST` | PostgreSQL host | `localhost` |
| `DB_PORT` | PostgreSQL port | `5432` |
| `DB_NAME` | PostgreSQL database name | `chat_app` |
| `DB_USERNAME` | PostgreSQL user | `chat_user` |
| `DB_PASSWORD` | PostgreSQL password | `your-password` |

### `apps/users`

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `PORT` | HTTP listen port (required) | `3001` |
| `DYNAMODB_USER_TABLE` | DynamoDB table name | `Users` |
| `AWS_SQS_NOTIFICATION_QUEUE` | Queue key for notification events | `NOTIFICATION_QUEUE` |
| `AWS_CHAT_QUEUE_NAME` | Queue key for chat events | `CHAT_QUEUE` |

### `apps/notifications`

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `port` | HTTP listen port (optional, default `3000`) | `3002` |
| `SMTP_HOST` | SMTP server host | `sandbox.smtp.mailtrap.io` |
| `SMTP_PORT` | SMTP server port | `2525` |
| `SMTP_USER` | SMTP username | `your-mailtrap-user` |
| `SMTP_PASS` | SMTP password | `your-mailtrap-password` |
| `SMTP_FROM` | Sender address | `no-reply@example.com` |

---

## Running Locally (Development)

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Start local backing services** (PostgreSQL, Redis, DynamoDB Local, ElasticMQ):

   ```bash
   docker compose up -d db redis dynamodb sqs
   ```

   - PostgreSQL: `localhost:5432`
   - Redis: `localhost:6379`
   - DynamoDB Local: `localhost:8000`
   - ElasticMQ (SQS API): `localhost:9324` (UI dashboard: `localhost:9325`)

3. **Create the `Users` DynamoDB table** (using [apps/users/src/user-table.json](apps/users/src/user-table.json)):

   ```bash
   aws dynamodb create-table \
     --cli-input-json file://apps/users/src/user-table.json \
     --endpoint-url http://localhost:8000 \
     --region us-east-1
   ```

4. **Configure `.env` files** for each service (`apps/chat/.env`, `apps/users/.env`, `apps/notifications/.env`).

5. **Run each microservice** in separate terminals:

   ```bash
   npx nest start chat --watch
   npx nest start users --watch
   npx nest start notifications --watch
   ```

---

## Running on Local Kubernetes (`k8s/local`)

All resources deploy into the `chatty` namespace.

1. **Build local Docker images** (manifests use `imagePullPolicy: Never`):

   ```bash
   docker build -f apps/chat/Dockerfile -t chat:latest .
   docker build -f apps/users/Dockerfile -t users:latest .
   docker build -f apps/notifications/Dockerfile -t notifications:latest .
   ```

   Ensure `postgres:15.1-alpine`, `redis:7.2-alpine`, `amazon/dynamodb-local:latest`, and `softwaremill/elasticmq-native:latest` are available locally as well (e.g., pulled or loaded into Minikube).

2. **Create secrets from `.env`:**

   ```bash
   cp k8s/local/.env.example k8s/local/.env
   # Edit k8s/local/.env with your POSTGRES_* and SMTP_* values
   bash k8s/local/create-secrets.sh
   ```

3. **Apply manifests:**

   ```bash
   kubectl apply -f k8s/local/namespace.yaml
   kubectl apply -f k8s/local/config.yaml
   kubectl apply -f k8s/local/db.yaml
   kubectl apply -f k8s/local/redis.yaml
   kubectl apply -f k8s/local/dynamodb.yaml
   kubectl apply -f k8s/local/sqs.yaml
   kubectl apply -f k8s/local/workload.yaml
   kubectl apply -f k8s/local/services.yaml
   kubectl apply -f k8s/local/ingress.yaml
   ```

   - `workload.yaml` runs **3 replicas** of `chat` (connected through Redis), 1 replica of `users`, and 1 replica of `notifications`.
   - `dynamodb.yaml` includes a `dynamodb-init` Job that waits for DynamoDB and creates the `Users` table with `EmailIndex`.

4. **Map local hostnames** in your hosts file:

   ```text
   127.0.0.1 chat.local
   127.0.0.1 users.local
   ```

---

## Deploying with Helm (`k8s/helm/template`)

The Helm chart `chatty` is located at [k8s/helm/template](k8s/helm/template).

1. Create a gitignored overrides file `k8s/helm/values-dev.yaml`:

   ```yaml
   aws:
     accountId: "123456789012"
     region: us-east-1
     resourcePrefix: myapp-dev
   redis:
     host: <elasticache-endpoint>
     port: 6379
   database:
     host: <rds-endpoint>
     port: 5432
     name: chat_app
   ```

2. Render manifests to verify (PowerShell example from [k8s/local/README.md](k8s/local/README.md)):

   ```powershell
   helm template chatty .\k8s\helm\template -n chatty -f .\k8s\helm\values-dev.yaml | Set-Content -Encoding utf8 generated.yaml
   ```

3. Install or upgrade on your cluster:

   ```bash
   helm upgrade --install chatty ./k8s/helm/template -n chatty --create-namespace -f ./k8s/helm/values-dev.yaml
   ```

---

## Docker Builds

Build individual service images from the repository root:

```bash
docker build -f apps/chat/Dockerfile -t chat:latest .
docker build -f apps/users/Dockerfile -t users:latest .
docker build -f apps/notifications/Dockerfile -t notifications:latest .
```

---

## Scripts & Testing

```bash
# Build default project (chat) or specific app
npm run build
npx nest build users
npx nest build notifications

# Format & lint
npm run format
npm run lint

# Unit tests
npm test
npm run test:watch
npm run test:cov

# End-to-end tests (chat)
npm run test:e2e
```

---

## Known Branch Notes

- **`docker-compose.yml`:** The `api` service still points to the legacy `./src/Dockerfile` and maps host port `8000:8000` (which collides with `dynamodb`). Use `docker compose up -d db redis dynamodb sqs` to run only the backing services.
- **Local AWS endpoints:** `apps/users/src/dynamodb/dynamodb.module.ts`, `SqsProducerService`, and `SqsConsumerService` currently pass `{ region }` to the AWS SDK v3 clients without reading `DYNAMODB_ENDPOINT` or `AWS_SQS_ENDPOINT`. When targeting DynamoDB Local or ElasticMQ instead of AWS, pass `endpoint` in those client configs.
- **PostgreSQL SSL:** `apps/chat/src/app.module.ts` enables `ssl: { rejectUnauthorized: false }` for TypeORM (suitable for RDS; disable if connecting to a local Postgres container without SSL).
- **`apps/notifications` port env var:** `apps/notifications/src/main.ts` reads lowercase `process.env.port` (not `PORT`).

