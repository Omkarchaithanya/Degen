---
name: long-horizon-state
description: >-
  Guide for working on durable escalations, long-horizon task checkpoints,
  idempotent demo bookings, and MySQL/memory persistence in Degen Drive.
---

# Long-Horizon State Skill

Use this skill when changing workspace persistence, caller memory, interruption recovery, bookings, or escalations.

## Key Files
- [shared/degen.ts](../../../shared/degen.ts)
- [server/degen/domain.ts](../../../server/degen/domain.ts)
- [server/degen/persistence.ts](../../../server/degen/persistence.ts)
- [drizzle/schema.ts](../../../drizzle/schema.ts)

## Rules & Patterns
1. **Durable Escalations**: `addEscalation(workspace, caller, question, reason, evidenceIds)` persists `EscalationCase` records to `workspace.escalations` (deduplicated per open caller+question).
2. **Task Checkpoints**: `upsertTask()` records `LongHorizonTask` entries (`callback_turn`, `demo_booking`, `escalation`) with `idempotencyKey`, `steps`, and `checkpoint` before and after turn/booking execution. `interruptCallerTasks()` marks active tasks `interrupted` on `/hangup` or caller switch.
3. **Booking Policy Gate**: `POST /api/degen/book` requires `confirmed: true`, a connected caller, an allowed slot from `workspaceSlots(workspace)`, and enforces idempotency + NEET 1-seat capacity.
4. **Session Isolation**: All workspace state is scoped by SHA-256 of `X-Degen-Session` and serialized per session via `exclusive()` in `router.ts`.
