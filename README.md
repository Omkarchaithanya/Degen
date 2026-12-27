<p align="center">
  <img src="docs/assets/readme-hero.png" alt="Degen Drive — the admissions callback agent that remembers the next step" width="100%">
</p>

<h1 align="center">Degen Drive</h1>

<p align="center">
  <strong>The admissions callback agent that remembers the next step.</strong><br>
  A live, tool-using agent for admissions callbacks — plan → retrieve → answer → confirm → remember.
</p>

<p align="center">
  <a href="#quickstart"><img alt="Quickstart" src="https://img.shields.io/badge/quickstart-2_min-blue?style=for-the-badge"></a>
  <a href="https://github.com/Omkarchaithanya/Degen/actions"><img alt="CI" src="https://img.shields.io/badge/tests-136_passing-brightgreen?style=for-the-badge"></a>
  <a href="#live-agent-brain"><img alt="Live agent" src="https://img.shields.io/badge/agent-live_LLM_tool--use-lime?style=for-the-badge"></a>
  <a href="#configuration"><img alt="Moss ready" src="https://img.shields.io/badge/moss-fastlane_ready-cyan?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="#why-degen-drive">Why</a> ·
  <a href="#see-it-in-30-seconds">Demo</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#live-agent-brain">Live brain</a> ·
  <a href="#api-at-a-glance">API</a> ·
  <a href="#configuration">Config</a> ·
  <a href="#project-layout">Layout</a> ·
  <a href="#contributing">Contributing</a>
</p>

---

> **Not a mockup. Not a script.**
> Every message you send is planned by a real model, answered from retrieved workspace facts, and receipted with the exact brain, tools, sources, and timings that produced it. Add your own caller or knowledge record and the agent uses it on the very next turn — no redeploy, no code edit.

## Why Degen Drive

Admissions teams lose enquiries in the gap between *missed call* and *followed up*. The caller asked about fees, the counsellor forgot the budget, the demo slot was never confirmed, and the next callback started from zero.

Degen Drive closes that loop in one workspace:

- **Voice AI surface** — browser speech in/out, with typed input always available.
- **Personal memory** — course, budget, language, timing, and full transcript follow each caller across interruptions.
- **Long-horizon execution** — interrupt, resume, inspect the decision trace, and confirm a booking with an explicit policy gate.

It was built for the **Moss Inference Hackathon 2027**, judged on **Speed · Action Layer · Usefulness · Execution**. Those four words are not decoration here — they are visible on every turn as receipts you can export.

## See it in 30 seconds

```text
You:      What is the NEET fee and scholarship? Also which demo slots are open?

Degen:    The NEET fee is ₹85,000, and scholarships range from ₹55,000 to ₹75,000
          depending on eligibility. The open demo slots are Thursday at 4:00 PM
          and Saturday at 4:00 PM. Which one would you like to choose?
          A slot is confirmed only when you press Confirm.

receipt:  mode=llm · brain="Live LLM · gpt-6-luna"
          plan: retrieve_knowledge → check_demo_slots
          sources: neet-fees, demo-slots
```

Ask something with no grounded record — *hostel, WiFi, laundry?* — and the agent escalates honestly instead of inventing an answer:

```text
Degen:    I don't have verified information on hostel availability, Wi-Fi, or laundry.
          A counselor will check those details and get back to you.
```

Then add a **Hostel & WiFi policy** record on the Knowledge page and ask again. The agent retrieves *your* record and quotes it. That is the whole point: **runtime data in, grounded answers out.**

## Quickstart

**Prerequisites:** Node.js 20+, `pnpm`, and a MySQL database (the managed project supplies `DATABASE_URL`; standalone dev needs your own).

```sh
git clone https://github.com/Omkarchaithanya/Degen.git
cd Degen

pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
# → http://localhost:3000  (PORT overrides)
```

Then open the Callback workspace, pick a caller (or add your own), and ask anything in your own words.

### Verify the build

```sh
pnpm check    # tsc --noEmit
pnpm test     # 136 passing · 2 skipped (live-model + persistence, opt-in)
pnpm build    # Vite client + bundled server → dist/
pnpm start    # production server
```

