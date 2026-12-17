# Smart Roster Management System (RosterOps)

A beginner-friendly, deterministic monthly roster planning and conflict-detection web application for D2C operations teams managing multiple brands, processes, pods, leaves, and comp-offs.

---

## Submission & Project Links

- **Live Application**: https://smart-roster-management-system-brown.vercel.app
- **GitHub Repository**: https://github.com/shuklashweta19/smart-roster-management-system
- **LinkedIn**: https://www.linkedin.com/in/shweta-shukla-875877368/
- **Demo Video**: https://drive.google.com/file/d/1hRiz_RtGFflp-Dpe6vdj3mF2JtG0XrLN/view
- **Approach Note**: See [`APPROACH_NOTE.md`](./APPROACH_NOTE.md) for a concise summary of architecture, scheduling decisions, and trade-offs.

---

## 1. Project Overview & Features

D2C operations teams run four core processes across multiple brands:
- **CS** — Customer Support
- **ACC** — Abandoned Cart Conversion
- **RETENTION** — Retention
- **NDR** — Non-Delivery Report coordination

Roughly 80% of brands are operated by a single employee covering all processes, while the remaining ~20% are split across 2–3 specialists (sometimes sharing a high-volume process).

### Implemented Features (Phases 1–5)
- **Organization & Team Management (`/team`)**:
  - Full CRUD for **Employees**, **Pods**, **Pod Leads**, and **Processes**.
  - Configurable weekly-off patterns (`FIXED`, `PREFERRED`, `ROTATIONAL`), configurable off-days per week, preferred off weekday(s), daily workload limit, and explicit **Process Qualifications / Skills** (`TRAINED`, `EXPERT`, `LEAD`).
  - Safeguards preventing duplicate assignments, multiple pods led by one employee, deactivating an active Pod Lead, or removing a skill currently used in a brand assignment.
  - **Employee Fairness Scores**: 0–100 score per employee tracking weekly offs, cover shifts, holidays worked, overridden preferences, and average daily load.
- **Brands, Calendars & Backups (`/brands`)**:
  - Full CRUD for **Brands**, **Brand-Processes**, **Primary & Named Backup** assignments, and inline-editable **Handover Cards** (`contactName`, `contactChannel`, `handoverTasks`, `pendingItems`, `notes`).
  - Manager-controlled **Account Priority** (`URGENT`, `HIGH`, `MEDIUM`, `LOW`) and explicit **Operational Status** (`ONGOING`, `NOT_STARTED`, `ON_HOLD`, `COMPLETED`, `INACTIVE`).
  - Named backup coverage indicators per brand (**"Backup ready: all X processes"**, **"Backup on X of Y processes"**, or **"No backup person"**) showing deduplicated backup specialist names directly on Brand cards, Employee **My Brands**, and search results.
  - Per brand-process operating calendars: `365 Days`, `Daily Except Public Holidays`, or `Off Sundays & Holidays`, plus `minStaff`, `workloadWeight`, and **date-specific overrides** (e.g., sale days or maintenance closures).
- **Leave, Simulator, Comp-Offs & Holidays (`/leave`)**:
  - Request, approve, reject, or cancel leaves (`PLANNED`, `SICK`, `EMERGENCY`, `COMP_OFF`).
  - **Read-Only "What-If" Leave Simulator**: preview coverage impact (`SAFE`, `RISKY`, `BLOCKED`, new gaps, cover shifts) before approving or creating a leave.
  - **Leave-Friendly Calendar**: classifies every date in a month as `SAFE`, `RISKY`, or `BLOCKED` with reasons.
  - Comp-Off ledger tracking `AVAILABLE`, `USED`, and `EXPIRED` credits with duplicate prevention (`unique [employeeId, earnedDate]`, `unique usedLeaveRequestId`) and automatic release back to `AVAILABLE` if a comp-off leave is cancelled/rejected.
  - Public Holiday management (applied per brand-process calendar, never blindly forcing all staff off).
