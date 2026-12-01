# 04 — UI/UX Design Brief: Roister

## 1. Design Philosophy & References
- **Visual Direction**: Modern B2B data-workspace SaaS inspired by **Linear**, **Attio**, **Apollo.io**, and **HubSpot**.
- **Core Tenets**:
  - High signal-to-noise ratio: clarity over decoration.
  - Crisp 1px structural borders, generous whitespace, and clear typographic hierarchy.
  - **Strictly avoid**: excessive gradients, flashy animations, cluttered multi-widget walls, generic template cards, or placeholder/mock metrics.

## 2. Color Palette (Light-First Precision Palette)
- **Surfaces**:
  - App Background: `#F8FAFC` (Slate 50)
  - Card / Panel / Table Surface: `#FFFFFF`
  - Subtle Hover / Table Header: `#F1F5F9` (Slate 100)
  - Sidebar Surface: `#FFFFFF` with `1px solid #E2E8F0` right border
- **Typography & Borders**:
  - Primary Ink: `#0F172A` (Slate 900)
  - Secondary Ink: `#475569` (Slate 600)
  - Muted / Meta Ink: `#64748B` (Slate 500)
  - Hairline Border: `#E2E8F0` (Slate 200)
- **Brand & Semantic Status**:
  - Primary Action (CTA): `#2563EB` (Blue 600, hover `#1D4ED8`)
  - Qualified / Fit (`fit`): `#059669` text on `#ECFDF5` surface (`#A7F3D0` border)
  - Rejected / No-Fit / Dropped (`no_fit`): `#DC2626` text on `#FEF2F2` surface (`#FECACA` border)
  - Processing / Active: `#2563EB` text on `#EFF6FF` surface (`#BFDBFE` border)
  - Paused / Warning: `#D97706` text on `#FFFBEB` surface (`#FDE68A` border)
  - Neutral / Pending / Draft: `#475569` text on `#F1F5F9` surface (`#CBD5E1` border)

## 3. Typography
- **Primary Font**: `Inter` (via `next/font/google`), clean sans-serif with tight tracking on headings (`-0.02em`).
- **Monospace Font**: `JetBrains Mono` / `Geist Mono` for email addresses, domains, row numbers, and prompt template editors.
- **Numeric Alignment**: Apply `tabular-nums` to all KPI counters, percentages, batch progress indicators, and table metrics so numbers never jitter during live updates.
- **Scale**:
  - Page Title: `20px`–`24px` (`font-semibold`)
  - Section / Card Title: `15px`–`16px` (`font-semibold`)
  - Body / Table Cell: `13px`–`14px`
  - Micro Labels / Table Headers: `12px` (`font-medium`, uppercase or sentence case muted)

## 4. Layout & Responsiveness
- **Desktop (>= 1024px)**: Fixed `240px` left sidebar + fluid main workspace (`max-w-[1360px] mx-auto px-6 py-6`).
- **Tablet / Mobile (< 1024px)**: Collapsible top header bar with hamburger menu opening a slide-over sidebar drawer; horizontal scroll wrappers around data tables; responsive 1–2–4 column KPI grids.
- **Spacing**: Consistent 4px/8px grid (`gap-4`, `gap-6`, `p-5` cards).

## 5. Component Specifications
- **Cards**: `rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]`.
- **Buttons**: Compact `h-9` height (`h-8` inside table toolbars), crisp focus ring (`focus-visible:ring-2 focus-visible:ring-blue-600/30`), clear loading spinner state during mutations.
- **Tables**: Sticky header row, subtle row hover (`hover:bg-slate-50/80`), single-line truncation with full-value tooltip or slide-over inspection, clean server-side pagination bar (`Showing 1–50 of 4,210`).
- **Stepper (Processing View)**: 5 horizontal nodes (`Import`, `Preprocess`, `Company Fit`, `Title Fit`, `Finalize`) with active pulse dot (minimal, functional) and completed checkmarks.
- **Charts (Recharts)**: Clean horizontal funnel bar chart / drop-reason breakdown with crisp tooltips and muted gridlines (`#E2E8F0`).
- **Feedback & Safety**:
  - **Skeletons**: Match exact card/table geometry during initial fetch.
  - **Empty States**: Icon in soft neutral circle, concise heading, 1-line explanation, single action button.
  - **Toasts**: Top-right `sonner` notifications for saves, uploads, job state changes, and errors.
  - **Confirmation Dialogs**: Required for destructive or expensive actions (deleting a campaign, regenerating custom prompts, re-running qualification).

## 6. Accessibility Standards
- Minimum `4.5:1` text contrast across all badges, muted labels, and buttons.
- All interactive controls reachable via keyboard (`Tab` / `Enter` / `Escape` to close modals/drawers).
- Explicit `<label>` associations on form inputs, `aria-busy` on processing buttons, and `aria-live="polite"` on active job progress regions.
