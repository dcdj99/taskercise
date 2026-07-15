# Taskercise design specification

**Status:** APPROVED — user approved written specification on 2026-07-16  
**Date:** 2026-07-16  
**Product:** Taskercise  
**Tagline:** A movement companion for Codex sessions.

## 1. Product decision

Taskercise is an open-source, local-first companion for developers. It turns the time while Codex works into a suitable movement session: a one-minute reset, a short circuit, or a full calisthenics-oriented workout. It is useful without Codex; Codex connection is an optional enhancement that supplies live task status.

The PC is the private connection and progress hub. The phone is the user’s primary workout surface after QR pairing, so they can leave their desk while Codex continues working.

## 2. Goals

1. Let a generally healthy beginner start an appropriate movement session in under one minute.
2. Support sessions from 1–3 minutes through 15–45 minutes, instead of assuming every Codex task is brief.
3. Adapt recommendations to time, location, equipment, confidence, intensity, and opted-out movement demands.
4. Make the Codex connection feel real: start or resume a Taskercise-managed Codex thread, receive neutral lifecycle status, and surface when the user should return to the PC.
5. Work fully offline and locally, with no account, analytics, or cloud database.
6. Reward consistency gently with momentum, completed movement, and variety rather than calorie estimates, leaderboards, or punitive streak loss.
7. Be a public, permissively licensed project that others can run and extend.

## 3. Non-goals for the MVP

- Medical assessment, diagnosis, rehabilitation, or injury treatment.
- Video form analysis, wearable integration, calorie estimates, or body metrics.
- Heavy-barbell, Olympic-lift, jumping, handstand, or advanced calisthenics programming.
- Passive observation of unrelated Codex desktop, CLI, IDE, or cloud sessions.
- Cloud accounts, social feeds, leaderboards, remote sync, or a native mobile application.
- Sending Codex prompts, code, terminal output, or approval controls to the phone.

## 4. Intended user and safety boundary

The initial user is an adult developer who wants beginner-friendly movement breaks or workouts at a desk, home, or gym. Taskercise is a general wellness tool, not a substitute for professional advice.

Before the first session, the app presents a concise safety notice: stop if movement hurts or makes the user unwell; choose an easier variation or skip; consult an appropriate health professional when exercise may not suit their health, injury, pregnancy/postpartum state, or recent health event. This is consistent with NHS general exercise safety guidance.

The movement library only contains low-complexity, scalable options by default. Each movement declares required space/equipment, intensity, impact, wrist/shoulder/knee demand, floor requirement, confidence level, form cues, regression, and progression. The selection engine removes movements that conflict with the user’s chosen avoidances. It does not infer a diagnosis.

## 5. Research principles translated into product rules

| Research signal | Taskercise product rule |
| --- | --- |
| Adults benefit from moving more and sitting less; physical activity can be accumulated in shorter amounts. | Make one-minute and five-minute sessions first-class, never dismiss them as incomplete workouts. |
| Computer prompts can reduce occupational sitting, but evidence quality and outcomes vary. | Prompts are optional, quiet, dismissible, and never promise a specific health outcome. |
| Current ACSM guidance emphasizes consistency, individual fit, gradual progression, and that effective resistance training does not require a gym. | Prefer a simple, equipment-aware session the user will do over complicated programming or mandatory equipment. |
| General exercise guidance recommends gradual buildup and stopping if pain or illness occurs. | Start beginner sessions with conservative variations; make swaps and stops prominent. |

