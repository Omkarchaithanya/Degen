---
name: moss-inference-pipeline
description: >-
  Guide for working on Moss Fastlane-1 streaming, index syncing, and
  Moss-native server-side tool execution in server/degen/moss.ts and
  server/degen/agent.ts.
---

# Moss Inference Pipeline Skill

Use this skill when modifying Moss API calls, index syncing, or TTFT/retrieval latency accounting.

## Key Files
- [server/degen/moss.ts](../../../server/degen/moss.ts)
- [server/degen/agent.ts](../../../server/degen/agent.ts)
- [server/degen/router.ts](../../../server/degen/router.ts)

## Rules & Patterns
1. **Endpoint & Auth**: `POST https://inference.moss.dev/v1/responses` with `Authorization: Bearer ${MOSS_PROJECT_ID}:${MOSS_PROJECT_KEY}`, `model: "moss/fastlane-1"`, `stream: true`.
2. **Colocated Retrieval**: Pass `indexes: [mossIndexName()]` in the JSON body and `X-Moss-Indexes` in headers. Send the clean user question in `input` and caller memory/instructions in `instructions`.
3. **Index Sync**: `syncMossIndex(workspaceKnowledge(workspace))` runs on router startup and on `POST /knowledge` / `DELETE /knowledge/:id` when Moss credentials are configured.
4. **Moss-Native Tools**: Declare only `check_demo_slots` and `escalate_to_admissions` in `MOSS_TOOLS`. Never declare `retrieve_knowledge` on the Moss hot path. Validate tool arguments with Zod (`CheckSlotsSchema`, `EscalateSchema`) inside `executeMossTool()` with a 3-round / 15s deadline.
5. **Timing Honesty**:
   - `ttftMs`: `performance.now() - requestStartedAt` (user-perceived TTFT from `POST /turn` start to first SSE delta).
   - `providerTtftMs`: upstream dispatch to first `response.output_text.delta`.
   - `retrievalMs`: parsed strictly from `X-Moss-Retrieve-Ms` (`null` if absent).
