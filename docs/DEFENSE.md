# Degen Drive defense guide

## Core explanation

Degen Drive is an admissions callback workspace that remembers the caller’s next step. It uses browser voice as an optional interface, caller-scoped memory for continuity, and a persisted decision path for interruption recovery and internal booking.

The strongest single-theme fit is Long-Horizon Agents because the workflow retains a caller checkpoint and outcome across interruptions. The product still shows Voice AI and Personal Agents in the same workflow. The official entry form must decide whether all three selections are permitted.

## Claim and evidence map

| Claim | Evidence to show | Boundary |
|---|---|---|
| Voice interface | Microphone control, browser permission state, typed fallback, optional speech output. | Browser speech only; no telephone call. |
| Caller memory | Caller page and context panel with course, timing, budget, language, and prior turns. | Synthetic, per-session workspace. |
| Long horizon | Interrupt, saved next step, resume, trace, activity, and internal booking. | Internal record; no external delivery. |
| Grounding | Knowledge page, source receipt, course filter, and escalation response. | Seed records or a real configured index only. |
| Streaming | SSE delta and receipt mode. | Live TTFT requires credentials and a real run. |
| Safety | Explicit confirmation, capacity check, idempotency, blocked trace, and external flags. | Demo policy, not a production authorization system. |

## Answers to likely questions

**Did it place a phone call?** No. This is a browser conversation surface with optional speech APIs.

**Did it send WhatsApp or create a calendar event?** No. It saved an internal booking and prepared a draft. External delivery is false.

**Is the displayed speed a verified Moss result?** Only a receipt from a live Moss stream can answer that. Local mode has null TTFT. The retrieval field comes from `X-Moss-Retrieve-Ms`.

**Why not let an LLM write the booking program?** The action layer is a deterministic typed program with narrow operations and explicit confirmation. This keeps policy decisions inspectable.

**What happens when the answer is unknown?** Course-filtered lookup returns no source, and the response escalates to admissions rather than guessing.

**Can this be called production-ready?** No. Authentication, tenant authorization, real PII controls, consent/retention policy, and external adapters are outside the current demo.

Do not answer with a winning guarantee, unsupported conversion or revenue figure, or an exact deadline that has not been checked in the official form.
