# Job Tracker API

NestJS 12 (TypeScript, ES modules) REST API for the Job Tracker project. The build plan is in the root README.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and put in your MongoDB connection string. `.env` is never committed.
3. `npm run start:dev`, then open http://localhost:3000/health. It should answer `{"status":"ok","database":"up"}`.

## Endpoints
| Method and path | What it does |
|---|---|
| `GET /health` | `{"status":"ok","database":"up"}`, or 503 when the database is down |
| `POST /applications` | Add an application. Required: `company`, `role`. Optional: `status` (`saved`, `applied`, `interviewing`, `offer`, `rejected`, `withdrawn`; default `applied`), `jobUrl`, `location`, `appliedAt`, `followUpAt`, `notes`. Answers 201 |
| `GET /applications?status=&limit=&cursor=` | Newest first, 20 per page by default (max 100). Answers `{ items, nextCursor }`; pass `nextCursor` as `cursor` for the next page |
| `GET /applications/:id` | One application, or 404 |
| `PATCH /applications/:id` | Change any of the fields above; at least one is required. Send an optional field as `null` to clear it |
| `DELETE /applications/:id` | Remove it. Answers 204, or 404 |

Bad input answers 400 with one message per field. Unknown fields are rejected, so a typo is never silently ignored. Dates are text: `2026-12-11` or a full ISO date-time such as `2026-12-11T09:30:00+05:00`.

The API has no login yet, so it listens on this computer only (`HOST=127.0.0.1`). Docker will set `HOST=0.0.0.0`.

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
- `src/config/env.ts`: the environment variables, checked at startup
- `src/health/`: the `/health` endpoint
- `src/applications/`: job applications (database schema, request rules, service, routes)
- `test/`: end-to-end tests. The applications tests use a throwaway database that is dropped afterwards.
