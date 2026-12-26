import { describe, expect, it } from "vitest";
import type { Caller } from "../../shared/degen";
import { createDemoWorkspace } from "./domain";
import {
  buildStructuredJoin,
  clearRagCache,
  decomposeCompoundQuery,
  extractLivePreferences,
  postProcessReply,
  retrieveHybridRag,
  routeNextAction,
} from "./rag";

describe("4-step streaming RAG engine", () => {
  it("Step 1: extracts structured preferences and semantifies NEET/JEE budget fit", () => {
    const workspace = createDemoWorkspace();
    const priya = workspace.callers.find((c: Caller) => c.id === "priya")!;
    const extracted = extractLivePreferences(
      "My budget is 60000 and I prefer evenings, Hindi please."
    );
    expect(extracted).toEqual({
      budget: "₹60,000",
      time: "Evening",
      language: "Hindi",
    });

    const join = buildStructuredJoin(workspace, priya, extracted);
    expect(join.seatCapacity).toContain("1/1 synthetic NEET demo seat open");
    expect(join.budgetFit).toContain("fits NEET scholarship range");
  });

  it("Step 2: decomposes compound queries and preserves strict course metadata isolation", () => {
    const subQueries = decomposeCompoundQuery(
      "What is the NEET fee with scholarship, evening batch timing, and refund policy?"
    );
    expect(subQueries).toEqual(["fee_scholarship", "batch_timing", "refund_policy"]);

    const neetRag = retrieveHybridRag(
      "NEET",
      "What is the fee with scholarship, evening batch timing, and refund policy?"
    );
    expect(neetRag.sources.map(s => s.id)).toEqual(
      expect.arrayContaining(["neet-fees", "neet-batch", "refund-policy"])
    );
    expect(neetRag.sources.some(s => s.course === "JEE")).toBe(false);
    expect(neetRag.scoredRecords.every(r => r.hybridScore > 0)).toBe(true);

    // Pure batch timing query must not leak demo slots
    const batchOnly = retrieveHybridRag("NEET", "What are the NEET batch timings?");
    expect(batchOnly.sources.map(s => s.id)).toEqual(["neet-batch"]);

    // Unknown ungrounded topic returns empty to force honest escalation
    const unknown = retrieveHybridRag("JEE", "Do you offer hostel WiFi and laundry?");
    expect(unknown.sources).toEqual([]);
  });

  it("Step 3: selects context-aware next actions for the Action Layer", () => {
    const workspace = createDemoWorkspace();
    const priya = workspace.callers.find((c: Caller) => c.id === "priya")!;
    const join = buildStructuredJoin(workspace, priya, {});
    const rag = retrieveHybridRag("NEET", "What demo slots are open?");
    expect(routeNextAction(priya, rag.sources, join, false)).toContain(
      "explicit user confirmation"
    );
    expect(routeNextAction(priya, [], join, false)).toContain(
      "Escalate ungrounded question"
    );
  });

  it("Step 4: catches cross-course leaks, unverified rupee claims, fake bookings, and masks raw PII", () => {
    clearRagCache();
    const workspace = createDemoWorkspace();
    const priya = workspace.callers.find((c: Caller) => c.id === "priya")!;
    const rag = retrieveHybridRag("NEET", "What is the NEET fee?");

    const clean = postProcessReply(
      priya,
      "NEET fee is ₹85,000. Scholarship range is ₹55,000–₹75,000 depending on eligibility.",
      rag.sources
    );
    expect(clean.postCheck.passed).toBe(true);
    expect(clean.postCheck.courseIsolated).toBe(true);
    expect(clean.postCheck.numbersVerified).toBe(true);
    expect(clean.postCheck.piiSafe).toBe(true);
    expect(clean.postCheck.policyCompliant).toBe(true);

    const polluted = postProcessReply(
      priya,
      "JEE fee is ₹78,000 and special fee is ₹99,999. Booking is confirmed! Call 9876543210.",
      rag.sources
    );
    expect(polluted.postCheck.passed).toBe(false);
    expect(polluted.postCheck.courseIsolated).toBe(false);
    expect(polluted.postCheck.numbersVerified).toBe(false);
    expect(polluted.postCheck.policyCompliant).toBe(false);
    expect(polluted.postCheck.piiSafe).toBe(false);
    expect(polluted.text).toContain("+91 •••• 3210");
    expect(polluted.text).not.toContain("9876543210");
  });
});
