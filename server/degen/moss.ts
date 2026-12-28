import { z } from "zod";
import type { Caller, KnowledgeRecord, PlanStep } from "@shared/degen";
import { REFUSAL_TEXT } from "./domain";

const MOSS_BASE_URL = "https://inference.moss.dev/v1";
const MOSS_RESPONSES_URL = `${MOSS_BASE_URL}/responses`;
const MODEL = "moss/fastlane-1";

type MossEvent = {
  type?: string;
  delta?: unknown;
  item?: {
    id?: string;
    type?: string;
    name?: string;
    call_id?: string;
    arguments?: string;
    content?: Array<{
      type?: string;
      text?: string;
      annotations?: Array<{ file_id?: string; filename?: string; title?: string }>;
    }>;
  };
  response?: {
    id?: string;
    error?: { message?: unknown };
    output?: Array<{
      type?: string;
      name?: string;
      call_id?: string;
      arguments?: string;
    }>;
  };
};

export type DeltaSink = (text: string) => void;

export interface MossToolHandlers {
  checkSlots: () => { slots: string[]; booked: boolean; seatNote: string };
  escalate: (reason: string) => { escalationId: string; status: string };
  onTool?: (tool: string, detail: string) => void;
}

export function mossConfigured(): boolean {
  return Boolean(process.env.MOSS_PROJECT_ID && process.env.MOSS_PROJECT_KEY);
}

export function mossModel(): string {
  return MODEL;
}

export function mossIndexName(): string {
  return process.env.MOSS_INDEX || process.env.MOSS_INDEXES || "institute";
}

function authHeader(): string {
  return `Bearer ${process.env.MOSS_PROJECT_ID}:${process.env.MOSS_PROJECT_KEY}`;
}

function parseTiming(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function parseMossSseFrame(frame: string): MossEvent | null {
  const data = frame
    .split(/\r?\n/)
    .filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).trimStart())
    .join("\n");
  if (!data || data === "[DONE]") return null;
  try {
    return JSON.parse(data) as MossEvent;
  } catch {
    return null;
  }
}

/**
 * Sync workspace knowledge (seed + user-added records) into the Moss index
 * named by MOSS_INDEX. Non-throwing so local/offline dev never crashes.
 */
export async function syncMossIndex(
  records: KnowledgeRecord[]
): Promise<{ ok: boolean; syncedCount: number; error?: string }> {
  if (!mossConfigured()) {
    return { ok: false, syncedCount: 0, error: "Moss credentials are not configured." };
  }
  const indexName = mossIndexName();
  try {
    const response = await fetch(
      `${MOSS_BASE_URL}/indexes/${encodeURIComponent(indexName)}/documents`,
      {
        method: "POST",
        headers: {
          Authorization: authHeader(),
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(5_000),
        body: JSON.stringify({
          index: indexName,
          documents: [...new Map(records.map(r => [r.id, r])).values()].map(r => ({
            id: r.id,
            title: r.title,
            text: `[Course: ${r.course === "all" ? "Shared Policy" : r.course}] ${r.title}. ${r.text} (Source: ${r.source})`,
            metadata: {
              id: r.id,
              course: r.course,
              source: r.source,
              recordType: r.id.startsWith("custom-") ? "user-added" : "seed-sample",
              tags: r.tags,
            },
          })),
        }),
      }
    );
    if (!response.ok) {
      return { ok: false, syncedCount: 0, error: `Moss index sync HTTP ${response.status}` };
    }
    return { ok: true, syncedCount: records.length };
  } catch (error) {
    return {
      ok: false,
      syncedCount: 0,
      error: error instanceof Error ? error.message : "Moss index sync failed",
    };
  }
}

const MOSS_TOOLS = [
  {
    type: "function",
    name: "check_demo_slots",
    description:
      "Check which demo session slots are currently open for this caller and whether a booking already exists. Read-only: never books.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    type: "function",
    name: "escalate_to_admissions",
    description:
      "Record a durable escalation for a human admissions counselor when the retrieved index hits do not answer the caller's question.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short reason why admissions must follow up" },
      },
      required: ["reason"],
      additionalProperties: false,
    },
  },
] as const;

