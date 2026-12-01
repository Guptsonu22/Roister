# 02 — Technical Requirements Document (TRD): Roister

## 1. Technology Stack & Rationale

| Layer | Choice | Rationale |
|-------|--------|-----------|
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Lucide React, Recharts | App Router enables co-located Route Handlers, clean SSR/client separation, and zero-config Vercel deployment. Tailwind + shadcn/ui deliver a Linear/Attio-grade UI cleanly. |
| **Backend** | Node.js + Next.js Route Handlers + Optional Standalone Worker (`src/worker/runner.ts`) | Route Handlers power CRUD, chunked uploads, and step-based batch execution on Vercel. The optional worker process allows continuous background execution on Render. |
| **Validation** | Zod | Strict runtime schema validation for env vars, API payloads, CSV row normalization, and LLM structured JSON outputs. |
| **Database** | PostgreSQL on **Neon** + **Prisma ORM** | Serverless-friendly PostgreSQL with connection pooling (`DATABASE_URL`) and direct migration URL (`DIRECT_URL`). Prisma provides type-safe queries, bulk inserts (`createMany`), and atomic transactions. |
| **CSV Processing** | `csv-parse` (server streaming) + `papaparse` (client preview/header validation) | `csv-parse` streams arbitrarily large CSVs in constant memory on the server; client slices large files into binary chunks so browser memory stays flat. |
| **PDF Processing** | `pdf-parse` | Reliable pure-Node PDF text extraction for ICP documents without native OS dependencies. |
| **AI Providers** | Google Gemini API & OpenAI API (configurable via env) | Provider-agnostic interface supporting structured JSON output, configurable model (`AI_MODEL`), bounded concurrency, rate-limit backoff, and retries. |

## 2. System Architecture

```text
Browser (Next.js Client)
  ├── 1MB Binary Slice Upload ──▶ POST /api/campaigns/[id]/upload-csv (streaming csv-parse -> 250-row bulk insert)
  ├── Multipart PDF Upload    ──▶ POST /api/campaigns/[id]/upload-icp (pdf-parse -> LLM ICP extraction -> Prompts)
  ├── Prompt Edits            ──▶ PATCH /api/campaigns/[id]/prompts
  └── Job Control & Polling   ──▶ POST /api/jobs/[id]/start | pause | resume | step
                                        │
                                        ▼
                        Batch Orchestrator (Idempotent)
                          ├── Stage 1: Preprocessing (bulk SQL/TS email checks)
                          ├── Stage 2: Company Fit (AI batch + campaign company cache)
                          ├── Stage 3: Title Fit (AI batch on company-fit leads only)
                          ├── Stage 4: Post-Fit Validation & Cleaning
                          └── Stage 5: Finalize & Compute Stats
                                        │
                                        ▼
                               Neon PostgreSQL (Prisma)
                                        ▲
                                        │ (Optional Render Background Worker)
                                 src/worker/runner.ts
```

## 3. Scalability & Large-Dataset Strategy (Thousands of Leads)

1. **Chunked / Streaming CSV Ingestion**:
   - The frontend never calls `file.text()` or loads all parsed rows into React state.
   - Instead, the client uploads the CSV in fixed binary chunks (e.g., 1 MB slices with an upload session ID) OR streams to the ingestion route; the server reassembles/streams through `csv-parse` (carrying partial trailing lines across chunk boundaries) and bulk-inserts batches of 250 rows via `prisma.lead.createMany`.
   - This bypasses Vercel's 4.5 MB request body limit and guarantees constant `O(batch_size)` memory on both client and server.
2. **Step-Driven + Worker Dual Execution**:
   - **Vercel Serverless Compatibility**: `POST /api/jobs/[jobId]/step` executes **one batch** (configurable 100–250 leads, default 150) inside a bounded runtime budget (~10–25s), commits results + advances `lastLeadId` cursor atomically, and returns updated progress. The active UI (or external cron/Render worker) triggers the next step until complete.
   - **Dedicated Render Worker (`npm run worker`)**: Polls `ProcessingJob` rows with `status IN ('QUEUED', 'RUNNING')`, acquires a lease via `heartbeatAt`, and loops through batches continuously even if the user closes their browser.
