<p align="center">
  <img src="docs/assets/degen-banner.jpg" alt="Degen Drive — Sub-200ms Long-Horizon Admissions Callback Agent" width="100%">
</p>

<h1 align="center">Degen Drive</h1>

<p align="center">
  <strong>The admissions callback agent that remembers the next step.</strong><br>
  Moss Fastlane-1 streaming · grounded RAG · durable checkpoints · policy-gated booking.
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#quickstart--eval">Quickstart & Eval</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#api--configuration">API & Config</a> ·
  <a href="#project-layout">Layout</a>
</p>

---

## Overview

Built for the **Moss Inference Hackathon 2027** (**Track: Long-Horizon Agents**, with a browser Voice AI surface and per-caller memory). Degen Drive handles NEET/JEE admissions callbacks end-to-end:

- **Direct Moss hot path** — streams `moss/fastlane-1` with colocated index retrieval (`indexes` + `X-Moss-Indexes`) and Moss-native tools (`check_demo_slots`, `escalate_to_admissions`), skipping any pre-Moss LLM planner.
- **4-metric live receipt** — surfaces `ttft_ms` (from `POST /turn` entry to first SSE delta), `retrieval_ms` (`X-Moss-Retrieve-Ms` only in Moss mode), `tool`, and `chunk_id` on every turn.
- **Stream-safe guardrails** — validates course isolation, `₹` amounts, duration claims, PII masking, and prompt-injection checks; failed checks emit an SSE `replace` refusal and persist a durable `EscalationCase`.
- **Policy-gated actions** — interruptions and task checkpoints persist across reloads; bookings write only via `POST /api/degen/book` with `confirmed: true`.

---

## Demo

Watch the 32-second walkthrough video: [docs/assets/degen-demo.mp4](docs/assets/degen-demo.mp4) (or open [docs/demo-video.html](docs/demo-video.html) for interactive chapter playback).

Out-of-index questions refuse instead of guessing, while user-added records on `/knowledge` sync via `syncMossIndex()` and ground the very next turn:

```text
Caller:   Do you provide bus transport?
Degen:    I don't have verified information on that. A counselor will check and follow up.
Receipt:  tool=escalate_to_admissions · chunk_id=none · escalation=open
```

---

## Quickstart & Eval

**Prerequisites:** Node.js 20+, `pnpm`, and optional `MOSS_PROJECT_ID` / `MOSS_PROJECT_KEY` / `DATABASE_URL`.

```sh
git clone https://github.com/Omkarchaithanya/Degen.git
cd Degen
pnpm install --frozen-lockfile
cp .env.example .env   # optional: add Moss or MySQL credentials

pnpm dev               # start app at http://localhost:3000
pnpm check             # tsc --noEmit
pnpm test              # Vitest suite (hermetic local + mocked Moss streaming/tool tests)
pnpm eval              # 20-prompt golden set (fails if p50 >= 200ms or refusal recall < 100%)
pnpm build             # Vite client + bundled Express server -> dist/
```

**Latest `pnpm eval` run** (2026-12-28, `mode: "local"` without Moss credentials):

| Golden-Set Pass Rate | Out-of-Index Refusal Recall | First-Delta p50 | First-Delta p95 |
|---:|---:|---:|---:|
| **20 / 20 (100%)** | **5 / 5 (100%)** | **3.69 ms** | **10.20 ms** |

> Live remote `moss/fastlane-1` TTFT and `X-Moss-Retrieve-Ms` remain unmeasured until `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY`, and a populated `MOSS_INDEX` are supplied.

---

## Architecture

![Degen Drive system architecture](docs/assets/architecture.svg)

### Live turn flow

![Animated diagram of one live turn: ask -> retrieve -> plan -> answer -> receipt](docs/assets/turn-flow.svg)

| Priority | Brain | When | Receipt `mode` |
|---|---|---|---|
| 1 | **Moss Fastlane-1** (`moss/fastlane-1`, streaming) | `MOSS_PROJECT_ID` + `MOSS_PROJECT_KEY` set | `moss` |
| 2 | **Built-in LLM** (`gpt-6-luna` fallback) | Moss absent or throws, and LLM key set | `llm` |
| 3 | **Deterministic local rules** | Every provider absent or failed | `local` (labelled) |

### The Hidden Complexity of RAG (Beginners vs Builders)

