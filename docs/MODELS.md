# Degen Drive models

## Domain types

The source of truth is `shared/degen.ts`.

| Type | Meaning |
|---|---|
| `Course` | `NEET` or `JEE`. |
| `CallStatus` | `idle`, `connected`, `interrupted`, or `completed`. |
| `AgentMode` | `local`, `moss`, or `fallback`. |
| `KnowledgeRecord` | Course-scoped or shared synthetic source record with title, text, source, and tags. |
| `Receipt` | Mode, TTFT, retrieval, processing, intent, sources, and optional provider error. |
| `Message` | Caller or agent text with timestamp and optional receipt. |
| `Caller` | Synthetic identity, course, preferences, messages, status, next step, attempts, and last contact. |
| `ActionStep` | Typed `READ` or `WRITE` trace entry with success, blocked, or pending status. |
| `Booking` | Internal booking with caller/course/slot, draft, and `externalDelivery: false`. |
| `Activity` | Persisted decision or workspace event. |
| `Workspace` | Versioned per-session snapshot. |
| `StateResponse` | Workspace plus knowledge, allowed slots, and runtime flags. |

## Seed model

The workspace starts with three synthetic callers: Priya Sharma and Sneha Patil for NEET, and Rahul Verma for JEE. Course-filtered seed records cover admissions facts and shared policy. Allowed demo slots are `Thu 4:00 PM` and `Sat 4:00 PM`. The seed is demo data and does not represent an official institute.

## Runtime model

`runtime.mossConfigured` reports whether both Moss environment values exist. It does not prove a successful request. `runtime.persistence` reports `database` or `memory`. Telephony, calendar, and WhatsApp flags are always false in the current contract.

## Timing model

- Moss `ttftMs`: dispatch-to-first-nonempty-text-delta.
- Moss `retrievalMs`: numeric `X-Moss-Retrieve-Ms` header or null.
- Local `retrievalMs`: local lookup elapsed time, not provider retrieval.
- `processingMs`: elapsed local/provider processing after the implementation’s subtraction.
- Missing timing is rendered as not applicable or a dash, never as a measured zero.

## Action model

The action model is a bounded deterministic program. It does not execute generated code and does not expose an unbounded tool bag. Current operations are course-context read, slot-capacity read, booking write, conversation write, workspace write, and message-draft preparation.
