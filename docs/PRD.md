# Degen Drive product requirements

## Product outcome

Admissions teams need a second chance to reconnect with a missed caller without making the caller repeat course, timing, budget, and language details. Degen Drive provides a synthetic operator workspace that answers grounded questions, remembers caller context, resumes interrupted conversations, and records an explicitly confirmed internal demo booking.

## User and use case

The primary user is a judge or operator inspecting an admissions callback workflow. The sample callers are synthetic. A user selects a caller, starts a browser callback session, asks a course question, interrupts the session, resumes it, and confirms an allowed demo slot.

## Requirements

| Area | Requirement | Current status |
|---|---|---|
| Workspace | Six stable routes expose queue, caller memory, knowledge, activity, evidence, and integrations. | Implemented and exercised in the isolated browser flow. |
| Voice | User-started browser speech input and optional speech output. Typed input remains available. | Implemented as browser capability; compatibility and permission checks remain environment-dependent. |
| Memory | Preferences and conversation messages stay with a caller inside the isolated workspace. | Implemented in snapshot state. |
| Grounding | Fee and demo answers use course-filtered synthetic records. Unknown questions escalate. | Implemented with deterministic local rules; live index setup is missing. |
| Long horizon | Hangup marks a caller interrupted; a later callback restores messages and next step. | Verified through backend transitions, isolated MySQL persistence and browser interruption/resume. |
| Booking | Explicit confirmation checks allowed slots, capacity, and duplicate requests before saving an internal booking. | Implemented for synthetic slots; no external delivery. |
| Evidence | Receipts distinguish Moss, fallback, and local modes; evidence can be exported as JSON. | Implemented; live Moss evidence is missing. |
| Security boundary | Session token is sent by the browser and stored server-side only as a hash. External keys stay server-side. | Implemented for the anonymous demo boundary; production auth and tenant controls are not in scope. |

## Non-goals

Degen Drive does not place real telephone calls, retain real customer PII, send WhatsApp messages, create external calendar events, or provide production account isolation. It does not use an LLM-generated sandbox program for actions. The action layer is a deterministic typed program inspired by Code Mode patterns.

## Acceptance evidence

The acceptance path is a repeatable guided sample plus direct inspection of caller memory, source receipts, action trace, interruption state, booking idempotency, and export output. Typecheck, tests, production build, isolated migration/persistence, and full-stack SSE checks passed. `VERIFICATION.md` records the test environment and current browser result. Physical audio and live Moss latency remain unverified.

## Submission boundary

The app presents all three themes in one workflow. The official form must determine whether all three can be selected. If one choice is required, use Long-Horizon Agents as the primary fit. No outcome or winning guarantee is part of this PRD.