References: [U.S. Physical Activity Guidelines](https://odphp.health.gov/our-work/nutrition-physical-activity/physical-activity-guidelines/current-guidelines/top-10-things-know), [workplace prompt systematic review](https://pubmed.ncbi.nlm.nih.gov/40514667/), [ACSM 2026 resistance-training guidance](https://acsm.org/resistance-training-guidelines-update-2026/), and [NHS exercise safety guidance](https://www.nhs.uk/live-well/exercise/strength-and-flex-exercise-plan-how-to-videos/).

## 6. Core experience

### 6.1 Onboarding

The user selects:

- experience level: beginner by default, with optional intermediate/advanced;
- usual environments: desk, home, gym;
- available equipment at each environment: none, clear floor, stable chair, wall, resistance band, bench, pull-up bar, and optional basic gym equipment;
- desired intensity: gentle, steady, or challenging;
- movement demands to avoid today: impact, floor work, wrist loading, shoulder loading, knee-heavy movement, or no preference.

All profile data remains on the PC.

### 6.2 Standalone mode

Codex is never required. The dashboard offers:

- **Quick Move:** one to five minutes, with the least possible setup.
- **Build a Session:** choose time, location, equipment, and intensity before generation.
- **Focus Workout:** 15, 30, or 45 minutes with a warm-up, scalable movement blocks, rests, and cooldown.
- **Resume Momentum:** repeat or vary a recent compatible session.

### 6.3 Codex-connected mode

The user starts or resumes a Codex thread through Taskercise’s local bridge, selects a working folder, and begins a turn. The bridge reads lifecycle events from the Codex App Server and maps them to a privacy-safe state:

- `working` — the phone may show that Codex is still running;
- `needs-attention` — the phone tells the user to return to the PC;
- `complete` — the phone celebrates the finished movement and shows that the task finished;
- `disconnected` — Taskercise moves to manual-session behavior.

Taskercise does **not** claim it can observe every separately launched Codex session. The documented App Server owns threads and turns started or resumed through the connected client; independently launched sessions use the manual fallback. See [Codex App Server documentation](https://learn.chatgpt.com/docs/app-server.md).

### 6.4 Phone handoff

The PC dashboard displays a QR code for an active session. The phone opens a responsive, one-workout page on the same local network. It receives only workout state and the neutral Codex state, not source code or task text.

The paired phone displays large controls: start, pause, easier, swap, skip, finish, and return-to-PC. If it reconnects, the active session restores. A short-lived pairing token limits access to the active workout only.

### 6.5 Momentum

Completion records a movement event locally. Progress is framed as minutes moved, session variety, and gentle badges. A missed day does not erase progress or cause a warning state.

## 7. Workout-generation contract

The generator is deterministic and pure: identical profile, environment, time, and catalog inputs produce the same plan. This makes it testable and avoids sending personal exercise context to a model or server.

### 7.1 Duration bands

| Duration | Intent | Structure |
| --- | --- | --- |
| 1–3 minutes | Reset attention and posture | One to three simple movements, no warm-up overhead. |
| 5–12 minutes | Build a movement break | Short circuit with compatible movement patterns and optional rest. |
| 15–45 minutes | Complete beginner-friendly workout | Warm-up, balanced blocks, rests, cooldown, and clear regressions. |

### 7.2 Movement categories

The first catalog covers circulation, gentle mobility, squat/sit-to-stand, push, hinge/bridge, core, and carry/pull only when the required equipment is declared. Each environment gets compatible variations:

- desk: walking or marching, calf raises, wall pushing, supported sit-to-stands, standing mobility;
- home: bodyweight and band variations with floor-space awareness;
- gym: beginner-safe bodyweight, band, bench, and pull-up-bar variations, without heavy or technical lifts.

The session builder favors variation across recently completed sessions, avoids duplicated high-demand patterns in a short session, and uses beginner regressions first. The user can always swap or skip an exercise.

## 8. Interface design

Taskercise combines quiet developer-tool clarity with playful athletic energy.

- **PC dashboard:** neutral Codex status, next suggested movement, standalone entry points, and QR pairing.
- **Phone coach:** high contrast, large touch targets, countdowns, short movement cues, visual progress, and one-hand-friendly controls.
- **Progress:** a calm timeline and momentum view, never a dashboard of body metrics.

Accessibility baseline: keyboard operation on the PC, visible focus styles, reduced-motion support, semantic controls, touch targets appropriate for a moving user, and WCAG 2.2 AA contrast.

## 9. Local technical architecture

The MVP uses TypeScript throughout.

```text
React responsive client
        |
Taskercise local Node server
  |        |          |
  |        |          +-- local SQLite progress store
  |        +------------- QR-paired LAN session endpoint
  +---------------------- Codex App Server over local stdio
```

The local bridge exposes its own narrowly scoped phone-session endpoint. It does not expose the Codex App Server to the network. The application binds Codex communication to local stdio, stores only Taskercise data in SQLite, and keeps phone traffic limited to the local network and active pairing.

The app is designed as a responsive local web companion rather than a native phone app. The initial release runs from the PC and opens in a browser; a later packaging pass may turn the PC experience into a desktop installer without changing the domain logic.

## 10. Data model

| Entity | Local contents |
| --- | --- |
| `profile` | experience, preferences, location/equipment setup, avoidances, accessibility settings |
| `movement` | catalog tags, cues, regressions, progressions, duration, and environment requirements |
| `session` | selected plan, timestamps, manual or Codex-connected mode, completion/skips |
| `momentum` | aggregate movement minutes, completed session types, variety markers, badges |
| `pairing` | ephemeral phone token, expiration, and active-session reference |
| `codex_link` | Taskercise-owned thread identifier and neutral lifecycle state only |

The app includes export and import of local progress data. No entity includes Codex prompt text, source code, terminal output, or external identity.

## 11. Failure behavior

| Condition | User-facing behavior |
| --- | --- |
| Codex is absent, signed out, or fails to connect | Explain the issue briefly and offer manual mode without blocking a workout. |
| A Codex turn needs approval | Show a neutral “return to your PC” message; do not approve from the phone. |
| Phone connection drops | Preserve the PC session and allow the phone to reconnect through the current pairing until expiry. |
| Unsupported equipment or no compatible movements | Offer a safe no-equipment reset and explain why the original selection was not available. |
| User chooses skip or stop | End or modify the session immediately, record no punitive outcome. |

## 12. Open-source and delivery plan

The repository will be public under the MIT License. It will include a privacy explanation, local setup guide, architecture overview, contribution guidance, and a clear statement that Taskercise is a general wellness tool.

The project adopts a lightweight version of Spectrea’s spec-driven discipline:

1. **Discover:** research and constraints recorded in this document.
2. **Define:** product scope and acceptance criteria.
3. **Design:** this approved architecture and UX contract.
4. **Plan:** task-level implementation plan with tests first.
5. **Implement:** one mutating Codex lane, with separate read-only review and verification lanes through Herdr.

## 13. Acceptance criteria for the hackathon MVP

1. A user can start a standalone 1–5 minute session, receive a compatible movement plan, swap an exercise, and record completion locally.
2. A user can create a 15–45 minute session based on environment and equipment.
3. A user can start a Taskercise-managed Codex task and see neutral running, attention-needed, and completed status reflected in the app.
4. A user can pair a phone by QR code and complete the same active workout away from the desk.
5. The phone receives no task text, code, terminal output, or approval controls.
6. Disconnecting Codex does not prevent standalone workout use.
7. Profile and progress persist locally and export/import successfully.
8. Core selection logic, local data persistence, responsive UI behavior, and Codex-event mapping have automated tests.
9. The app has a runnable local demo and a concise hackathon README explaining how Codex is used.
