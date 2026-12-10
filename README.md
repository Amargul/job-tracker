# Job Tracker

A personal project to track job applications (company, role, status, follow-up dates), built step by step in December 2026.

**Stack:** NestJS 12 (TypeScript) REST API with MongoDB Atlas. Docker, one AI feature and a small Next.js page come later.

## Plan
1. API skeleton (NestJS) - done 10 Dec 2026
2. Connect MongoDB Atlas (free tier) with Mongoose - done 11 Dec 2026 (`GET /health` checks the database)
3. Endpoints to add, list, update and delete applications, with input validation - done 11 Dec 2026
4. Tests for the endpoints - done 11 Dec 2026 (an e2e test for every route and its main errors)
5. Docker: Dockerfile and docker-compose
6. AI feature: paste a job description and get the required skills and a match score
7. Next.js page to view and manage applications

## Run the API locally
```bash
cd api
npm install
npm run start:dev   # http://localhost:3000
npm test            # unit tests
npm run test:e2e    # end-to-end tests
```

## Secrets
Database and API keys go in `api/.env`, which is never committed. Copy `api/.env.example` to start.
