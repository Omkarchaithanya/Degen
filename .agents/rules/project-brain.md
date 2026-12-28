---
trigger: always_on
---

# Degen Drive — Project Brain

Degen Drive is a **Long-Horizon Agents** admissions callback workspace (with browser Voice AI and per-caller memory) built for the Moss Inference Hackathon.

## Architecture & File Map

- **Shared Contract** (`shared/degen.ts`): `Workspace`, `Caller`, `Message`, `Receipt`, `KnowledgeRecord`, `EscalationCase`, `LongHorizonTask`, `Booking`, `ActionStep`, `Activity`, `StateResponse`, `StreamComplete`.
- **Backend (`server/degen/`)**:
  - `router.ts`: Express routes under `/api/degen/*` (`GET /state`, `POST /callback`, `POST /hangup`, `POST /preferences`, `POST /callers`, `POST /knowledge`, `DELETE /knowledge/:id`, `POST /slots`, `POST /book`, `POST /rag-inspect`, `POST /turn`, `GET /export`). Serialized per session via SHA-256 of `X-Degen-Session`.
  - `agent.ts`: `generateAgentReply()` — Moss Fastlane-1 hot path (no pre-Moss LLM planner), `gpt-6-luna` fallback, labelled `local` fallback, `postProcessReply` guardrail enforcement, and structured `{ttft_ms, retrieval_ms, tool, chunk_id}` receipt logging.
  - `moss.ts`: `streamMossReply()` (`https://inference.moss.dev/v1/responses`, `moss/fastlane-1`, `indexes` + `X-Moss-Indexes`, `X-Moss-Retrieve-Ms`, Moss-native `check_demo_slots` & `escalate_to_admissions` tool loop) and `syncMossIndex()`.
  - `rag.ts`: 4-step hybrid RAG (`extractLivePreferences`, `buildStructuredJoin`, `decomposeCompoundQuery`, `retrieveHybridRag`, `routeNextAction`, `postProcessReply`) + workspace-scoped `RESPONSE_CACHE`.
  - `domain.ts`: Seed callers (`priya`, `rahul`, `sneha`), seed knowledge (`DEGEN_KNOWLEDGE`), allowed slots (`DEGEN_SLOTS`), `REFUSAL_TEXT`, `addEscalation`, `upsertTask`, `interruptCallerTasks`, `newBooking`.
  - `persistence.ts`: `DegenStore` (MySQL `degen_snapshots` via Drizzle when `DATABASE_URL` is set and `DEGEN_STORAGE !== "memory"`, otherwise in-memory).
- **Frontend (`client/src/`)**:
  - `lib/degen.ts`: Typed API & SSE client (`streamTurn` handles `stage`, `delta`, `replace`, `complete`, `error`).
  - `components/degen/useDegen.ts`: Workspace state, guided walkthrough, stream replacement on `replace` event.
  - `components/degen/Workspace.tsx`: Main callback workspace, 4-metric live receipt (`TTFT`, `Retrieval`, `Tool`, `Chunk ID`), transcript, voice controls.
  - `components/degen/Pages.tsx`: `/callers`, `/knowledge`, `/activity`, `/evidence`, `/settings`.
  - `components/ui/`: `AgentsOdysseyAscii`, `AsciiVoiceOrb`, `GlyphMoundVoiceInput`, `ParticleAgent`, `AgentPlan`, `AiAgentPipeline`.
- **Evaluation & Verification**:
  - `scripts/eval.ts` (`pnpm eval`): 20-prompt golden set (in-index, edited-index, out-of-index refusal, slot tool, booking gate).
  - `server/degen/rag.test.ts`, `server/degen/degen.test.ts`, `server/degen/agent.live.test.ts`.

## Non-Negotiable Invariants

1. **Speed**: When `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY` are set, never run `planWithLLM` or local trigram RAG before `streamMossReply`. Measure `ttftMs` from `POST /turn` entry to first SSE text delta.
2. **Honest Receipts**: In `moss` mode, `retrievalMs` comes strictly from `X-Moss-Retrieve-Ms` (`null` if absent). Never fabricate TTFT for non-streaming models or local fallback.
3. **Zero Hallucination**: If retrieved hits lack the answer or `postProcessReply` fails, emit `{ type: "replace", text: REFUSAL_TEXT }`, persist only `REFUSAL_TEXT`, and record a durable `EscalationCase`.
4. **Booking Gate**: Chat text never books a demo. Bookings only write via `POST /api/degen/book` with `confirmed: true`.
5. **No External Adapters**: Telephony, WhatsApp delivery, and calendar events remain `false` (drafts only).
