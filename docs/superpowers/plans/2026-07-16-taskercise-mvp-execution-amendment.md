# Taskercise MVP Execution Amendment

The approved Taskercise MVP plan remains the implementation baseline. This
amendment incorporates the seven accepted findings in
.runs/2026-07-16-taskercise-mvp/findings-plan-critic.md; no product scope is
added.

## Binding implementation decisions

1. shared/contracts.ts uses quoted TypeScript string-literal unions and
   declares PlanInput, scheduled plan steps, session actions, allow-listed
   phone DTOs, and persisted Codex lifecycle links before any consumer.
2. The pure planner schedules movement, rest, warm-up, and cooldown steps,
   filters against environment, equipment, confidence, intensity, floor and
   demand compatibility, and verifies that the safe total duration meets the
   requested band.
3. easier and stop are authenticated session actions. The UI only renders
   actions accepted by the service and phone gateway.
4. The desktop application and Codex stdio adapter bind to loopback only. The
   phone gateway is a separate server with an explicit reachable LAN origin;
   it has no desktop or Codex route and accepts only paired workout DTOs.
5. A QR handoff places a short-lived secret in the URL fragment, never a
   request URL. Subsequent phone calls use an authorization header. DTO tests
   prove that prompts, source code, raw App Server messages, and approval
   actions never cross the boundary.
6. Each connected session stores only its Taskercise-managed thread and turn
   IDs, lifecycle state, and event generation. Events without a matching
   current link are ignored; disconnects return the workout to safe manual
   behavior.
7. Browser proof exercises the paired phone boundary, token expiry,
   cross-session denial, phone completion, privacy sentinels, and scripted
   lifecycle transitions in addition to standalone use.

## Execution order

The existing nine tasks execute in order. Task 2 implements decisions 1 and 2;
Tasks 3 through 5 implement decisions 3 through 6; Tasks 6 through 8 consume
those boundaries; Task 9 proves decision 7 and records fresh verification.
