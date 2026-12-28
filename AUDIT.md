# Degen Drive — Moss Inference Hackathon Audit

Audit date: 2026-12-28
Repository: `C:\Users\omkar\Degen`
Track: **Long-Horizon Agents** (with browser Voice AI surface and per-caller memory)

## Scorecard

Every claim below is tied to observed source lines or measured test output. Where live Moss credentials/index are absent in this environment, live Moss metrics are scored `0` rather than fabricated.

| Gate | Score /5 | Evidence | Fix |
|---|---:|---|---|
| **Speed** | 1 / 5 | `server/degen/agent.ts:346-352` runs `planWithLLM` (blocking secondary LLM call) *before* `streamMossReply` (`agent.ts:357`). `agent.ts:358` measures `dispatchAt` inside `generateAgentReply`, not from `POST /api/degen/turn` entry (`router.ts:289`). Local `retrieveHybridRag` (`router.ts:304`) runs before Moss. No live `MOSS_PROJECT_ID`/`MOSS_PROJECT_KEY` in environment, so 20-prompt live TTFT p50/p95 is unmeasured (`0` ms proof). | Skip `planWithLLM` and local trigram RAG on the Moss hot path; measure `ttftMs` from `POST /turn` start to first SSE text delta; stream `moss/fastlane-1` directly. |
| **Action** | 2 / 5 | `AGENT_TOOLS` (`agent.ts:74-113`) are only passed to `invokeLLM` (`agent.ts:207`), NOT to `streamMossReply` (`moss.ts:55-76`). `escalate_to_admissions` (`agent.ts:169-177`) only emits a trace string with no durable escalation record. Booking is properly gated on `POST /api/degen/book` (`router.ts:255-287`). | Pass `check_demo_slots` and `escalate_to_admissions` to Moss Responses API; remove `retrieve_knowledge` from Moss hot path; persist durable escalations and task checkpoints. |
| **Usefulness** | 4 / 5 | Single repeated job: admissions callback agent for NEET/JEE enquiries (`domain.ts:14-95`) with per-caller memory, interrupt/resume (`router.ts:190-232`), and idempotent internal booking (`router.ts:255-287`). | Persist durable escalation cases and explicit task checkpoints so interrupted workflows recover cleanly. |
| **Execution** | 3 / 5 | `tsc --noEmit` passes; `vitest run` passes 135/138 tests (3 opt-in skipped: `agent.live.test.ts`, `degen.persistence.test.ts`, `degen.e2e.test.ts`). Evidence page (`Pages.tsx:738-827`) shows TTFT/Retrieval/Processing, but does not show `tool` name and `chunk_id` in a unified 4-metric receipt on the demo screen, and no 20-prompt `/eval` script exists. | Display `{ttft_ms, retrieval_ms, tool, chunk_id}` on the demo screen; add 20-prompt eval script with p50/p95 TTFT and 100% out-of-index refusal gate. |
| **Accuracy** | 2 / 5 | `moss.ts:62-74` sends a serialized JSON dump (`caller`, `structuredJoin`, `memory`, `context`, `question`) instead of a clean query + synced index. `agent.ts:331` overwrites `receipt.retrievalMs` with `input.localRetrievalMs` even in `moss` mode. `rag.ts:442-531` `postProcessReply` only checks `DEGEN_KNOWLEDGE` (missing custom records) and `₹` currency (missing non-rupee numbers), and `router.ts:340-346` leaves streamed deltas in the transcript even if `postCheck.passed === false`. `RESPONSE_CACHE` (`rag.ts:57-91`) is unused while `cacheHit` (`agent.ts:336`) is hardcoded `false`. | Sync workspace knowledge to `MOSS_INDEX` on startup & `/knowledge` mutations; send clean query + `indexes`; set `retrievalMs` strictly from `X-Moss-Retrieve-Ms` in Moss mode; replace failed streams with a single refusal via `replace` SSE event. |

## Critical Defects Found (File:Line)

1. **Blocking pre-Moss LLM planner**: `server/degen/agent.ts:346-352` calls `await planWithLLM(input)` before `streamMossReply(...)` (`agent.ts:357`), adding a full round-trip before the first Moss token.
2. **Fat JSON dump & missing Moss index sync**: `server/degen/moss.ts:63-73` serializes the entire context object into `input` instead of syncing workspace records into `MOSS_INDEX` and sending a clean user question.
3. **Dishonest `retrievalMs` & dead `RESPONSE_CACHE`**: `server/degen/agent.ts:331` sets `retrievalMs: input.localRetrievalMs` even when `mode === "moss"`. `server/degen/rag.ts:57-91` defines `RESPONSE_CACHE` which is never called; `agent.ts:336` hardcodes `cacheHit: false`.
4. **No Moss-native tool declarations**: `server/degen/moss.ts:55-76` never sends `tools` in the Responses API payload, and `moss.ts:86-98` only handles `response.output_text.delta` / `response.failed` / `response.incomplete`, ignoring `function_call` items.
5. **Streamed hallucinations remain in transcript**: `server/degen/router.ts:340-346` streams every delta directly to the client; if `postProcessReply()` (`agent.ts:325`) returns `passed: false`, the client already rendered the unverified deltas.
6. **Non-durable escalation & weak task state**: `server/degen/agent.ts:169-177` only logs a trace string for `escalate_to_admissions`; `shared/degen.ts:70-80` has no `escalations` or `tasks` collection.
7. **Missing 20-prompt eval & 4-metric demo display**: No `eval` script exists in `package.json`; `Workspace.tsx:91-175` does not surface `{ttft_ms, retrieval_ms, tool, chunk_id}` together.
