import type {
  Caller,
  KnowledgeRecord,
  RagTelemetry,
  Receipt,
  Workspace,
} from "@shared/degen";
import { invokeLLM, type Message, type Tool } from "../_core/llm";
import { localReply, REFUSAL_TEXT } from "./domain";
import { mossConfigured, streamMossReply } from "./moss";
import {
  buildCacheKey,
  getRagCache,
  postProcessReply,
  setRagCache,
} from "./rag";

/**
 * Live agent brain for Degen Drive.
 *
 * Provider order:
 *   1. Moss Fastlane-1 (streaming, <200ms TTFT target) when MOSS_PROJECT_ID /
 *      MOSS_PROJECT_KEY are configured. One Moss request per user turn with
 *      colocated index retrieval and Moss-native server-side tools
 *      (check_demo_slots, escalate_to_admissions). No pre-Moss LLM planner.
 *   2. Built-in LLM (gpt-6-luna) only when Moss is not configured or throws.
 *   3. Deterministic local rules ONLY when every model provider fails/absent,
 *      labelled `mode: "local"`.
 */

export type DeltaSink = (text: string) => void;
export type ReplaceSink = (text: string) => void;

export interface AgentTurnInput {
  workspace: Workspace;
  workspaceScope?: string;
  caller: Caller;
  /** Full workspace knowledge corpus (seed + user-added records). */
  knowledge: KnowledgeRecord[];
  /** Conversation history including the new caller message. */
  history: Caller["messages"];
  sources: KnowledgeRecord[];
  localRetrievalMs: number | null;
  requestStartedAt?: number;
  ragContext?: Omit<RagTelemetry, "postCheck" | "cacheHit">;
  /** Server-side retrieval tool (used only in non-Moss fallback paths). */
  retrieve: (query: string) => KnowledgeRecord[];
  /** Server-side slot capacity tool. */
  checkSlots: () => { slots: string[]; booked: boolean; seatNote: string };
  /** Durable escalation recorder. */
  escalate?: (reason: string) => { escalationId: string; status: string };
  onTool?: (tool: string, detail: string) => void;
  onReplace?: ReplaceSink;
}

export interface AgentPlanStep {
  tool: string;
  detail: string;
}

const LLM_MODEL = process.env.DEGEN_LLM_MODEL || "gpt-6-luna";

export function llmConfigured(): boolean {
  return Boolean(process.env.MANUS_API_URL && process.env.MANUS_API_KEY);
}

export function activeBrainLabel(): string {
  if (mossConfigured()) return "Moss Fastlane-1";
  if (llmConfigured()) return `Live LLM · ${LLM_MODEL}`;
  return "Local rules (no model configured)";
}

const AGENT_TOOLS: Tool[] = [
  {
    type: "function",
    function: {
      name: "retrieve_knowledge",
      description:
        "Search the institute knowledge base (fees, scholarships, batch timings, refund policy, address, demo slots) for records relevant to the caller question. Call this before stating any fact.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Focused search query, e.g. 'NEET scholarship fee'",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_demo_slots",
      description:
        "Check which demo session slots are currently available for this caller and whether a booking already exists. Read-only: never books.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "escalate_to_admissions",
      description:
        "Flag the question for a human admissions counselor because the knowledge base has no grounded answer. Use instead of guessing.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", description: "Why this needs a human" },
        },
        required: ["reason"],
      },
    },
  },
];

