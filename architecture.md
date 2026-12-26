# Degen Drive — application architecture

## Product and design

One admissions callback workflow combines all three official themes, not three unrelated products. Voice AI is browser speech input/output; Personal Agents is per-caller course, timing, budget and conversation memory; Long-Horizon Agents is persistent decision history, booking and interruption recovery. The registration track remains subject to the official form's allowed selections; do not assert multi-track registration is permitted.

The selected movement is **ASCII & Particle Terminal Instrument / Contemporary Editorial SaaS**, extending the approved matte obsidian dark mission-control direction. The workspace uses a matte obsidian shell (`#101215`, cards `#191c20`) with a narrow navigation sidebar, compact top bar, warm-white expressive headings, electric lime primary controls (`#d5f86b`), cyan telemetry (`#85d9e7`), and violet memory tags (`#b9a5f9`). Six interactive agent-native UI instruments live under `client/src/components/ui/` and bind directly to real backend state:

- **`AgentsOdysseyAscii`** (`agents-odyssey-ascii.tsx`): Procedural ASCII character terminal canvas framing the command header and four judging pillars (Speed, Action Layer, Usefulness, Execution).
- **`AsciiVoiceOrb`** (`ascii-voice-orb.tsx`): Single-canvas ASCII voice orb with four reactive physics states (`idle` breathing, `listening` inward ripples, `thinking` decode scan, `speaking` outward voice ripples).
- **`GlyphMoundVoiceInput`** (`glyph-mound-voice-input.tsx`): Shimmering monospace glyph/dot-matrix voice input mound with flying word particles, listening timer, and live/dictation integration alongside the typed message composer.
- **`ParticleAgent`** (`particle-agent.tsx`): Depth-projected particle figure whose head subtly tracks the pointer when idle and locks into distinct animated states (`idle`, `listening`, `research`, `thinking`, `voice`, `review`, `analyse`) as the agent works.
- **`AgentPlan`** (`agent-plan.tsx`): Framer Motion expandable long-horizon task plan with subtasks, live status states (`completed`, `in-progress`, `interrupted`, `blocked`, `pending`), checkpoint indicator, and assigned bounded tool/channel tags.
- **`AiAgentPipeline`** (`ai-agent-pipeline.tsx`): Animated execution flow graph showing requests flowing from trigger → course retrieval → inference core → parallel bounded action fan-out (Memory Sync, Capacity Gate, Internal Booking, WhatsApp Draft) with real latency stats and scrolling execution log.

Core principles: visible state over claims, living telemetry over static cards, one primary action per region, persistent detail a click away. Typography: Sora for headings/wordmark, DM Sans for interface copy, system monospace for ASCII instruments and telemetry. Reduced-motion media queries pause or soften canvas/motion loops automatically.

## Stack

React 19 / TypeScript / Vite / Tailwind CSS / Framer Motion frontend, Express API, existing tRPC auth infrastructure preserved, MySQL through mysql2/Drizzle. Reusable visual instruments under `client/src/components/ui/`, feature modules under `client/src/components/degen/`, and shared contracts under `shared/degen.ts`. No separate Python daemon or single-file UI.

Anonymous demo workspace is scoped by a high-entropy client token in localStorage sent in `X-Degen-Session`. Only synthetic sample contacts are provided. Its persistent snapshot is stored in the project database by hashed token, no global mutable caller shared between visitors. Missing database is surfaced as degraded non-persistent mode, never represented as saved. All external keys remain server-only. Production customer accounts, real PII and phone integrations are out of scope until authentication/tenant access controls are enabled.

API: `GET /api/degen/state`; `POST /api/degen/callback` (`callerId`), `POST /api/degen/hangup`; `POST /api/degen/preferences`; `POST /api/degen/turn` (`text`) as SSE delta + complete response; `POST /api/degen/book` (`slot`, explicit confirmation); `GET /api/degen/export`. Register before Vite/static catchall. All routes validate input and session; serialize mutations per workspace. Durable storage writes preserve callers, conversations, outcomes and decisions. Read state opens demo defaults without creating misleading previous history.

Moss: `POST https://inference.moss.dev/v1/responses` with `Authorization: Bearer project_id:project_key`, `X-Moss-Indexes`, model `moss/fastlane-1`, `stream: true`. TTFT measured from upstream request dispatch to first nonempty `response.output_text.delta`. Retrieval measured only from `X-Moss-Retrieve-Ms` when present. Absent keys -> deterministic local rules, TTFT null, measured local processing/retrieval distinct. Error -> explicitly labelled local fallback with no credentials in errors. No provider substitution, fabricated 142ms, invented 7ms or response completion mislabeled TTFT.

Action execution uses a deterministic typed plan (not claimed LLM-generated sandbox code): check seats, list allowed slots, require explicit approval, persist booking idempotently, prepare a message draft. Calendar/WhatsApp external adapters are not connected. No answer claims an external send succeeded. Unknown tools and insufficient confirmation are blocked. Grounding retrieves course-filtered seed records; unknown topics escalate rather than returning arbitrary first facts. Caller memory is injected into Moss context and affects local answers.

## Verification and delivery

Persistent domain tests: routing, unknown grounding, JEE/NEET isolation, booking confirmation/idempotency/capacity, hangup/resume state and caller isolation, SSE TTFT parsing and missing timing headers. Isolated MySQL migration/persistence/E2E with `manus-webdev-test`; no test writes to shared production data. Typecheck and production build. Visual/interaction Playwright verification covers both core workflows and all six 21st.dev agent instruments on desktop and mobile. Preserve old Python app under its existing path; it is not the new runtime. Save checkpoint to canonical main without auto-publishing (currently false).
