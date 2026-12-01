# 01 — Product Requirements Document (PRD): Roister Lead List Qualification Platform

## 1. App Overview
- **App Name**: Roister – AI-Powered Lead List Qualification Platform
- **One-Line Idea**: A production B2B SaaS platform that ingests raw prospect CSV lists and Ideal Customer Profile (ICP) PDFs, auto-generates editable Company-Fit and Title-Fit prompts, executes scalable batched AI qualification and deterministic data hygiene checks, and exports campaign-ready qualified leads.

## 2. Target Users
1. **Outbound Sales / RevOps Teams**: Clean and qualify scraped or purchased prospect lists before loading contacts into outbound sequencers.
2. **Lead Generation Agencies**: Manage multiple client campaigns with distinct ICP PDFs, customizable qualification prompts, and audit-ready drop breakdowns.
3. **Technical Evaluators**: Verify correctness on small test datasets and throughput/resilience on datasets containing thousands of leads.

## 3. Problem Statement
Raw B2B lead exports from data providers contain blank or malformed emails, duplicate contacts, off-ICP companies, irrelevant job titles, personal email addresses (e.g., `@gmail.com`), domain mismatches, honorific prefixes (`Dr.`, `Prof.`), emojis, and legal company suffixes/taglines (`Inc`, `LLC`, `- Powered by AI`). Manual spreadsheet cleaning and ad-hoc AI prompting do not scale to thousands of rows, lack auditability, and fail mid-run without recovery. Roister automates the entire pipeline with deterministic hygiene rules, structured AI classification, and full funnel reporting.

## 4. Core Features (Modules A–N)
| ID | Module | Description |
|----|--------|-------------|
| A | **Dashboard** | Overview of all campaigns, global qualification totals, status badges, and quick campaign creation. |
| B | **Campaign Management** | View, inspect, re-run, and delete campaigns with real-time database-backed metrics. |
| C | **Create Campaign** | Name a campaign, configure batch size (100–250), and upload CSV + ICP PDF. |
| D | **File Upload** | Streaming/chunked CSV upload (handling thousands of leads without loading the whole file into browser memory) and ICP PDF upload. |
| E | **ICP Extraction** | Extract text from uploaded ICP PDFs and parse structured ICP attributes (target industries, company size, geography, decision makers, exclusions). |
| F | **Prompt Generation & Editing** | Auto-generate `Company-Fit` and `Title-Fit` prompts from the extracted ICP; allow users to edit, save, and regenerate prompts. |
| G | **Preprocessing** | Remove blank emails, malformed emails, and case-insensitive duplicate emails; record row parse errors without halting import. |
| H | **Company Fit** | AI classification (`fit` / `no_fit`) evaluating company description, industry, employee count, and location against the ICP and segment details. |
| I | **Title Fit** | AI classification (`fit` / `no_fit`) executed **only** on company-fit leads, evaluating job title against target decision makers. |
| J | **Post-Fit Data Validation** | Personal email filtering (with company-domain exception), email-to-company domain matching, person name cleaning, and company name cleaning. |
| K | **Qualified Leads** | Server-side paginated, searchable, filterable table of leads showing raw values, cleaned values, AI decisions/reasons, and qualification status. |
| L | **Processing Analytics** | Exact 12-metric processing breakdown and funnel visualization backed solely by PostgreSQL records. |
| M | **CSV Export** | Streamed CSV download of final qualified leads with cleaned names/companies and the exact prompts used. |
| N | **Processing Job Management** | Batch job tracking, pause/resume controls, error logs, and automatic recovery from the last completed batch after interruptions. |

## 5. Exact Business Rules

### 5.1 Preprocessing
- **Blank email**: Drop rows with empty/whitespace-only email addresses.
- **Malformed email**: Drop rows failing strict email format validation.
- **Duplicate email**: Drop duplicate emails using **case-insensitive** matching (`email.trim().toLowerCase()`) within the campaign (keep the first valid occurrence).
- **Resilience**: Any row that fails parsing must be recorded in `ProcessingErrors` and skipped without aborting the rest of the CSV import.

### 5.2 Company Fit
- Evaluate: `companyDescription`, `industry`, `employeeCount`, `location` (and any relevant company metadata) against the ICP and campaign segment details using the campaign's `Company-Fit` prompt.
- Output: `fit` or `no_fit` with structured JSON reasoning.
- Only leads classified as `fit` proceed to Title Fit.

### 5.3 Title Fit
- Execute **only** on leads that passed `Company Fit` (`fit`).
- Evaluate the lead's `jobTitle` against target decision-makers defined in the ICP using the campaign's `Title-Fit` prompt.
- Output: `fit` or `no_fit` with structured JSON reasoning.
- Only leads classified as `fit` proceed to Post-Fit Data Validation.