- **Deterministic Scheduler, Risk & One-Click Cover (`/`, `/conflicts`, `/roster`)**:
  - Generates any month's roster (`YYYY-MM`) deterministically without an LLM.
  - **Coverage Risk Dashboard** and **One-Tap Sick Day** workflow at the top of `/`, showing affected brands, handover cards, and ranked cover choices.
  - Detects and explains in plain English: `NO_ONE_AVAILABLE`, `UNDERSTAFFED`, `EXCESS_WORKLOAD`, `LEAVE_CLASH`, `WEEKLY_OFF_VIOLATION`, `PREFERENCE_BROKEN`, and `NO_BACKUP_RISK`.
  - **Ranked Backup Suggestions** with score breakdowns and one-click replacement apply.
- **Roster Grid, 5 Views, Editing & Transactional Undo (`/roster`, `/history`)**:
  - Sticky monthly grid (employees × dates) with quiet working-day indicators, clear status badges for exceptions (`Day off`, `Leave`, `Holiday`, `Comp-off`, `Gap`, `Rule issue`), and a compact `Key` popover.
  - **5 Views**: Company, Pod, Brand, Process, and Employee (large day-tile monthly calendar with click-day inspector), plus a `Filters` panel (Pod, Brand, Process, Employee) and `More` menu (`Publish schedule` / `Reopen draft`, `Check rules again`, Month/Week/Day view span).
  - Manual cell editing with instant re-validation and before/after snapshot logging.
  - **Draft / Published** states: `PUBLISHED` rosters lock manual edits, regeneration, and automatic repairs until reopened as `DRAFT`.
  - **Targeted Repair**: Approving/cancelling leaves or changing availability/holidays/brand rules automatically repairs only affected dates on `DRAFT` rosters while preserving unaffected dates and `isManualOverride` edits.
  - **Change History with Transactional Undo (`/history`)**: Month filter, grouped older schedule builds, and transactional Undo reverting edits, replacements, sick days, and publish/reopen actions with immediate re-validation.
- **Navigation, View Switcher, Demo Reset & Help Guide (`/help`)**:
  - Clean 8-item manager sidebar menu (**Dashboard**, **Roster**, **Needs attention**, **Leave and time off**, **Team**, **Brands**, **History**, **Help**), plus contextual `?` help links in the header and global search (`Cmd/Ctrl + K`).
  - Header **View as** user menu switches in the UI between **Manager View** and **Employee View** (**My Schedule** `/roster`, **Leave and time off** `/leave`, **My Brands** `/brands`, and **Help** `/help`, hiding manager-only controls), and includes a Manager-only **Reset demo data** action with confirmation (`ALLOW_DEMO_RESET="true"`). *(Note: This view switcher is for demonstration and workflow separation; the app does not include real authentication or server-side session enforcement.)*

---

## 2. Technology Stack & Architecture

- **Framework**: Next.js 16, React 19, TypeScript
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`), `Plus Jakarta Sans` + `Inter` fonts (`next/font/google`), `lucide-react` icons
- **Database & ORM**: PostgreSQL (Supabase) + Prisma ORM v6
- **Caching & Query Performance**: Client-side SWR cache + hover prefetch (`clientCache.ts`), server-side bounded read cache + write invalidation (`serverCache.ts`), and consolidated single-query PostgreSQL reads
- **Testing**: Vitest
- **Deployment**: Vercel (serverless Next.js, region `dub1` in `vercel.json`) + Supabase (PostgreSQL + PgBouncer pooling)

### Folder Structure
```text
APPROACH_NOTE.md           # Concise design & architecture approach note
prisma/
  schema.prisma            # 16-table relational database schema
  migrations/              # SQL migration history
  cli-utils.ts             # Shared CLI direct-DB & confirmation helpers
  seed.ts                  # Idempotent fictional dataset (4 pods, 32 employees, 20 brands)
  reset.ts                 # Clean demo reset & re-seed CLI runner (`npm run demo:reset`)
