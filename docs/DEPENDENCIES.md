# Degen Drive dependencies

## Runtime dependencies

| Layer | Current dependency | Use |
|---|---|---|
| UI | React 19, React DOM, TypeScript, Vite | Client rendering and build. |
| Routing | Wouter | Browser route selection for the six pages. |
| Server | Express, Node HTTP, `tsx`/esbuild | API and development/production serving. |
| Persistence | Drizzle ORM, `mysql2`, MySQL | Versioned JSON workspace snapshots and existing user schema. |
| Validation/UI | Zod and existing component libraries | Existing application foundation; Degen request validation is implemented in the router. |
| Verification | Vitest, TypeScript compiler, Vite build | Typecheck, tests and build passed; isolated DB/SSE checks passed. See `VERIFICATION.md`. |

The authoritative package versions and scripts are in `package.json`. The existing tRPC/auth infrastructure remains in the server but the Degen anonymous demo API uses its own session header.

## Protected settings

- `DATABASE_URL`: enables the MySQL snapshot path unless `DEGEN_STORAGE=memory`.
- `DEGEN_STORAGE=memory`: explicitly selects process-memory snapshots for local isolation.
- `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY`: enable the server-side Moss request.
- `MOSS_INDEX`: sent as `X-Moss-Indexes`; the current default is `institute`. `MOSS_INDEXES` is a legacy alias where supported.
- `PORT`: Express listen port, defaulting to `3000`.
- `MANUS_WEBDEV_TEST_ACTIVE`: gates the isolated database test.
- `MANUS_WEBDEV_TEST_BASE_URL`: gates the isolated full-stack test.

Keys must be entered through protected project settings. Do not put them in browser code, chat, Git, exported evidence, or screenshots.

## External setup still required

A real Moss proof needs credentials, a real index containing the current course records, a live stream, and a preserved evidence export. A database-backed proof needs a reachable MySQL instance and migrations. Official registration needs the event form and its allowed theme selection. Calendar and WhatsApp would need separately authorized adapters; they are not current dependencies.

## Local commands

Use `pnpm check`, `pnpm test`, `pnpm build`, and `pnpm db:migrate`. Replay checked-in migrations in an isolated environment for verification; do not use `db:push` or the shared database as a test substitute. `VERIFICATION.md` records actual outcomes and environment boundaries.
