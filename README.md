# Smart Roster Management System

A beginner-friendly, deterministic monthly roster planning and conflict-detection web application for D2C operations teams managing multiple brands, processes, pods, leaves, and comp-offs.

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
  - Sticky monthly grid (employees × dates) with short codes (`W`, `WO`, `L`, `H`, `CO`) and legend.
  - **5 Views**: Company, Pod, Brand, Process, and Employee, plus filters for Month, Pod, Brand, Process, and Employee.
  - Manual cell editing with instant re-validation and before/after snapshot logging.
  - **Draft / Published** states: `PUBLISHED` rosters lock manual edits, regeneration, and automatic repairs until reopened as `DRAFT`.
  - **Targeted Repair**: Approving/cancelling leaves or changing availability/holidays/brand rules automatically repairs only affected dates on `DRAFT` rosters while preserving unaffected dates and `isManualOverride` edits.
  - **Change History with Transactional Undo**: Reverts edits, replacements, sick days, and publish/reopen actions inside a database transaction and immediately re-validates.
- **Manager / Employee View Switcher & Built-In Help (`/help`)**:
  - Header user-menu toggle switches between **Manager View** (Dashboard, Roster, Needs attention, Leave & time off, Team, Brands, History, Help) and **Employee View** (**My Schedule** `/roster`, **Leave & time off** `/leave`, **My Brands** `/brands`, and **Help** `/help`, with zero manager-only controls).
  - Sticky monthly roster grid supports Company, Pod, Brand, Process, and Employee day-tile views across Draft and Published states.

---

## 2. Technology Stack & Architecture

- **Framework**: Next.js 16 (App Router, TypeScript)
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`), `Inter` font (`next/font/google`), `lucide-react` icons
- **Database & ORM**: PostgreSQL (Supabase) + Prisma ORM v6
- **Testing**: Vitest
- **Deployment**: Vercel (serverless Next.js) + Supabase (PostgreSQL + PgBouncer pooling)

### Folder Structure
```text
prisma/
  schema.prisma            # 16-table relational database schema
  migrations/              # SQL migration history
  seed.ts                  # Idempotent fictional dataset (4 pods, 32 employees, 20 brands)
src/
  app/
    api/                   # Next.js Route Handlers (CRUD, roster, scheduler, bandwidth, history)
    brands/                # Brands, priorities, manual status, calendars, backups & handover notes UI
    conflicts/             # Needs attention & ranked cover UI
    help/                  # Searchable user guide & glossary UI
    history/               # Audit log & transactional undo UI
    leave/                 # Leaves, what-if simulator, calendar, comp-offs & holidays UI
    roster/                # Monthly roster grid (5 views, day tiles & cell editor) / Employee My Schedule
    team/                  # Employees, bandwidth, fairness, pods, pod leads & skills UI
    page.tsx               # Manager operations dashboard (Employees redirect to /roster)
  components/              # AppShell, ViewModeContext, PillTabs, EmployeeCalendar, EmployeeProfileDrawer, AddBrandWizard, RosterCellModal, HandoverCard, SickDayModal
  lib/
    prisma.ts              # Singleton PrismaClient + automatic Supabase pooler guard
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
- **Public Holidays**: Only closed-calendar brand-processes close on public holidays. Employees covering `365_DAYS` brands on a holiday stay `W` and earn a `CompOff`; idle staff on closed brands receive `H`.

---

## 5. Environment Variable Configuration

Copy `.env.example` to `.env` (never commit `.env` to GitHub — it is listed in `.gitignore`):