function systemPrompt(caller: Caller, input: AgentTurnInput): string {
  return [
    "You are Degen Drive, a live admissions callback agent speaking with one caller.",
    `Caller: ${caller.name}, course ${caller.course}. Saved preferences — preferred time: ${caller.preferences.time || "not set"}, budget: ${caller.preferences.budget || "not set"}, language: ${caller.preferences.language || "English"}.`,
    "Rules you must follow:",
    "- Use retrieve_knowledge before stating any fee, timing, policy or slot fact. Never invent figures.",
    `- Answer only from tool results and the caller memory given to you. Quote the source title. If nothing retrieved answers the question, call escalate_to_admissions and say: "${REFUSAL_TEXT}"`,
    "- Asking about a demo never books it. You may offer a slot and explain that confirmation happens via the explicit Confirm action; never claim a booking is confirmed and never claim a message was sent.",
    "- Keep replies short, warm and spoken-style (2-4 sentences unless the caller asked for details). No markdown tables.",
    `- Next-step guidance from the workflow router: ${input.ragContext?.recommendedAction ?? "confirm the caller's decision"}.`,
  ].join("\n");
}

function historyMessages(caller: Caller): Message[] {
  return caller.messages.slice(-10).map(m => ({
    role: m.role === "agent" ? ("assistant" as const) : ("user" as const),
    content: m.text,
  }));
}

interface PlannedTurn {
  steps: AgentPlanStep[];
  sources: KnowledgeRecord[];
  escalated: boolean;
}

function runTool(
  name: string,
  args: Record<string, unknown>,
  input: AgentTurnInput,
  collected: Map<string, KnowledgeRecord>
): { content: string; step: AgentPlanStep } {
  if (name === "retrieve_knowledge") {
    const query = typeof args.query === "string" ? args.query : input.history.at(-1)?.text ?? "";
    const found = input.retrieve(query);
    for (const record of found) collected.set(record.id, record);
    const detail = `retrieve_knowledge("${query}") → ${found.length} record${found.length === 1 ? "" : "s"}`;
    input.onTool?.("retrieve_knowledge", detail);
    return {
      content: found.length
        ? JSON.stringify(found.map(r => ({ title: r.title, text: r.text, source: r.source })))
        : "No matching knowledge records. Do not invent an answer; escalate instead.",
      step: { tool: "retrieve_knowledge", detail },
    };
  }
  if (name === "check_demo_slots") {
    const result = input.checkSlots();
    const detail = `check_demo_slots → ${result.booked ? "already booked" : `${result.slots.length} slot(s) open`}`;
    input.onTool?.("check_demo_slots", detail);
    return { content: JSON.stringify(result), step: { tool: "check_demo_slots", detail } };
  }
  if (name === "escalate_to_admissions") {
    const reason = typeof args.reason === "string" ? args.reason : "Ungrounded question";
    const esc = input.escalate?.(reason) ?? { escalationId: "esc-local", status: "open" };
    const detail = `escalate_to_admissions("${reason}") → ${esc.escalationId}`;
    input.onTool?.("escalate_to_admissions", detail);
    return {
      content: `Escalation ${esc.escalationId} recorded. Tell the caller the admissions team will verify and follow up.`,
      step: { tool: "escalate_to_admissions", detail },
    };
  }
  return { content: `Unknown tool ${name}.`, step: { tool: name, detail: `Unknown tool ${name} blocked` } };
}

async function planWithLLM(input: AgentTurnInput): Promise<PlannedTurn> {
  const collected = new Map<string, KnowledgeRecord>();
  const steps: AgentPlanStep[] = [];
  let escalated = false;

  const messages: Message[] = [
    { role: "system", content: systemPrompt(input.caller, input) },
    ...historyMessages(input.caller),
  ];

  for (let round = 0; round < 3; round++) {
    const result = await invokeLLM({
      model: LLM_MODEL,
      reasoning: { effort: "low" },
      maxTokens: 400,
      messages,
      tools: AGENT_TOOLS,
      toolChoice: "auto",
    });
    const message = result.choices?.[0]?.message;
    const toolCalls = message?.tool_calls ?? [];
    if (!toolCalls.length) break;

    const assistantMsg: Record<string, unknown> = {
      role: "assistant",
      content: typeof message.content === "string" ? message.content : "",
    };
    if (Array.isArray(message.tool_calls) && message.tool_calls.length) {
      assistantMsg.tool_calls = message.tool_calls;
    }
    messages.push(assistantMsg as Message);

    for (const call of toolCalls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
      } catch {
        args = {};
      }
      const executed = runTool(call.function.name, args, input, collected);
      steps.push(executed.step);
      if (call.function.name === "escalate_to_admissions") escalated = true;
      messages.push({
        role: "tool",
        content: executed.content,
        tool_call_id: call.id,
      } as Message);
    }
  }

  for (const source of input.sources) collected.set(source.id, source);
  return { steps, sources: [...collected.values()], escalated };
}

