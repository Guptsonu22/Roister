# Roister — AI-Powered Lead List Qualification Platform

Roister is a full-stack B2B lead list qualification and data-hygiene SaaS built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **shadcn/ui**, **Recharts**, **Prisma ORM**, and **Neon PostgreSQL**. Users upload prospect CSVs and Ideal Customer Profile (ICP) PDFs, generate and customize AI scoring prompts, execute resilient background qualification pipelines, inspect funnel metrics, and export cleaned, verified leads as CSV.

---

## Tech Stack

- **Frontend**: Next.js 16 (App Router, Turbopack, Cache Components), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (`radix-nova`), Lucide React, Recharts
- **Backend**: Node.js 24, Next.js Route Handlers, Zod, `csv-parse`, `pdf-parse`
- **Database**: Neon PostgreSQL (serverless + PgBouncer pooled) via Prisma ORM 6
- **AI**: Google Gemini API (`v1beta`) & OpenAI Chat Completions API (configurable via env)
- **Testing & Tooling**: Vitest, ESLint 9, TypeScript `tsc --noEmit`

---

## Architecture Overview

```text
src/
├── app/                         # Next.js App Router UI pages & HTTP API routes
│   ├── api/
│   │   ├── dashboard/           # Global KPIs, active jobs & 12-metric funnel
│   │   ├── health/              # DB readiness & sanitized runtime diagnostics
│   │   └── campaigns/[id]/
│   │       ├── upload-csv/      # Streaming/chunked CSV ingestion & preprocessing
│   │       ├── upload-icp/      # PDF extraction & scanned/corrupt fallback
│   │       ├── prompts/         # Auto-generate, edit/version & reset prompts
│   │       ├── qualify/         # Batched Company-Fit & Title-Fit execution
│   │       ├── post-fit/        # Personal email, domain match & name/company cleaning
│   │       ├── jobs/[jobId]/    # Persistent background job start/pause/resume/cancel/recover/tick
│   │       ├── leads/           # Indexed filter, sort & server-side pagination
│   │       ├── errors/          # Paginated CSV & AI failure diagnostics
│   │       └── export/          # Cursor-streamed UTF-8 RFC-4180 CSV export
│   └── campaigns/               # Dashboard, Campaigns list, New Campaign, Detail & /qualified views
├── components/                  # App shell, Processing Dashboard, Prompt Editor, Leads table & modals
├── lib/
│   ├── ai/                      # StructuredAiClient, Zod schemas, rate limiter & semaphore
│   ├── csv/                     # Browser chunker, streaming parser, column mapper & CSV exporter
│   ├── pdf/                     # Standalone Uint8Array PDF text extractor
│   ├── pipeline/                # Preprocessing, post-fit validation/cleaning, bulk SQL updates, job progress
│   ├── validators/              # Zod schemas for campaigns, imports, prompts & job controls
│   ├── api-response.ts          # Standard API envelopes & HTTP error mapper (400/404/409/429/502/503)
│   └── db.ts / env.ts           # Prisma singleton & server-only Zod env loader
├── services/                    # Business orchestration (campaign, import, qualification, post-fit, job)
└── types/                       # Shared frontend/backend DTOs
```

### Pipeline Stages

1. **Create Campaign** — Define campaign name, target segment description, and configurable batch size (`100`–`250`).
2. **CSV & ICP PDF Ingestion** — Stream CSV rows in chunks (`~300` rows / `~380 KB`) and extract ICP PDF text cleanly (`SCANNED_OR_EMPTY` fallback if image-only).
3. **Preprocessing** — Drop blank emails, malformed addresses, and case-insensitive duplicate emails; record malformed CSV rows without halting remaining leads.
4. **Prompt Generation & Editing** — Synthesize editable **Company-Fit** and **Title-Fit** prompts saved with version history (`v1..vn`) in PostgreSQL.
5. **Two-Stage AI Scoring** — Evaluate Company Fit on valid leads first, then evaluate Title Fit **only** on leads belonging to `fit` companies.
6. **Post-Fit Validation & Cleaning** — Enforce personal email exclusion (with company-domain exception), domain/TLD matching, person prefix/symbol stripping, and company legal-suffix/DBA/headline cleaning.
7. **Results & Export** — Inspect all 12 funnel metrics, browse filtered/sorted qualified leads alongside prompts used, and stream final CSV exports.

---

## Database Design (Neon PostgreSQL + Prisma)

Defined in [`prisma/schema.prisma`](./prisma/schema.prisma) with five versioned migrations in [`prisma/migrations/`](./prisma/migrations/):

