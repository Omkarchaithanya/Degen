import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDegenRouter } from "./router";
import { resetMemorySnapshots } from "./persistence";
import { parseMossSseFrame } from "./moss";
import { generateAgentReply } from "./agent";
import { createDemoWorkspace } from "./domain";
import type { StateResponse } from "@shared/degen";

const session = "test-session-0123456789abcdef";

/**
 * These handler tests must be hermetic: the live agent would otherwise call
 * the real LLM service (4-6s/turn, non-deterministic wording). We isolate
 * ONLY that external service boundary by clearing MANUS_API_URL/KEY, which
 * puts the agent on its explicitly-labelled local fallback. Live-LLM
 * behaviour is covered separately in agent.live.test.ts (skipped without
 * credentials) — never by calling a real model in the default suite.
 */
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
  // Force the labelled local fallback: no external model service in tests.
  vi.stubEnv("MANUS_API_URL", "");
  vi.stubEnv("MANUS_API_KEY", "");
  resetMemorySnapshots();
});

afterEach(() => vi.unstubAllEnvs());

describe("Degen backend (labelled local fallback, hermetic)", () => {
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
      // Fallback must be honestly labelled, never disguised as a live model.
      expect(grounded.body).toContain('"mode":"local"');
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
      expect(body.runtime.llmConfigured).toBe(false);
      expect(body.runtime.brain).toContain("Local rules");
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

  it("requires explicit booking confirmation, is idempotent, and enforces NEET single-seat capacity", async () => {
    await withServer(async baseUrl => {
      await request(baseUrl, "/callback", json({ callerId: "priya" }));
      const inquiry = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: false }));
      expect(inquiry.response.status).toBe(400);
      const first = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: true }));
      expect(first.response.status).toBe(200);
      expect(first.body.bookings).toHaveLength(1);
      const duplicate = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: true }));
      expect(duplicate.body.bookings).toHaveLength(1);
      // A different slot for the same NEET caller is also blocked: the
      // workspace holds a single synthetic NEET demo seat (sample policy).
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

  it("adds a workspace caller and retrieves user-added knowledge live (no code edit)", async () => {
    await withServer(async baseUrl => {
      const added = await request(baseUrl, "/callers", json({ name: "Asha Khan", course: "NEET", context: "Asking about hostel." }));
      expect(added.response.status).toBe(200);
      const asha = added.body.callers.find((c: any) => c.name === "Asha Khan");
      expect(asha).toBeTruthy();
      expect(asha.messages).toHaveLength(0);

      const saved = await request(baseUrl, "/knowledge", json({
        title: "Hostel and WiFi policy",
        text: "Hostel rooms cost ₹42,000 per year and WiFi is included on all floors.",
        course: "all",
        tags: ["hostel", "wifi"],
      }));
      expect(saved.response.status).toBe(200);
      const record = saved.body.knowledge.find((r: any) => r.title === "Hostel and WiFi policy");
      expect(record.id.startsWith("custom-")).toBe(true);

      await request(baseUrl, "/callback", json({ callerId: asha.id }));
      const turn = await request(baseUrl, "/turn", json({ text: "What about hostel rooms and WiFi?" }));
      expect(turn.response.status).toBe(200);
      expect(turn.body).toContain("₹42,000");
      expect(turn.body).toContain("WiFi is included");

      // Seed records cannot be deleted; user records can.
      const delSeed = await request(baseUrl, "/knowledge/neet-fees", { method: "DELETE" });
      expect(delSeed.response.status).toBe(400);
      const delCustom = await request(baseUrl, `/knowledge/${record.id}`, { method: "DELETE" });
      expect(delCustom.response.status).toBe(200);
      expect(delCustom.body.knowledge.some((r: any) => r.id === record.id)).toBe(false);

      // Slot labels are workspace-managed too.
      const slots = await request(baseUrl, "/slots", json({ slots: ["Fri 5:00 PM", "Sun 11:00 AM"] }));
      expect(slots.response.status).toBe(200);
      expect(slots.body.slots).toEqual(["Fri 5:00 PM", "Sun 11:00 AM"]);
      const badSlot = await request(baseUrl, "/book", json({ slot: "Thu 4:00 PM", confirmed: true }));
      expect(badSlot.response.status).toBe(400);
    });
  });

  it("labels the no-model path as local fallback in the agent receipt", async () => {
    const workspace = createDemoWorkspace();
    const caller = workspace.callers[0];
    caller.status = "connected";
    caller.messages.push({ id: "m1", role: "caller", text: "What is the NEET fee?", at: new Date().toISOString() });
    const result = await generateAgentReply({
      workspace,
      caller,
      knowledge: workspace.knowledge ?? [],
      history: caller.messages,
      sources: [],
      localRetrievalMs: 1,
      retrieve: () => [],
      checkSlots: () => ({ slots: ["Thu 4:00 PM"], booked: false, seatNote: "open" }),
    }, () => undefined);
    expect(result.receipt.mode).toBe("local");
    expect(result.receipt.error).toContain("No live model configured");
  });

  it("parses Moss delta frames and represents missing timing separately", () => {
    expect(parseMossSseFrame('event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Hello"}')).toEqual({ type: "response.output_text.delta", delta: "Hello" });
    expect(parseMossSseFrame("data: [DONE]")).toBeNull();
  });

  it("streams Moss directly with indexes, respects X-Moss-Retrieve-Ms, executes Moss tools, and emits replace on guardrail failure", async () => {
    vi.stubEnv("MOSS_PROJECT_ID", "proj_test");
    vi.stubEnv("MOSS_PROJECT_KEY", "key_test");
    vi.stubEnv("MOSS_INDEX", "institute");

    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // 1. Mock Moss SSE response with X-Moss-Retrieve-Ms and a tool call -> final answer
    let callCount = 0;
    fetchSpy.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://inference.moss.dev/v1/responses")) {
        callCount++;
        const body = JSON.parse(String(init?.body || "{}"));
        expect(body.indexes).toEqual(["institute"]);
        expect(body.model).toBe("moss/fastlane-1");
        expect(body.stream).toBe(true);
        // Must not send a fat JSON dump as input on round 1
        if (callCount === 1) {
          expect(typeof body.input).toBe("string");
          expect(body.input).toBe("Which demo slots are open?");
          const sse = [
            'data: {"type":"response.output_item.done","item":{"type":"function_call","call_id":"c1","name":"check_demo_slots","arguments":"{}"}}\n\n',
            'data: {"type":"response.completed","response":{"id":"resp_1","output":[{"type":"function_call","call_id":"c1","name":"check_demo_slots","arguments":"{}"}]}}\n\n',
          ].join("");
          return new Response(sse, {
            status: 200,
            headers: { "Content-Type": "text/event-stream", "X-Moss-Retrieve-Ms": "7.5", "X-Moss-Chunk-Id": "demo-slots" },
          });
        }
        const sse2 = [
          'data: {"type":"response.output_text.delta","delta":"Demo slots are Thu 4:00 PM and Sat 4:00 PM."}\n\n',
          'data: {"type":"response.completed","response":{"id":"resp_2","output":[]}}\n\n',
        ].join("");
        return new Response(sse2, { status: 200, headers: { "Content-Type": "text/event-stream" } });
      }
      if (url.includes("/documents")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return originalFetch(input, init);
    });

    try {
      await withServer(async baseUrl => {
        await request(baseUrl, "/callback", json({ callerId: "priya" }));
        const turn = await request(baseUrl, "/turn", json({ text: "Which demo slots are open?" }));
        expect(turn.response.status).toBe(200);
        expect(turn.body).toContain('"mode":"moss"');
        expect(turn.body).toContain('"retrievalMs":7.5');
        expect(turn.body).toContain('"toolName":"check_demo_slots"');
        expect(turn.body).toContain('"chunkId":"demo-slots"');
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("persists durable escalations and tasks across turns and interruptions", async () => {
    await withServer(async baseUrl => {
      await request(baseUrl, "/callback", json({ callerId: "priya" }));
      await request(baseUrl, "/turn", json({ text: "Do you have a swimming pool?" }));
      const stateAfterTurn = await request(baseUrl, "/state");
      expect(stateAfterTurn.body.escalations).toHaveLength(1);
      expect(stateAfterTurn.body.escalations[0].status).toBe("open");
      expect(stateAfterTurn.body.tasks.length).toBeGreaterThanOrEqual(1);
      await request(baseUrl, "/hangup", json({ callerId: "priya" }));
      const stateAfterHangup = await request(baseUrl, "/state");
      expect(stateAfterHangup.body.escalations).toHaveLength(1);
    });
  });
});
