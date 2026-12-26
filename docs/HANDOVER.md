# Degen Drive handover

The active project is `/home/ubuntu/degendrive`, a managed React/TypeScript app with Express APIs and MySQL workspace snapshots. The old `/home/ubuntu/degen-drive` Python app is preserved, not the runtime.

## What is ready

Six stable routes: `/`, `/callers`, `/knowledge`, `/activity`, `/evidence`, `/settings`. The focused operator interface includes browser voice controls, an actual elapsed callback timer, caller-specific memory, grounded transcripts, interruption/resume, explicit internal booking, message drafts and decision traces. The guided flow uses canonical IDs `priya`, `rahul`, `sneha` and slots `Thu 4:00 PM`, `Sat 4:00 PM`; the old identifier mismatch is resolved.

Typecheck and production build passed. An isolated MySQL/Express/Playwright flow passed guided callback/recovery, idempotent booking, preference persistence after reload, all six routes, caller/course separation, and mobile navigation with no unhandled browser errors. Final targeted backend tests and refreshed visual checks are recorded in `VERIFICATION.md`.

## Truth and remaining setup

Only synthetic contacts/institute records. Browser speech requires support, HTTPS and permission; actual microphone/speaker behavior remains a physical-environment check. Phone-network calls, external calendars and WhatsApp are not connected. Bookings are saved internally, messages are drafts, `externalDelivery=false`.

No live Moss credential/index/receipt has been verified. Local mode has null TTFT. Live TTFT is measured to the first nonempty streamed text token; retrieval is from `X-Moss-Retrieve-Ms`. `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY`, `MOSS_INDEX` (default `institute`) belong in protected settings. `MOSS_INDEXES` is a legacy alias only if supported by the adapter. Database mode uses `DATABASE_URL`; explicit `DEGEN_STORAGE=memory` is not durable.

A browser-held token is hashed for snapshot isolation; it is not authenticated production tenant security. No real PII until access, retention and deletion controls exist. Publication, public repository/submission, real Moss proof and backup recording remain separate from a saved Preview version. Verify the official form's allowed theme choices; capabilities combine all three themes but multi-track entry is not assumed.

## Commands and tests

`pnpm dev`, `pnpm check`, `pnpm test`, `pnpm build`, `pnpm start`, `pnpm db:migrate`. Use isolated database testing, not shared-data mutation. The migration helper requires database name `webdev_migration_test`. `scripts/verify-ui.py` requires `MANUS_WEBDEV_TEST_ACTIVE=1` and `MANUS_WEBDEV_TEST_BASE_URL`; screenshots are under `/home/ubuntu/degen-drive-verification`.

Read `BRAIN.md`, `PRD.md`, `CONSTRAINTS.md`, root `architecture.md` / `requirements.md`, then `RESOURCE_AUDIT.md` and `VERIFIED_SOURCES.md`. The source audit explicitly distinguishes material applied from large link libraries screened. Do not restore the old fabricated nine-second/142ms/7ms claims or unsupported conversion/revenue numbers.