- **`campaigns`** — Metadata, ICP raw text/summary JSON, CSV headers, import/extraction status, configured `batchSize`, campaign status (`DRAFT`, `READY`, `PROCESSING`, `PAUSED`, `COMPLETED`, `FAILED`).
- **`campaign_prompts`** — Editable `COMPANY_FIT` and `TITLE_FIT` prompt text, original generated prompt, `isCustom` flag, and incrementing `version`.
- **`leads`** — Raw JSON payload + normalized/cleaned fields (`cleanedFirstName`, `cleanedLastName`, `cleanedCompanyName`, `emailNormalized`, `preprocessingStatus`, `finalStatus`, `dropReason`).
- **`qualification_results`** — Per-lead `companyKey`, Company Fit & Title Fit verdicts/reasons/models/prompt versions, Post-Fit domain diagnostics (`emailDomain`, `normalizedCompanyDomain`, `postFitStatus`), and `qualified` flag.
- **`processing_jobs`** — Persistent job state (`status`, `currentStage`, `batchSize`, `totalLeads`, `processedLeads`, `failedLeads`, `completedBatches`, per-stage telemetry `stageStartedAt` / `stageCompletedBatches` / `stageProcessedLeads`, cursor `lastLeadRow`, control flags `pauseRequested` / `cancelRequested` / `retryErrors`, and atomic lock fields `activeBatchLock` / `lockedAt` / `heartbeatAt`).
- **`processing_errors`** — Row-level CSV parsing and AI error audit logs linked to `campaignId`, `jobId`, and `leadId`.

Key composite indexes keep 10,000+ row queries fast (`< 3 ms`):
- `leads(campaignId, rowNumber)`, `leads(campaignId, preprocessingStatus, rowNumber)`, `leads(campaignId, emailNormalized)`, `leads(campaignId, finalStatus)`, `leads(campaignId, employeeCount)`, `leads(campaignId, industry)`
- `qualification_results(campaignId, companyFit, titleFit, postFitStatus)`, `qualification_results(campaignId, companyKey)`, `qualification_results(campaignId, qualified)`
- `processing_jobs(campaignId, status)`, `processing_jobs(status, heartbeatAt)`

---

## AI Integration & Reliability

- **Provider Abstraction** (`src/lib/ai/client.ts`): Supports Google Gemini (`GEMINI_API_KEY`) and OpenAI (`OPENAI_API_KEY`) JSON modes via `StructuredAiClient`, keeping all keys strictly server-side.
- **Structured Validation**: All model responses are stripped of accidental markdown fences, parsed, and validated against Zod schemas (`generatedPromptsResponseSchema`, `batchFitResponseSchema`).
- **Concurrency & Rate Limits**: Outbound LLM requests run through `AsyncSemaphore(AI_CONCURRENCY)` and `RateLimitCoordinator`, with exponential backoff + jitter on HTTP `429` (`Retry-After` aware), `5xx`, empty responses, and malformed JSON.
- **Deduplication Caches**: Company Fit hashes normalized company signatures (`companyKey`) and reuses cached verdicts within the same campaign + prompt version; Title Fit uses `distinct` normalized title lookup (`jobTitle`) so repeated companies/titles avoid redundant LLM calls.
- **Explicit Failure Isolation**: Failed AI evaluations or omitted batch items are stored as `ERROR` with `ProcessingError` logs tied to `jobId`—never silently downgraded to `no_fit`—and can be retried via `retryErrors`.

---

## CSV Processing & Large Dataset Scalability

- **Memory-Flat Browser Chunking (`src/lib/csv/browser-stream-chunker.ts`)**: Streams large files via `file.stream().getReader()`, preserving multi-line RFC-4180 quoted cells and sending self-contained chunks (~300 rows / ~380 KB) so browser RAM stays flat and every upload stays safely under Vercel's 4.5 MB request body limit.
- **Set-Based Bulk SQL Persistence (`src/lib/pipeline/bulk-updates.ts`)**: Instead of `N * 2` individual ORM updates per batch, Company Fit, Title Fit, and Post-Fit commit via parameterized `UPDATE ... FROM (VALUES ...)` SQL statements inside non-interactive batch/extended-timeout transactions (`2` SQL round trips per 250-lead batch).
- **Cursor-Streamed CSV Export (`src/lib/csv/export.ts`, `src/services/post-fit.service.ts`)**: Streams qualified leads in 500-row `rowNumber` cursor batches with UTF-8 BOM, RFC-4180 quoting, and spreadsheet formula-injection sanitization (`=`, `+`, `-`, `@`, `\t`, `\r`).

### Background Batch Engine & Controls

- **Dual Execution Mode (`src/services/job.service.ts`)**:
  - **Node.js / Persistent Hosts**: `kickBackgroundRunner` executes batches autonomously in the background while extending `heartbeatAt` every 10 seconds.
  - **Vercel Serverless**: Uses checkpointed atomic `PATCH /api/campaigns/[id]/jobs/[jobId]` (`action: "tick"`, `maxDuration = 60`) guarded by PostgreSQL compare-and-set locking (`activeBatchLock`, `lockedAt`) so concurrent tabs/workers cannot double-process a batch.
