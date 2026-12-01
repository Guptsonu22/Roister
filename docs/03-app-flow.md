# 03 — App Flow Document: Roister

## 1. Navigation Architecture
Persistent Left Sidebar (`240px` desktop, slide-over drawer mobile):
- Brand Header: **roister** logo + workspace badge
- Primary Nav Items:
  1. **Campaigns** (`/`) — Dashboard & Campaign List
  2. **Create Campaign** (`/campaigns/new`) — Campaign Setup & File Upload
  3. **Processing Jobs** (`/jobs`) — Global Job Queue, Pause/Resume & Recovery
  4. **Settings** (`/settings`) — AI Provider, Model & Batch Configuration Status

## 2. Screen-by-Screen User Flows

### Screen 1: Dashboard — Campaigns (`/`)
- **Top Bar**: Page title `Campaigns`, subtitle, primary CTA `+ Create Campaign` -> navigates to `/campaigns/new`.
- **Summary Strip**: Total Campaigns, Total Leads Imported, Total Qualified Leads, Active Processing Jobs (computed from DB).
- **Campaigns Table**:
  - Columns: `Campaign Name`, `Leads` (imported / qualified), `Status` badge (`Draft`, `Ready`, `Processing`, `Paused`, `Completed`, `Failed`), `Progress %`, `Created`, `Actions` (`Open`, `Delete`).
- **Button Actions**:
  - Click row / `Open` -> `/campaigns/[id]`.
  - Click `Delete` -> Opens confirmation dialog -> `DELETE /api/campaigns/[id]` -> toast `"Campaign deleted"` + refresh list.
- **States**:
  - *Loading*: Table row skeletons.
  - *Empty*: Clean illustration/icon + `"No campaigns yet"` + `"Create your first lead qualification campaign"` CTA.
  - *Error*: Inline alert banner with `Retry` button.

### Screen 2: Create Campaign — Upload Files (`/campaigns/new`)
- **Fields & Dropzones**:
  1. `Campaign Name` (text input, required, min 2 chars, e.g., `"Honeybadger - Tech Companies"`).
  2. `Batch Size` (numeric selector `100`–`250`, default `150`).
  3. `Upload Leads CSV` (drag-and-drop or file picker, `.csv` only; previews detected column headers & file size immediately via streaming first-64KB slice without reading full file into memory).
  4. `Upload ICP PDF` (drag-and-drop or file picker, `.pdf` only, max 10 MB).
- **Flow on Click `Create Campaign`**:
  1. `POST /api/campaigns` creates campaign record (`DRAFT`).
  2. Client slices CSV into 1 MB chunks and sequentially uploads to `POST /api/campaigns/[id]/upload-csv` with live chunk progress (`Uploading & ingesting rows: 2,500 / ...`).
  3. Client uploads ICP PDF to `POST /api/campaigns/[id]/upload-icp` -> extracts text, summarizes ICP, generates `Company-Fit` and `Title-Fit` prompts.
  4. Navigates to `/campaigns/[id]?tab=prompts` (or `?tab=progress` if user chooses `Start Processing Immediately`).
- **Error States**:
  - Invalid file extension or missing required CSV columns (e.g., no `email` column) -> clear inline error before/during upload; allow re-selecting file.
  - Partial CSV row parse errors -> recorded in `ProcessingError`, toast warning `"Imported X rows with Y parse errors (view in Errors tab)"`, does not block campaign creation.
- **Cancel Button**: Prompts confirmation if upload is in progress, otherwise returns to `/`.

### Screen 3: Campaign Detail (`/campaigns/[id]`)
Header shows: `<- Back to Campaigns`, editable/display Campaign Name, Status Badge, Quick Actions (`Start Processing` / `Pause` / `Resume` / `Recover Job` / `Export CSV`), and 5 Tabs:
`Overview` | `Progress` | `ICP & Prompts` | `Leads` | `Errors`

#### Tab 3A: Overview / Summary (`?tab=overview`)
- **Top 4 KPI Cards**:
  1. `Total Imported`
  2. `After Preprocessing`
  3. `Company Fit` (count + % of preprocessed)
  4. `Final Qualified` (count + % of imported)
- **Secondary Drop Cards**:
  - `Dropped - Personal Email`
  - `Dropped - Domain Mismatch`
  - `Title Fit`
