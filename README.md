# FlowForge

> A full-stack workflow automation platform built to explore modern web application architecture and backend engineering concepts.

---

## Table of Contents

- [Overview](#overview)
- [The Problem It Solves](#the-problem-it-solves)
- [How It Works](#how-it-works)
- [Example Workflow](#example-workflow)
- [Planned Features](#planned-features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Development Setup](#development-setup)
- [Development Roadmap](#development-roadmap)
- [Current Status](#current-status)
- [Contributors](#contributors)
- [License](#license)

---

## Overview

**FlowForge** is a full-stack, event-driven workflow automation platform. Users define automated workflows using a simple model:

```
WHEN [trigger] → IF [condition] → DO [action(s)]
```

Users create, configure, activate, pause, and monitor workflows through a web dashboard. When a trigger event fires — a webhook, a form submission, or a scheduled time — the backend identifies matching active workflows, queues an execution job, and processes each step through a background worker.

This project is inspired by tools like Zapier, Make, and n8n, but is intentionally scoped smaller. The focus is on building something well-structured and learning how the moving parts of a real full-stack application fit together.

---

## The Problem It Solves

Applications often need to react to events: send a welcome email when a user signs up, create a task when a form is submitted, notify someone when something goes wrong. Hardcoding these reactions inside application logic leads to tightly coupled, difficult-to-maintain code.

FlowForge separates **event detection** from **action execution**:

- A single place to define what should happen and when.
- Actions execute asynchronously via a job queue, without blocking the main application.
- Every execution is logged so you can see what ran, when, and whether it succeeded.

---

## How It Works

1. A user registers and logs in.
2. The user creates a **workflow** consisting of:
   - A **trigger** — the event that starts execution (webhook, form submission, schedule).
   - Optional **conditions** — logical checks that determine whether to proceed.
   - One or more **actions** — operations to perform (send email, HTTP request, create record).
3. The workflow is saved to the database and set to **active**.
4. When a matching event occurs, the backend creates a **workflow execution** and enqueues it as a job.
5. A **background worker** picks up the job and processes each step in sequence, with retry logic on failure.
6. Execution results and logs are stored, and the frontend displays real-time status updates.

---

## Example Workflow

```
Trigger:   New user signs up
                │
                ▼
Condition: Is the user's plan "Pro"?
                │
         ┌──────┴──────┐
        Yes             No
         │               │
         ▼               ▼
   Send Pro          Send standard
   welcome email     welcome email
         │               │
         └──────┬─────────┘
                │
                ▼
        Create onboarding task
                │
                ▼
        Send Slack notification
```

---

## Planned Features

> **Note:** The repository contains the FlowForge frontend and a foundational Express health-check API. Product features below are still planned.

### Authentication & Authorization
- [ ] User registration and login
- [ ] JWT-based session management
- [ ] Protected routes (frontend and backend)
- [ ] Role-based authorization

### Workflow Management
- [ ] Workflow CRUD
- [ ] Visual workflow builder
- [ ] Trigger, condition, and action configuration
- [ ] Workflow activation and pausing

### Execution Engine
- [ ] Workflow execution on trigger event
- [ ] Background job processing via BullMQ and Redis
- [ ] Sequential step execution
- [ ] Retry and failure handling
- [ ] Execution status tracking

### Triggers (Initial Set)
- [ ] User signup
- [ ] Form submission
- [ ] Inbound webhook
- [ ] Scheduled / cron

### Actions (Initial Set)
- [ ] Send email
- [ ] Send in-app notification
- [ ] Create a database record
- [ ] Outbound HTTP request

### Observability
- [ ] Execution history per workflow
- [ ] Step-level execution logs
- [ ] Real-time status updates via WebSocket

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, JavaScript, React Router |
| Backend | Node.js, Express.js |
| Database | MySQL |
| Job Queue | BullMQ, Redis |
| Real-Time | Socket.IO / WebSockets |
| Auth | JWT |
| API Style | REST |

---

## System Architecture

```mermaid
graph TD
    subgraph Frontend ["Frontend (React)"]
        UI["Dashboard / Workflow Builder"]
        RTClient["Real-Time Client (Socket.IO)"]
    end

    subgraph Backend ["Backend (Node.js / Express)"]
        API["REST API"]
        Auth["Auth Middleware"]
        WE["Workflow Engine"]
        WH["Webhook Handler"]
        SCH["Scheduler"]
        SOCK["WebSocket Server"]
    end

    subgraph Queue ["Background Processing"]
        BQ["BullMQ Queue"]
        W1["Worker 1"]
        W2["Worker 2"]
    end

    subgraph Storage ["Storage"]
        DB["MySQL"]
        RD["Redis"]
    end

    UI -->|HTTP| API
    API --> Auth
    Auth --> WE
    WH --> WE
    SCH --> WE
    WE -->|Enqueue| BQ
    BQ --> RD
    BQ --> W1
    BQ --> W2
    W1 -->|Read / Write| PG
    W2 -->|Read / Write| PG
    W1 -->|Emit| SOCK
    W2 -->|Emit| SOCK
    SOCK --> RTClient
    API -->|Query| DB
```

---

## Project Structure

```
flowforge/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── common/
│   │   │   ├── layout/
│   │   │   └── workflows/
│   │   ├── pages/
│   │   ├── routes/
│   │   ├── hooks/
│   │   ├── services/
│   │   │   └── api/
│   │   ├── context/
│   │   ├── utils/
│   │   ├── constants/
│   │   ├── styles/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── repositories/
│   │   ├── middleware/
│   │   ├── validators/
│   │   ├── models/
│   │   ├── modules/
│   │   ├── utils/
│   │   └── app.js
│   ├── tests/
│   ├── package.json
│   └── .env.example
├── docs/
├── .gitignore
├── package.json
└── README.md
```

## Development Setup

Use Node.js and npm. Open separate terminals to run the two applications.

### Frontend

```sh
cd frontend
npm install
npm run dev
```

The Vite development server prints its local URL when it starts. The existing React starter screen is intentionally unchanged.

### Backend

```sh
cd backend
npm install
npm run dev
# or run it once with
npm start
```

The API listens on port `5000` by default. Its health check is available at `http://localhost:5000/api/health` and returns `success`, `applicationName`, `status`, and `timestamp` fields. Set the `PORT` environment variable to use a different port.

From the repository root, the equivalent commands are `npm run dev:frontend` and `npm run dev:backend`.

---

## Development Roadmap

### Phase 1 — Foundation
- Project scaffolding
- MySQL schema design
- User authentication (register, login, JWT)
- Basic Express API structure
- Protected routes

### Phase 2 — Workflow Engine
- Workflow CRUD API
- Workflow data model (trigger, conditions, actions stored as JSON)
- Manual workflow triggering for testing
- Basic execution processing

### Phase 3 — Background Processing
- Redis and BullMQ setup
- Background worker implementation
- Job enqueueing on trigger event
- Retry logic and failure handling
- Execution logging

### Phase 4 — Triggers
- Webhook handler
- Cron / scheduled trigger
- Form submission trigger
- User signup trigger

### Phase 5 — Actions
- Send email
- Send notification
- Create database record
- Outbound HTTP request

### Phase 6 — Frontend
- Auth UI (register / login)
- Dashboard (workflow list, execution summary)
- Workflow builder UI
- Execution history and log viewer

### Phase 7 — Real-Time
- Socket.IO integration
- Real-time execution status on the frontend
- Step-level log streaming

### Phase 8 — Finishing
- Role-based access control
- Error handling and input validation hardening
- Deployment setup
- Documentation cleanup

---

## Current Status

> **Stage: Initial Development**

The existing frontend is in place, along with a foundational Express API scaffold and a health-check endpoint. Product functionality remains on the roadmap.

| Area | Status |
|---|---|
| Architecture design | Planned |
| Database schema | Not started |
| Backend API scaffold | Health check available |
| Authentication | Not started |
| Workflow engine | Not started |
| Background workers | Not started |
| Frontend | Vite / React starter in place |
| Real-time layer | Not started |
| Deployment | Not started |

The backend reads `PORT` from the environment and defaults to `5000`; see `backend/.env.example` for the local setting.

### Credential management

Authenticated users can manage saved credentials at `/credentials`. Secrets are encrypted by the backend with AES-256-GCM and are never returned by the credential API. Configure a separate, stable 32-byte encryption key as canonical base64 in `backend/.env` or the deployment secret manager:

```sh
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64') + '\n')"
```

Copy the command's output directly into `CREDENTIAL_ENCRYPTION_KEY`; do not commit it, put it in frontend configuration, or share it in logs. The key must be available to the API and worker processes. Back it up securely: losing it makes saved credentials undecryptable. Key rotation requires a controlled re-encryption procedure and is not currently automated.

Credential API (all endpoints require the existing JWT bearer authentication):

- `GET /api/credentials/providers` — provider registry metadata.
- `POST /api/credentials` — create with `name`, `provider`, and `secret`.
- `GET /api/credentials` — list safe metadata.
- `GET /api/credentials/:id` — get safe metadata.
- `PUT /api/credentials/:id` — update metadata and optionally replace `secret`.
- `DELETE /api/credentials/:id` — delete an owned credential.

Credential responses contain only `id`, `name`, `provider`, `createdAt`, and `updatedAt`. Initially registered providers are Custom API, Bearer Token, Basic Auth, and API Key. HTTP Request nodes store only the credential ID, auth method, and (for API keys) the non-secret header or query-parameter name. The worker resolves an owner-scoped credential immediately before the HTTP request; decrypted material is not placed in BullMQ payloads and is redacted from HTTP response data and errors. Existing HTTP steps without a saved credential remain supported.

The initial integration registry does not implement OAuth. Credentials are static secrets; provider-specific OAuth consent, token refresh, and revocation need a later feature. Do not use this foundation as a substitute for provider scopes, secret rotation procedures, or an external secret-management policy.

---

## Contributors

| Name | Role |
|---|---|
| *Kenneth* | Developer |

---

## License

This project is licensed under the [MIT License](LICENSE).

---

*FlowForge — built to understand how modern full-stack applications actually work.*