src/
  app/
    api/                   # Next.js Route Handlers (CRUD, roster, scheduler, bandwidth, history, search)
    brands/                # Brands, priorities, manual status, calendars, backups & handover notes UI
    conflicts/             # Needs attention & ranked cover UI
    help/                  # Searchable user guide & glossary UI
    history/               # Audit log & transactional undo UI
    leave/                 # Leaves, what-if simulator, calendar, comp-offs & holidays UI
    roster/                # Monthly roster grid (5 views, day tiles & cell editor) / Employee My Schedule
    team/                  # Employees, bandwidth, fairness, pods, pod leads & skills UI
    page.tsx               # Manager operations dashboard (Employee mode redirects to /roster)
  components/              # AppShell, FloatingPopover, SidePanel, ViewModeContext, PillTabs, EmployeeCalendar, EmployeeProfileDrawer, AddBrandWizard, RosterCellModal, RosterGridRows, RosterStatusPill, HandoverCard, SickDayModal, MotionEffects
  lib/
    clientCache.ts         # Client-side SWR cache, deduplication & domain invalidation
    serverCache.ts         # Process-local server read cache & domain invalidation
    demoSeed.ts            # Shared starter demo dataset & clean reset orchestration
    humanText.ts           # Display formatting helpers for plain-English plurals & labels
    rosterLookups.ts       # Precomputed date & workload lookup maps for roster rendering
    prisma.ts              # Singleton PrismaClient + dev direct-URL & pooler guard
    workforce.ts           # Bandwidth, brand status, fairness & conflict classification helpers
    validators.ts          # Shared pure validation helpers
    scheduler/
      types.ts             # Pure TypeScript scheduler interfaces
      calendar.ts          # Brand-process calendar, holiday & override resolution
      solver.ts            # Deterministic monthly roster generator
      validator.ts         # Deterministic conflict detector
      repair.ts            # Targeted affected-day repair engine
      insights.ts          # Risk report, ranked cover, fairness, what-if & leave calendar
      service.ts           # Prisma database persistence & auto-repair orchestration
```

---

## 3. Database Schema Overview

Defined in [`prisma/schema.prisma`](prisma/schema.prisma) across 16 models:

1. **`Pod`**: Operational pods (`name`, `description`, `leadId` unique FK to `Employee`).
2. **`Employee`**: Staff profiles, `isActive`, `dailyWorkloadLimit`, `weeklyOffMode` (`FIXED`/`PREFERRED`/`ROTATIONAL`), `weeklyOffCount`, `preferredOffDays` (`Int[]`).
3. **`Process`**: Core operational processes (`CS`, `ACC`, `RETENTION`, `NDR`) and `defaultWorkloadWeight`.
4. **`EmployeeProcessSkill`**: Qualified skills per `[employeeId, processId]` with `proficiency` (`TRAINED`, `EXPERT`, `LEAD`).
5. **`Brand`**: D2C brand metadata, `priority` (`BrandPriority`), manager-controlled `manualStatus` (`BrandWorkStatus`), and editable handover notes (`contactName`, `contactChannel`, `handoverTasks`, `pendingItems`, `notes`).
6. **`BrandProcess`**: Brand × Process configuration (`calendarType`, `minStaff`, `workloadWeight`, unique `[brandId, processId]`).
7. **`BrandProcessOverride`**: Date-specific `isOpen` / `minStaffOverride` overrides (`unique [brandProcessId, date]`).
8. **`BrandProcessAssignment`**: `PRIMARY` and ordered `BACKUP` assignments (`unique [brandProcessId, employeeId]`).
9. **`PublicHoliday`**: Company holidays (`date`, `name`, `isOptional`).
10. **`LeaveRequest`**: `PLANNED`, `SICK`, `EMERGENCY`, `COMP_OFF` requests with workflow `status`.
11. **`CompOff`**: Earned comp-off credits with `expiresAt`, `status` (`AVAILABLE`, `USED`, `EXPIRED`), `unique [employeeId, earnedDate]`, and `usedLeaveRequestId @unique`.
12. **`RosterMonth`**: Monthly roster header (`monthKey` e.g. `2026-12`, `status`: `DRAFT` | `PUBLISHED`).
13. **`RosterDayStatus`**: Daily code (`W`, `WO`, `L`, `H`, `CO`) + `isManualOverride` (`unique [rosterMonthId, employeeId, date]`).
14. **`RosterBrandAssignment`**: Employee × BrandProcess × Date coverage records + `isReplacement` + `isManualOverride`.
15. **`RosterConflict`**: Persisted plain-English conflict explanations (`NO_ONE_AVAILABLE`, `UNDERSTAFFED`, `EXCESS_WORKLOAD`, `LEAVE_CLASH`, `WEEKLY_OFF_VIOLATION`, `PREFERENCE_BROKEN`, `NO_BACKUP_RISK`).
16. **`ChangeHistory`**: Transactional audit snapshots (`beforeSnapshot`, `afterSnapshot`, `affectedDates`, `isUndone`).

---

## 4. Scheduling Algorithm & Constraints

### Hard Constraints (Never Silently Broken)
1. **Approved Leaves**: Days covered by `APPROVED` leaves are locked as `L` (or `CO` for comp-off leaves) and never scheduled as `W`.
2. **Process Qualifications**: Only employees with a matching `EmployeeProcessSkill` can cover a brand-process.
3. **Daily Workload Limit**: Total `workloadWeight` across all assigned brands and processes for an employee on any day must stay `<= dailyWorkloadLimit`.
4. **At Least One Weekly Off**: Every employee working a full week receives `>= 1` `WO` day.
5. **Coverage Transparency**: Unfilled requirements are never hidden; they are flagged as `NO_ONE_AVAILABLE` or `UNDERSTAFFED`.

### Soft Constraints & Priority
- **Coverage beats preference**: If an open brand-process needs staff, the solver checks:
  1. Assigned `PRIMARY` (not on leave/WO, under workload limit)
  2. Named `BACKUP` (ordered by `priority`)
  3. Qualified same-pod specialist (lowest current load & fewest extra shifts)
  4. Qualified cross-pod specialist
  5. Relocating a candidate's non-locked `WO` to an idle day in the same week (flagging `PREFERENCE_BROKEN` if a preferred off day was moved).
- **Public Holidays**: Only closed-calendar brand-processes close on public holidays. Employees covering `DAYS_365` brands on a holiday stay `W` and earn a `CompOff`; idle staff on closed brands receive `H`.

---

## 5. Environment Variable Configuration

Copy `.env.example` to `.env` (never commit `.env` to GitHub — it is listed in `.gitignore`):

```env
# Supabase Pooled Connection String (Transaction Pooler, port 6543)
# Used by the Next.js app at runtime (including Vercel serverless functions).
DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"

