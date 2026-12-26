import type {
  Caller,
  KnowledgeRecord,
  RagTelemetry,
  Receipt,
} from "@shared/degen";
import { localReply } from "./domain";
import {
  buildCacheKey,
  getRagCache,
  postProcessReply,
  setRagCache,
} from "./rag";

const MOSS_URL = "https://inference.moss.dev/v1/responses";
const MODEL = "moss/fastlane-1";

type MossEvent = { type?: string; delta?: unknown; response?: { error?: { message?: unknown } } };

export interface ReplyResult {
  text: string;
  receipt: Receipt;
}

export type DeltaSink = (text: string) => void;

export function mossConfigured(): boolean {
  return Boolean(process.env.MOSS_PROJECT_ID && process.env.MOSS_PROJECT_KEY);
}

function safeProviderError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Moss request failed.";
  return message.replace(/(Bearer\s+)[^\s]+/gi, "$1[redacted]").slice(0, 240);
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

async function streamMoss(
  caller: Caller,
  input: string,
  sources: KnowledgeRecord[],
  onDelta: DeltaSink,
  ragContext?: Omit<RagTelemetry, "postCheck" | "cacheHit">
): Promise<ReplyResult> {
  const projectId = process.env.MOSS_PROJECT_ID;
  const projectKey = process.env.MOSS_PROJECT_KEY;
  if (!projectId || !projectKey) throw new Error("Moss credentials are not configured.");

  const dispatchAt = performance.now();
  const response = await fetch(MOSS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${projectId}:${projectKey}`,
      "Content-Type": "application/json",
      "X-Moss-Indexes": process.env.MOSS_INDEX || process.env.MOSS_INDEXES || "institute",
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      instructions: "You are a careful admissions callback agent. Answer only from the supplied course-filtered context and caller memory. If the context does not answer the question, say that admissions must verify it; never invent fees, availability, bookings, or external delivery.",
      input: JSON.stringify({
        caller: { name: caller.name, course: caller.course, preferences: caller.preferences },
        structuredJoin: ragContext?.structuredJoin,
        subQueries: ragContext?.subQueries,
        recommendedAction: ragContext?.recommendedAction,
        memory: caller.messages.slice(-8),
        context: sources,
        question: input,
      }),
    }),
  });
  if (!response.ok || !response.body) throw new Error(`Moss returned HTTP ${response.status}.`);

  const retrievalMs = parseTiming(response.headers.get("X-Moss-Retrieve-Ms"));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let ttftMs: number | null = null;
  let providerError: string | undefined;

  const consume = (frame: string) => {
    const event = parseMossSseFrame(frame);
    if (!event) return;
    if (event.type === "response.output_text.delta" && typeof event.delta === "string" && event.delta.length > 0) {
      if (ttftMs === null) ttftMs = performance.now() - dispatchAt;
      text += event.delta;
      onDelta(event.delta);
    }
    if (event.type === "response.failed" || event.type === "response.incomplete") {
      providerError = typeof event.response?.error?.message === "string" ? event.response.error.message : "Moss stream ended before completion.";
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
  if (!text) throw new Error("Moss returned no text.");
  const checked = postProcessReply(caller, text, sources);
  return {
    text: checked.text,
    receipt: {
      mode: "moss",
      ttftMs,
      retrievalMs,
      processingMs: Math.max(0, performance.now() - dispatchAt - (retrievalMs ?? 0)),
      intent: "grounded-response",
      sources,
      ...(ragContext
        ? {
            rag: {
              ...ragContext,
              cacheHit: false,
              postCheck: checked.postCheck,
            },
          }
        : {}),
    },
  };
}

export async function generateReply(
  caller: Caller,
  input: string,
  sources: KnowledgeRecord[],
  onDelta: DeltaSink,
  localRetrievalMs: number | null = null,
  ragContext?: Omit<RagTelemetry, "postCheck" | "cacheHit">
): Promise<ReplyResult> {
  const localStarted = performance.now();
  const resumed = caller.messages.length > 0 && (caller.status === "interrupted" || caller.nextStep.toLowerCase().includes("resume"));
  if (mossConfigured() && sources.length > 0) {
    try {
      return await streamMoss(caller, input, sources, onDelta, ragContext);
    } catch (error) {
      const checked = postProcessReply(
        caller,
        localReply(caller, input, sources, resumed),
        sources
      );
      onDelta(checked.text);
      return {
        text: checked.text,
        receipt: {
          mode: "fallback",
          ttftMs: null,
          retrievalMs: localRetrievalMs,
          processingMs: performance.now() - localStarted,
          intent: "local-fallback",
          sources,
          ...(ragContext
            ? {
                rag: {
                  ...ragContext,
                  cacheHit: false,
                  postCheck: checked.postCheck,
                },
              }
            : {}),
          error: `Moss unavailable; deterministic local fallback used (${safeProviderError(error)}).`,
        },
      };
    }
  }

  const wantsBookAction = /book|reserve|confirm|hold/i.test(input);
  const cacheKey =
    ragContext && sources.length > 0
      ? buildCacheKey(
          caller.course,
          ragContext.subQueries,
          sources.map(s => s.id),
          caller.preferences,
          resumed,
          wantsBookAction
        )
      : null;
  const cached = cacheKey ? getRagCache(cacheKey) : undefined;
  const rawText = cached ?? localReply(caller, input, sources, resumed);
  if (cacheKey && !cached) setRagCache(cacheKey, rawText);

  const checked = postProcessReply(caller, rawText, sources);
  onDelta(checked.text);
  return {
    text: checked.text,
    receipt: {
      mode: "local",
      ttftMs: null,
      retrievalMs: localRetrievalMs,
      processingMs: performance.now() - localStarted,
      intent: sources.length ? "grounded-response" : "escalation",
      sources,
      ...(ragContext
        ? {
            rag: {
              ...ragContext,
              cacheHit: Boolean(cached),
              postCheck: checked.postCheck,
            },
          }
        : {}),
    },
  };
}
