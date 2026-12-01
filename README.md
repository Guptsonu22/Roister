# Roister — AI-Powered Lead List Qualification Platform

Roister is a full-stack B2B lead list qualification and data-hygiene SaaS built with Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Prisma ORM, and Neon PostgreSQL.

> **Current Build Status**: Phase 1 (Project Foundation, Database Schema, Environment Config, and App Shell).

## Key Capabilities (Full Roadmap)
- **Campaign Management**: Create, monitor, pause/resume, and inspect lead qualification campaigns.
- **Large CSV Streaming & ICP PDF Extraction**: Stream thousands of prospect rows in chunks without browser OOM and extract structured ICP insights from PDFs.
- **Auto-Generated Editable Prompts**: Generate and customize Company-Fit and Title-Fit AI evaluation prompts from the ICP.
- **Two-Stage AI Qualification**: Evaluate Company Fit first, then Title Fit strictly on company-fit leads using Gemini or OpenAI structured JSON outputs.
- **Deterministic Post-Fit Data Hygiene**: Personal email exclusion (with company-domain exception), email domain matching, and person/company name cleaning.
- **Scalable Batch Engine**: Configurable 100–250 lead batches with transactional progress checkpoints, pause/resume, and stalled-job recovery.
- **Analytics & CSV Export**: Database-derived processing funnel metrics and streaming CSV export of qualified leads.

## Architecture Documentation
See [docs/architecture.md](./docs/architecture.md) and the full specification set in `docs/`:
- [PRD](./docs/01-prd.md)
- [TRD](./docs/02-trd.md)
- [App Flow](./docs/03-app-flow.md)
- [UI/UX Brief](./docs/04-ui-ux-brief.md)
- [Backend Schema](./docs/05-backend-schema.md)
- [Implementation Plan](./docs/06-implementation-plan.md)

## Tech Stack
- **Frontend**: Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Lucide React, Recharts
- **Backend**: Next.js Route Handlers, Node.js, Zod
- **Database**: Neon PostgreSQL + Prisma ORM
- **AI**: Gemini API / OpenAI API (configurable via environment variables)

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in `DATABASE_URL`, `DIRECT_URL` (Neon PostgreSQL), and your `GEMINI_API_KEY` or `OPENAI_API_KEY`.

3. **Generate Prisma client & run migrations**
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Useful Commands
- `npm run dev` — Start local Next.js dev server
- `npm run build` — Production build
- `npm run lint` — Run ESLint
- `npm run typecheck` — Run TypeScript type check (`tsc --noEmit`)
- `npm run db:generate` — Generate Prisma Client
- `npm run db:migrate` — Create/apply local Prisma migrations
- `npm run db:studio` — Open Prisma Studio
