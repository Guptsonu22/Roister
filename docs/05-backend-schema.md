# 05 — Backend Schema Document: Roister

## 1. Database Platform & Scoping Model
- **Engine**: PostgreSQL (Neon serverless, pooled runtime connection via `DATABASE_URL`, direct connection via `DIRECT_URL` for Prisma migrations).
- **ORM**: Prisma ORM (`prisma/schema.prisma`).
- **Ownership & Tenancy Note**: Per the v1 assignment requirements, Roister operates without multi-user login gates so evaluators can access the full pipeline directly. Every child record (`CampaignPrompt`, `Lead`, `QualificationResult`, `ProcessingJob`, `ProcessingError`) is strictly owned by and foreign-keyed to `Campaign` with `onDelete: Cascade`. Adding a `User` / `Workspace` table later only requires adding a `workspaceId` FK on `Campaign`.

## 2. Enums

```prisma
enum CampaignStatus {
  DRAFT
  READY
  PROCESSING
  PAUSED
  COMPLETED
  FAILED
}

enum PromptType {
  COMPANY_FIT
  TITLE_FIT
}

enum PreprocessingStatus {
  PENDING
  VALID
  DROPPED_BLANK_EMAIL
  DROPPED_MALFORMED_EMAIL
  DROPPED_DUPLICATE_EMAIL
  PARSE_ERROR
}

enum FitDecision {
  PENDING
  SKIPPED
  FIT
  NO_FIT
  ERROR
}

enum PostFitStatus {
  PENDING
  SKIPPED
  PASSED
  DROPPED_PERSONAL_EMAIL
  DROPPED_DOMAIN_MISMATCH
}

enum LeadFinalStatus {
  PENDING
  DROPPED_PREPROCESSING
  COMPANY_NO_FIT
  TITLE_NO_FIT
  DROPPED_POST_FIT
  QUALIFIED
}

enum JobStatus {
  QUEUED
  RUNNING
  PAUSED
  COMPLETED
  FAILED
  CANCELLED
}

enum JobStage {
  PREPROCESSING
  COMPANY_FIT
  TITLE_FIT
  POST_FIT
  FINALIZING
}
```

## 3. Tables, Columns, Keys & Indexes

### 3.1 `Campaign` (`campaigns`)
| Column | Type | Constraints / Default | Notes |
|--------|------|-----------------------|-------|
| `id` | `String` | `@id @default(cuid())` | Primary Key |
| `name` | `String` | Required | User-defined campaign name |
| `status` | `CampaignStatus` | `@default(DRAFT)` | Lifecycle status |
| `batchSize` | `Int` | `@default(150)` | Configurable 100–250 |
| `csvFileName` | `String?` | Nullable | Uploaded CSV filename |
| `csvRowCount` | `Int` | `@default(0)` | Total parsed/attempted rows |
| `icpFileName` | `String?` | Nullable | Uploaded ICP PDF filename |
| `icpRawText` | `String?` (`@db.Text`) | Nullable | Extracted PDF text |
| `icpSummaryJson` | `Json?` | Nullable | Structured ICP JSON |
| `createdAt` | `DateTime` | `@default(now())` | Indexed for sorting |
| `updatedAt` | `DateTime` | `@updatedAt` | |

- **Indexes**: `@@index([status])`, `@@index([createdAt(sort: Desc)])`

### 3.2 `CampaignPrompt` (`campaign_prompts`)
| Column | Type | Constraints / Default | Notes |
|--------|------|-----------------------|-------|
| `id` | `String` | `@id @default(cuid())` | Primary Key |
| `campaignId` | `String` | FK -> `Campaign.id` (`Cascade`) | |
| `type` | `PromptType` | Required | `COMPANY_FIT` or `TITLE_FIT` |
| `promptText` | `String` (`@db.Text`) | Required | Active editable prompt |
| `generatedPromptText` | `String` (`@db.Text`) | Required | Original AI-generated prompt (enables reset) |
| `isEdited` | `Boolean` | `@default(false)` | True if user customized |
| `version` | `Int` | `@default(1)` | Incremented on edits |
| `createdAt` | `DateTime` | `@default(now())` | |
| `updatedAt` | `DateTime` | `@updatedAt` | |

- **Constraints**: `@@unique([campaignId, type])`