# Supabase Direct Connection String (port 5432)
# Used by Prisma CLI for migrations (`npx prisma migrate deploy`), `npm run db:seed`, and `npm run demo:reset`.
DIRECT_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres"

# Optional safety guard for the in-app "Reset demo data" button (`POST /api/demo/reset`).
# Set to "true" only when you want managers to be able to reset the demo database from the UI.
ALLOW_DEMO_RESET="false"
```

> **Note:** `src/lib/prisma.ts` also automatically appends `pgbouncer=true` if a Supabase pooler URL (`pooler.supabase.com` or `:6543/`) is provided without it.

---

## 6. Local Development Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure `.env`**:
   - **Option A (Supabase):** Copy `.env.example` to `.env` and fill in your Supabase `DATABASE_URL` and `DIRECT_URL`.
   - **Option B (Local Prisma Postgres, no Docker needed):**
     ```bash
     npx prisma dev -n smart-roster -P 51214
     ```
     Copy the printed connection string into `.env` (adding `&pgbouncer=true` on `DATABASE_URL`).
3. **Run migrations & seed**:
   ```bash
   npx prisma migrate dev
   npm run db:seed
   ```
4. **Start the dev server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

> **Windows + OneDrive Tip:** If `next dev` hits `EPERM: operation not permitted, unlink .next\types\...` due to OneDrive file syncing, stop the server, run `Remove-Item .next -Recurse -Force` (PowerShell), and restart `npm run dev` (or keep the repo outside OneDrive).

---

## 7. Database Migration & Seed Instructions

- **Apply existing migrations to a fresh database**:
  ```bash
  npx prisma migrate deploy
  ```
- **Safe idempotent seeding**:
  ```bash
  npm run db:seed
  ```
  `prisma/seed.ts` automatically uses `DIRECT_URL` (when set), prints the target database host (never the password), checks if employees already exist (skipping safely if populated), and prompts for `"yes"` confirmation before wiping or reseeding tables.
- **Clean demo reset (wipe + reseed + fresh December 2026 roster with 1 history entry)**:
  ```bash
  npm run demo:reset
  ```
  Uses `DIRECT_URL` (when set), prints the target host, and requires typing `"yes"` to confirm before wiping data. *(You can also use **Reset demo data** inside the Manager header user menu when `ALLOW_DEMO_RESET="true"` is set.)*
- **Force reset via seed script**:
  ```bash
  SEED_RESET=true npm run db:seed
  ```
  *(In PowerShell: `$env:SEED_RESET="true"; npm run db:seed`)*

---

## 8. Deployment

Follow these steps to deploy the app to Vercel with a hosted Supabase PostgreSQL database:

1. **Create a Supabase project**:
   - Create a new project in [Supabase](https://supabase.com).
   - Open **Project Settings → Database → Connection String**:
     - Copy the **Transaction Pooler** URI (port `6543`, with `?pgbouncer=true`) → `DATABASE_URL`.
     - Copy the **Direct Connection** URI (port `5432`) → `DIRECT_URL`.
2. **Set environment variables**:
   - **Locally (`.env`, gitignored)**: Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `DIRECT_URL`, and `ALLOW_DEMO_RESET` (`"false"` by default, or `"true"` if you want the UI **Reset demo data** button active). Verify `git status` never includes `.env`.
   - **In Vercel**: Import your GitHub repository in [Vercel](https://vercel.com) and add `DATABASE_URL`, `DIRECT_URL`, and `ALLOW_DEMO_RESET` (`"false"` or `"true"`) under **Project Configuration → Environment Variables**.
3. **Run `npx prisma migrate deploy`**:
   From your local machine (with `DATABASE_URL` and `DIRECT_URL` in `.env` pointing to Supabase), apply all SQL migrations to the hosted database:
   ```bash
   npx prisma migrate deploy
   ```
4. **Run the seed**:
   Populate the hosted Supabase database with the demo team, 20 brands, calendars, leaves, and starter roster (the script uses `DIRECT_URL`, prints the target Supabase host, and asks for `"yes"` confirmation before wiping):
   ```bash
   npm run db:seed
   ```
   *(To wipe an existing demo database and rebuild from scratch, run `npm run demo:reset` and type `yes`.)*
5. **Deploy on Vercel**:
   - Push your branch to GitHub (`git status` should show `.env.example`, never `.env`).
   - Verify Vercel build defaults match `package.json` (`Install Command`: `npm install`, which runs `postinstall`: `prisma generate`; `Build Command`: `npm run build`, which runs `prisma generate && next build --webpack`).
   - Click **Deploy**.
6. **Open the live link**:
   - Once the Vercel deployment succeeds, click **Visit** (or open your `https://<project>.vercel.app` URL) and check `/` (Dashboard) and `/roster` to confirm live Supabase data loads cleanly.