```env
# Supabase Pooled Connection String (Transaction Pooler, port 6543)
# Used by the Next.js app at runtime (including Vercel serverless functions).
DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"

# Supabase Direct Connection String (port 5432)
# Used by Prisma CLI for migrations (`npx prisma migrate deploy`).
DIRECT_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres"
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
  `prisma/seed.ts` checks if employees already exist and safely skips seeding if the database is already populated (preventing duplicates or accidental overwrites).
- **Force reset & re-seed (local/staging only)**:
  ```bash
  SEED_RESET=true npm run db:seed
  ```
  *(In PowerShell: `$env:SEED_RESET="true"; npm run db:seed`)*

---

## 8. Production Deployment Instructions (Supabase + Vercel)

### Step 1: Prepare Supabase PostgreSQL
1. Create a new project in [Supabase](https://supabase.com).
2. Open **Project Settings → Database → Connection String**:
   - Copy the **Transaction Pooler** string (port `6543`, append `?pgbouncer=true`) → this is `DATABASE_URL`.
   - Copy the **Direct Connection** string (port `5432`) → this is `DIRECT_URL`.
3. From your local machine (with `DATABASE_URL` and `DIRECT_URL` pointing to Supabase in `.env`), push the schema and seed the fictional data:
   ```bash
   npx prisma migrate deploy
   npm run db:seed
   ```

### Step 2: Push Code to GitHub
1. Verify `.env` is **not** staged (`git status` should show `.env.example`, never `.env`).
2. Commit and push to your GitHub repository:
   ```bash
   git add .
   git commit -m "Smart Roster Management System"
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```

### Step 3: Deploy on Vercel
1. Import your GitHub repository in [Vercel](https://vercel.com).
2. Add Environment Variables in **Project Settings → Environment Variables**:
   - `DATABASE_URL` = Supabase Transaction Pooler URL (`...:6543/postgres?pgbouncer=true`)
   - `DIRECT_URL` = Supabase Direct Connection URL (`...:5432/postgres`)
3. Build settings (already configured in `package.json`):
   - **Build Command**: `npm run build` (runs `prisma generate && next build --webpack`)
   - **Install Command**: `npm install` (also runs `postinstall`: `prisma generate`)
4. Click **Deploy**.

---

## 9. Testing & Demo Walkthrough

Run automated checks locally:
```bash
npm test       # Runs Vitest unit tests for validators & scheduler
npm run lint   # Runs ESLint
npm run build  # Runs prisma generate && next build --webpack
```

### Quick Demo Flow
1. **Dashboard (`/`)**: View gaps today, at-risk brands, pending leave count, days covered, Needs attention, team Fairness score, and recent changes (or trigger **Mark sick**).
2. **Team (`/team`)**: Browse 32 employees across 4 pods, search/filter by availability, inspect weekly-off patterns, workload limits, and process skills.
3. **Brands (`/brands`)**: Filter by *At-risk brands*, update explicit account **Priority** & **Status**, expand any brand to inspect calendars, overrides, one-click free-to-assign backups, and handover notes.
4. **Needs attention (`/conflicts`) & Roster (`/roster`)**: Generate `2026-12`, switch between **Company / Pod / Brand / Process / Employee** views, apply ranked backup cover in one click, edit cells with instant re-validation, and toggle **Publish Schedule / Reopen Draft**.
5. **Leave (`/leave`) & History (`/history`)**: Click **Preview impact** on a pending leave before approving to run the read-only What-If simulator, inspect transactional Undo in `/history`, and switch to **Employee View** from the header user menu to test **My Schedule** (`/roster`).

---

## 10. Tell Us How You Think (Draft Answers)

> *Draft responses grounded in the current implementation — ready for your personal review and edits.*

### 1. How did you model employees, brands, processes, pods, and their relationships?
- **Pods & Leads (`Pod`, `Employee`)**: A `Pod` groups `Employee`s (`podId`) and `Brand`s (`podId`), with a unique `leadId` on `Pod` so an employee can lead at most one pod and cannot be deactivated or moved out of their pod while leading it.
- **Processes & Qualifications (`Process`, `EmployeeProcessSkill`)**: `Process` stores operational queues (`CS`, `ACC`, `RETENTION`, `NDR`, plus custom processes) and `defaultWorkloadWeight`. `EmployeeProcessSkill` explicitly maps which employees are qualified for which processes (`TRAINED`, `EXPERT`, `LEAD`), preventing unqualified primary/backup assignments.
- **Brand × Process Configuration (`Brand`, `BrandProcess`, `BrandProcessOverride`, `BrandProcessAssignment`)**: Each `BrandProcess` joins one `Brand` and one `Process`, holding its own `calendarType`, `minStaff`, and `workloadWeight`, plus optional date-specific `BrandProcessOverride` rows. `BrandProcessAssignment` links employees as `PRIMARY` or prioritized `BACKUP` (unique per `[brandProcessId, employeeId]`).
- **Roster Separation (`RosterDayStatus` vs. `RosterBrandAssignment`)**: Daily employee availability status (`W`, `WO`, `L`, `H`, `CO`) is stored separately from daily brand-process coverage (`RosterBrandAssignment`), making it clean to schedule an employee across multiple brands/processes on a single `W` day and sum their total daily workload across all assignments.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
- **Deterministic Generation (`generateRosterPlan` in `src/lib/scheduler/solver.ts`)**:
  1. Locks all `APPROVED` leave dates (`L`, or `CO` for comp-off leaves) so they are never scheduled as `W`.
  2. Plans target weekly-off days (`WO`) per week using each employee's `weeklyOffMode` (`FIXED`, `PREFERRED`, `ROTATIONAL`), `weeklyOffCount`, and `preferredOffDays`, favoring days when their primary brands are closed.
  3. Iterates date-by-date across open brand-processes (scarcity-first) and assigns qualified staff within `dailyWorkloadLimit` in strict tiers: **Primary → Named Backup → Same-Pod Specialist → Cross-Pod Specialist**. If coverage is still short, **Pass B** relocates a candidate's non-locked `WO` to an idle day in the same week (`coverage > preference`) while preserving `>= 1 WO/week`.
  4. Marks idle staff on non-optional public holidays as `H`, and issues deduplicated `CompOff` credits (`earnedDate` + 90-day `expiresAt`) when someone works on a public holiday.
- **Constraint Verification (`validateRosterPlan` in `src/lib/scheduler/validator.ts`)**: Re-checks every `(brandProcess, date)` and `(employee, date)` against all hard rules (approved leaves, coverage minimums, cross-brand workload limits, `>= 1 WO` per full week) and soft rules (preferred off days, named backup presence), emitting `RosterConflict` rows with plain-English explanations.

### 3. How does your system handle single-resource brands vs. multi-employee brands?
- Modeling rules at the **`BrandProcess` granularity** handles both patterns uniformly without special-case code:
  - A **single-resource brand** (16 of the 20 seeded brands) simply has the same employee assigned as `PRIMARY` across all 4 `BrandProcess` rows (`CS`, `ACC`, `RETENTION`, `NDR`), with `workloadWeight: 1` each (`4` units total against their `dailyWorkloadLimit`).
  - A **multi-employee brand** (4 of the 20 seeded brands) assigns different specialists to different `BrandProcess` rows (e.g., one on `CS` + `ACC`, another on `RETENTION` + `NDR`), or assigns multiple primaries with `minStaff >= 2` when a process like `CS` is shared.
- Because workload is summed across all `RosterBrandAssignment` rows for an employee on each date, both single-person and shared-process setups are validated identically.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
- During monthly generation, targeted repair, or **One-Tap Sick Day** (`POST /api/sick-day`):
  - The absent employee's day is locked as `L` (or `CO`/`WO`) and their brand-process slots for that day become open.
  - Each open `BrandProcess` (resolved against its calendar, public holidays, and overrides) searches for eligible qualified cover in tier order: **Named Backups → Same-Pod Qualified Specialists → Cross-Pod Qualified Specialists**, checking `EmployeeProcessSkill`, `dailyWorkloadLimit`, leave status, and `>= 1 WO/week`.
  - Different processes of the same brand can be covered by different specialists if no single person has 4 units of spare daily capacity.
  - If the brand has no named backup (`NO_BACKUP_RISK`), the Risk Dashboard and conflict validator warn about the single-point dependency; if no qualified specialist has spare capacity, the unfilled slot is flagged as `NO_ONE_AVAILABLE` (`GAP`) rather than hidden.

### 5. How does your system handle conflicting requirements or insufficient staffing?
- **Priority hierarchy**: Hard constraints (`APPROVED` leaves, process qualification, `dailyWorkloadLimit`, and `>= 1 WO/week`) are never silently violated. Soft constraints (`preferredOffDays`, fair rotation) yield to coverage when a candidate's `WO` can be safely moved within the same week, and `PREFERENCE_BROKEN` (`INFO`) is logged.
- **Transparent gap reporting**: When staffing is genuinely insufficient (e.g., `minStaffOverride = 10` on a sale day or overlapping leaves with no qualified backup capacity), the solver fills as many slots as allowed and leaves the remainder uncovered, and `validateRosterPlan` records `NO_ONE_AVAILABLE` or `UNDERSTAFFED` (`GAP`) with a plain-English explanation.
- **Actionable resolution**: Managers can inspect conflicts on `/conflicts`, open **Find Cover** to see ranked eligible replacements (with score reasons and brand handover cards), and apply cover in one click—or manually adjust cells in `/roster` with instant re-validation.

### 6. Which parts are automated vs. human-controlled, and why?
- **Automated (deterministic engine)**: Monthly schedule generation, calendar/holiday/override resolution, cross-brand workload and weekly-off validation, plain-English conflict detection, ranked backup scoring, targeted repair of affected dates on leave/rule changes, and comp-off earning/expiry tracking. Automating these keeps calculations repeatable, fast, and auditable.
- **Human-controlled (manager & employee judgment)**: Defining pod leads and skills, editing brand handover notes, approving or rejecting leave requests (supported by the read-only What-If simulator), publishing/reopening rosters (`DRAFT` vs. `PUBLISHED`), making manual cell overrides (`isManualOverride = true` preserved during repairs), confirming sick-day cover choices, and triggering transactional Undo in `/history`. Human sign-off ensures business context, client sensitivity, and accountability stay with the team.

### 7. If the company doubled its team and brand count, what would you change?
- **Database & Query Scaling**: At ~64 employees × 31 days (~2,000 day cells and ~4,800 assignments/month), Postgres handles queries easily, but I would move `RosterDayStatus` and `RosterBrandAssignment` writes into bulk SQL/copy batches, paginate `/api/employees`, `/api/brands`, and `/api/history`, and index `RosterConflict(rosterMonthId, severity, date)`.
- **Scheduler Execution**: Run monthly generation as an async background job or queue (storing job status) instead of a synchronous Vercel HTTP request so larger months never risk serverless function timeouts, and virtualize the `/roster` grid rows/columns in the browser so rendering stays smooth.
- **Access & Pod Delegation**: Add real authentication (e.g., Supabase Auth) with role-based permissions so Pod Leads can manage, approve leaves, and resolve conflicts scoped to their own pod without waiting on a single central manager.

### 8. If you had one additional week, what would you improve first?
1. **Authentication & Role-Based Access Control**: Replace the demo Manager/Employee switcher with real user accounts and Pod Lead scoping so employees only submit their own leaves and managers/pod leads have enforced permissions.
2. **Webhook Alerts & Handover Delivery**: Send Slack/email alerts when a brand becomes `NO_ONE_AVAILABLE`, a leave is approved/rejected, or a cover operator is assigned a handover card.
3. **End-to-End Browser Tests & Multi-Month Continuity**: Add Playwright tests for critical UI flows (cell editing, What-If simulation, sick-day confirmation, Undo) and extend `groupDatesIntoWeeks` across month boundaries so week-long off-day checks seamlessly span the last days of one month into the first days of the next.

