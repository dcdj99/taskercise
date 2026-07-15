# Taskercise MVP Implementation Plan

<!-- Plan authored 2026-07-16. -->

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (- [ ]) syntax for tracking.
>
> **Execution override approved by the user:** implement through a Codex-only Herdr run using orchestrate and herdr. Keep exactly one mutating worker in the repository; all strategist, critic, and acceptance lanes are read-only.

**Goal:** Build Taskercise, a local-first PC-and-phone movement companion that works standalone and can stream lifecycle state from Taskercise-managed Codex tasks.

**Architecture:** A Vite React client is served alongside a local Node server. Shared, pure TypeScript domain code generates safe beginner-oriented plans; the Node server persists only Taskercise data with node:sqlite, owns QR-paired phone sessions, and contains a narrow Codex App Server stdio adapter. The phone is a responsive route using polling, so no cloud service or WebSocket exposure is required.

**Tech Stack:** Node.js 22.5+, pnpm 11.3+, TypeScript 5 in strict mode, React, Vite, Express, node:sqlite, qrcode.react, Vitest, React Testing Library, Playwright, and the local Codex App Server.

## Global Constraints

- Use pnpm only; commit pnpm-lock.yaml and run pnpm audit after dependency installation.
- Keep TypeScript strict; do not use any, @ts-ignore, or unchecked JSON parsing.
- Keep profile, movement history, pairing state, and exports local to the PC. No account, analytics, remote database, or telemetry.
- Use Codex App Server only over child-process stdio. Never bind its transport to the LAN.
- Send the phone only workout data and neutral Codex lifecycle labels; never send prompts, source code, terminal output, task messages, or approval controls.
- Treat Taskercise-managed Codex threads as the only observable integration scope. Every other workflow retains manual mode.
- Default the movement catalog to beginner-safe, low-complexity variations. Surface a stop-if-pain notice and make swap and skip immediate.
- Keep exactly one Herdr worker permitted to mutate repository files. Commit one coherent task at a time.
- Required verification before final acceptance: pnpm lint, pnpm typecheck, pnpm test, pnpm build, and pnpm test:e2e.

---

## File structure locked by this plan

