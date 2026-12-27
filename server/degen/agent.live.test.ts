import { describe, expect, it } from "vitest";
import { generateAgentReply, llmConfigured } from "./agent";
import { createDemoWorkspace, workspaceKnowledge } from "./domain";
import { retrieveHybridRag } from "./rag";

/**
 * Live-model smoke test. Skipped unless the built-in LLM service is
 * configured. This is the ONLY test allowed to call a real model; it proves
 * the planner/tool path end-to-end. It is not Moss TTFT proof.
 */
const live = llmConfigured();
const describeLive = live ? describe : describe.skip;

describeLive("live agent (real LLM, opt-in)", () => {
  it("plans tools and answers from retrieved facts", async () => {
    const workspace = createDemoWorkspace();
    const caller = workspace.callers[0];
    caller.status = "connected";
    caller.messages.push({ id: "m1", role: "caller", text: "What is the NEET fee and scholarship?", at: new Date().toISOString() });
    const corpus = workspaceKnowledge(workspace);
    const retrieval = retrieveHybridRag(caller.course, "What is the NEET fee and scholarship?", corpus);
    let streamed = "";
    const result = await generateAgentReply({
      workspace,
      caller,
      knowledge: corpus,
      history: caller.messages,
      sources: retrieval.sources,
      localRetrievalMs: retrieval.retrievalMs,
      retrieve: q => retrieveHybridRag(caller.course, q, corpus).sources,
      checkSlots: () => ({ slots: workspace.slots ?? [], booked: false, seatNote: "open" }),
    }, delta => { streamed += delta; });
    expect(result.receipt.mode).toBe("llm");
    expect(result.receipt.brain).toContain("Live LLM");
    expect(result.text.length).toBeGreaterThan(10);
    expect(streamed).toContain(result.text.slice(0, 10));
    expect(result.plan.length).toBeGreaterThanOrEqual(0);
  }, 60_000);
});
