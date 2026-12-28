import type { StateResponse, StreamComplete } from "@shared/degen";
const KEY = "degen-drive-workspace-v3";
export function sessionToken() {
  let token = localStorage.getItem(KEY);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(KEY, token);
  }
  return token;
}
export async function api<T = StateResponse>(
  path: string,
  body?: unknown
): Promise<T> {
  const response = await fetch("/api/degen/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Degen-Session": sessionToken(),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "The request could not be completed.");
  return data as T;
}
export interface TurnStageEvent {
  stage: "retrieving" | "inferring" | "persisting";
  detail: string;
  retrievalMs?: number;
  sourceCount?: number;
}
export async function streamTurn(
  text: string,
  onDelta: (delta: string) => void,
  onStage?: (stage: TurnStageEvent) => void,
  onReplace?: (text: string) => void
): Promise<StreamComplete> {
  const response = await fetch("/api/degen/turn", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Degen-Session": sessionToken(),
    },
    body: JSON.stringify({ text }),
  });
  if (!response.ok || !response.body)
    throw new Error("The agent could not respond. Please try again.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: StreamComplete | null = null;
  function parse(block: string) {
    const payload = block
      .split("\n")
      .filter(line => line.startsWith("data:"))
      .map(line => line.slice(5).trimStart())
      .join("\n");
    if (!payload) return;
    const event = JSON.parse(payload);
    if (event.type === "stage" && onStage)
      onStage({
        stage: event.stage,
        detail: event.detail,
        retrievalMs: event.retrievalMs,
        sourceCount: event.sourceCount,
      });
    if (event.type === "delta") onDelta(event.text);
    if (event.type === "replace" && onReplace) onReplace(event.text);
    if (event.type === "complete")
      result = { state: event.state, message: event.message };
    if (event.type === "error")
      throw new Error(event.error || "Agent connection interrupted.");
  }
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let split;
      while ((split = buffer.indexOf("\n\n")) >= 0) {
        parse(buffer.slice(0, split));
        buffer = buffer.slice(split + 2);
      }
      if (done) break;
    }
    if (buffer.trim()) parse(buffer);
  } finally {
    reader.releaseLock();
  }
  if (!result)
    throw new Error(
      "The response ended early. Your saved conversation is available on refresh."
    );
  return result;
}
export function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
export function shortTime(at: string | null) {
  return at
    ? new Date(at).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Not contacted";
}
export function ms(value: number | null | undefined) {
  return value == null ? "—" : value.toFixed(1);
}
