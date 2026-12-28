# Degen Drive brain

Degen Drive is a React 19 and TypeScript admissions callback workspace. It combines browser voice, per-caller memory, and resumable internal booking in one workflow. The product is a synthetic demo workspace, not a telephone system.

## Current product truth

The app serves six pages: `/`, `/callers`, `/knowledge`, `/activity`, `/evidence`, and `/settings`. The main workspace shows a synthetic missed-call queue, a caller conversation, caller memory, and an action trace. Browser speech recognition and speech synthesis are optional. Audio is off until the user enables it.

The browser creates a high-entropy session token in `localStorage` and sends it as `X-Degen-Session`. The server hashes that token with SHA-256. A workspace snapshot contains callers, messages, preferences, bookings, activity, and trace records. With a usable `DATABASE_URL`, snapshots are stored in MySQL through Drizzle. If the database is not requested, the app uses process memory. If a requested database is unavailable, the request fails instead of claiming persistence.

Moss is the primary server-only path when `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY` are set. It posts to `https://inference.moss.dev/v1/responses` with `Authorization: Bearer project_id:project_key`, `indexes` + `X-Moss-Indexes`, model `moss/fastlane-1`, `stream: true`, and Moss-native server-side tools (`check_demo_slots`, `escalate_to_admissions`). Workspace knowledge is synced via `syncMossIndex()` on startup and on `POST`/`DELETE /knowledge`. End-to-end `ttftMs` is measured from `POST /turn` entry to the first SSE text delta; retrieval time comes only from `X-Moss-Retrieve-Ms` (`null` if absent). Local rules have `ttftMs: null` and use a workspace-scoped cache. Every turn logs `{ttft_ms, retrieval_ms, tool, chunk_id}` and replaces any failed-guardrail stream with `REFUSAL_TEXT` via an SSE `replace` event.

Booking is an internal persisted record. It checks an allowed synthetic slot, requires `confirmed: true`, is idempotent for the same caller/course/slot, and creates a message draft. Durable `escalations` and `tasks` checkpoints are persisted in the workspace snapshot. Calendar, WhatsApp, telephone, and automatic social-posting adapters are not connected. The app must not claim an external send, calendar event, real call, winning result, conversion lift, revenue range, or exact callback deadline.

## Product decision

All three hackathon themes are expressed by the same admissions callback. If the official form permits only one theme, Long-Horizon Agents is the primary fit because interruption recovery, durable decisions, and booking are the deepest implemented path. Multi-track eligibility is not verified.

## Source of truth

- Agent brain & skills: `.agents/rules/project-brain.md` and `.agents/skills/*/SKILL.md`.
- Product and stack: `requirements.md` and `architecture.md`.
- Shared contract: `shared/degen.ts`.
- API & agent behavior: `server/degen/router.ts`, `server/degen/agent.ts`, `server/degen/rag.ts`, `server/degen/domain.ts`, `server/degen/moss.ts`, and `server/degen/persistence.ts`.
- UI behavior: `client/src/pages/Home.tsx`, `client/src/components/degen/Workspace.tsx`, `Pages.tsx`, `useDegen.ts`, `useVoice.ts`, and `client/src/lib/degen.ts`.
- Evaluation & audit: `scripts/eval.ts`, `AUDIT.md`, and `docs/HACKATHON_AUDIT.md`.
- Source map and citations: [`RESOURCE_AUDIT.md`](RESOURCE_AUDIT.md), which this document does not replace.
- Verification status: [`VERIFICATION.md`](VERIFICATION.md), [`CHECKLIST.md`](CHECKLIST.md) and [`HANDOVER.md`](HANDOVER.md). Engineering checks and the 20-prompt local eval passed; live Moss proof and physical browser audio remain separate, unverified steps.

## Missing account steps

A live Moss proof needs protected `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY`, and a real named index populated with current records. The team must add those values through protected project settings, run a live sample, and retain the resulting receipt. Official event registration, allowed theme selection, and submission requirements must be checked in the official form. Production publication, real authentication and tenant controls, and any external calendar or WhatsApp registration remain separate work.

## Working rule

Prefer visible state over claims. Every response should show its mode, source records, and timing semantics. Every irreversible action should show its policy gate and saved outcome. When a fact is absent from course-filtered knowledge, escalate instead of guessing.
