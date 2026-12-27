import type {
  Caller,
  KnowledgeRecord,
  RagTelemetry,
  Receipt,
  Workspace,
} from "@shared/degen";
import { invokeLLM, type Message, type Tool } from "../_core/llm";
import { localReply } from "./domain";
import { mossConfigured, streamMossReply } from "./moss";
import { postProcessReply } from "./rag";

/**
 * Live agent brain for Degen Drive.
 *
 * Every turn is handled by an actual model call — there is no template
 * answer path in normal operation:
 *   1. Planner (LLM tool-calling): the model chooses which bounded tools to
 *      run for this turn (retrieve knowledge, check slots, escalate).
 *   2. Executor: tools run server-side against the caller's own workspace
 *      knowledge and live booking state. Tool results are fed back to the
 *      model as tool messages.
 *   3. Answer: the model writes the caller-facing reply from the tool
 *      results, caller memory and retrieved records only.
 *
 * Provider order (fastest hackathon path first):
 *   - Moss Fastlane (streaming, <200ms TTFT target) when MOSS_PROJECT_ID /
 *     MOSS_PROJECT_KEY are configured. Moss answers directly from the
 *     retrieved context; the deterministic planner still runs so the trace
 *     shows real tool selection.
 *   - Built-in LLM via the Manus service API (gpt-6-luna) with real
 *     tool-calling when Moss is not configured.
 *   - Deterministic local rules ONLY if every model provider fails. The
 *     receipt labels this `mode: "local"` so it can never be mistaken for a
 *     live model answer.
 *
 * Booking is never executed from chat text: the planner may propose a
 * booking, but the actual write still requires the explicit confirmation
 * action on POST /api/degen/book (policy gate in the router).
 */

export type DeltaSink = (text: string) => void;

export interface AgentTurnInput {
  workspace: Workspace;
  caller: Caller;
  /** Full workspace knowledge corpus (seed + user-added records). */
  knowledge: KnowledgeRecord[];
  /** Conversation history including the new caller message. */
  history: Caller["messages"];
  sources: KnowledgeRecord[];
  localRetrievalMs: number | null;
  ragContext?: Omit<RagTelemetry, "postCheck" | "cacheHit">;
  /** Server-side retrieval tool the planner/executor may call. */
  retrieve: (query: string) => KnowledgeRecord[];
  /** Server-side slot capacity tool. */
  checkSlots: () => { slots: string[]; booked: boolean; seatNote: string };
  onTool?: (tool: string, detail: string) => void;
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
    "- Answer only from tool results and the caller memory given to you. If nothing retrieved answers the question, call escalate_to_admissions and tell the caller a counselor will verify it.",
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
    const detail = `escalate_to_admissions("${reason}")`;
    input.onTool?.("escalate_to_admissions", detail);
    return {
      content: "Escalation recorded. Tell the caller the admissions team will verify and follow up.",
      step: { tool: "escalate_to_admissions", detail },
    };
  }
  return { content: `Unknown tool ${name}.`, step: { tool: name, detail: `Unknown tool ${name} blocked` } };
}

/**
 * Planner pass: the live LLM picks tools for this turn. Returns the executed
 * plan. Falls back to the deterministic retrieval sources when the planner
 * model is unavailable (Moss path / offline), so grounding never depends on
 * the planner succeeding.
 */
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

    // Forward the model's tool calls verbatim. The shared Message type has
    // no tool_calls field, so this is a deliberate, contained cast: the
    // helper's normalizeMessage drops unknown fields for non-tool roles,
    // and tool results below carry tool_call_id. If the proxy echoes the
    // assistant tool_calls back it is harmless; grounding never depends on
    // it because the deterministic retrieval floor is always merged in.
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

  // Always include the deterministic retrieval as grounding floor.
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
    const detail = "No grounded record matched; escalation required";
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
): Promise<{ text: string; ttftMs: number | null }> {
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
  // gpt-6-luna reports supports_streaming=false, so this is NOT token TTFT:
  // it is dispatch-to-complete-answer latency. Receipts label it as such
  // (mode "llm", processingMs); only Moss emits a true TTFT.
  const ttftMs = Math.max(0, performance.now() - dispatchAt);
  onDelta(text);
  return { text, ttftMs };
}

/**
 * Main entry: run planner + executor, then generate the reply with the best
 * available live brain. Deterministic local rules are used only when every
 * model provider fails, and are labelled as such in the receipt.
 */
export async function generateAgentReply(
  input: AgentTurnInput,
  onDelta: DeltaSink
): Promise<{ text: string; receipt: Receipt; plan: AgentPlanStep[] }> {
  const { caller, sources } = input;
  const dispatchAt = performance.now();
  const resumed =
    caller.messages.length > 1 &&
    (caller.status === "interrupted" || caller.nextStep.toLowerCase().includes("resume"));

  const finish = (
    mode: Receipt["mode"],
    text: string,
    ttftMs: number | null,
    plan: PlannedTurn,
    error?: string
  ) => {
    const checked = postProcessReply(caller, text, plan.sources.length ? plan.sources : sources);
    return {
      text: checked.text,
      receipt: {
        mode,
        brain: activeBrainLabel(),
        ttftMs,
        retrievalMs: input.localRetrievalMs,
        processingMs: Math.max(0, performance.now() - dispatchAt),
        intent: plan.sources.length ? "grounded-response" : "escalation",
        sources: plan.sources.length ? plan.sources : sources,
        ...(input.ragContext
          ? { rag: { ...input.ragContext, cacheHit: false, postCheck: checked.postCheck } }
          : {}),
        ...(error ? { error } : {}),
      } satisfies Receipt,
      plan: plan.steps,
    };
  };

  // 1) Live planner (real tool selection) when the LLM service is available.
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

  // 2) Answer generation. Moss first (hackathon speed path), then live LLM.
  if (mossConfigured() && plan.sources.length > 0) {
    try {
      const moss = await streamMossReply(caller, input.history.at(-1)?.text ?? "", plan.sources, onDelta, input.ragContext, plan.steps);
      return finish("moss", moss.text, moss.ttftMs, plan);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Moss request failed.";
      try {
        const answered = await answerWithLLM(input, plan, onDelta, dispatchAt);
        return finish("llm", answered.text, answered.ttftMs, plan, `Moss unavailable (${message}); live LLM answered instead.`);
      } catch {
        const text = localReply(caller, input.history.at(-1)?.text ?? "", plan.sources, resumed, input.checkSlots().slots);
        onDelta(text);
        return finish("local", text, null, plan, `Moss and live LLM unavailable; deterministic local fallback used (${message}).`);
      }
    }
  }

  if (llmConfigured()) {
    try {
      const answered = await answerWithLLM(input, plan, onDelta, dispatchAt);
      return finish("llm", answered.text, answered.ttftMs, plan, plannerError ? `Planner fallback used (${plannerError}).` : undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Live LLM request failed.";
      const text = localReply(caller, input.history.at(-1)?.text ?? "", plan.sources, resumed, input.checkSlots().slots);
      onDelta(text);
      return finish("local", text, null, plan, `Live LLM unavailable; deterministic local fallback used (${message}).`);
    }
  }

  // 3) No model configured at all: honest, labelled local fallback.
  const text = localReply(caller, input.history.at(-1)?.text ?? "", plan.sources, resumed, input.checkSlots().slots);
  onDelta(text);
  return finish("local", text, null, plan, "No live model configured (add Moss keys or the built-in LLM); deterministic local fallback used.");
}