3. **Idempotency & Job Recovery**:
   - Every batch queries only leads that have not yet been evaluated for the active stage (`preprocessingStatus = PENDING`, `companyFit = PENDING`, etc.).
   - If a job crashes mid-batch (stale `heartbeatAt > 90s`), calling **Recover / Resume** (or the worker's stale-job reaper) picks up cleanly from the uncommitted leads without re-running already committed leads or double-counting totals.
4. **AI Rate-Limit, Concurrency & Caching**:
   - Batch multiple companies or titles per LLM call (e.g., 15–25 items per structured JSON request) with a concurrency semaphore (`AI_CONCURRENCY`, default `3`).
   - Campaign-level in-DB/in-run company deduplication: leads sharing the exact same normalized `(companyName, companyDomain, industry, employeeCount, location)` within a campaign reuse the company-fit decision while saving individual `QualificationResult` rows.
   - Exponential backoff with jitter on HTTP `429` / `5xx` and Zod schema validation retries; permanent failures are logged to `ProcessingError` without crashing the batch.
5. **Server-Side Pagination & Streaming Export**:
   - Leads table uses indexed `WHERE` clauses + `take`/`skip` (or cursor) + `count` queries.
   - CSV export streams rows from PostgreSQL in 500-row cursors directly as `text/csv` chunks.

## 4. Key API Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/health` | `GET` | Health check (app + DB connectivity) |
| `/api/campaigns` | `GET`, `POST` | List campaigns with computed metrics; create new campaign |
| `/api/campaigns/[id]` | `GET`, `PATCH`, `DELETE` | Fetch campaign details + 12 reporting metrics; update; delete |
| `/api/campaigns/[id]/upload-csv` | `POST` | Chunked streaming CSV ingestion + header mapping |
| `/api/campaigns/[id]/upload-icp` | `POST` | Upload ICP PDF, extract text, generate structured ICP + prompts |
| `/api/campaigns/[id]/prompts` | `GET`, `PATCH`, `POST` | Get prompts, save edited prompts, or regenerate from ICP |
| `/api/campaigns/[id]/leads` | `GET` | Server-side paginated, filtered, searchable leads + results |
| `/api/campaigns/[id]/errors` | `GET` | Paginated `ProcessingError` records for campaign |
| `/api/campaigns/[id]/export` | `GET` | Streaming CSV export of qualified leads |
| `/api/campaigns/[id]/jobs` | `POST`, `GET` | Create/start a `ProcessingJob` or list campaign jobs |
| `/api/jobs` | `GET` | List all jobs across campaigns |
| `/api/jobs/[jobId]/step` | `POST` | Execute next idempotent batch (100–250 leads) |
| `/api/jobs/[jobId]/pause` | `POST` | Request graceful pause after current batch |
| `/api/jobs/[jobId]/resume` | `POST` | Resume paused or recover interrupted job |

## 5. Security & Configuration
- **No Exposed Secrets**: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`, `DIRECT_URL` live strictly in server-only `src/lib/env.ts`. Never prefixed with `NEXT_PUBLIC_`.
- **Input Validation**: All API request bodies, query filters, and uploaded file types/sizes validated via Zod.
- **CSV Export Safety**: Neutralize leading formula characters (`=`, `+`, `-`, `@`) or apply safe quoting to prevent CSV spreadsheet injection while preserving clean human-readable fields where appropriate.
- **Environment Variables**: Documented in `.env.example`:
  - `DATABASE_URL`, `DIRECT_URL`
  - `AI_PROVIDER` (`gemini` | `openai`)
  - `GEMINI_API_KEY`, `OPENAI_API_KEY`, `AI_MODEL`
  - `PROCESSING_BATCH_SIZE` (default `150`, clamped `100`–`250`)
  - `AI_CONCURRENCY` (default `3`)
  - `WORKER_POLL_INTERVAL_MS` (default `2000`)

## 6. Deployment Plan
1. **Database**: Neon PostgreSQL project with pooled connection string (`DATABASE_URL`) and direct connection string (`DIRECT_URL`) for Prisma migrations.
2. **Web App**: Vercel connected to the public GitHub repository (`prisma generate && next build`).
3. **Optional Background Worker**: Render Background Worker running `npx tsx src/worker/runner.ts` pointing to the same Neon `DATABASE_URL` and AI keys for unattended large-batch processing.
