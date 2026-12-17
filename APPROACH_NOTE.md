# Approach Note – Smart Roster Management System

## 1. Solution Overview

I developed RosterOps, a web-based Smart Roster Management System for D2C operations teams managing multiple brands, processes, employees, and pods.

The main objective was to simplify monthly roster planning, maintain required brand-process coverage, identify scheduling conflicts, and help managers respond to employee unavailability without manually rebuilding the entire roster.

The application uses a deterministic scheduling approach rather than relying on an AI/LLM to make scheduling decisions. This makes the scheduling rules explicit, repeatable, and easier to validate.

---

## 2. Technology Stack

- **Frontend**: Next.js 16, React 19, TypeScript, Tailwind CSS.
- **Backend**: Next.js App Router and API Route Handlers.
- **Database**: PostgreSQL hosted on Supabase.
- **ORM**: Prisma ORM.
- **Testing**: Vitest.
- **Deployment**: Vercel.

---

## 3. Architecture and Data Modelling

I designed a relational database with 16 Prisma models to represent employees, pods, processes, brands, assignments, calendars, leaves, comp-offs, rosters, conflicts, and change history.

The `EmployeeProcessSkill` model connects employees with the processes they are qualified to handle (`TRAINED`, `EXPERT`, `LEAD`). `BrandProcess` defines each brand's operational requirements (`calendarType`, `minStaff`, `workloadWeight`), while `BrandProcessAssignment` stores `PRIMARY` and `BACKUP` employee assignments with backup priority ordering.

This structure supports both single-resource brands, where one employee can manage all processes (`CS`, `ACC`, `RETENTION`, `NDR`), and multi-employee brands, where responsibilities are distributed among specialists.

---

## 4. Scheduling and Conflict Detection

The scheduling engine is implemented in TypeScript using deterministic logic.

It considers approved leaves, employee skills, weekly-off preferences (`FIXED`, `PREFERRED`, `ROTATIONAL`), daily workload limits, public holidays, brand-specific operating calendars (`DAYS_365`, `DAILY_EXCEPT_HOLIDAYS`, `OFF_SUNDAYS_AND_HOLIDAYS`), minimum staffing requirements, and date-specific overrides.

When selecting employees, it prioritizes assigned `PRIMARY` employees, named `BACKUP` employees, qualified specialists from the same pod, and then qualified specialists from other pods—relocating a suitable weekly off within the same week only when needed to protect coverage.

A separate validator checks the generated roster and identifies issues such as insufficient staffing (`NO_ONE_AVAILABLE`, `UNDERSTAFFED`), workload violations (`EXCESS_WORKLOAD`), leave clashes (`LEAVE_CLASH`), missing weekly offs (`WEEKLY_OFF_VIOLATION`), overridden off-day preferences (`PREFERENCE_BROKEN`), and missing backup coverage (`NO_BACKUP_RISK`).

When a requirement cannot be fulfilled, the system reports the conflict instead of silently assigning an unsuitable employee.

---

## 5. Handling Changes and Manager Control

The application supports manual roster editing, ranked backup suggestions, one-tap sick-day handling with handover cards, read-only what-if leave-impact simulation, and targeted repair of affected dates in `DRAFT` rosters.

It also maintains a `ChangeHistory` audit log with transactional snapshots and Undo support for selected operations (`MANUAL_EDIT`, `APPLY_REPLACEMENT`, `SICK_DAY`, `PUBLISH_ROSTER`, `REOPEN_DRAFT`).

I automated repetitive tasks such as roster generation, validation, conflict identification, and eligible replacement suggestions. Decisions such as leave approval, replacement confirmation, manual adjustments, and roster publishing remain under manager control.

---

## 6. Key Design Decisions

- Used deterministic scheduling logic to make roster generation predictable and explainable.
- Used a relational database to maintain clear relationships between employees, processes, brands, and assignments.
- Separated scheduling, validation, calendar resolution, targeted repair, and operational insights into independent TypeScript modules (`src/lib/scheduler/*`).
- Used targeted repair to avoid unnecessarily rebuilding unaffected roster dates or overwriting `isManualOverride` edits.
- Implemented `DRAFT` and `PUBLISHED` states to protect finalized schedules from unintended edits, repairs, or regeneration.
- Included role-specific Manager and Employee UI views (via a client-side view switcher; without real authentication or server-side session enforcement) to present role-appropriate schedules and tools.

---

## 7. Future Improvements

For a larger production environment, I would prioritize real authentication and server-side authorization, background processing for large scheduling operations, more extensive integration and end-to-end testing, and improved roster-grid performance for larger datasets.

Overall, the goal was to build a practical and maintainable roster management application that reduces repetitive planning work while keeping important operational decisions transparent and under human control.

For key domain, calendar, and demonstration scope assumptions, see the [`Assumptions` section in `README.md`](./README.md#assumptions).