const CheckSlotsSchema = z.object({}).passthrough();
const EscalateSchema = z.object({
  reason: z.string().trim().min(1).max(240),
});

function buildMossInstructions(caller: Caller): string {
  const time = caller.preferences.time || "not set";
  const budget = caller.preferences.budget || "not set";
  const language = caller.preferences.language || "English";
  return [
    "You are Degen Drive, a fast, careful admissions callback agent.",
    `Caller: ${caller.name}, course: ${caller.course}. Saved preferences: time=${time}, budget=${budget}, language=${language}.`,
    "Rules:",
    `- Answer ONLY from retrieved index facts for ${caller.course} (or shared policy) and caller memory. Quote the source title.`,
    `- If the retrieved hits do not contain the answer, say exactly: "${REFUSAL_TEXT}" and do not call a tool.`,
    "- Use check_demo_slots only when the caller asks about demo availability or scheduling.",
    "- Asking about a demo never books it. Booking requires the explicit Confirm action; never claim a booking is confirmed or a WhatsApp/calendar message was sent.",
    "- Keep replies concise and spoken-style (2-3 sentences).",
  ].join("\n");
}

function executeMossTool(
  name: string,
  rawArgs: string,
  handlers: MossToolHandlers
): { output: string; step: PlanStep } {
  let parsedArgs: unknown = {};
  try {
    parsedArgs = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    parsedArgs = {};
  }

  if (name === "check_demo_slots") {
    const check = CheckSlotsSchema.safeParse(parsedArgs);
    if (!check.success) {
      return {
        output: JSON.stringify({ error: "Invalid arguments for check_demo_slots" }),
        step: { tool: "check_demo_slots", detail: "Invalid arguments rejected" },
      };
    }
    const result = handlers.checkSlots();
    const detail = `check_demo_slots → ${result.booked ? "already booked" : `${result.slots.length} slot(s) open`}`;
    handlers.onTool?.("check_demo_slots", detail);
    return { output: JSON.stringify(result), step: { tool: "check_demo_slots", detail } };
  }

  if (name === "escalate_to_admissions") {
    const parsed = EscalateSchema.safeParse(parsedArgs);
    const reason = parsed.success ? parsed.data.reason : "Ungrounded admissions question";
    const esc = handlers.escalate(reason);
    const detail = `escalate_to_admissions("${reason}") → ${esc.escalationId}`;
    handlers.onTool?.("escalate_to_admissions", detail);
    return { output: JSON.stringify(esc), step: { tool: "escalate_to_admissions", detail } };
  }

  return {
    output: JSON.stringify({ error: `Tool ${name} is not allowlisted.` }),
    step: { tool: name, detail: `Blocked non-allowlisted tool ${name}` },
  };
}

/**
 * Stream a reply directly from Moss Fastlane-1 using colocated index retrieval
 * (`indexes` + `X-Moss-Indexes`) and server-side tool execution.
 *
 * - `providerTtftMs`: measured from upstream dispatch to first non-empty text delta.
 * - `retrievalMs`: parsed strictly from `X-Moss-Retrieve-Ms` (null if absent).
 */
