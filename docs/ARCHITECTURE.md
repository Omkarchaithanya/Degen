# Degen Drive architecture

## Runtime shape

The browser is a React 19/Vite client. `client/src/pages/Home.tsx` owns the shared shell, navigation, modal editing, and page selection. Degen UI components live under `client/src/components/degen`. The client calls `/api/degen/*` directly and uses SSE for turns.

Express parses JSON, exposes `/api/health` and platform config, mounts the Degen router at `/api/degen` before Vite/static handling, then mounts OAuth, tRPC, and the development or production frontend. This registration order keeps the Degen endpoints from being swallowed by the frontend catchall.

## Workspace state

`Workspace` contains `activeCallerId`, three synthetic callers, bookings, action trace, and activity. Each caller contains status, preferences, messages, next step, attempts, and last contact. `StateResponse` adds seeded knowledge, allowed slots, and runtime flags. The snapshot is version 1 JSON in `degen_snapshots`, keyed by the SHA-256 hash of `X-Degen-Session`.

`DegenStore` selects database mode when `DATABASE_URL` is present and `DEGEN_STORAGE` is not `memory`. It selects process memory otherwise. A missing database after database mode was requested throws. Reads create an in-memory or database-default workspace without fabricating prior history.

## Turn path

1. The client sends a session header and text to `POST /api/degen/turn`.
2. The router validates the session and body, requires the selected caller to be connected, and appends the caller message.
3. `courseKnowledge` selects relevant course-filtered fee, batch, demo, refund or address records. Unknown topics produce no sources and escalate.
4. Moss is attempted only when credentials and matching sources exist. The stream emits deltas as SSE.
5. A failed Moss call uses the deterministic local reply and marks the receipt `fallback`.
6. The router appends the agent message, receipt, trace, activity, and next step, saves the snapshot, and emits a `complete` event.

## Action path

Booking is separate from a turn. The route requires a connected caller, checks the allowed slot and explicit confirmation, records a capacity read, returns an existing identical booking when present, persists a blocked trace for a second synthetic NEET booking, or saves a new internal booking and message draft. External delivery remains false.

## Voice boundary

`useVoice` uses browser `SpeechRecognition` or `webkitSpeechRecognition` for user-started input and `speechSynthesis` for optional agent output. It reports unsupported-browser and permission errors. The typed composer remains the reliable path. No phone network or SIP adapter is present.

## Measurements

Moss dispatch time begins immediately before the upstream request. TTFT is set at the first nonempty `response.output_text.delta`. Retrieval is parsed from `X-Moss-Retrieve-Ms`. Processing subtracts reported retrieval time from elapsed request time. Local receipts leave TTFT null and label lookup/processing as local.

## Source files

- Contract: `shared/degen.ts`
- Domain and seeds: `server/degen/domain.ts`
- HTTP API: `server/degen/router.ts`
- Moss path: `server/degen/moss.ts`
- Snapshot store: `server/degen/persistence.ts`
- Database table: `drizzle/schema.ts`
- Client API/SSE: `client/src/lib/degen.ts`
- Client state: `client/src/components/degen/useDegen.ts`