| Layer | Capability | How Degen Drive Implements It |
|---|---|---|
| **Beginners** | Basic retrieval, chunking, vector index, prompt templates, LLM + retrieval | `MOSS_INDEX` colocated index (`moss.ts`) + cite-or-refuse system prompt + `syncMossIndex()` on workspace records |
| **Builders · Preprocessing** | Cleaning, PII masking, query reformulation | `cleanQueryText()`, pre-inference `maskPii()`, `decomposeCompoundQuery()`, `extractLivePreferences()` (`rag.ts`) |
| **Builders · Retrieval & Reranking** | Hybrid (dense + sparse), multi-hop, secure retrieval, cache | Moss colocated index + lexical/trigram fallback, course isolation (`NEET`/`JEE`), `isPromptInjection()`, Moss tool loop (`check_demo_slots`, `escalate_to_admissions`), workspace-scoped `RESPONSE_CACHE` |
| **Builders · Control & Eval** | Hallucination control, policy checks, latency vs accuracy, metrics & testing | `postProcessReply()` (`₹`, durations, course leak, insufficient evidence), SSE `replace` refusal, durable `EscalationCase` + `LongHorizonTask`, `rag.test.ts`, `/rag-inspect`, `scripts/eval.ts` (`pnpm eval`) |
| **Out of scope** | Continuous fine-tuning / knowledge distillation | Deliberately omitted — grounding relies on live index sync and zero-hallucination guardrails instead of model retraining |

---

## API & Configuration

Base path `/api/degen` · Session header `X-Degen-Session` (SHA-256 hashed) · `/turn` streams SSE (`stage` → `delta` / `replace` → `complete`).

| Endpoint | Purpose |
|---|---|
| `GET /state` · `GET /export` | Workspace snapshot / full evidence JSON download |
| `POST /callback` · `POST /hangup` | Connect or interrupt a caller (saves task checkpoint) |
| `POST /turn` | Live SSE turn with 4-metric receipt |
| `POST /preferences` · `POST /callers` | Update caller memory or add a runtime caller |
| `POST /knowledge` · `DELETE /knowledge/:id` | Add/remove records and sync `MOSS_INDEX` |
| `POST /slots` · `POST /book` | Update demo slots / confirm internal booking (`confirmed: true`) |
| `POST /rag-inspect` | Read-only hybrid-RAG score and sub-query inspector |

**Server-only environment variables** (never commit `.env` or expose keys to the client): `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY`, `MOSS_INDEX` (default `institute`), `DATABASE_URL` (MySQL via Drizzle), `DEGEN_LLM_MODEL` (default `gpt-6-luna`), `DEGEN_STORAGE` (`memory` to disable DB).

---

## Project Layout

```text
.agents/                 project brain rule + 4 domain skills
client/src/
  pages/Home.tsx         app shell, navigation, dialogs
  components/degen/      Workspace · Pages · useDegen · useVoice
  components/ui/         ASCII Voice Orb · Particle Agent · Agent Plan · AI Agent Pipeline · Glyph Mound · Agents Odyssey
  lib/degen.ts           typed API + SSE client
server/degen/
  agent.ts · moss.ts     Moss Fastlane-1 hot path, index sync, Moss-native tools, fallback chain
  rag.ts · domain.ts     hybrid RAG, PII/injection guards, postProcessReply, escalations & tasks
  router.ts              Express routes, TTFT timing, SSE streaming, booking gate
  persistence.ts         MySQL / in-memory snapshot store
scripts/eval.ts          20-prompt golden-set runner
shared/degen.ts          shared TypeScript contracts
```

---

## Boundaries & Acknowledgements

- **Synthetic demo boundaries**: Bookings are internal records with message drafts (`externalDelivery: false`). Telephony, WhatsApp delivery, and external calendar events are not connected. Sample callers/records are labelled **Sample**; user-added records are labelled **Your record**. Do not enter real PII.
- **References**: Built with [Moss Inference](https://docs.moss.dev/docs/start/inference-quickstart); informed by [The Developer's Guide to RAG with Data Streaming](docs/RESOURCE_AUDIT.md), [Anthropic — Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), and [Cloudflare Code Mode](https://blog.cloudflare.com/code-mode/). Audit details in [AUDIT.md](AUDIT.md) and [docs/HACKATHON_AUDIT.md](docs/HACKATHON_AUDIT.md).