> The default test suite is hermetic: the external LLM service is isolated and the labelled local fallback is asserted. A separate opt-in live test proves the real planner/tool path when credentials exist — and is never presented as Moss TTFT proof.

## Live agent brain

No canned templates in normal operation. Each turn runs three stages:

```mermaid
flowchart LR
    A[Caller turn] --> B[Hybrid RAG<br/>course-filtered retrieval]
    B --> C{Live planner<br/>model tool-calling}
    C -->|retrieve_knowledge| D[(Workspace knowledge<br/>seed + your records)]
    C -->|check_demo_slots| E[(Live booking state)]
    C -->|escalate_to_admissions| F[Human counselor flag]
    D --> G[Answer generation<br/>facts from tools only]
    E --> G
    G --> H[Post-processing guardrails]
    H --> I[SSE stream + receipt<br/>brain · plan · sources · timings]
    I --> J[(Persisted conversation<br/>+ caller memory + trace)]
```

**Provider order per turn:**

| Priority | Brain | When | Receipt `mode` |
|---|---|---|---|
| 1 | **Moss Fastlane-1** (`moss/fastlane-1`, streaming) | `MOSS_PROJECT_ID` + `MOSS_PROJECT_KEY` set | `moss` |
| 2 | **Built-in LLM** (`gpt-6-luna` default, real tool-calling) | LLM service configured | `llm` |
| 3 | Deterministic local rules | *Only* if every provider fails/absent | `local` — always labelled |

The model plans tool calls; tools execute server-side against your workspace; the model then writes the reply from tool results and caller memory only. Deterministic hybrid retrieval is always merged as a grounding floor, so facts never depend on the planner succeeding. Booking writes still require the explicit **Confirm** gate — chat text alone never books.

### Honest latency

- **Moss TTFT** is measured from dispatch to the first non-empty streamed delta. Retrieval time comes only from the `X-Moss-Retrieve-Ms` header.
- The built-in LLM used here reports `supports_streaming=false`, so its turns report **full processing time** (`mode: llm`) — never a fabricated TTFT.
- There are no hardcoded `142 ms` / `7 ms` figures anywhere. The Evidence page exports the real per-turn receipts.

## Three themes, one product

| Theme | What actually works | Honest boundary |
|---|---|---|
| **Voice AI** | User-started browser speech recognition + synthesis on the live conversation surface | HTTPS + permission + compatible browser required; no telephony adapter |
| **Personal Agents** | Per-caller course, budget, language, timing, and transcript memory shape every reply | Seeds are labelled samples; not a production multi-tenant service |
| **Long-Horizon Agents** | Interrupt → resume with transcript/next-step restored; decision history; policy-gated booking | Calendar/WhatsApp adapters not connected; bookings are internal |

If the hackathon form allows only one primary theme, Long-Horizon Agents is the clearest fit. Combining capabilities does not establish permission to enter multiple tracks.

## API at a glance

Base path: `/api/degen` · Auth: `X-Degen-Session` header (browser-generated workspace token) · Turns stream as SSE (`stage` → `delta` → `complete`).

| Method & path | Purpose |
|---|---|
| `GET /state` | Full workspace snapshot (callers, knowledge, slots, runtime brain) |
| `POST /callback` · `POST /hangup` | Connect / interrupt a caller (checkpoint saved) |
| `POST /turn` | One live agent turn — SSE stream with plan + receipt |
| `POST /preferences` | Update caller memory (time, budget, language) |
| `POST /callers` | Add your own caller at runtime |
| `POST /knowledge` · `DELETE /knowledge/:id` | Add/remove your records (seed samples are protected) |
| `POST /slots` | Update demo slot labels |
| `POST /book` | Confirm a demo — explicit `confirmed: true` required, idempotent |
| `POST /rag-inspect` | Read-only hybrid-RAG inspector (scores, sub-queries, budget join) |
| `GET /export` | Download the full evidence JSON |

## Configuration

