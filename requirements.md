# Degen Drive — requirements

## User goal

Build a working, creative, detailed web application for the Moss Inference Hackathon 2027, rather than another downloadable HTML mockup. Apply relevant supplied resources transparently; do not claim all linked sites or every webinar were consumed. Combine Voice AI, Personal Agents and Long-Horizon Agents within one useful admissions callback workflow, emphasizing the four judging priorities: **Speed, Action Layer, Usefulness, and Execution**. Implement the user's chosen 21st.dev agent UI paradigms—**Glyph Mound Voice Input**, **ASCII Voice Orb**, **Particle Agent**, **AI Agent Pipeline**, **Agent Plan**, and **Agents Odyssey ASCII terminal canvas**—driven by real workspace state rather than decorative placeholders. Carry the requested project brain/docs into the actual repository with current truthful status.

## Acceptance

1. Real React/TypeScript application with Express backend, database persistence and managed Preview, not a static showcase. Every nav item opens a working stable route.
2. Responsive operator workspace with cohesive ASCII/particle instrument visuals:
   - **Agents Odyssey ASCII** terminal signal banner framing the workspace and the four judging pillars (Speed, Action Layer, Usefulness, Execution) using live workspace state.
   - **ASCII Voice Orb** (4 states: idle, listening, thinking, speaking) driving the Voice AI live conversation strip.
   - **Glyph Mound Voice Input** (`glyph` / `dots` shimmering monospace mound with flying word particles) integrated into the conversation input stage alongside reliable typed input and quick replies.
   - **Particle Agent** (cursor-tracking particle persona switching across idle, listening, research, thinking, voice, review, analyse states) reflecting live agent activity.
   - **Agent Plan** (animated expandable multi-phase task plan with subtasks and assigned bounded tool/channel badges) reflecting real long-horizon progress and interruption checkpoints.
   - **AI Agent Pipeline** (animated request-flow graph from trigger → course retrieval → inference core → parallel bounded action fan-out, with live stats and scrolling execution log) driven by real receipts and traces.
3. Voice: optional user-started browser speech recognition and speech synthesis; honest support/permission errors and typed fallback. Never imply a real telephone call has occurred. Audio off by default.
4. Personal memory: each caller retains course, preferred time, budget/language and past turns. Edits persist and influence replies. No fabricated past bookings.
5. Long-horizon: interrupt and resume same caller, restoring transcript/decisions/next step; switching callers never mixes their state. Persist reload and backend restart via database.
6. Booking: questions about a demo only propose it; explicit confirmation or confirm UI action performs idempotent internal booking for allowed slots with availability checks. Stored outcomes and message drafts, not fake external delivery. Trace includes actual statuses/read-write types and policy decision.
7. Live agent (no hardcoded answers): every turn is planned/answered by a live model — Moss Fastlane when `MOSS_PROJECT_ID`/`MOSS_PROJECT_KEY` are set, otherwise the built-in LLM (`gpt-6-luna`, real tool-calling: retrieve/check-slots/escalate executed server-side). Deterministic local rules run ONLY if all model providers fail and are labelled `mode: "local"` in the receipt. Moss TTFT/retrieval come from the stream/header only; non-streaming LLM turns report full processing time, never a fabricated TTFT. Under-200ms Moss proof remains unverified until real Moss credentials/index and live samples exist.
8. One-click guided sample flow that a judge can stop, inspect and repeat without duplicates; includes grounded course answer, question, interruption/resume and explicit internal booking. Demo label remains visible.
9. Caller directory, knowledge search/course filter, activity/booking history, evidence export, integrations/readiness views operate on actual workspace data. Users can add/remove their own callers and knowledge records and edit demo slots at runtime (labelled sample seeds vs "Your record"); added knowledge is retrieved on the next turn without redeploy. All three theme proofs are shown in the evidence view.
10. Honest resource map listing every supplied file and distinction between screened library vs read/applied source. Official event/Moss/Embarko sources plus PDF and relevant agent/action patterns applied; no unrelated Web3 features added just because a list exists.
11. Brain docs, README, architecture, decision flow, handover, checklist, bugs, roadmap/rollback, dependencies, defense and API contract updated to actual app. No unsupported conversion statistics, fabricated tests or blanket 'finished' status.

## Boundaries

Labelled sample seed institute facts/contact roster; user-added workspace records/callers are real runtime data. Real telephony, external calendar, WhatsApp delivery, production user/tenant security and measured live Moss latency are not done unless independently integrated and verified. Browser microphone needs secure context, permission and compatible browser; physical audio cannot be fully verified in a headless environment. Hackathon entry/winner guarantee is not promised. Credentials go through protected configuration, not chat/source/Git.
