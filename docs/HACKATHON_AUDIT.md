# Degen Drive — Hackathon Technical Audit (`docs/HACKATHON_AUDIT.md`)

Audit date: 2026-12-28 | Workspace: `C:\Users\omkar\Degen`

## 1. Architecture & Request Lifecycle

- **Frontend**: React 19 + Vite (`client/src/pages/Home.tsx`, `client/src/components/degen/Workspace.tsx`, `Pages.tsx`, `useDegen.ts`, `client/src/lib/degen.ts`).
- **Backend**: Express (`server/_core/index.ts`) mounting `/api/degen` (`server/degen/router.ts`) before Vite/static catchall.
- **Persistence**: `server/degen/persistence.ts` (`DegenStore`) storing versioned JSON snapshots in MySQL (`drizzle/schema.ts:31-36`, `degen_snapshots`) keyed by SHA-256 of `X-Degen-Session`, with `memory` fallback when `DATABASE_URL` is unset or `DEGEN_STORAGE=memory`.
- **Current `/api/degen/turn` lifecycle**:
  1. `router.ts:289-307`: validates `X-Degen-Session`, loads `DegenStore`, extracts preferences, runs `buildStructuredJoin` + `retrieveHybridRag` (local trigram RAG).
  2. `router.ts:322-347`: calls `generateAgentReply` (`agent.ts:313-390`).
  3. `agent.ts:346-352`: if `MANUS_API_URL` & `MANUS_API_KEY` are set, calls `planWithLLM` (blocking non-streaming LLM call) **before** Moss.
  4. `agent.ts:355-369`: calls `streamMossReply` (`moss.ts:43-127`) if `MOSS_PROJECT_ID` & `MOSS_PROJECT_KEY` are set and `plan.sources.length > 0`.
  5. `agent.ts:325`: runs `postProcessReply` (`rag.ts:442-531`) after completion, but deltas were already emitted (`router.ts:341-343`).
  6. `router.ts:363-367`: persists `caller.messages` and `workspace` snapshot, emits SSE `complete`.

## 2. Strengths

- Clean session isolation via SHA-256 hashed `X-Degen-Session` and per-session `exclusive()` queue (`router.ts:15-70`).
- Explicit booking confirmation gate (`POST /api/degen/book` with `confirmed: true`, `router.ts:255-287`) with idempotency and NEET 1-seat capacity check.
- Honest local fallback (`mode: "local"`) when external providers are absent (`agent.ts:387-390`).
- Strong baseline test coverage (`135 passed, 3 skipped` in `vitest run`; `tsc --noEmit` passes).

## 3. Critical Bugs & Bottlenecks

| Area | Finding | File:Line |
|---|---|---|
| **Speed / TTFT** | `planWithLLM` blocks before `streamMossReply` | `server/degen/agent.ts:346-352` |
| **Speed / TTFT** | `dispatchAt` starts in `generateAgentReply`, excluding `router.ts` store load & local RAG | `server/degen/agent.ts:318`, `router.ts:289-321` |
| **Retrieval** | Local trigram RAG runs on every turn even when Moss is configured | `server/degen/router.ts:304` |
| **Retrieval** | Workspace knowledge (`seed` + `POST /knowledge`) is never synced to `MOSS_INDEX` | `server/degen/moss.ts`, `router.ts:404-439` |
| **Retrieval** | `streamMossReply` sends a fat JSON blob as `input` instead of a clean query | `server/degen/moss.ts:63-73` |
| **Receipt Honesty** | `receipt.retrievalMs` uses `input.localRetrievalMs` even in `moss` mode | `server/degen/agent.ts:331` |
| **Dead Code** | `RESPONSE_CACHE` in `rag.ts:57-91` is never called; `cacheHit` is hardcoded `false` | `server/degen/rag.ts:57-91`, `agent.ts:336` |
| **Action Layer** | `AGENT_TOOLS` not passed to `streamMossReply`; no Moss function-call loop | `server/degen/moss.ts:55-76` |
| **Hallucination / Stream** | Streamed deltas are not replaced in UI when `postCheck.passed === false` or fallback triggers | `server/degen/router.ts:341-343`, `useDegen.ts:154-159` |
| **Guardrails** | `postProcessReply` checks `DEGEN_KNOWLEDGE` only (ignores custom records) and `₹` only | `server/degen/rag.ts:461-505` |
| **Long-Horizon** | No durable escalation entity or task checkpoint state in `Workspace` | `shared/degen.ts:70-80`, `agent.ts:169-177` |
| **Verification** | No 20-prompt eval script; `agent.live.test.ts:37` asserts `plan.length >= 0` | `package.json`, `server/degen/agent.live.test.ts:37` |

## 4. Remediation Plan (Ordered)

1. Remove pre-Moss `planWithLLM` and local trigram RAG from the Moss hot path; measure end-to-end TTFT from `POST /turn` entry to first SSE delta.
2. Sync workspace knowledge into `MOSS_INDEX` on startup and `/knowledge` mutations; send `indexes` + clean query to Moss.
3. Implement Moss-native tool calling (`check_demo_slots`, `escalate_to_admissions`) with Zod validation, allowlist, and bounded loop.
4. Strengthen `postProcessReply`, add `replace` SSE event for stream-safe refusal replacement, and wire `RESPONSE_CACHE` for local deterministic mode (or honest `cacheHit`).
5. Add durable `escalations` and `tasks` state to `Workspace` and `DegenStore`.
6. Display `{ttft_ms, retrieval_ms, tool, chunk_id}` on the demo screen; add `scripts/eval.ts` (`pnpm eval`) with 20-prompt golden set.
7. Update `README.md`, docs, and add `.github/workflows/ci.yml`.
