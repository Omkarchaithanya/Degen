---
name: rag-and-guardrails
description: >-
  Guide for modifying the 4-step hybrid RAG engine, workspace-scoped response
  cache, postProcessReply guardrails, and SSE stream replacement in Degen Drive.
---

# RAG & Guardrails Skill

Use this skill when updating retrieval scoring, course isolation, refusal behavior, or SSE stream recovery.

## Key Files
- [server/degen/rag.ts](../../../server/degen/rag.ts)
- [server/degen/router.ts](../../../server/degen/router.ts)
- [client/src/lib/degen.ts](../../../client/src/lib/degen.ts)
- [client/src/components/degen/useDegen.ts](../../../client/src/components/degen/useDegen.ts)

## Rules & Patterns
1. **Stream Governance (Pre-Inference)**: `router.ts` masks raw phone/email PII via `maskPii()` and blocks adversarial overrides via `isPromptInjection()` before external inference or persistence.
2. **Fallback-Only Local RAG**: `retrieveHybridRag()` runs before inference only when `mossConfigured()` is false, or as a fallback if Moss fails/returns no hits.
3. **Course & Numeric Isolation**: `postProcessReply(caller, replyText, usedSources, corpus)` checks foreign-course numbers/timings across the full workspace `corpus`, verifies all `₹` currency amounts and duration claims (`days`, `hours`, `months`, `years`) against grounded sources, and rejects non-refusal replies when `sources.length === 0`.
4. **Stream Replacement**: When `postProcessReply` fails or Moss falls back mid-stream, `agent.ts` calls `input.onReplace?.(finalText)` which emits `{ type: "replace", text }` over SSE. `streamTurn` and `useDegen.ts` replace `pending.answer` instead of appending.
5. **Scoped Cache**: `RESPONSE_CACHE` is keyed by `workspaceScope` (`sessionHash` + `knowledge.length` + `slots`) and used only in deterministic `local` mode.
