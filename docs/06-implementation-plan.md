# 06 — Phased Implementation Plan: Roister

Each phase is built, verified, tested, and approved before proceeding to the next.

---

### Phase 1: Project Scaffolding, Database Schema, Env Config & UI Shell
- **Deliverables**:
  1. Initialize Next.js (App Router, TypeScript, Tailwind CSS, ESLint) and install dependencies (`prisma`, `@prisma/client`, `zod`, `lucide-react`, `recharts`, `csv-parse`, `papaparse`, `pdf-parse`, `sonner`, `vitest`).
  2. Author `.env.example`, `src/lib/env.ts` (Zod env validation), and starter `README.md`.
  3. Author `prisma/schema.prisma` (all 6 tables + enums + indexes) and `src/lib/db.ts` (Prisma singleton).
  4. Author `src/types/campaign.ts` (shared domain & reporting types).
  5. Build B2B SaaS App Shell: Sidebar navigation, responsive header/drawer, reusable `src/components/ui/*` primitives, `Toaster`, loading/empty/error UI components, `/api/health`, and initial route shells (`/`, `/campaigns/new`, `/campaigns/[id]`, `/jobs`, `/settings`).
- **Verification**: `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm run lint`, `npm run build`.

---

### Phase 2: Pure Business Logic Engine & Unit Tests
- **Deliverables**:
  1. `src/lib/pipeline/preprocess.ts`: Blank email, malformed email, case-insensitive duplicate email checks, CSV header normalization & safe field extraction (employee count parsing, domain extraction).
  2. `src/lib/pipeline/post-fit.ts`:
     - Personal email provider exclusion + exact company-domain exception.
     - Email-to-company domain matching (subdomain & TLD variations without overly aggressive fuzzy matching).
     - Person name cleaning (`Dr`, `Prof`, `Professor`, `Mr`, `Mrs`, `Ms`, `Miss`, `Sir`, emojis/symbols, multi-word truncation rule when prefix/symbol removed).
     - Company name cleaning (suffix removal with commas/periods, promotional headline removal, parenthetical DBA handling).
  3. `tests/pipeline.test.ts`: Comprehensive Vitest suite validating every example from the assignment PDF (`Dr. Mary Ann -> Mary`, `Jane Smith -> Jane Smith`, `TFWW, Inc (TForce Worldwide) -> TForce Worldwide`, `Forceget Supply Chain Logistics - Powered by AI`, `jane@gmail.com` + `gmail.com`, `pat@acme.io` + `acme.com`, etc.).
- **Verification**: `npm test` (100% pass), `npm run typecheck`.

---

### Phase 3: Campaign CRUD, Streaming CSV Ingestion & ICP PDF Extraction
- **Deliverables**:
  1. Campaign API routes (`/api/campaigns`, `/api/campaigns/[id]`, database-backed 12-metric stats aggregator).
  2. Streaming/chunked CSV ingestion endpoint (`/api/campaigns/[id]/upload-csv`) using `csv-parse`, bulk `Lead` inserts in 250-row chunks, and `ProcessingError` logging for unparseable rows.
  3. ICP PDF upload endpoint (`/api/campaigns/[id]/upload-icp`) using `pdf-parse`.
  4. Dashboard (`/`), Campaign list table, Delete confirmation dialog, and Create Campaign upload wizard (`/campaigns/new`) with chunked upload progress.
- **Verification**: End-to-end API + UI test creating a campaign, uploading sample CSV & PDF, verifying DB rows and error logging.

---

### Phase 4: AI Provider Abstraction, ICP Prompt Generation & Editable Prompt UI
- **Deliverables**:
  1. `src/lib/ai/client.ts`: Unified Gemini & OpenAI provider wrapper using server env vars, structured JSON output, Zod schema enforcement, bounded concurrency semaphore, and exponential backoff retry on `429`/transient errors.
  2. `src/lib/ai/icp-prompts.ts`: Extract structured ICP summary JSON + generate `Company-Fit` and `Title-Fit` prompts from the PDF text.
  3. `src/lib/ai/classifiers.ts`: Batched `evaluateCompanyFitBatch` and `evaluateTitleFitBatch` functions.
  4. Prompt management APIs (`/api/campaigns/[id]/prompts`) and `ICP & Prompts` tab UI with edit, save, reset to generated, and regenerate actions.
- **Verification**: Unit tests with mocked AI responses + live test against configured AI provider (when API key is present) + UI prompt edit/save persistence check.

---

### Phase 5: Scalable Batch Pipeline, Job Recovery, Pause/Resume & Background Worker
- **Deliverables**:
  1. `src/lib/pipeline/orchestrator.ts`: Idempotent stage runner (`PREPROCESSING -> COMPANY_FIT -> TITLE_FIT -> POST_FIT -> FINALIZING`), batch transactions, campaign-level company-fit caching, and `QualificationResult` persistence.
  2. Job API routes (`/api/campaigns/[id]/jobs`, `/api/jobs`, `/api/jobs/[jobId]/step`, `/api/jobs/[jobId]/pause`, `/api/jobs/[jobId]/resume`).
  3. `src/worker/runner.ts`: Standalone Node worker for Render/local with stale-heartbeat auto-recovery.
  4. `Progress View` tab and `/jobs` page with 5-stage stepper, live batch progress, pause/resume, and job recovery controls.
- **Verification**: Simulated mid-batch interruption/pause & resume tests proving zero duplicate evaluations and accurate final counts on large synthetic CSVs (e.g., 2,500+ rows).

---

### Phase 6: Qualified Leads Explorer, Analytics, Streaming CSV Export & Deployment Prep
- **Deliverables**:
  1. `Leads` tab: Server-side paginated, searchable, filterable table + Lead Detail slide-over drawer showing raw/cleaned values and AI/validation reasons.
  2. `Overview` tab: 12-metric Processing Breakdown + Recharts conversion funnel & drop distribution charts.
  3. `Errors` tab: Paginated `ProcessingError` viewer.
  4. Streaming CSV Export (`/api/campaigns/[id]/export`) outputting cleaned qualified leads + campaign prompt metadata.
  5. Final polish, complete `README.md` (architecture, large-dataset scaling, local setup, Vercel/Neon/Render deployment guide), `.env.example` audit, and full regression test pass.
- **Verification**: Full `typecheck`, `lint`, `test`, `build`, large-CSV benchmark run, and export validation.
