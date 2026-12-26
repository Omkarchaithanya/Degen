import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDegenRouter } from "./router";
import { resetMemorySnapshots } from "./persistence";
import { parseMossSseFrame } from "./moss";
import type { StateResponse } from "@shared/degen";

const session = "test-session-0123456789abcdef";

async function withServer<T>(run: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use("/api/degen", createDegenRouter());
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

async function request(baseUrl: string, path: string, init: RequestInit = {}): Promise<{ response: Response; body: any }> {
  const response = await fetch(`${baseUrl}/api/degen${path}`, {
    ...init,
    headers: { "X-Degen-Session": session, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) },
  });
  const body = response.headers.get("content-type")?.includes("text/event-stream") ? await response.text() : await response.json();
  return { response, body };
}

function json(body: unknown): RequestInit {
  return { method: "POST", body: JSON.stringify(body) };
}

beforeEach(() => {
  vi.stubEnv("DEGEN_STORAGE", "memory");
  vi.stubEnv("MOSS_PROJECT_ID", "");
  vi.stubEnv("MOSS_PROJECT_KEY", "");
  resetMemorySnapshots();
});

afterEach(() => vi.unstubAllEnvs());

describe("Degen backend", () => {
  it("rejects turn and booking before callback and accepts explicit preference clears", async () => {
    await withServer(async baseUrl => {
      const turn = await request(baseUrl, "/turn", json({ text: "Hello" }));
      expect(turn.response.status).toBe(409);
      const booking = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: true }));
      expect(booking.response.status).toBe(409);
      await request(baseUrl, "/callback", json({ callerId: "priya" }));
      const cleared = await request(baseUrl, "/preferences", json({ callerId: "priya", preferences: { time: "", budget: "", language: "" } }));
      expect(cleared.response.status).toBe(200);
      expect(cleared.body.callers.find((caller: any) => caller.id === "priya").preferences).toEqual({ time: "", budget: "", language: "" });
      const grounded = await request(baseUrl, "/turn", json({ text: "What is the NEET fee?" }));
      const delta = grounded.body.slice(0, grounded.body.indexOf('"type":"complete"'));
      expect(delta).not.toContain("as ");
    });
  });

  it("routes state and opens without fabricated prior history", async () => {
    await withServer(async baseUrl => {
      const { response, body } = await request(baseUrl, "/state");
      expect(response.status).toBe(200);
      expect(body.bookings).toEqual([]);
      expect(body.callers).toHaveLength(3);
      expect(body.callers.every((caller: any) => caller.messages.length === 0 && caller.lastContact === null)).toBe(true);
      expect(body.runtime.persistence).toBe("memory");
    });
  });

  it("keeps course grounding and caller conversations isolated", async () => {
    await withServer(async baseUrl => {
      await request(baseUrl, "/callback", json({ callerId: "priya" }));
      const turn = await request(baseUrl, "/turn", json({ text: "What is the fee and scholarship?" }));
      expect(turn.response.status).toBe(200);
      expect(turn.body).toContain('"type":"delta"');
      expect(turn.body).toContain("₹85,000");
      expect(turn.body).toContain('"type":"complete"');
      expect(turn.body.slice(0, turn.body.indexOf('"type":"complete"'))).not.toContain("₹78,000");
      const batchTurn = await request(baseUrl, "/turn", json({ text: "What are the NEET batch timings?" }));
      const batchDelta = batchTurn.body.slice(0, batchTurn.body.indexOf('"type":"complete"'));
      expect(batchDelta).toContain("4:00 PM to 8:00 PM");
      expect(batchDelta).not.toContain("Thu 4:00 PM");
      expect(batchTurn.body).toMatch(/"retrievalMs":\d/);

      const rahul = await request(baseUrl, "/callback", json({ callerId: "rahul" }));
      const rahulState = rahul.body as StateResponse;
      expect(rahulState.callers.find(caller => caller.id === "rahul")?.messages).toHaveLength(1);
      expect(rahulState.callers.find(caller => caller.id === "priya")?.messages).toHaveLength(5);
      const jeeTurn = await request(baseUrl, "/turn", json({ text: "What does JEE cost?" }));
      const jeeDelta = jeeTurn.body.slice(0, jeeTurn.body.indexOf('"type":"complete"'));
      expect(jeeDelta).toContain("₹78,000");
      expect(jeeDelta).not.toContain("₹85,000");
      const jeeBatch = await request(baseUrl, "/turn", json({ text: "What are the JEE batch timings?" }));
      expect(jeeBatch.body).toContain("6:00 AM to 9:00 AM");
      const policy = await request(baseUrl, "/turn", json({ text: "What is the refund policy and address?" }));
      expect(policy.body).toContain("14 days");
      expect(policy.body).toContain("FC Road, Pune");
    });
  });

  it("requires explicit booking confirmation, is idempotent, and enforces synthetic NEET capacity", async () => {
    await withServer(async baseUrl => {
      await request(baseUrl, "/callback", json({ callerId: "priya" }));
      const inquiry = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: false }));
      expect(inquiry.response.status).toBe(400);
      const first = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: true }));
      expect(first.response.status).toBe(200);
      expect(first.body.bookings).toHaveLength(1);
      const duplicate = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: true }));
      expect(duplicate.body.bookings).toHaveLength(1);
      const secondSlot = await request(baseUrl, "/book", json({ slot: "Sat 4:00 PM", confirmed: true }));
      expect(secondSlot.response.status).toBe(409);
      expect(secondSlot.body.error).toContain("single NEET demo seat");
      expect(first.body.bookings[0].externalDelivery).toBe(false);
      const afterBlocked = await request(baseUrl, "/state");
      expect(afterBlocked.body.trace.some((step: any) => step.status === "blocked" && step.tool === "persist-booking")).toBe(true);
    });
  });

  it("persists interruption and resumes the same caller without mixing callers", async () => {
    await withServer(async baseUrl => {
      await request(baseUrl, "/callback", json({ callerId: "sneha" }));
      const connected = await request(baseUrl, "/state");
      const callbackStartedAt = connected.body.callers.find((caller: any) => caller.id === "sneha").lastContact;
      await request(baseUrl, "/turn", json({ text: "Which demo times are available?" }));
      await request(baseUrl, "/hangup", json({ callerId: "sneha" }));
      const interrupted = await request(baseUrl, "/state");
      expect(interrupted.body.callers.find((caller: any) => caller.id === "sneha").status).toBe("interrupted");
      await request(baseUrl, "/callback", json({ callerId: "sneha" }));
      const resumed = await request(baseUrl, "/turn", json({ text: "Can you repeat that?" }));
      expect(resumed.body.slice(0, resumed.body.indexOf('"type":"complete"'))).toContain("Welcome back");
      expect(resumed.body).toContain('"type":"complete"');
      const state = await request(baseUrl, "/state");
      const sneha = state.body.callers.find((caller: any) => caller.id === "sneha");
      expect(sneha.messages.map((message: any) => message.text).join(" ")).toContain("Welcome back");
      expect(sneha.status).toBe("connected");
      expect(sneha.lastContact).not.toBe(callbackStartedAt);
    });
  });

  it("parses Moss delta frames and represents missing timing separately", () => {
    expect(parseMossSseFrame('event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Hello"}')).toEqual({ type: "response.output_text.delta", delta: "Hello" });
    expect(parseMossSseFrame("data: [DONE]")).toBeNull();
  });
});
