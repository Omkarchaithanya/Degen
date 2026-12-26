# Degen Drive verification checklist

Status: 26 December 2026. Evidence, commands and environment details are in `VERIFICATION.md`.

## Verified product path

- [x] Fresh workspace shows synthetic-data and local-mode labels.
- [x] All six stable routes open through navigation.
- [x] Guided callback, interruption/resume and explicit internal booking complete.
- [x] Repeating the guided booking does not create a duplicate.
- [x] NEET/JEE answers and caller transcripts remain separated.
- [x] Batch, refund and address grounding and unknown-topic escalation pass backend regressions.
- [x] Budget edits persist after a page reload; preference updates/clearing pass backend checks.
- [x] Snapshot persistence and full-stack Express/SSE behavior pass in isolated environments.
- [x] Confirmation, allowed slots, capacity rejection and persisted blocked traces pass backend tests.
- [x] Evidence shows recorded recovery and no live Moss proof in local mode.
- [x] Local TTFT is null; local lookup is not labelled provider latency.
- [x] Latest action steps render in execution order.
- [x] Navigation names are stable with queue counts and selected-page semantics.
- [x] Mobile sidebar is fully hidden/inert when closed; Escape and navigation work without horizontal overflow.
- [x] Desktop/booked/mobile screenshots are captured and inspected; no unhandled browser errors in the final run.
- [ ] Manually inspect a downloaded browser evidence JSON file.
- [ ] Broader caller-search, keyboard and accessibility audit across browsers.

## Engineering

- [x] `pnpm check`.
- [x] `pnpm test`: 129 passed; the 2 context-gated tests passed in their separate isolated runs.
- [x] `pnpm build`.
- [x] Checked-in migration replay from an empty isolated database.
- [x] MySQL snapshot round-trip.
- [x] Isolated full-stack HTTP/SSE test.
- [x] Final affected Playwright UI regression.
- [x] Managed health and six-route JSON manifest.
- [x] Canonical IDs, allowed slots and Moss index variable reconciled in documentation.
- [x] Branding PNG and literal project-relative configuration verified.

## Physical voice and wider environment checks

- [ ] Test a real microphone in a compatible secure browser.
- [ ] Test speech synthesis through physical speakers/headphones.
- [ ] Exercise allowed/denied/unsupported speech permissions across devices.
- [ ] Exercise configured-but-unavailable database UI and memory-only deployment UI separately.

## Live Moss and submission

- [ ] Supply `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY` through protected settings.
- [ ] Populate remote index `institute` or set `MOSS_INDEX` to a populated index.
- [ ] Preserve real streaming receipts with model, index, sample count, network conditions and cache state.
- [ ] Measure TTFT and provider retrieval against official targets; do not substitute local timings.
- [ ] Publish the tryable demo and verify its intended public visibility.
- [ ] Prepare the public repository, official registration/submission and allowed theme selection.
- [ ] Record a backup demo.

## Production extensions

- [ ] Authenticated tenant access, consent, retention and deletion controls.
- [ ] Authorized real telephony integration.
- [ ] Authorized external calendar integration with delivery receipts.
- [ ] Authorized WhatsApp integration with delivery receipts.