### 5.4 Post-Fit Data Validation & Cleaning
1. **Personal Email Exclusion**:
   - Exclude public mailbox providers: `gmail.com`, `googlemail.com`, `yahoo.com`, `ymail.com`, `hotmail.com`, `outlook.com`, `live.com`, `msn.com`, `icloud.com`, `me.com`, `aol.com`, `protonmail.com`, `proton.me`.
   - **Exception**: Allow a personal-provider email **when the company's own domain equals that email provider** (e.g., `jane@gmail.com` when company domain is `gmail.com` -> **Keep**).
2. **Email Domain Matching**:
   - Verify whether the email domain belongs to the company.
   - Allow reasonable domain variations including different TLDs for the same company (e.g., `pat@acme.io` vs `acme.com` -> **Keep**).
   - Reject unrelated domains (`lee@otherco.com` vs `acme.com` -> **Drop**).
   - Avoid overly aggressive fuzzy matching; maintain explicit domain normalization/mapping and record the exact rejection reason.
3. **Person Name Cleaning**:
   - Strip prefixes (case-insensitive, with or without trailing period): `Dr`, `Prof`, `Professor`, `Mr`, `Mrs`, `Ms`, `Miss`, `Sir`.
   - Strip emojis and symbols.
   - Rule: If a prefix or symbol was removed and more than one word remains, keep **only the first word**.
   - Exact examples:
     - `Dr. Mary Ann` -> `Mary`
     - `Jane Smith` -> `Jane Smith`
     - `Dr. Jane` -> `Jane`
     - `Prof. John` -> `John`
4. **Company Name Cleaning**:
   - Strip legal suffixes (handling commas and periods): `Ltd`, `Pte Ltd`, `Co Ltd`, `Inc`, `LLC`, `LLP` (and standard equivalents like `Corp`, `Corporation`, `Co`, `PLC`, `GmbH`, `Pty Ltd`).
   - Strip promotional headlines/taglines.
   - Extract/prefer DBA brand name in parenthetical patterns where applicable.
   - Exact examples:
     - `Forceget Supply Chain Logistics - Powered by AI` -> `Forceget Supply Chain Logistics`
     - `TFWW, Inc (TForce Worldwide)` -> `TForce Worldwide`
     - `Acme Inc` -> `Acme`
     - `Northwind LLC` -> `Northwind`
     - `Example Ltd.` -> `Example`

### 5.5 Final Qualification & Reporting Metrics
A lead is qualified **only if**: `companyFit == fit` AND `titleFit == fit` AND all post-fit checks pass.

Every campaign must compute from PostgreSQL and display:
1. Total imported leads
2. Blank email drops
3. Malformed email drops
4. Duplicate email drops
5. Remaining after preprocessing
6. Company fit count
7. Company no-fit count
8. Title fit count
9. Title no-fit count
10. Personal email drops
11. Domain mismatch drops
12. Final qualified leads

## 6. User Stories
- As a growth operator, I can create a campaign, upload a 10,000-row CSV and an ICP PDF, and watch ingestion complete without browser crashes.
- As a user, I can inspect the extracted ICP summary and edit the generated Company-Fit and Title-Fit prompts before starting qualification.
- As a user, I can monitor live stage-by-stage progress, pause a running job, resume it later, or recover automatically if a serverless timeout or worker restart occurs.
- As a user, I can filter qualified vs. dropped leads, inspect why any lead passed or failed, and export the cleaned qualified list as a CSV.

## 7. MVP Scope & Assumptions
- **Included in v1**: Full campaign lifecycle, streaming CSV ingestion, ICP PDF extraction, auto-generated editable prompts, batched Gemini/OpenAI classification, deterministic post-fit rules, real-time job progress/pause/resume/recovery, 12-metric analytics, server-side paginated lead explorer, and streaming CSV export.
- **Explicit Assumption (Single-Workspace Evaluation Mode)**: Per the assignment specification, v1 operates as a single-workspace SaaS without login/paywall friction so evaluators can immediately test campaigns, uploads, processing, and exports at the hosted URL. Schema and services are structured so `userId`/`workspaceId` multi-tenancy can be added cleanly later.
- **Excluded in v1**: Outbound email sending/sequencing, CRM write-back (HubSpot/Salesforce), billing/subscriptions, and multi-user RBAC.

## 8. Success Metrics
- **Functional Accuracy**: 100% pass rate on all PDF preprocessing, domain-matching, and name/company cleaning test cases.
- **Scalability**: Smoothly ingests and processes 5,000–10,000+ leads in configurable batches (100–250) without OOM or HTTP timeouts.
- **Reliability**: Zero duplicate AI evaluations or corrupted counts upon pause/resume or mid-batch interruption.
- **Data Truthfulness**: 100% of displayed analytics and exports derived directly from Neon PostgreSQL.