- **Lifecycle Controls**: **Start**, **Pause** (stops dispatching remaining LLM sub-chunks while saving finished chunks cleanly), **Resume**, **Cancel**, **Retry Failed**, and **Recover Interrupted Job** (reclaims stale locks after `STALE_JOB_TIMEOUT_SECONDS`).
- **Empirical ETA**: Calculated strictly once at least 2 batches (`>= 10` leads and `>= 2s` elapsed) have completed in the active stage.

### Verified Scale Benchmarks (Local PostgreSQL + Production HTTP Server)

| Dataset Size | CSV Ingest + Preprocess | End-to-End Job Pipeline | Paginated Query (`page=10`) | Streamed CSV Export | Process Memory (Heap / RSS) |
| --- | --- | --- | --- | --- | --- |
| **100 leads** | `96 ms` | `674 ms` | `17 ms` | `27 ms` (`11.0 KB`) | `29 MB` / `112 MB` |
| **1,000 leads** | `380 ms` | `1,911 ms` | `20 ms` | `64 ms` (`110.7 KB`) | `35 MB` / `128 MB` |
| **5,000 leads** | `1,958 ms` | `8,988 ms` | `34 ms` | `563 ms` (`563.5 KB`) | `57 MB` / `182 MB` |
| **10,000 leads** | `5,190 ms` | `17,405 ms` | `30 ms` | `779 ms` (`1.13 MB`) | `98 MB` / `253 MB` |

*(Pipeline timings above measured using a mocked instant `StructuredAiClient` endpoint over HTTP against PostgreSQL; `EXPLAIN ANALYZE` on 10,000 leads confirmed `Index Scan using "leads_campaignId_finalStatus_idx"` in `3.74 ms`.)*

---

## Local Installation

### Prerequisites

- Node.js `20+` (verified on `v24.21.0`)
- PostgreSQL database (Neon PostgreSQL or local PostgreSQL/Docker)
- Gemini API key or OpenAI API key

### Setup Steps

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Update `.env` with your PostgreSQL URLs and AI API key.

3. **Generate Prisma client & apply migrations**
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```

4. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

### Verification Scripts

- `npm run test` — Run all Vitest unit tests (37 tests across 7 suites)
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run lint` — Run ESLint
- `npm run build` — Build production Next.js bundle

---

## Environment Variables

See [`.env.example`](./.env.example):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | Pooled PostgreSQL connection string (`?sslmode=require&pgbouncer=true` on Neon) |
| `DIRECT_URL` | Yes | — | Direct unpooled PostgreSQL connection string for `prisma migrate deploy` |
| `AI_PROVIDER` | Yes | `gemini` | Active AI provider: `"gemini"` or `"openai"` |
| `AI_MODEL` | Yes | `gemini-3-flash-preview` | Model ID (e.g., `gemini-2.5-flash`, `gpt-4o-mini`) |
| `GEMINI_API_KEY` | Conditional | `""` | Google Gemini API key (required when `AI_PROVIDER=gemini`) |
| `OPENAI_API_KEY` | Conditional | `""` | OpenAI API key (required when `AI_PROVIDER=openai`) |
| `PROCESSING_BATCH_SIZE` | No | `150` | Default batch size (`10`–`500`; UI configurable `100`–`250`) |
| `AI_CONCURRENCY` | No | `3` | Max concurrent outbound LLM requests per batch |
| `STALE_JOB_TIMEOUT_SECONDS` | No | `60` | Heartbeat expiry before an interrupted job is eligible for recovery |
| `NEXT_PUBLIC_APP_NAME` | No | `Roister` | Public UI application title |

---

## Deployment (Neon PostgreSQL + Vercel)

1. **Provision Neon PostgreSQL**
   - Create a Neon project and copy both the **pooled** connection string (`DATABASE_URL`) and **direct** connection string (`DIRECT_URL`).
   - Run migrations against Neon before or during release:
     ```bash
     npx prisma migrate deploy
     ```

2. **Deploy to Vercel**
   - Connect the public GitHub repository in Vercel (or deploy via `vercel --prod`).
   - [`vercel.json`](./vercel.json) configures `"buildCommand": "npm run build:ci"` (`prisma generate && next build`), and heavy API routes set `export const maxDuration = 60`.
   - Set all required environment variables (`DATABASE_URL`, `DIRECT_URL`, `AI_PROVIDER`, `AI_MODEL`, and `GEMINI_API_KEY` or `OPENAI_API_KEY`) in **Vercel Project Settings -> Environment Variables**.
   - Verify `/api/health` returns HTTP `200` with `databaseConfigured: true` and `aiKeyConfigured: true`.
