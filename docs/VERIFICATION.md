# Degen Drive verification

Verified 26 December 2026 against the active project `/home/ubuntu/degendrive`. This is the React/TypeScript + Express rebuild, not the preserved Python/single-HTML project.

## Engineering results

| Check | Outcome | Scope |
|---|---|---|
| `pnpm check` | Passed | Latest TypeScript source, including responsive navigation. |
| `pnpm test` | 133 passed; 2 intentionally skipped | Includes `server/degen/rag.test.ts` (4-step streaming RAG engine); the two database/server-context tests run separately below. |
| `pnpm build` | Passed | Vite frontend and bundled Express production entry point. |
| Empty-database migration replay | Passed | Checked-in migrations applied to isolated `webdev_migration_test`, not shared-data test writes. |
| Isolated snapshot persistence | Passed | MySQL snapshot round-trip through the persistence adapter. |
| Isolated full-stack HTTP/SSE | Passed | Real Express handlers, streamed turns and database workspace state. |
| Latest isolated browser flow | Passed: 5 check groups; no unhandled browser errors | Real Chromium interaction with an isolated Express/MySQL environment. |
| Managed Preview readiness | Passed | `/api/health` returns OK; `/manus-routes.json` returns JSON for all six routes. |
| Branding | Verified | Committed relative PNG path in `app.config.ts`; valid 512×512 icon. |

The production build emits non-fatal advisories for the platform configuration script and a JavaScript chunk above 500 kB. Chunk splitting is a later optimization; no build failure is hidden.

## Browser behavior exercised

The latest run verified all six 21st.dev tri-agent UI instruments (`agents-odyssey-ascii`, `ascii-voice-orb`, `glyph-mound-voice-input`, `particle-agent`, `agent-plan`, `ai-agent-pipeline`), live 4-step RAG receipt telemetry (`4/4 post-checks` guardrail badge, hybrid score, semantified budget fit, and persisted `rag` fields), and the interactive `/knowledge` Hybrid RAG Retrieval Inspector (`POST /api/degen/rag-inspect` decomposing compound queries, joining live seat/budget state, scoring hybrid retrieval, and routing the Action Layer). It completed the guided NEET callback, interruption/resume, explicit internal booking, and a repeat run without duplicate bookings. Budget edits remained after a page reload. Caller memory, knowledge filtering/empty results, activity, evidence and integrations opened through real navigation. Switching to Rahul produced the JEE fee without NEET leakage, and the local receipt kept TTFT null.

Navigation has stable accessible names independent of the queue badge, selected-page semantics and collapsed-label tooltips. The evidence page recognized recorded recovery. At a 390-pixel viewport, the closed sidebar was fully outside the workspace, hidden from accessibility tools and inert. The menu opened, closed with Escape, reopened and navigated successfully. The page had no horizontal overflow.

Desktop standby, desktop booked, and mobile screenshots were captured and visually inspected. Visual QA caught and resolved standby orb-to-heading overlap, standby mound placeholder clipping, and narrow action-node text wrapping before final verification. The final mobile screenshot has no sidebar overlay or horizontal overflow. The booked desktop view displays the latest execution steps in order and labels the booking as internal. Physical audio is not inferred from these images.

## Backend regressions covered

The persistent tests cover canonical callers `priya`, `rahul`, `sneha`; exact allowed slots `Thu 4:00 PM`, `Sat 4:00 PM`; empty initial history; course separation; fee, batch, refund and address grounding; unknown-topic escalation; connected-state guards; explicit booking confirmation; idempotency and capacity; persisted blocked traces; preference clearing; interruption/resume; SSE/timing parsing; and the 4-step streaming RAG engine (`server/degen/rag.test.ts`: live preference/budget semantification, compound query decomposition, course-filtered hybrid retrieval, scoped LRU cache, Action Layer routing, and 4-point post-processing guardrails).

Callback `lastContact` represents the callback start, not every message. Moss uses the official Responses stream, a 15-second timeout, server-only keys and `MOSS_INDEX` with default `institute` (legacy `MOSS_INDEXES` accepted). Local retrieval is measured around the knowledge lookup. Local TTFT remains null.

## Reproduction

```sh
pnpm check
pnpm test
pnpm build

manus-webdev-test run --empty-db --db webdev_migration_test \
  --setup 'node /home/ubuntu/skills/webdev/scripts/migrate-isolated.mjs' \
  -- pnpm exec vitest run server/degen/degen.persistence.test.ts

manus-webdev-test run --empty-db --db webdev_migration_test \
  --setup 'node /home/ubuntu/skills/webdev/scripts/migrate-isolated.mjs' \
  --server 'pnpm dev' \
  -- pnpm exec vitest run server/degen/degen.e2e.test.ts

PYTHONUNBUFFERED=1 manus-webdev-test run --empty-db --db webdev_migration_test \
  --setup 'node /home/ubuntu/skills/webdev/scripts/migrate-isolated.mjs' \
  --server 'pnpm dev' --strip-env MOSS_PROJECT_ID,MOSS_PROJECT_KEY \
  -- python3 scripts/verify-ui.py
```

The latest browser run used an ephemeral isolated database and server. Their ports are not reusable app URLs. The managed app migration was applied only after isolated success; no acceptance-test rows were written to the shared database.

## Intermediate failures

An initial isolated setup used the wrong database name and refused before migrations/tests ran. A later UI rerun failed when an exact navigation locator encountered the changing queue badge in the accessible name. Explicit labels fixed that defect; the subsequent complete affected UI run passed. The final result is based on that exit-zero run, not a stale result file.

## Remaining checks and integrations

Live Moss credentials, a populated remote index and real streamed latency receipts are absent. No sub-200ms Moss result or provider retrieval target is claimed. Physical microphone/speaker operation, browser permission behavior across devices and a complete accessibility audit remain to be performed.

Real phone calls, external calendar events and WhatsApp delivery are unconnected. Bookings are synthetic internal records and messages are drafts. Production tenant authentication, consent, retention and deletion controls are not implemented. Public demo publication, public repository/submission, official theme selection and a backup recording remain submission work. Saving the managed version does not complete those steps.