- **Processing Breakdown Panel & Funnel Chart (Recharts)**:
  - Exact 12-row breakdown table sourced from PostgreSQL:
    - Total imported leads
    - Blank email drops
    - Malformed email drops
    - Duplicate email drops
    - Remaining after preprocessing
    - Company fit / Company no-fit
    - Title fit / Title no-fit
    - Personal email drops
    - Domain mismatch drops
    - Final qualified leads
- **Empty State**: If processing hasn't started yet, shows imported lead count and a `"Review Prompts & Start Processing"` CTA.

#### Tab 3B: Processing — Progress View (`?tab=progress`)
- **5-Step Horizontal Stepper**:
  1. `Import` (Completed on upload)
  2. `Clean / Preprocess`
  3. `Company Fit`
  4. `Title Fit`
  5. `Post-Fit & Finalize`
- **Progress Card**:
  - Active stage label, percentage bar (`processedLeads / totalLeads`), completed batches (`completedBatches / totalBatches`), batch size, last heartbeat timestamp.
  - Controls:
    - `Start Qualification`: Creates job (`POST /api/campaigns/[id]/jobs`) and begins batch loop (`POST /api/jobs/[jobId]/step`).
    - `Pause`: Calls `POST /api/jobs/[jobId]/pause`, transitions badge to `Paused` after current batch commits.
    - `Resume / Recover`: Calls `POST /api/jobs/[jobId]/resume` and continues from `lastLeadId` / uncommitted leads.
- **Success State**: Stepper all green, toast `"Qualification complete: X qualified leads"`, quick buttons `View Qualified Leads` and `Export CSV`.

#### Tab 3C: ICP & Prompts (`?tab=prompts`)
- **ICP Summary Card** (collapsible): Structured breakdown extracted from PDF (Target Industries, Employee Size Range, Geographies, Decision Makers, Exclusions) + view raw extracted text toggle.
- **Company-Fit Prompt Card**:
  - Editable `<Textarea>` with character count and `Edited` indicator.
  - Buttons: `Save Prompt`, `Regenerate from ICP` (with confirmation if edited).
- **Title-Fit Prompt Card**:
  - Editable `<Textarea>` with character count and `Edited` indicator.
  - Buttons: `Save Prompt`, `Regenerate from ICP`.
- **Flow Note**: If prompts are saved on a completed campaign, user sees an info banner with optional `"Re-run Qualification with Updated Prompts"` confirmation dialog.

#### Tab 3D: Leads — Results Table (`?tab=leads`)
- **Toolbar**:
  - Search input (debounced server search across email, first/last name, company name).
  - Filters: `All`, `Qualified`, `Company Fit`, `Company No-Fit`, `Title Fit`, `Title No-Fit`, `Dropped: Preprocessing`, `Dropped: Personal Email`, `Dropped: Domain Mismatch`.
  - Action: `Export Qualified CSV` button (`GET /api/campaigns/[id]/export`).
- **Paginated Table** (25 / 50 / 100 rows per page, server-side):
  - Columns: `Email`, `Cleaned Name` (with raw name tooltip if changed), `Cleaned Company` (with raw company tooltip if changed), `Job Title`, `Company Fit` badge, `Title Fit` badge, `Post-Fit / Final Status` badge.
  - Click row -> Opens **Lead Inspection Slide-over** displaying raw CSV fields, cleaned values, AI Company-Fit reason, AI Title-Fit reason, email/company domain comparison, and exact drop reason if rejected.
- **Empty State**: `"No leads match your current filter"` with `Clear Filters` button.

#### Tab 3E: Processing Errors (`?tab=errors`)
- Paginated table of `ProcessingError` rows: `Row #`, `Stage`, `Error Code`, `Message`, `Raw Snippet`, `Timestamp`.
- Empty state: `"No processing errors recorded for this campaign."`

### Screen 4: Processing Jobs (`/jobs`)
- Global table of all `ProcessingJob` records across campaigns (`Campaign`, `Stage`, `Progress`, `Status`, `Last Heartbeat`, `Actions`).
- Allows resuming paused jobs, recovering stalled jobs (`heartbeatAt` stale > 90s), or pausing running jobs.

### Screen 5: Settings (`/settings`)
- Displays active server configuration safely (no secrets): AI Provider (`gemini` / `openai`), Configured Model, Default Batch Size (`150`), Concurrency Limit, Database Health (`Connected` / `Error`).
