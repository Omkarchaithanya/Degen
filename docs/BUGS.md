# Degen Drive known bugs and gaps

## Resolved integration defects

Caller IDs are now `priya`, `rahul`, `sneha`; demo slots are `Thu 4:00 PM` and `Sat 4:00 PM`. These values agree in the domain, frontend and isolated UI test. The previously documented `priya-sharma` / `Thursday 4:00 PM` mismatch is retired.

The frontend synchronizes its state reference between consecutive guided steps, keeps the preference dialog open on failed saves, and renders the latest trace events. The isolated browser flow passed guided callbacks, interruption/resume, booking idempotency, preference persistence, all six routes, caller/course separation and mobile navigation without unhandled browser errors. Final backend changes and their targeted checks are recorded in VERIFICATION.md rather than guessed here.

The refreshed UI run exposed a changing accessible navigation name: the queue badge became part of the callback link label. Explicit navigation labels and selected-page semantics now prevent that drift, including collapsed tablet navigation. Closed mobile navigation is inert and hidden from accessibility tools; Escape and breakpoint changes close it. The recovery badge now recognizes the backend's actual saved-conversation restoration event. The final regression outcome belongs in VERIFICATION.md.

## Live Moss proof is absent

No live credentials/index/receipt have been verified. Local rules leave TTFT null; local processing is not model latency. A valid streaming implementation alone does not establish the under-200ms submission requirement.

## Production identity boundary is absent

A high-entropy browser-held token scopes synthetic snapshots. It is not production login, team sharing or authenticated tenant authorization. Do not introduce real PII/customer bookings without access, retention and deletion controls.

## Browser voice remains environment-dependent

Speech recognition and synthesis require browser support, HTTPS and permission. Typed fallback and error states exist; physical microphone and speaker operation cannot be certified by headless tests.

## External adapters are not connected

Real telephone calls, calendar events and WhatsApp delivery are disabled. Bookings are saved internally; message text is a draft and `externalDelivery` remains false.

## Verification environment note

The isolated migration helper requires database name `webdev_migration_test`. An initial differently named setup refused before migrations/tests ran. The corrected isolated run passed. Do not substitute the shared managed database for destructive tests.