Server-only secrets — never commit them, never put them in the browser bundle.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes (standalone) | MySQL connection (Drizzle migrations in `drizzle/`) |
| `MOSS_PROJECT_ID` / `MOSS_PROJECT_KEY` | For Moss mode | Moss Fastlane credentials (`project_id:project_key` bearer) |
| `MOSS_INDEX` | No | Moss index name (default `institute`) |
| `DEGEN_LLM_MODEL` | No | Built-in LLM model override (default `gpt-6-luna`) |
| `DEGEN_STORAGE` | No | `memory` forces in-memory persistence (tests/dev) |

Without Moss keys the built-in live LLM answers. Without any model, turns fall back to labelled local rules (`mode: "local"`) — visible on the receipt, never hidden.

## Project layout

```text
client/src/
  pages/Home.tsx                 app shell, nav, dialogs, brain badge
  components/degen/              Workspace · Pages (Callers/Knowledge/Evidence/Settings) · useDegen · useVoice
  components/ui/                 ASCII Voice Orb · Particle Agent · Agent Plan · AI Agent Pipeline · Glyph Mound · Agents Odyssey
  lib/degen.ts                   typed API + SSE client
server/degen/
  agent.ts                       live planner + tool executor + answer generation
  router.ts                      REST/SSE routes, booking policy gate
  rag.ts                         4-step hybrid RAG + guardrails
  moss.ts                        Moss Fastlane streaming adapter
  domain.ts                      workspace model, seed samples, local fallback
  persistence.ts                 MySQL / in-memory store
shared/degen.ts                  typed API contract (Receipt, Caller, KnowledgeRecord…)
docs/                            BRAIN · HANDOVER · RAG_ARCHITECTURE · RESOURCE_AUDIT · …
architecture.md · requirements.md
```

Stable views: `/` Callback workspace · `/callers` Caller memory · `/knowledge` Knowledge base · `/activity` Activity & bookings · `/evidence` Judge evidence · `/settings` Integrations.

## Tech stack

**Frontend:** React 19 · TypeScript · Vite · Tailwind CSS · Framer Motion · Radix UI · Lucide
**Backend:** Express · TypeScript · SSE streaming · Drizzle ORM · MySQL
**Agent:** Moss Fastlane-1 (streaming) / built-in LLM tool-calling · hybrid lexical + trigram RAG · post-processing guardrails

The design language is a matte obsidian instrument shell — lime actions, cyan telemetry, violet memory — with six live agent-native UI instruments driven by real backend state, not decorative placeholders.

## Safety & boundaries

- Bookings are **internal records with a prepared message draft**. No phone calls are placed, no calendar events created, no WhatsApp messages sent — and the UI never claims otherwise.
- Unknown questions **escalate** to a human instead of being guessed.
- The anonymous demo workspace is scoped by a browser token. Do not share it, and do not put real customer PII into the demo.
- Sample seed records/callers are labelled **Sample**; records you add are labelled **Your record**.

## Contributing

Issues and PRs are welcome.

1. Fork → branch from `main`.
2. `pnpm install --frozen-lockfile && pnpm check && pnpm test` — keep them green.
3. Keep receipts honest: new provider paths must label `mode`, `brain`, and timings truthfully. No fabricated latency, no hidden fallbacks.
4. Update `requirements.md` / `architecture.md` when behaviour changes.

## Still required before hackathon submission

- A real Moss project/index with measured live receipts (the <200 ms TTFT proof).
- Confirmed public demo publication and submission steps.
- Production telephony/WhatsApp/calendar and tenant auth, if claimed.

No hackathon outcome is guaranteed. Local operation, browser voice, and sample records must never be represented as live production evidence.

## Acknowledgements

Built with the [Moss Inference](https://docs.moss.dev/docs/start/inference-quickstart) streaming/retrieval APIs. Agent-pattern references: [Anthropic — Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), [Cloudflare Code Mode](https://blog.cloudflare.com/code-mode/). Full source map in [docs/RESOURCE_AUDIT.md](docs/RESOURCE_AUDIT.md); project brain in [docs/BRAIN.md](docs/BRAIN.md).

<p align="center"><sub>Degen Drive · plan → retrieve → answer → confirm → remember</sub></p>