function deterministicPlan(input: AgentTurnInput): PlannedTurn {
  const collected = new Map<string, KnowledgeRecord>();
  const steps: AgentPlanStep[] = [];
  if (input.sources.length) {
    const query = input.history.at(-1)?.text ?? "";
    for (const source of input.sources) collected.set(source.id, source);
    const detail = `retrieve_knowledge("${query}") → ${input.sources.length} record${input.sources.length === 1 ? "" : "s"}`;
    steps.push({ tool: "retrieve_knowledge", detail });
    input.onTool?.("retrieve_knowledge", detail);
  } else {
    const esc = input.escalate?.("No grounded record matched") ?? { escalationId: "esc-local", status: "open" };
    const detail = `No grounded record matched; escalation ${esc.escalationId} recorded`;
    steps.push({ tool: "escalate_to_admissions", detail });
    input.onTool?.("escalate_to_admissions", detail);
  }
  const wantsSlots = /demo|slot|book|visit|trial/i.test(input.history.at(-1)?.text ?? "");
  if (wantsSlots) {
    const result = input.checkSlots();
    const detail = `check_demo_slots → ${result.booked ? "already booked" : `${result.slots.length} slot(s) open`}`;
    steps.push({ tool: "check_demo_slots", detail });
    input.onTool?.("check_demo_slots", detail);
  }
  return { steps, sources: [...collected.values()], escalated: input.sources.length === 0 };
}

async function answerWithLLM(
  input: AgentTurnInput,
  plan: PlannedTurn,
  onDelta: DeltaSink,
  dispatchAt: number
): Promise<{ text: string; processingMs: number }> {
  const messages: Message[] = [
    { role: "system", content: systemPrompt(input.caller, input) },
    ...historyMessages(input.caller),
    {
      role: "user",
      content: [
        "Tool results from this turn (your only source of facts):",
        JSON.stringify({
          plan: plan.steps.map(s => s.detail),
          records: plan.sources.map(r => ({ title: r.title, text: r.text, source: r.source })),
          escalated: plan.escalated,
        }),
        "Now reply to the caller as the agent. Do not mention tools or JSON.",
      ].join("\n"),
    },
  ];
  const result = await invokeLLM({
    model: LLM_MODEL,
    reasoning: { effort: "low" },
    maxTokens: 500,
    messages,
  });
  const raw = result.choices?.[0]?.message?.content;
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) throw new Error("Live LLM returned no text.");
  const processingMs = Math.max(0, performance.now() - dispatchAt);
  onDelta(text);
  return { text, processingMs };
}

function localFallbackReply(
  input: AgentTurnInput,
  plan: PlannedTurn,
  resumed: boolean
): { text: string; cacheHit: boolean } {
  const question = input.history.at(-1)?.text ?? "";
  const slots = input.checkSlots().slots;
  const wantsBook = /book|reserve|confirm|hold/i.test(question);
  const subQueries = input.ragContext?.subQueries ?? [];
  const cacheKey = buildCacheKey(
    input.caller.course,
    subQueries,
    plan.sources.map(s => s.id),
    input.caller.preferences,
    resumed,
    wantsBook,
    `${input.workspaceScope ?? "default"}:${input.knowledge.length}:${slots.join(",")}`
  );
  const cached = getRagCache(cacheKey);
  if (cached !== undefined) {
    return { text: cached, cacheHit: true };
  }
  const text = localReply(input.caller, question, plan.sources, resumed, slots);
  setRagCache(cacheKey, text);
  return { text, cacheHit: false };
}