---

## 9. 3 to 5 Minute Demo Script & Verification

Run automated checks locally:
```bash
npm test       # Runs Vitest unit tests for validators, workforce & scheduler
npm run lint   # Runs ESLint
npm run build  # Runs prisma generate && next build --webpack
```

Before starting a live walkthrough, reset to the clean demo baseline (`npm run demo:reset` or click **Reset demo data** in the Manager header menu). Then follow these 13 steps:

1. **Build a schedule for December 2026**: On **Dashboard** (`/`) or **Roster** (`/roster`), click **Build this month's schedule** for `2026-12` and see the generated roster summary.
2. **Switch through all 5 Roster views**: On **Roster** (`/roster`), cycle across **Company**, **Pod**, **Brand**, **Process**, and **Employee** views and verify the grid and day-tile calendar.
3. **See gaps, brands without backup, and preferred-day-off notes on Needs attention**: Open **Needs attention** (`/conflicts`) to inspect open gaps, the 4 single-person brands without backup, and preference/rule notes (with **Open roster** links).
4. **Leave — Preview impact on GlowSkin owner request**: Open **Leave and time off** (`/leave`), find the pending request for GlowSkin Botanics' owner, and click **Preview impact** to see the read-only gap and suggested cover.
5. **Approve it, then check Needs attention**: Approve that leave request in **Leave and time off**, then open **Needs attention** (`/conflicts`) to see the newly surfaced gap.
6. **Apply cover, then Undo it in History**: Select an open gap in **Needs attention** (`/conflicts`), click a suggested cover to apply it in one click, then open **History** (`/history`) and click **Undo** to revert and re-validate.
7. **Mark sick from the Dashboard and confirm suggested cover**: On **Dashboard** (`/`), click **Mark sick**, choose an employee and date, review affected brands and handover notes, and confirm suggested cover.
8. **Edit one roster cell, and see it re-validate**: Click any cell in **Roster** (`/roster`), change its day status or brand assignment, save it, and observe instant re-validation.
9. **Publish the schedule, then confirm edits are locked**: Open **More → Publish schedule** on **Roster** (`/roster`) and verify cell editing, regeneration, and repairs are locked until reopened as Draft.
10. **Employee view — My Schedule, Leave Calendar, and request time off**: Switch via **View as** in the header to **Employee View** (defaults to Manish Tiwari), open **My Schedule** (`/roster`), inspect the **Leave Calendar** (showing safe, risky, and blocked days), and submit a time-off request on `/leave`.
11. **Add a brand with the wizard, and add a team member**: Switch back to Manager View, add a new brand via the 4-step **Add brand** wizard on **Brands** (`/brands`), and add an employee on **Team** (`/team`).
12. **Open the handover card, and edit its notes**: Open a brand drawer on **Brands** (`/brands`) (or cover modal), edit the handover contact/tasks/pending notes, save, and confirm persistence.
13. **Global search finds an employee and a brand**: Type an employee name (e.g., `Manish`) and a brand name (e.g., `VelvetDew`) into the top search bar and jump directly to their profiles.

