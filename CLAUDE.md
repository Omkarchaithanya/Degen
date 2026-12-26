# Degen Drive repository guidance

## Current project

This repository contains the active Degen Drive app: React 19/TypeScript/Vite client, Express API, Drizzle/MySQL snapshot persistence, and shared contracts in `shared/degen.ts`. The old Python project at `/home/ubuntu/degen-drive` is not the active runtime.

Read `requirements.md`, `architecture.md`, and `docs/BRAIN.md` before changing Degen behavior. Read the relevant implementation file before describing or changing a route. Keep docs aligned with `server/degen/router.ts`, `server/degen/domain.ts`, `server/degen/moss.ts`, `server/degen/persistence.ts`, and the client Degen components.

## Truth rules

Use synthetic-data language. Browser speech is optional and is not a phone call. Booking is an internal persisted record with a draft; calendar and WhatsApp are not connected. Moss keys are server-only. TTFT is dispatch-to-first-nonempty-text-delta, and retrieval comes only from `X-Moss-Retrieve-Ms`. Local mode has null TTFT. Never add unsupported conversion, revenue, speed, deadline, or winning claims.

Do not use generated sandbox code as the action implementation. Keep actions typed, narrow, validated, explicitly confirmed where needed, and visible in the trace. Unknown knowledge must escalate rather than guess.

## Documentation ownership

The parent owns `README.md` and `docs/RESOURCE_AUDIT.md`. Do not overwrite either without explicit coordination. The owned project brain docs are in `docs/`; keep their present/missing distinction and do not add test counts or pass claims until the parent/backend owner verifies them.

## Verification

The package scripts are `pnpm check`, `pnpm test`, `pnpm build`, `pnpm db:push`, and `pnpm db:migrate`. Use isolated database and browser workspaces for persistence and interaction checks. Do not commit or push unless explicitly requested. Protect credentials and do not place them in source, chat, exports, or screenshots.
