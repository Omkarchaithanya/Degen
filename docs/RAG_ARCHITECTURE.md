# Degen Drive 4-Step Real-Time RAG Architecture

Grounded in *The Developer's Guide to RAG with Data Streaming* (Confluent, 2025) and aligned with the four Moss Inference Hackathon 2027 judging criteria (**Speed**, **Action Layer**, **Usefulness**, **Execution**).

## 1. Data Augmentation & Structured vs. Unstructured Separation
- **Guidebook principle (§3, pp. 8–11):** Do not blindly vectorize pure identifiers or volatile relational state; keep structured records relational, semantify thresholds (such as price/budget fit), and attach provenance metadata.
- **Degen Drive implementation (`server/degen/rag.ts`):**
  - `extractLivePreferences()` captures explicit caller budget (`₹60,000`), callback window (`Morning`/`Evening`), and language (`English`/`Hindi`/`Marathi`) directly from live turns without overwriting untouched preferences.
  - `buildStructuredJoin()` joins static admissions chunks with live relational MySQL workspace state: active synthetic seat availability (`1/1 synthetic NEET demo seat open` vs. `0/1 held`) and semantified **budget fit** (comparing stated budget against NEET `₹85,000` / scholarship `₹55,000–₹75,000` or JEE `₹78,000`).

## 2. Real-Time Inference, Compound Decomposition & Hybrid Retrieval
- **Guidebook principle (§4–§5, pp. 12–15):** Contextualize prompts in flight, decompose multi-part natural-language queries so each sub-intent retrieves accurately, and cache deterministic grounded responses to reduce latency and cost.
- **Moss Speed alignment (`<200ms` TTFT, `<10ms` semantic search):**
  - `decomposeCompoundQuery()` splits multi-part turns (for example, fee + evening batch timing + refund policy) into discrete sub-intents so one turn answers the full question in fewer agent steps.
  - `retrieveHybridRag()` enforces a hard **course metadata pre-filter** (`record.course === caller.course || record.course === "all"`) before computing combined lexical overlap + character 3-gram cosine similarity (`hybridScore`).
  - `getRagCache()` / `setRagCache()` provide a bounded 128-entry course- and preference-scoped LRU cache for deterministic local responses while preserving honest timing (`ttftMs: null` in local mode; real `X-Moss-Retrieve-Ms` and streamed TTFT when `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY` are configured).

## 3. Event-Driven Workflows (Action Layer)
- **Guidebook principle (§5, pp. 14–15) & Moss Action Layer rubric:** Select the right tools and next steps using context rather than guessing.
- **Degen Drive implementation (`routeNextAction()`):** Combines retrieved sources, live seat capacity, and semantified budget fit to emit an explicit `recommendedAction` (such as highlighting NEET scholarship eligibility and proposing an explicit policy-gated confirmation slot, or escalating ungrounded topics to human admissions).

## 4. Post-Processing Guardrails & Governance
- **Guidebook principle (§6, pp. 16–17):** Validate generated outputs against business logic, compliance rules, and PII governance before delivering them downstream.
- **Degen Drive implementation (`postProcessReply()`):** Runs on every generated reply (Moss and local) and records a `post-process-guardrail` trace step covering four checks:
  1. **Course Isolation:** Confirms NEET replies never leak JEE fees/timings and vice versa.
  2. **Numeric / Rupee Grounding:** Confirms every `₹` figure in the reply exists in retrieved sources or saved caller budget.
  3. **PII Redaction Hygiene:** Masks any raw 10-digit phone numbers or emails.
  4. **Booking Policy Compliance:** Confirms conversation turns never claim a demo is booked or an external WhatsApp message was sent without explicit `/api/degen/book` confirmation.

## Live Inspection
Judges can inspect the exact 4-step breakdown live via `POST /api/degen/rag-inspect` and the interactive **Hybrid RAG Retrieval Sandbox** on `/knowledge`, as well as per-message receipts on `/` and real-time pipeline telemetry in `AiAgentPipeline`.