---

## Assumptions

- **Processes & Daily Workload**: The four operational processes are **CS**, **ACC**, **Retention**, and **NDR**. Each brand-process carries a workload weight (default `1`, configurable `1–5`) summed across all assignments against each employee's daily workload limit (configured between `4` and `6` units across the seeded team; editable `1–20`).
- **Weekly Off Rule**: Every active employee receives at least one weekly off (`WO`) per full week, supporting `1–3` off-days per week with `FIXED`, `PREFERRED`, or `ROTATIONAL` patterns.
- **Public Holidays & Comp-Offs**: Public holidays (`isOptional: false`) apply per brand-process calendar (`DAYS_365` stays open; `DAILY_EXCEPT_HOLIDAYS` and `OFF_SUNDAYS_AND_HOLIDAYS` close). Staff who work a mandatory holiday on a 365-day brand earn a 90-day `CompOff` credit.
- **Sample Data & Default Month**: All pods, employees, brands, holidays, and leave records are fictional demo data; the starter seeded schedule month is **December 2026** (`2026-12`).
- **Brand Staffing Split**: About **80%** of brands (`16` of `20` seeded brands) have a single primary owner across all processes, while **4** brands (`AuraCleanse Studio`, `NutriCore Pro`, `UrbanTrail Gear`, `SparkClean Tech`) split coverage across `2` to `3` people.
- **Process-Level Backups**: Backup operators (`BACKUP`) are named per brand-process (`BrandProcessAssignment`) with priority ordering rather than globally per brand, and `NO_BACKUP_RISK` is detected per process and grouped by brand in the UI.
- **Role Switcher Without Auth**: The **Manager / Employee** switcher (and acting-employee picker) is client-side for demonstration only, with no login or server-side authentication.

---

## 10. Tell Us How You Think

### 1. How did you model employees, brands, processes, pods, and their relationships?

I used PostgreSQL with Prisma ORM and designed a relational database with 16 models.

- `Pod` groups employees and brands. Each employee belongs to a pod, and a pod can have one assigned Pod Lead.
- `Employee` stores staff details, active status, daily workload limit, and weekly-off preferences.
- `Process` stores the four operational processes: `CS`, `ACC`, `RETENTION`, and `NDR`.
- `EmployeeProcessSkill` connects employees with processes through a many-to-many relationship. Each skill has a proficiency level: `TRAINED`, `EXPERT`, or `LEAD`.
- `Brand` stores brand details, pod association, priority, operational status, and handover information.
- `BrandProcess` connects a brand with a process and stores its operating calendar, minimum staffing requirement, and workload weight.
- `BrandProcessAssignment` connects employees to brand-process combinations as `PRIMARY` or `BACKUP`, with priority ordering for backups.

