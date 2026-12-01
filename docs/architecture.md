# Roister — Architecture Overview

## 1. Folder & Layer Separation

```text
src/
├── app/               # Next.js App Router pages, layouts, and HTTP API route handlers
│   ├── api/           # Thin HTTP boundary (Zod input validation + standardized responses)
│   └── ...            # Server & Client UI pages
├── components/        # Reusable UI components
│   ├── layout/        # App shell (sidebar, topbar, responsive drawer)
│   └── ui/            # shadcn/ui design system primitives
├── services/          # Application services orchestrating DB & pipeline operations
├── lib/               # Infrastructure & pure domain modules
│   ├── ai/            # (Phase 4) Gemini / OpenAI abstraction, retries, concurrency
│   ├── csv/           # (Phase 3/6) Streaming CSV parser & exporter
│   ├── pdf/           # (Phase 3) ICP PDF text extraction
│   ├── pipeline/      # (Phase 2/5) Pure preprocessing, post-fit validation, batch orchestrator
│   ├── api-response.ts# Standardized JSON envelopes & error mapper
│   ├── db.ts          # Prisma singleton (Neon pooled-compatible)
│   ├── env.ts         # Server-only Zod environment configuration
│   ├── errors.ts      # Typed domain/HTTP error classes
│   └── utils.ts       # Shared UI/formatting helpers
├── types/             # Shared TypeScript DTOs & contracts
└── worker/            # (Phase 5) Optional standalone Render/CLI background worker
```

## 2. Database Architecture (Neon PostgreSQL + Prisma)
- **Normalized Schema**: Six core models (`Campaign`, `CampaignPrompt`, `Lead`, `QualificationResult`, `ProcessingJob`, `ProcessingError`) with cascade deletion from `Campaign` and composite indexes tuned for:
  - Case-insensitive duplicate email checks (`[campaignId, emailNormalized]`)
  - Ordered stage batch queries (`[campaignId, rowNumber]`, `[campaignId, preprocessingStatus]`)
  - Server-side paginated lead filtering (`[campaignId, finalStatus]`)
  - Stale job recovery (`[status, heartbeatAt]`)
- **Connection Pooling**: Uses Neon's PgBouncer `DATABASE_URL` for runtime queries and unpooled `DIRECT_URL` for Prisma DDL migrations.

## 3. Large-Dataset Scalability Design
1. **Streaming CSV Ingestion**: Files are streamed/chunked in fixed slices (`1 MB` client chunks -> streaming `csv-parse` -> `250`-row bulk inserts), keeping memory flat regardless of file size.
2. **Idempotent Cursor-Based Batch Processing**: Leads are processed in configurable batches (`100–250`, default `150`). Each batch commits results and updates `ProcessingJob` inside an atomic transaction, enabling pause/resume and recovery from the last completed batch.
3. **Dual Execution Mode**: Compatible with both Vercel serverless step execution (`/api/jobs/[jobId]/step`) and a long-running Render background worker (`src/worker/runner.ts`).

## 4. Detailed Specification Index
- [01-prd.md](./01-prd.md) — Product Requirements Document
- [02-trd.md](./02-trd.md) — Technical Requirements Document
- [03-app-flow.md](./03-app-flow.md) — Application Flows & Screen Specs
- [04-ui-ux-brief.md](./04-ui-ux-brief.md) — UI/UX Design System Brief
- [05-backend-schema.md](./05-backend-schema.md) — Normalized Database Schema
- [06-implementation-plan.md](./06-implementation-plan.md) — Phased Build Plan
