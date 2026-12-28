# Agent instructions for Degen Drive

## Source of truth

Start with `.agents/rules/project-brain.md`, `.agents/skills/*/SKILL.md`, `requirements.md`, `architecture.md`, `shared/degen.ts`, and `docs/BRAIN.md`. Route behavior is in `server/degen/router.ts`; agent orchestration is in `server/degen/agent.ts`; persistence is in `server/degen/persistence.ts`; Moss behavior is in `server/degen/moss.ts`; RAG and guardrails are in `server/degen/rag.ts`; client behavior is in `client/src/components/degen` and `client/src/pages/Home.tsx`; 20-prompt evaluation is in `scripts/eval.ts`.

## Product boundary

This is a synthetic admissions callback demo. It has browser speech controls, per-caller memory, and resumable internal booking. It does not place telephone calls, send WhatsApp, create calendar events, or provide production tenant security. The action layer is deterministic typed code, not an LLM-generated program.

## Data and secrets

The client sends `X-Degen-Session`; the server stores its SHA-256 hash. Do not expose raw session tokens or Moss keys. Use protected settings for `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY`, `MOSS_INDEX` (default `institute`), and `DATABASE_URL`. The adapter accepts `MOSS_INDEXES` as a legacy alias. Do not use real customer data.

## Documentation and verification

Keep the resource audit and setup instructions aligned with source. Use `docs/VERIFICATION.md`, `docs/CHECKLIST.md`, `docs/BUGS.md`, and `docs/HANDOVER.md` for verified outcomes and remaining gaps. Never reuse old results as evidence after a material change. Live Moss latency, physical audio, official registration and multi-track eligibility remain unverified.

Before a handoff, report verified behavior, remaining limitations and protected account setup. A managed saved checkpoint follows the project's delivery workflow; saving is not publication. Never enable auto-publish or force-push.