### 3.3 `Lead` (`leads`)
| Column | Type | Constraints / Default | Notes |
|--------|------|-----------------------|-------|
| `id` | `String` | `@id @default(cuid())` | Primary Key |
| `campaignId` | `String` | FK -> `Campaign.id` (`Cascade`) | |
| `rowNumber` | `Int` | Required | 1-based CSV row index |
| `rawJson` | `Json` | Required | Original CSV row snapshot |
| `email` | `String?` | Nullable | Raw email string |
| `emailNormalized` | `String?` | Nullable | `trim().toLowerCase()` |
| `firstName` | `String?` | Nullable | Raw first name |
| `lastName` | `String?` | Nullable | Raw last name |
| `fullName` | `String?` | Nullable | Raw full name if single column |
| `cleanedFirstName` | `String?` | Nullable | Post-fit cleaned first name |
| `cleanedLastName` | `String?` | Nullable | Post-fit cleaned last name |
| `jobTitle` | `String?` | Nullable | Lead job title |
| `companyName` | `String?` | Nullable | Raw company name |
| `cleanedCompanyName` | `String?` | Nullable | Post-fit cleaned company name |
| `companyDomain` | `String?` | Nullable | Company domain / parsed from website |
| `companyWebsite` | `String?` | Nullable | Raw website URL |
| `companyDescription` | `String?` (`@db.Text`) | Nullable | Company description |
| `industry` | `String?` | Nullable | Industry |
| `employeeCount` | `Int?` | Nullable | Parsed numeric employee count |
| `employeeCountRaw` | `String?` | Nullable | Raw employee size string |
| `location` | `String?` | Nullable | Company/lead location |
| `companyCacheKey` | `String?` | Nullable | Normalized key for campaign company deduplication |
| `preprocessingStatus` | `PreprocessingStatus` | `@default(PENDING)` | Preprocessing outcome |
| `finalStatus` | `LeadFinalStatus` | `@default(PENDING)` | Overall pipeline outcome |
| `createdAt` | `DateTime` | `@default(now())` | |
| `updatedAt` | `DateTime` | `@updatedAt` | |

- **Indexes**:
  - `@@index([campaignId, rowNumber])`
  - `@@index([campaignId, emailNormalized])`
  - `@@index([campaignId, preprocessingStatus, id])`
  - `@@index([campaignId, finalStatus, id])`
  - `@@index([campaignId, companyCacheKey])`

### 3.4 `QualificationResult` (`qualification_results`)
| Column | Type | Constraints / Default | Notes |
|--------|------|-----------------------|-------|
| `id` | `String` | `@id @default(cuid())` | Primary Key |
| `campaignId` | `String` | FK -> `Campaign.id` (`Cascade`) | Denormalized for fast campaign aggregations |
| `leadId` | `String` | `@unique`, FK -> `Lead.id` (`Cascade`) | 1-to-1 with `Lead` |
| `companyFit` | `FitDecision` | `@default(PENDING)` | `FIT` / `NO_FIT` / `ERROR` |
| `companyFitReason` | `String?` (`@db.Text`) | Nullable | AI explanation |
| `companyFitModel` | `String?` | Nullable | Model identifier used |
| `companyFitAt` | `DateTime?` | Nullable | |
| `titleFit` | `FitDecision` | `@default(PENDING)` | `FIT` / `NO_FIT` / `SKIPPED` / `ERROR` |
| `titleFitReason` | `String?` (`@db.Text`) | Nullable | AI explanation |
| `titleFitModel` | `String?` | Nullable | Model identifier used |
| `titleFitAt` | `DateTime?` | Nullable | |
| `postFitStatus` | `PostFitStatus` | `@default(PENDING)` | `PASSED` / `DROPPED_*` |
| `postFitReason` | `String?` (`@db.Text`) | Nullable | Detailed personal/domain mismatch note |
| `emailDomain` | `String?` | Nullable | Extracted email domain |
| `matchedCompanyDomain` | `String?` | Nullable | Normalized company domain matched against |
| `qualified` | `Boolean` | `@default(false)` | True iff companyFit=FIT, titleFit=FIT, postFit=PASSED |
| `qualifiedAt` | `DateTime?` | Nullable | |
| `createdAt` | `DateTime` | `@default(now())` | |
| `updatedAt` | `DateTime` | `@updatedAt` | |

