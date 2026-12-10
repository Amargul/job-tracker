# Job Tracker API

NestJS 12 (TypeScript, ES modules) REST API for the Job Tracker project. The build plan is in the root README.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and put in your MongoDB connection string. `.env` is never committed.
3. `npm run start:dev`, then open http://localhost:3000/health. It should answer `{"status":"ok","database":"up"}`.

## Scripts
- `npm run start:dev`: run with auto-reload on http://localhost:3000
- `npm run build`: compile to `dist/`
- `npm test`: unit tests (Vitest)
- `npm run test:e2e`: end-to-end tests (Vitest + Supertest)
- `npm run lint`: lint with oxlint
- `npm run format`: format with Prettier

## Structure
- `src/main.ts`: starts the server
- `src/app.module.ts`: root module that registers controllers and services
- `src/app.controller.ts` and `src/app.service.ts`: example route (`GET /`)
- `test/`: end-to-end tests
