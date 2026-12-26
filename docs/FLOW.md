# Degen Drive user flow

## Operator flow

1. Open `/` and wait for the isolated workspace state.
2. Select a synthetic caller from the callback queue.
3. Start a browser callback. The queue and conversation show the selected caller and elapsed session state.
4. Ask about fees, scholarships, or demo timing by typing. Optionally use the microphone after permission, or enable agent audio.
5. Inspect the source receipt, mode, retrieval label, and action trace.
6. Edit and save timing, budget, or language in caller memory.
7. Press Interrupt. The caller becomes interrupted and the transcript and next step are retained.
8. Resume the same caller. The conversation continues from the saved state.
9. Select an allowed slot and press the explicit confirmation control. The internal booking and draft appear in Activity & bookings.
10. Open Evidence to inspect the three theme proofs and export JSON. Open Settings to inspect connection readiness.

## Guided sample

The guided sample demonstrates a NEET grounded question, remembered preference, interruption, resume, and internal booking. The UI allows the user to stop the guide. Each completed mutation saves progress. Canonical caller `priya` and slot `Thu 4:00 PM` now agree throughout the app; the former mismatch is resolved. The isolated browser test verified recovery and repeat-run booking idempotency. See `VERIFICATION.md` for the current evidence and remaining live-integration limits.

## Page map

| Route | Purpose |
|---|---|
| `/` | Callback queue, conversation, voice controls, memory, trace, and booking control. |
| `/callers` | Search synthetic caller memory and edit preferences or resume a caller. |
| `/knowledge` | Search and filter seeded NEET/JEE/shared records and inspect source receipts. |
| `/activity` | View internal bookings, drafts, and decision history. |
| `/evidence` | View three theme proofs, receipts, export, and source links. |
| `/settings` | View Moss, workspace persistence, browser voice, and external-action readiness. |

## Empty and degraded states

The workspace shows loading, request error, no matching caller, no matching knowledge, no history, no receipts, no live Moss proof, memory-only persistence, unavailable browser voice, and unconnected external actions. These states are part of the product truth and must remain visible in a judge walkthrough.