- **Indexes**:
  - `@@index([campaignId, companyFit, id])`
  - `@@index([campaignId, titleFit, id])`
  - `@@index([campaignId, postFitStatus, id])`
  - `@@index([campaignId, qualified])`

### 3.5 `ProcessingJob` (`processing_jobs`)
| Column | Type | Constraints / Default | Notes |
|--------|------|-----------------------|-------|
| `id` | `String` | `@id @default(cuid())` | Primary Key |
| `campaignId` | `String` | FK -> `Campaign.id` (`Cascade`) | |
| `status` | `JobStatus` | `@default(QUEUED)` | Job lifecycle state |
| `currentStage` | `JobStage` | `@default(PREPROCESSING)` | Active pipeline stage |
| `batchSize` | `Int` | `@default(150)` | Snapshot of campaign batch size |
| `totalLeads` | `Int` | `@default(0)` | Total leads in scope for job |
| `processedLeads` | `Int` | `@default(0)` | Stage/overall progress numerator |
| `completedBatches` | `Int` | `@default(0)` | Total batches committed |
| `lastLeadId` | `String?` | Nullable | Cursor checkpoint |
| `pauseRequested` | `Boolean` | `@default(false)` | Cooperative pause flag |
| `heartbeatAt` | `DateTime?` | Nullable | Lease timestamp for stale-job recovery |
| `startedAt` | `DateTime?` | Nullable | |
| `completedAt` | `DateTime?` | Nullable | |
| `errorMessage` | `String?` (`@db.Text`) | Nullable | Fatal error summary if failed |
| `createdAt` | `DateTime` | `@default(now())` | |
| `updatedAt` | `DateTime` | `@updatedAt` | |

- **Indexes**:
  - `@@index([campaignId, createdAt(sort: Desc)])`
  - `@@index([status, heartbeatAt])`

### 3.6 `ProcessingError` (`processing_errors`)
| Column | Type | Constraints / Default | Notes |
|--------|------|-----------------------|-------|
| `id` | `String` | `@id @default(cuid())` | Primary Key |
| `campaignId` | `String` | FK -> `Campaign.id` (`Cascade`) | |
| `jobId` | `String?` | FK -> `ProcessingJob.id` (`SetNull`) | |
| `leadId` | `String?` | FK -> `Lead.id` (`SetNull`) | |
| `stage` | `String` | Required | `IMPORT`, `PREPROCESSING`, `COMPANY_FIT`, `TITLE_FIT`, `POST_FIT` |
| `rowNumber` | `Int?` | Nullable | CSV row index if applicable |
| `rawRow` | `Json?` | Nullable | Raw payload for debugging |
| `errorCode` | `String` | Required | Machine-readable code |
| `message` | `String` (`@db.Text`) | Required | Human-readable error message |
| `createdAt` | `DateTime` | `@default(now())` | |

- **Indexes**: `@@index([campaignId, stage])`, `@@index([jobId])`

## 4. Database-Backed Reporting Query Mapping
Every required metric is queried directly from PostgreSQL:
- `totalImported`: `COUNT(*) FROM leads WHERE campaignId = ?` (+ `PARSE_ERROR` rows if separate, or total rows parsed including parse-error rows).
- `blankEmailDrops`: `COUNT(*) FROM leads WHERE campaignId = ? AND preprocessingStatus = 'DROPPED_BLANK_EMAIL'`
- `malformedEmailDrops`: `COUNT(*) FROM leads WHERE campaignId = ? AND preprocessingStatus = 'DROPPED_MALFORMED_EMAIL'`
- `duplicateEmailDrops`: `COUNT(*) FROM leads WHERE campaignId = ? AND preprocessingStatus = 'DROPPED_DUPLICATE_EMAIL'`
- `remainingAfterPreprocessing`: `COUNT(*) FROM leads WHERE campaignId = ? AND preprocessingStatus = 'VALID'`
- `companyFitCount` / `companyNoFitCount`: `GROUP BY companyFit` on `qualification_results WHERE campaignId = ?`
- `titleFitCount` / `titleNoFitCount`: `GROUP BY titleFit` on `qualification_results WHERE campaignId = ?`
- `personalEmailDrops` / `domainMismatchDrops`: `GROUP BY postFitStatus` on `qualification_results WHERE campaignId = ?`
- `finalQualifiedLeads`: `COUNT(*) FROM qualification_results WHERE campaignId = ? AND qualified = true`
