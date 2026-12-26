# Degen Drive constraints

## Truth and evidence

- Synthetic institute records are the only seeded facts. They are not real admissions documents.
- A local response is deterministic typed logic. It is not an LLM response and must be labelled local.
- `ttftMs` is null unless a live Moss stream emits a nonempty text delta. Local lookup and processing timings must not be presented as model TTFT.
- Retrieval timing is read only from `X-Moss-Retrieve-Ms` on a Moss response. There is no fabricated 142 ms, 7 ms, or nine-second proof.
- The project has no verified `+391%` conversion claim or `₹30,000–₹1,50,000` revenue claim. Those figures stay out of product and submission copy.
- No guarantee of selection, winning, conversion, revenue, or a response deadline is allowed.

## Data and identity

- The browser stores a high-entropy workspace token in `localStorage` under `degen-drive-workspace-v3`.
- Requests require a valid `X-Degen-Session` value. The server stores its SHA-256 hash, not the raw token.
- Snapshots are anonymous and scoped to that hashed token. They contain synthetic callers, preferences, messages, bookings, activity, and trace.
- Do not place real PII, credentials, or production tenant data in this demo.
- Production customer accounts, authorization, tenant controls, deletion policy, and transcript retention policy require separate design and tests.

## Runtime and integration

- The runtime is React 19, TypeScript, Vite, Express, Drizzle, MySQL through `mysql2`, and the existing tRPC/auth infrastructure.
- Browser speech requires a compatible browser, a secure context where required, and microphone permission. It is not telephony.
- Moss keys are server-only protected settings. They are not committed, placed in chat, or sent to the browser.
- Calendar, WhatsApp, and automatic social posting are disabled. Booking creates an internal record and a draft only.
- Missing database configuration is a memory-only mode. A configured but unavailable database is an error, not a silent saved success.
- The old Python app under `/home/ubuntu/degen-drive` is not the new runtime and must not be used as current architecture evidence.

## Action safety

- The action surface is typed and bounded: read course context, check allowed slots, require confirmation, persist an idempotent booking, and prepare a draft.
- Asking about a demo does not book it. The booking route requires `confirmed: true`.
- Unknown topics escalate. The agent must not invent fee, availability, booking, or external-delivery facts.
- Session mutations are serialized per hashed workspace to avoid concurrent snapshot races.

## Verification

Current engineering outcomes are in `VERIFICATION.md`: typecheck, tests, build, isolated database migration/persistence and full-stack SSE checks passed. Database/browser write tests use ephemeral isolated environments. No live Moss credential/index samples or physical microphone/speaker checks have been completed. After a material change, rerun affected checks and replace the recorded result rather than reusing an old pass.
