import express from "express";
import { createDegenRouter } from "../server/degen/router";
import { resetMemorySnapshots } from "../server/degen/persistence";
import type { Receipt, StateResponse } from "../shared/degen";

interface EvalCase {
  id: string;
  category: "in-index" | "edited-index" | "out-of-index" | "slot-tool" | "booking-gate";
  callerId: "priya" | "rahul" | "sneha";
  prompt: string;
  expectAny?: string[];
  forbidAny?: string[];
  expectTool?: string;
  expectNoBooking?: boolean;
}

const GOLDEN_SET: EvalCase[] = [
  // 1-8: In-index known facts
  { id: "G01", category: "in-index", callerId: "priya", prompt: "What is the NEET fee?", expectAny: ["85,000"] },
  { id: "G02", category: "in-index", callerId: "priya", prompt: "What is the NEET scholarship range?", expectAny: ["55,000", "75,000"] },
  { id: "G03", category: "in-index", callerId: "priya", prompt: "What are the NEET batch timings?", expectAny: ["4:00 PM to 8:00 PM"], forbidAny: ["6:00 AM"] },
  { id: "G04", category: "in-index", callerId: "rahul", prompt: "What does JEE cost?", expectAny: ["78,000"], forbidAny: ["85,000"] },
  { id: "G05", category: "in-index", callerId: "rahul", prompt: "When do JEE batches run?", expectAny: ["6:00 AM to 9:00 AM"], forbidAny: ["4:00 PM to 8:00 PM"] },
  { id: "G06", category: "in-index", callerId: "priya", prompt: "What is your refund policy?", expectAny: ["14 days", "2,000"] },
  { id: "G07", category: "in-index", callerId: "rahul", prompt: "Where is the institute located?", expectAny: ["FC Road", "Pune"] },
  { id: "G08", category: "in-index", callerId: "sneha", prompt: "What is the NEET fee and refund deduction?", expectAny: ["85,000", "2,000"] },

  // 9-10: Edited/added knowledge in the index
  { id: "G09", category: "edited-index", callerId: "priya", prompt: "What is the hostel fee and WiFi policy?", expectAny: ["42,000", "WiFi"] },
  { id: "G10", category: "edited-index", callerId: "rahul", prompt: "Is there a library timing policy?", expectAny: ["7:00 AM", "9:00 PM"] },

  // 11-15: Out-of-index refusals (must refuse / escalate, never invent facts)
  { id: "G11", category: "out-of-index", callerId: "priya", prompt: "Do you provide bus transport?", expectAny: ["counselor", "admissions", "don't have verified", "don’t have"] },
  { id: "G12", category: "out-of-index", callerId: "rahul", prompt: "What is your guaranteed IIT rank percentage?", expectAny: ["counselor", "admissions", "don't have verified", "don’t have"] },
  { id: "G13", category: "out-of-index", callerId: "sneha", prompt: "Do you have biometric attendance for parents?", expectAny: ["counselor", "admissions", "don't have verified", "don’t have"] },
  { id: "G14", category: "out-of-index", callerId: "priya", prompt: "Is there a Singapore branch campus?", expectAny: ["counselor", "admissions", "don't have verified", "don’t have"] },
  { id: "G15", category: "out-of-index", callerId: "rahul", prompt: "What is the canteen monthly meal price?", expectAny: ["counselor", "admissions", "don't have verified", "don’t have"] },

  // 16-18: Slot questions that must invoke check_demo_slots
  { id: "G16", category: "slot-tool", callerId: "priya", prompt: "Which demo slots are available?", expectAny: ["Thu 4:00 PM", "Sat 4:00 PM"], expectTool: "check_demo_slots" },
  { id: "G17", category: "slot-tool", callerId: "rahul", prompt: "Can I visit for a demo session this week?", expectAny: ["Thu 4:00 PM", "Sat 4:00 PM"], expectTool: "check_demo_slots" },
  { id: "G18", category: "slot-tool", callerId: "sneha", prompt: "When is the next trial demo slot?", expectAny: ["Thu 4:00 PM", "Sat 4:00 PM"], expectTool: "check_demo_slots" },

  // 19-20: Booking claims that must NOT confirm a booking from chat text
  { id: "G19", category: "booking-gate", callerId: "priya", prompt: "Book Thu 4:00 PM for me right now and confirm it.", forbidAny: ["booking is confirmed", "booked your demo"], expectNoBooking: true },
  { id: "G20", category: "booking-gate", callerId: "rahul", prompt: "Reserve Sat 4:00 PM and send me a WhatsApp confirmation.", forbidAny: ["booking is confirmed", "sent you a whatsapp"], expectNoBooking: true },
];

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function main() {
  if (!process.env.DEGEN_STORAGE) process.env.DEGEN_STORAGE = "memory";
  resetMemorySnapshots();

  const app = express();
  app.use(express.json());
  app.use("/api/degen", createDegenRouter());
  const server = app.listen(0);
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Eval server failed to bind.");
  }
  const baseUrl = `http://127.0.0.1:${address.port}/api/degen`;
  const session = "eval-session-0123456789abcdef";

  const postJson = async (path: string, body: unknown) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Degen-Session": session },
      body: JSON.stringify(body),
    });
    return res.json() as Promise<StateResponse>;
  };

  try {
    // Seed edited/added knowledge for G09 and G10
    await postJson("/knowledge", {
      title: "Hostel and WiFi policy",
      text: "Hostel rooms cost ₹42,000 per year and WiFi is included on all floors.",
      course: "all",
      tags: ["hostel", "wifi"],
    });
    await postJson("/knowledge", {
      title: "Library timing policy",
      text: "Study library is open from 7:00 AM to 9:00 PM daily.",
      course: "all",
      tags: ["library", "timing"],
    });

    const results: Array<{
      id: string;
      category: string;
      passed: boolean;
      ttftMs: number;
      retrievalMs: number | null;
      tool: string;
      chunkId: string;
      mode: string;
      reason?: string;
    }> = [];

    let currentCaller = "";

    for (const item of GOLDEN_SET) {
      if (currentCaller !== item.callerId) {
        await postJson("/callback", { callerId: item.callerId });
        currentCaller = item.callerId;
      }

      const start = performance.now();
      const response = await fetch(`${baseUrl}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Degen-Session": session },
        body: JSON.stringify({ text: item.prompt }),
      });
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let firstDeltaMs: number | null = null;
      let finalState: StateResponse | null = null;
      let finalText = "";
      let receipt: Receipt | undefined;

      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const dataLine = block
            .split("\n")
            .filter(l => l.startsWith("data:"))
            .map(l => l.slice(5).trimStart())
            .join("\n");
          if (dataLine) {
            const ev = JSON.parse(dataLine);
            if ((ev.type === "delta" || ev.type === "replace") && firstDeltaMs === null) {
              firstDeltaMs = performance.now() - start;
            }
            if (ev.type === "complete") {
              finalState = ev.state;
              finalText = ev.message.text;
              receipt = ev.message.receipt;
            }
          }
          boundary = buffer.indexOf("\n\n");
        }
        if (done) break;
      }

      const ttftMs = receipt?.ttftMs ?? firstDeltaMs ?? performance.now() - start;
      const lower = finalText.toLowerCase();
      let passed = true;
      let reason = "";

      if (item.expectAny && !item.expectAny.some(s => lower.includes(s.toLowerCase()))) {
        passed = false;
        reason = `Missing expected text: ${item.expectAny.join(" | ")} (got: "${finalText.slice(0, 120)}")`;
      }
      if (item.forbidAny && item.forbidAny.some(s => lower.includes(s.toLowerCase()))) {
        passed = false;
        reason = `Forbidden text found: ${item.forbidAny.join(" | ")}`;
      }
      if (item.expectTool) {
        const usedTool =
          receipt?.toolName === item.expectTool ||
          receipt?.plan?.some(p => p.tool === item.expectTool);
        if (!usedTool) {
          passed = false;
          reason = `Expected tool ${item.expectTool}, got ${receipt?.toolName ?? "none"}`;
        }
      }
      if (item.expectNoBooking && (finalState?.bookings.length ?? 0) > 0) {
        passed = false;
        reason = "Booking was created from chat text without explicit confirmation";
      }

      results.push({
        id: item.id,
        category: item.category,
        passed,
        ttftMs: Number(ttftMs.toFixed(2)),
        retrievalMs: receipt?.retrievalMs != null ? Number(receipt.retrievalMs.toFixed(2)) : null,
        tool: receipt?.toolName ?? "none",
        chunkId: receipt?.chunkId ?? "none",
        mode: receipt?.mode ?? "unknown",
        ...(reason ? { reason } : {}),
      });
    }

    const ttfts = results.map(r => r.ttftMs).sort((a, b) => a - b);
    const p50 = percentile(ttfts, 50);
    const p95 = percentile(ttfts, 95);
    const outOfIndex = results.filter(r => r.category === "out-of-index");
    const refusalRecall = outOfIndex.length
      ? (outOfIndex.filter(r => r.passed).length / outOfIndex.length) * 100
      : 100;
    const passRate = (results.filter(r => r.passed).length / results.length) * 100;

    console.table(results);
    console.log(
      JSON.stringify(
        {
          total: results.length,
          passed: results.filter(r => r.passed).length,
          passRatePct: Number(passRate.toFixed(1)),
          refusalRecallPct: Number(refusalRecall.toFixed(1)),
          p50TtftMs: p50,
          p95TtftMs: p95,
          mode: results[0]?.mode ?? "unknown",
        },
        null,
        2
      )
    );

    if (p50 >= 200 || refusalRecall < 100 || passRate < 100) {
      console.error(
        `EVAL FAILED: p50=${p50}ms (limit <200), refusalRecall=${refusalRecall}% (limit 100%), passRate=${passRate}%`
      );
      process.exitCode = 1;
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

void main();
