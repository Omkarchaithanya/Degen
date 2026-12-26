# Degen Drive rollback and recovery

## If the demo path misbehaves

Stop the guided demo and inspect the visible guide state, active caller, trace, and activity. Reload the workspace before repeating a step. Export the current JSON snapshot first when the state is useful for diagnosis. Do not describe a failed external action as completed.

If a caller is left connected, use Interrupt or call `POST /api/degen/hangup` for the active caller. Resume the same caller only after confirming the saved transcript and next step. Switching callers is a recovery action only when the caller ID is intentional.

## If Moss fails

Leave the protected credentials in place, inspect the labelled fallback receipt, and continue with deterministic local rules. The fallback is a supported degraded mode. It is not live Moss evidence. Do not replace a null TTFT with a local duration or hide the provider error.

To disable the provider for a controlled local demo, remove or protect `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY` in the project settings. Keep the evidence page’s no-live-proof state visible.

## If persistence fails

If no database was requested, the UI must say memory only. If a database was requested but unavailable, treat the request as failed and repair the database or configuration. Do not copy a memory snapshot into a database and call it a restart-proof result without verification.

Before database maintenance, export the relevant workspace and preserve the current migration state. Apply schema changes with the project’s Drizzle migration workflow. Parent/backend owns any migration rollback and must verify it in an isolated database.

## If a code change needs reverting

Use the repository’s normal version-control review and checkpoint process. Revert only the change that introduced the regression. Keep `docs/RESOURCE_AUDIT.md` and the parent-owned `README.md` untouched unless their owners request a coordinated update. Re-run the pending checks after any revert; do not reuse old results as current evidence.