I also created separate models for leave requests, comp-offs, public holidays, roster months, daily roster statuses, brand assignments, conflicts, and change history. This structure keeps employee skills, brand requirements, scheduling, and audit records connected without storing everything in one table.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?

The system uses a deterministic TypeScript scheduling algorithm. It does not use an LLM to generate the roster.

The generation process works in the following steps:

1. Approved leaves are locked first. Employees are marked as `L` or `CO` on their approved leave dates and are not scheduled to work.
2. Weekly offs are planned according to each employee's weekly-off mode: `FIXED`, `PREFERRED`, or `ROTATIONAL`.
3. The scheduler processes each date and resolves brand-process requirements using the operating calendar, public holidays, date-specific overrides, and minimum staffing requirements.
4. It prioritizes requirements with fewer configured assignments first, then selects eligible employees.

Employee selection follows four tiers:

- Assigned `PRIMARY` employees.
- Named `BACKUP` employees.
- Qualified specialists from the same pod.
- Qualified specialists from other pods.

Candidates must be active, have the required process skill, be available, not already assigned to that brand-process on that date, and remain within their daily workload limit.

If coverage is still insufficient, the scheduler can relocate a suitable weekly off to another idle day in the same week.

After generation, the validator checks the roster and records conflicts such as `NO_ONE_AVAILABLE`, `UNDERSTAFFED`, `LEAVE_CLASH`, `EXCESS_WORKLOAD`, `WEEKLY_OFF_VIOLATION`, `NO_BACKUP_RISK`, and `PREFERENCE_BROKEN`. Validation also runs after manual edits, replacements, sick-day changes, repairs, and undo operations.

### 3. How does your system handle single-resource brands vs. brands with multiple employees?

Both types use the same `BrandProcess` and `BrandProcessAssignment` database models. I did not create separate scheduling logic for them.

For single-resource brands, one employee can be assigned as the `PRIMARY` operator for all four processes: `CS`, `ACC`, `RETENTION`, and `NDR`. In the seeded dataset, 16 of the 20 brands follow this pattern.

For multi-employee brands, processes can be divided among two or three specialists. A brand can also have multiple `PRIMARY` employees assigned to the same process when its minimum staffing requirement is greater than one. Four seeded brands follow this multi-employee pattern.

The scheduler and validator calculate workload across all brand-process assignments for each employee on a given date. This means that when one employee handles all four processes of a brand, the workload weights of all four processes count towards that employee's daily workload limit.

The system also reports `NO_BACKUP_RISK` for brand-processes without an active qualified backup, helping managers identify coverage risks.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

The employee is not assigned to work on a date when they have approved leave or a scheduled weekly off.

During roster generation or targeted repair, the system searches for an alternative employee in this order:

1. Named `BACKUP` employees, according to their priority.
2. Qualified specialists from the same pod who have available workload capacity.
3. Qualified specialists from other pods who have available capacity.
4. Suitable weekly-off relocation when coverage can be maintained.

If a replacement is found, the system creates a replacement assignment.

If no eligible employee is available, the system does not assign an unqualified employee or silently ignore the requirement. It records a `NO_ONE_AVAILABLE` or `UNDERSTAFFED` conflict with an explanation.

For an unexpected absence, the One-Tap Sick Day workflow allows a manager to preview affected brand-processes, ranked replacement candidates, and handover information before confirming the change. The Leave Impact Simulator also allows managers to preview the impact of a planned absence before approving it.

### 5. How does your system handle conflicting requirements or insufficient staffing?

The scheduler follows a hierarchy of hard and soft constraints.

Hard constraints include:

- Employees with approved leave cannot be scheduled to work.
- Only employees with the required process qualification can be assigned.
- Daily workload must remain within the configured workload limit during automatic scheduling.
- Employees working a full week should receive at least one weekly off.