| Path | Responsibility |
| --- | --- |
| shared/contracts.ts | Cross-process domain/API types and safe JSON parsing helpers. |
| shared/catalog.ts | Curated beginner movement catalog and tag metadata. |
| shared/planner.ts | Pure compatible-movement filter and deterministic session-plan generator. |
| server/database.ts | SQLite schema, migration, and repository factory. |
| server/session-service.ts | Session lifecycle, momentum calculation, export/import, and phone pairing authorization. |
| server/codex/protocol.ts | JSON-RPC message types and narrow runtime validation. |
| server/codex/event-mapper.ts | Version-tolerant mapping from App Server messages to neutral lifecycle states. |
| server/codex/adapter.ts | Child-process stdio client and manual/fake adapters behind one interface. |
| server/app.ts | Express app, local REST endpoints, and static-client serving. |
| server/index.ts | Local server bootstrap and configuration validation. |
| src/lib/api.ts | Typed browser API client with no domain decisions. |
| src/App.tsx | Route selection, polling lifecycle, and page composition. |
| src/features/* | Focused desktop, phone-coach, onboarding, connected-mode, and progress UI. |
| src/styles.css | Responsive, accessible visual system. |
| e2e/taskercise.spec.ts | Browser-level standalone and phone-pairing proof. |

## Shared interfaces

Every task uses these names and shapes. Define them in Task 2 before use elsewhere.

~~~ts
export type Environment = desk | home | gym;
export type Intensity = gentle | steady | challenging;
export type SessionMode = manual | codex;
export type SessionStatus = ready | active | paused | completed | cancelled;
export type CodexLifecycle = manual | disconnected | working | needs-attention | complete | error;

export interface Profile {
  experience: beginner | intermediate | advanced;
  environments: Record<Environment, string[]>;
  intensity: Intensity;
  avoidances: Array<impact | floor | wrist | shoulder | knee>;
  reducedMotion: boolean;
}

export interface Movement {
  id: string;
  name: string;
  category: circulation | mobility | squat | push | hinge | core | pull;
  minutes: number;
  environments: Environment[];
  equipment: string[];
  demands: Array<impact | floor | wrist | shoulder | knee>;
  minExperience: Profile[experience];
  cue: string;
  easierId?: string;
  harderId?: string;
}

export interface SessionPlan {
  id: string;
  durationMinutes: number;
  title: string;
  safetyNotice: string;
  movements: Movement[];
}

export interface WorkoutSession {
  id: string;
  mode: SessionMode;
  status: SessionStatus;
  plan: SessionPlan;
  completedMovementIds: string[];
  skippedMovementIds: string[];
  codexLifecycle: CodexLifecycle;
  createdAt: string;
  updatedAt: string;
}
~~~

### Task 1: Bootstrap the local application and quality gate

**Files:** Create package.json, tsconfig.json, vite.config.ts, eslint.config.js, index.html, .gitignore, README.md, server/app.ts, server/index.ts, server/app.test.ts, src/main.tsx, src/placeholder.tsx, src/styles.css, playwright.config.ts, and e2e/.gitkeep.

**Interface:** Produce createApp(options: { databasePath: string }): Express with GET /api/health returning { status: ok }.

- [ ] **Step 1: Install the minimal stack.**

Run:

~~~powershell
pnpm add react react-dom express qrcode.react
pnpm add -D @eslint/js @playwright/test @testing-library/jest-dom @testing-library/react @testing-library/user-event @types/express @types/node @types/react @types/react-dom @vitejs/plugin-react concurrently eslint globals jsdom tsx typescript typescript-eslint vite vitest
pnpm audit
~~~

Set package scripts exactly to dev, dev:server, dev:client, build, start, lint, typecheck, test, test:e2e, and verify. dev must run tsx watch server/index.ts and Vite together with concurrently; verify must run lint, typecheck, test, then build.

- [ ] **Step 2: Write the failing health test.**

Test: start createApp({ databasePath: :memory: }) on port 0; fetch /api/health; assert JSON equals { status: ok }; close the server in afterEach.

Run: pnpm test -- server/app.test.ts  
Expected: FAIL because createApp is absent.

- [ ] **Step 3: Implement the health endpoint.**

Use express.json() and return { status: ok } from GET /api/health. Validate PORT in server/index.ts and proxy /api to port 8787 in Vite.

- [ ] **Step 4: Verify and commit.**

Run: pnpm lint; pnpm typecheck; pnpm test; pnpm build

Expected: PASS.

### Task 2: Implement the deterministic movement planner

**Files:** Create shared/contracts.ts, shared/catalog.ts, shared/planner.ts, and shared/planner.test.ts.

**Produces:** PlanInput, compatibleMovements(input), and createPlan(input): SessionPlan.

- [ ] **Step 1: Write failing planner tests.**

Assert that a five-minute beginner desk plan has three movements, excludes floor and wrist demands when avoided, has a Stop safety notice, and equals a second plan from identical input.

Run: pnpm test -- shared/planner.test.ts  
Expected: FAIL because createPlan is absent.

- [ ] **Step 2: Implement the catalog and planner.**

Catalog IDs: march-in-place, calf-raises, standing-reach, wall-push-up, supported-sit-to-stand, chair-squat, hip-hinge-drill, glute-bridge, dead-bug, band-row, band-good-morning, incline-push-up, and bench-step-up. Tag every item with environment, equipment, demand, cue, and regression.

Filter by all tags. Use stable catalog order after moving recent IDs to the end. Return 1–3 movements for 1–3 minutes, three for 5–12, and balanced mobility/squat/push/hinge/core blocks for 15–45. Test no-equipment fallback, then run pnpm test -- shared/planner.test.ts and commit feat: add deterministic movement planning.

### Task 3: Persist profile, sessions, and momentum locally

**Files:** Create server/database.ts, server/session-service.ts, and server/session-service.test.ts.

**Produces:** createSessionService(databasePath) with saveProfile, getProfile, createSession, getSession, applyAction, getMomentum, exportData, and importData.

- [ ] **Step 1: Write failing persistence tests.**

Create an in-memory service, save a beginner profile, create a manual plan, finish it, and assert completedSessions is 1 and minutesMoved equals plan.durationMinutes. Assert importData({ version: 99 }) throws Unsupported export version without changing the saved profile.

- [ ] **Step 2: Implement and commit local storage.**

Use DatabaseSync from node:sqlite. Tables are profile, sessions, and pairings; JSON fields are parsed through a helper that names the table and record on error. Export exactly { version: 1, profile, sessions }; import validates shape in one transaction. Run pnpm test -- server/session-service.test.ts, then commit feat: persist Taskercise sessions locally.

### Task 4: Add the bounded Codex App Server adapter

**Files:** Create server/codex/protocol.ts, server/codex/event-mapper.ts, server/codex/adapter.ts, and their tests.

**Produces:** CodexAdapter.start({ prompt, cwd }), lifecycle(), subscribe(), and close().

- [ ] **Step 1: Write mapper failures.**

Map turn/started and item/started to working; turn/completed to complete; method names containing approval, elicitation, or requestPermission to needs-attention; unknown messages to null.

- [ ] **Step 2: Implement and prove fallback.**

Spawn codex app-server --stdio with piped stdio, send initialize, initialized, thread/start, then turn/start as JSON lines. Persist only thread ID and lifecycle, never prompt or raw messages. Add ManualCodexAdapter and scripted FakeCodexAdapter. A missing executable must yield disconnected while manual session creation still works. Run pnpm test -- server/codex; commit feat: map local Codex lifecycle events.

### Task 5: Expose local APIs and QR pairing

**Files:** Create server/routes.ts and server/routes.test.ts; modify server/app.ts and session-service.ts.

**Routes:** GET bootstrap; PUT profile; POST sessions; GET sessions/:id; POST sessions/:id/actions; POST sessions/:id/pairings; GET and POST phone/sessions/:id; GET progress/export; POST import and codex/start.

- [ ] **Step 1: Write pairing isolation tests.**

An unpaired GET phone/sessions/session-1 returns 401 with Invalid or expired pairing. A valid token returns neutral session state and JSON.stringify(body) contains neither prompt nor code.

- [ ] **Step 2: Implement and commit routes.**

Validate every body with type guards. Pairings use a 32-byte random URL-safe token, SHA-256 hash storage, and 90-minute expiry. Phone actions allow only start, pause, skip, finish, and swap. codex/start rejects empty prompts and non-absolute cwd and never logs input. Run pnpm test -- server/routes.test.ts; commit feat: add paired local workout APIs.

### Task 6: Build onboarding and standalone desktop use

**Files:** Create src/lib/api.ts, src/features/onboarding/Onboarding.tsx, src/features/dashboard/Dashboard.tsx, src/features/shared/SessionStarter.tsx, and dashboard tests; modify App.tsx and styles.css.

- [ ] **Step 1: Write dashboard failures.**

After Save my setup, clicking Quick Move — 5 minutes must call createSession with mode manual and render a heading matching Your 5-minute reset. A Build session test must pass selected gym and resistance-band choices to the API.

- [ ] **Step 2: Implement and commit standalone UI.**

Onboarding defaults to beginner, gentle, desk, and no equipment, collects profile fields, and displays Stop if movement hurts or makes you feel unwell. Dashboard shows Quick Move, Build a Session, Focus Workout, and Resume Momentum. TaskerciseApi owns all fetch error conversion. Run pnpm test -- src/features/dashboard; commit feat: add standalone Taskercise dashboard.

### Task 7: Build the QR-paired phone coach

**Files:** Create src/features/phone/PhoneCoach.tsx, useSessionPolling.ts, PhoneCoach.test.tsx, and src/features/pairing/PairingCard.tsx; modify App.tsx and styles.css.

- [ ] **Step 1: Write phone-coach failures.**

Paired phone state shows Wall push-up, Swap movement calls the phone action API, and no visible text matches prompt, terminal, or source code. With reducedMotion, the timer has no pulse class.

- [ ] **Step 2: Implement and commit phone handoff.**

Use qrcode.react only in PairingCard and derive the URL from window.location.origin. Poll immediately then every 1,500ms; back off to five seconds after errors and clear intervals on unmount. Render Start, Pause, Easier, Swap, Skip, and Finish. needs-attention says Codex needs you at your PC with no approval control. Run pnpm test -- src/features/phone; commit feat: add QR-paired phone workout coach.

### Task 8: Add connected-mode status and local progress controls

**Files:** Create src/features/codex/ConnectedMode.tsx and tests plus src/features/progress/ProgressPanel.tsx and tests; modify Dashboard.tsx, api.ts, styles.css, and README.md.

- [ ] **Step 1: Write connected-mode and import failures.**

A disconnected adapter after Start with Codex must render Codex is unavailable and Start a manual session instead. Uploading a valid local export must call importData and refresh 42 minutes moved.

- [ ] **Step 2: Implement and commit connected state.**

Require non-empty task text and absolute cwd; display only working, needs-attention, complete, disconnected, and error. Progress exposes JSON export/import and says Your progress stays on this PC. Never render raw App Server data. Run pnpm test -- src/features/codex src/features/progress; commit feat: add connected Codex status and local progress.

### Task 9: Prove the demo and finish open-source handoff

**Files:** Create e2e/taskercise.spec.ts, docs/verification.md, and LICENSE; modify README.md and styles.css.

- [ ] **Step 1: Write the failing browser proof.**

Open the app, save default setup, choose Quick Move — 5 minutes, finish it, and expect movement recorded locally. This must run in Playwright against the local server.

- [ ] **Step 2: Implement visual and documentation closure.**

Use CSS variables, 48px phone targets below 720px, visible focus, and prefers-reduced-motion. README must document Codex integration, standalone mode, privacy, safety, local run, tests, pairing, and the managed-thread boundary. Add standard MIT license. Run pnpm lint, pnpm typecheck, pnpm test, pnpm build, pnpm test:e2e; record exact results in docs/verification.md; commit docs: complete Taskercise MVP handoff.

## Plan self-review

Tasks 2–3 cover adaptive safe workouts and local progress; Tasks 4–5 cover the bounded Codex integration and private pairing; Tasks 6–8 cover desktop, phone, fallback, and progress UI; Task 9 covers accessibility, documentation, and proof. The plan has no unresolved interfaces, placeholders, cloud scope, or unowned mutation lane.