export async function streamMossReply(
  caller: Caller,
  question: string,
  onDelta: DeltaSink,
  handlers: MossToolHandlers
): Promise<{
  text: string;
  providerTtftMs: number | null;
  retrievalMs: number | null;
  steps: PlanStep[];
  chunkId: string | null;
}> {
  if (!mossConfigured()) throw new Error("Moss credentials are not configured.");

  const indexName = mossIndexName();
  const instructions = buildMossInstructions(caller);
  const steps: PlanStep[] = [];
  let text = "";
  let providerTtftMs: number | null = null;
  let retrievalMs: number | null = null;
  let chunkId: string | null = null;

  let nextPayload: Record<string, unknown> = {
    model: MODEL,
    stream: true,
    indexes: [indexName],
    instructions,
    input: question.trim(),
    tools: MOSS_TOOLS,
  };

  const deadline = performance.now() + 15_000;

  for (let round = 0; round < 3; round++) {
    const remainingMs = Math.max(1_000, Math.round(deadline - performance.now()));
    const dispatchAt = performance.now();

    const response = await fetch(MOSS_RESPONSES_URL, {
      method: "POST",
      headers: {
        Authorization: authHeader(),
        "Content-Type": "application/json",
        "X-Moss-Indexes": indexName,
      },
      signal: AbortSignal.timeout(remainingMs),
      body: JSON.stringify(nextPayload),
    });

    if (!response.ok || !response.body) {
      throw new Error(`Moss returned HTTP ${response.status}.`);
    }

    if (retrievalMs === null) {
      retrievalMs = parseTiming(response.headers.get("X-Moss-Retrieve-Ms"));
    }
    if (!chunkId) {
      const headerChunk = response.headers.get("X-Moss-Chunk-Id");
      if (headerChunk && headerChunk.trim()) chunkId = headerChunk.trim();
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let providerError: string | undefined;
    let responseId: string | undefined;
    const pendingCalls: Array<{ callId: string; name: string; arguments: string }> = [];

    const consume = (frame: string) => {
      const event = parseMossSseFrame(frame);
      if (!event) return;
      if (event.response?.id) responseId = event.response.id;

      if (
        event.type === "response.output_text.delta" &&
        typeof event.delta === "string" &&
        event.delta.length > 0
      ) {
        if (providerTtftMs === null) {
          providerTtftMs = performance.now() - dispatchAt;
        }
        text += event.delta;
        onDelta(event.delta);
      }

      if (event.type === "response.output_item.done" && event.item) {
        if (event.item.type === "function_call" && event.item.name) {
          pendingCalls.push({
            callId: event.item.call_id || event.item.id || `call-${pendingCalls.length + 1}`,
            name: event.item.name,
            arguments: event.item.arguments || "{}",
          });
        }
        if (event.item.content) {
          for (const part of event.item.content) {
            const ann = part.annotations?.[0];
            if (!chunkId && ann) {
              chunkId = ann.file_id || ann.filename || ann.title || null;
            }
          }
        }
      }

      if (event.type === "response.completed" && Array.isArray(event.response?.output)) {
        for (const out of event.response.output) {
          if (out.type === "function_call" && out.name) {
            const callId = out.call_id || `call-${pendingCalls.length + 1}`;
            if (!pendingCalls.some(c => c.callId === callId)) {
              pendingCalls.push({
                callId,
                name: out.name,
                arguments: out.arguments || "{}",
              });
            }
          }
        }
      }

      if (event.type === "response.failed" || event.type === "response.incomplete") {
        providerError =
          typeof event.response?.error?.message === "string"
            ? event.response.error.message
            : "Moss stream ended before completion.";
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          consume(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");
        }
        if (done) break;
      }
      if (buffer.trim()) consume(buffer);
    } finally {
      reader.releaseLock();
    }

    if (providerError) throw new Error(providerError);

    if (pendingCalls.length === 0) break;

    const toolOutputs = pendingCalls.map(call => {
      const executed = executeMossTool(call.name, call.arguments, handlers);
      steps.push(executed.step);
      return {
        type: "function_call_output",
        call_id: call.callId,
        output: executed.output,
      };
    });

    nextPayload = {
      model: MODEL,
      stream: true,
      indexes: [indexName],
      instructions,
      ...(responseId ? { previous_response_id: responseId } : {}),
      input: toolOutputs,
      tools: MOSS_TOOLS,
    };
  }

  if (!text) throw new Error("Moss returned no text.");
  return { text, providerTtftMs, retrievalMs, steps, chunkId };
}