Soft constraints include preferred off-days, rotational weekly-off patterns, and workload distribution. These preferences can be adjusted when required to maintain operational coverage.

If there are not enough eligible employees, the scheduler fills as many positions as possible while respecting its automatic scheduling constraints. Remaining positions are left unassigned and reported as `NO_ONE_AVAILABLE` or `UNDERSTAFFED`, with explanations of the issue.

Manual roster edits are also validated. Invalid assignments, such as assigning an inactive employee or someone without the required skill, are rejected. However, an allowed manual edit that causes a workload overload or weekly-off violation can be saved as a manual override and is immediately flagged by the validator.

Published rosters are protected from editing, regeneration, replacements, and automatic repairs until a manager reopens them as drafts.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?

I automated the repetitive scheduling and validation tasks while keeping operational decisions under human control.

Automated parts include:

- Monthly roster generation based on employee availability, skills, calendars, workload limits, and staffing requirements.
- Calendar and public holiday handling, including date-specific overrides.
- Constraint validation and plain-English conflict detection.
- Targeted repair of affected dates in draft rosters after relevant changes, while preserving unaffected dates and manual overrides.
- Comp-off calculation for employees working on applicable public holidays.
- Release of comp-off credits when related leave requests are rejected or cancelled.
- Ranked backup suggestions, fairness score calculation, and read-only leave-impact simulation.

Human-controlled parts include:

- Setting up employees, pods, skills, workload limits, brand calendars, and named backups.
- Managing brand priorities and operational statuses.
- Submitting leave requests and approving or rejecting them.
- Selecting and confirming replacement employees or sick-day coverage.
- Editing individual roster cells and maintaining handover information.
- Publishing or reopening a roster and using the Undo functionality.

I chose this approach because scheduling and rule checking are repetitive tasks that benefit from automation, while leave approvals, client priorities, handovers, exceptional changes, and final roster publishing require human judgment and responsibility.

### 7. If the company doubled its team and brand count, what would you change about your solution?

If the system grew to approximately 65+ employees, 40+ brands, 160+ brand-processes, and 5,000+ monthly roster assignments, I would focus on the following planned improvements *(not currently implemented)*:

- **Background scheduling jobs**: Currently, roster generation and persistence run inside a Prisma transaction through the API. I would move large generation and repair operations to background jobs, with status polling, or use chunked bulk inserts to reduce the risk of serverless request timeouts.
- **Pagination and server-side filtering**: The current roster API loads the month's day statuses, brand assignments, and conflicts together. I would introduce pagination, pod-level filtering, more efficient SQL aggregations, and additional database indexes.
- **Improved assignment optimization**: The current chronological, scarcity-first greedy scheduler works for the present dataset. At a larger scale, I would consider multi-pass reallocation or min-cost matching to reduce unnecessary cross-pod assignments and improve workload fairness.
- **Role-based access**: I would introduce real authentication and pod-level permissions so Pod Leads can manage only their assigned pods.

These are proposed improvements for a larger deployment, not features currently implemented.

### 8. If you had one additional week to work on this, what would you improve first?

I would prioritize the following future improvements *(not currently implemented)*:

- **Real authentication and server-side authorization**: The current Manager and Employee switcher is UI-based and does not provide real authentication or secure server-side role enforcement. I would integrate Supabase Auth or NextAuth, map accounts to employee records, restrict employee actions to their own records, and protect manager-only operations with verified sessions.
- **More automated testing**: The project currently has Vitest unit tests for validators, workforce helpers, insights, caching, and scheduler logic. I would add API integration tests for transactional Undo, sick-day confirmation, targeted repair, and comp-off release using a test PostgreSQL database. I would also add Playwright end-to-end tests for important user workflows.
- **Roster grid performance**: I would introduce row and column virtualization for larger monthly rosters and add keyboard navigation to improve usability on smaller screens and lower-powered devices.
- **Proactive notifications**: I would add Slack or email notifications for important events, such as a leave request creating a `BLOCKED` coverage gap or a replacement requiring handover.

I would start with authentication and server-side authorization because the current role switcher is not a substitute for real access control. After that, I would focus on testing and larger-roster performance.