export async function generateAgentReply(
  input: AgentTurnInput,
  onDelta: DeltaSink
): Promise<{ text: string; receipt: Receipt; plan: AgentPlanStep[] }> {
  const { caller, sources } = input;
  const dispatchAt = performance.now();
  const requestStart = input.requestStartedAt ?? dispatchAt;
  const question = input.history.at(-1)?.text ?? "";
  const resumed =
    caller.messages.length > 1 &&
    (caller.status === "interrupted" || caller.nextStep.toLowerCase().includes("resume"));

  const finish = (
    mode: Receipt["mode"],
    rawText: string,
    ttftMs: number | null,
    providerTtftMs: number | null,
    retrievalMs: number | null,
    plan: PlannedTurn,
    options: {
      cacheHit?: boolean;
      chunkId?: string | null;
      error?: string;
      streamedAlready?: boolean;
    } = {}
  ) => {
    const usedSources = plan.sources.length ? plan.sources : sources;
    const checked = postProcessReply(caller, rawText, usedSources, input.knowledge);
    let finalText = checked.text;

    if (!checked.postCheck.passed) {
      finalText = REFUSAL_TEXT;
      if (!plan.escalated) {
        const esc = input.escalate?.(checked.postCheck.notes.join("; ") || "Post-check refusal") ?? { escalationId: "esc-local", status: "open" };
        plan.steps.push({
          tool: "escalate_to_admissions",
          detail: `escalate_to_admissions("Guardrail refusal") → ${esc.escalationId}`,
        });
        plan.escalated = true;
      }
      if (options.streamedAlready) {
        input.onReplace?.(finalText);
      }
    }

    const toolName =
      plan.steps[0]?.tool ??
      (usedSources.length > 0 ? "moss_index_retrieve" : "escalate_to_admissions");
    const chunkId = options.chunkId ?? usedSources[0]?.id ?? null;

    const receipt: Receipt = {
      mode,
      brain:
        mode === "moss"
          ? "Moss Fastlane-1"
          : mode === "llm"
            ? `Live LLM · ${LLM_MODEL}`
            : "Local rules (fallback)",
      ttftMs,
      providerTtftMs,
      retrievalMs,
      processingMs: Math.max(0, performance.now() - requestStart),
      intent: usedSources.length && checked.postCheck.passed ? "grounded-response" : "escalation",
      toolName,
      chunkId,
      sources: usedSources,
      ...(input.ragContext
        ? {
            rag: {
              ...input.ragContext,
              cacheHit: options.cacheHit ?? false,
              postCheck: checked.postCheck,
            },
          }
        : {}),
      ...(options.error ? { error: options.error } : {}),
    };

    console.info(
      JSON.stringify({
        event: "degen_turn_receipt",
        ttft_ms: receipt.ttftMs !== null ? Number(receipt.ttftMs.toFixed(1)) : null,
        retrieval_ms: receipt.retrievalMs !== null ? Number(receipt.retrievalMs.toFixed(1)) : null,
        tool: receipt.toolName ?? null,
        chunk_id: receipt.chunkId ?? null,
        mode: receipt.mode,
      })
    );

    return {
      text: finalText,
      receipt,
      plan: plan.steps,
    };
  };

  // 1) Moss Fastlane-1 hot path: NO pre-Moss LLM planner, NO pre-Moss local search.
  //    One Moss request per user turn; first token streams immediately.
  if (mossConfigured()) {
    let userTtftMs: number | null = null;
    let mossStreamed = false;
    const mossPlan: PlannedTurn = { steps: [], sources: [], escalated: false };

    try {
      const moss = await streamMossReply(
        caller,
        question,
        delta => {
          if (userTtftMs === null) {
            userTtftMs = Math.max(0, performance.now() - requestStart);
          }
          mossStreamed = true;
          onDelta(delta);
        },
        {
          checkSlots: input.checkSlots,
          escalate: reason => {
            mossPlan.escalated = true;
            return input.escalate?.(reason) ?? { escalationId: "esc-local", status: "open" };
          },
          onTool: input.onTool,
        }
      );

      mossPlan.steps.push(...moss.steps);
      if (moss.chunkId) {
        const matched = input.knowledge.find(
          k => k.id === moss.chunkId || k.title === moss.chunkId
        );
        if (matched) mossPlan.sources.push(matched);
      }
      // If Moss did not return a chunk header/annotation, only run local fallback
      // when Moss explicitly returned a refusal or had no retrieved hits.
      if (mossPlan.sources.length === 0 && !moss.text.includes(REFUSAL_TEXT)) {
        const fallbackSources = input.retrieve(question);
        mossPlan.sources.push(...fallbackSources);
      }

      return finish("moss", moss.text, userTtftMs, moss.providerTtftMs, moss.retrievalMs, mossPlan, {
        chunkId: moss.chunkId ?? mossPlan.sources[0]?.id ?? null,
        streamedAlready: mossStreamed,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Moss request failed.";
      // Moss failed: run fallback retrieval + planner/LLM/local and replace any partial Moss stream.
      const fallbackSources = input.sources.length ? input.sources : input.retrieve(question);
      const fallbackInput: AgentTurnInput = { ...input, sources: fallbackSources };
      const plan = deterministicPlan(fallbackInput);

      if (llmConfigured()) {
        try {
          const answered = await answerWithLLM(
            fallbackInput,
            plan,
            text => {
              if (mossStreamed) input.onReplace?.(text);
              else onDelta(text);
            },
            dispatchAt
          );
          return finish("llm", answered.text, null, null, input.localRetrievalMs, plan, {
            error: `Moss unavailable (${message}); live LLM answered instead.`,
            streamedAlready: true,
          });
        } catch {
          // Fall through to local fallback below.
        }
      }

      const local = localFallbackReply(fallbackInput, plan, resumed);
      if (mossStreamed) input.onReplace?.(local.text);
      else onDelta(local.text);
      return finish("local", local.text, null, null, input.localRetrievalMs, plan, {
        cacheHit: local.cacheHit,
        error: `Moss unavailable; deterministic local fallback used (${message}).`,
        streamedAlready: true,
      });
    }
  }

  // 2) Built-in LLM path (when Moss is not configured).
  let plan: PlannedTurn | null = null;
  let plannerError: string | undefined;
  if (llmConfigured()) {
    try {
      plan = await planWithLLM(input);
    } catch (error) {
      plannerError = error instanceof Error ? error.message : "Planner unavailable";
    }
  }
  if (!plan) plan = deterministicPlan(input);

  if (llmConfigured()) {
    try {
      const answered = await answerWithLLM(input, plan, onDelta, dispatchAt);
      return finish("llm", answered.text, null, null, input.localRetrievalMs, plan, {
        error: plannerError ? `Planner fallback used (${plannerError}).` : undefined,
        streamedAlready: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Live LLM request failed.";
      const local = localFallbackReply(input, plan, resumed);
      onDelta(local.text);
      return finish("local", local.text, null, null, input.localRetrievalMs, plan, {
        cacheHit: local.cacheHit,
        error: `Live LLM unavailable; deterministic local fallback used (${message}).`,
        streamedAlready: true,
      });
    }
  }

  // 3) No model configured at all: honest, labelled local fallback.
  const local = localFallbackReply(input, plan, resumed);
  onDelta(local.text);
  return finish("local", local.text, null, null, input.localRetrievalMs, plan, {
    cacheHit: local.cacheHit,
    error: "No live model configured (add Moss keys or the built-in LLM); deterministic local fallback used.",
    streamedAlready: true,
  });
}
