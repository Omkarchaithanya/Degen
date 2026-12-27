# Degen Drive

**The admissions callback workspace that remembers the next step.** Built for the Moss Inference Hackathon 2027, with Voice AI, Personal Agents and Long-Horizon Agents combined in one callback-to-booking workflow.

This is a React/TypeScript application with an Express backend and durable database workspace—not a downloadable single-page mockup. Every turn is handled by a live model (Moss when configured, otherwise the built-in LLM with real tool-calling); answers are generated from retrieved workspace knowledge, never from canned templates. Sample seed records/callers are labelled as samples — records and callers you add in the UI are real runtime data retrieved on the next turn. It does not place real phone calls, create external calendar events or deliver WhatsApp messages.

## Run

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
# http://localhost:3000; PORT can override it

pnpm check
pnpm test
pnpm build
pnpm start
```

The managed project supplies its database through `DATABASE_URL`. Standalone development needs a compatible MySQL database and the checked-in migrations. A browser-generated access token scopes each demo workspace; do not share it or use the anonymous demo for real customer information. The database persists transcripts, caller preferences, decisions and internal bookings. If persistence is unavailable, the app reports it instead of pretending memory is durable.

## The working flow

Open Callback workspace. Pick a caller (three labelled samples, or add your own) and ask anything in your own words — the live planner chooses tools, retrieves from the workspace knowledge base, and the model answers from those facts. Add your own institute facts on the Knowledge page and ask about them immediately. Inspect source/tool receipts on every message. Edit timing, budget or language in Caller memory. Interrupt the call, then resume the same caller: history and next steps are recalled. Choose an allowed slot and explicitly confirm a free demo. The internal booking and message draft appear in Activity & bookings. No external action is claimed.

“Run guided demo” exercises a sample callback, grounded answers, remembered preferences, interruption/resume and a confirmed internal booking. Repeating it does not create duplicate bookings for the same caller/course/slot. The phone surface is a browser simulation; elapsed state timing is real, not a fabricated nine-second promise.

## Three themes, one product

| Theme | Working capability | Boundary |
|---|---|---|
| Voice AI | Optional user-started browser speech input and synthesis through the live conversation surface | HTTPS, browser support and microphone permission required; no telephony adapter |
| Personal Agents | Caller-specific course, timing, budget, language and transcript memory influences replies; callers you add get their own memory | Sample profiles are labelled; not a production multi-tenant customer service |
| Long-Horizon Agents | Persistent state, decision history, booking and interruption recovery | External calendar and messaging adapters not connected |

If the hackathon form allows only one primary theme, Long-Horizon Agents is the clearest fit. Combining capabilities does not establish permission to enter multiple tracks.

## Live agent brain and honest latency

Provider order, per turn: **Moss Fastlane** (`https://inference.moss.dev/v1/responses`, model `moss/fastlane-1`, `stream: true`, `X-Moss-Indexes`, bearer `project_id:project_key`) when `MOSS_PROJECT_ID`/`MOSS_PROJECT_KEY` are configured; otherwise the **built-in LLM** (`gpt-6-luna` by default, override with `DEGEN_LLM_MODEL`) doing real tool-calling — the model plans `retrieve_knowledge` / `check_demo_slots` / `escalate_to_admissions` calls, tools execute server-side against your workspace, and the model answers from the results. Only if every model provider fails does the app use deterministic local rules, and the receipt then says `mode: "local"` explicitly. There is no template-answer path in normal operation.

Latency honesty: Moss TTFT is measured to the first non-empty streamed delta and retrieval comes only from `X-Moss-Retrieve-Ms`. The built-in LLM model used here reports `supports_streaming=false`, so its turns report full processing time (`mode: "llm"`), never a fabricated TTFT. The Evidence page exports actual receipts per turn (brain, plan, retrieval, processing). There are no hardcoded 142 ms/7 ms figures and no claim that the <200 ms submission requirement has already been achieved — that needs real Moss credentials and measured samples.

Knowledge: 7 labelled sample seed records ship with the app. Anything you add on the Knowledge page (`POST /api/degen/knowledge`) is retrieved live on the next turn; you can delete your records and edit demo slot labels (`POST /api/degen/slots`). Callers work the same way (`POST /api/degen/callers`).

Current source setup: [Moss quickstart](https://docs.moss.dev/docs/start/inference-quickstart), [streaming](https://docs.moss.dev/docs/inference/streaming), [retrieval timing](https://docs.moss.dev/docs/inference/retrieval).

## Architecture and resources

`client/src/components/degen/` contains the workspace, voice controls, shared primitives and supporting pages. `server/degen/` contains the state machine, persistence, bounded action execution and Moss adapter. `shared/degen.ts` is the typed API contract. Existing Express/tRPC infrastructure remains in place.

The design uses a matte dark instrument-style application shell, a lime split-return mark, cyan telemetry and violet memory. Stable views: `/`, `/callers`, `/knowledge`, `/activity`, `/evidence`, `/settings`.

The [resource audit](docs/RESOURCE_AUDIT.md) covers every supplied file, distinguishing material read/applied from large libraries screened—not every linked site was researched. The hackathon playbook shaped one judge-visible flow; Anthropic shaped simple bounded workflows; Cloudflare Code Mode shaped typed narrow actions (not a claim of model-generated sandbox code); Moss execution research shaped checkpoints and visible verification. Embarko was reviewed as a deployment option, not installed as the runtime. The app is delivered through the managed project Preview; publication is separate.

Read [the project brain](docs/BRAIN.md), [architecture](architecture.md), [requirements](requirements.md) and [handover](docs/HANDOVER.md) before extending it.

## Still required before submission

A real Moss project/index and measured live Moss receipts (the <200 ms TTFT proof); confirmed public demo publication; public repository/submission steps; and a recorded backup. Real telephony/WhatsApp/calendar and production privacy/authentication need additional integration. Browser voice support and labelled sample records must never be represented as live production evidence. No hackathon outcome is guaranteed.
