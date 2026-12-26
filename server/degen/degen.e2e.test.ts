import { describe, expect, it } from "vitest";

describe.skipIf(!process.env.MANUS_WEBDEV_TEST_BASE_URL)("isolated Degen full stack", () => {
  it("serves the persistent workflow through Express and SSE", async () => {
    const baseUrl = process.env.MANUS_WEBDEV_TEST_BASE_URL!;
    const session = `e2e-${Date.now()}-high-entropy-session-token`;
    const headers = { "Content-Type": "application/json", "X-Degen-Session": session };
    const get = (path: string) => fetch(`${baseUrl}/api/degen${path}`, { headers: { "X-Degen-Session": session } });
    const post = (path: string, body: unknown) => fetch(`${baseUrl}/api/degen${path}`, { method: "POST", headers, body: JSON.stringify(body) });

    const initial = await get("/state");
    expect(initial.status).toBe(200);
    const initialState = await initial.json();
    expect(initialState.runtime.persistence).toBe("database");
    expect(initialState.bookings).toEqual([]);

    expect((await post("/callback", { callerId: "priya" })).status).toBe(200);
    expect((await post("/preferences", { time: "Evening", budget: "₹60,000", language: "English" })).status).toBe(200);
    const turn = await post("/turn", { text: "What is the NEET fee?" });
    const stream = await turn.text();
    expect(turn.status).toBe(200);
    expect(stream).toContain('"type":"delta"');
    expect(stream).toContain("₹85,000");
    expect(stream).toContain('"type":"complete"');

    const exported = await get("/export");
    expect(exported.status).toBe(200);
    const saved = await exported.json();
    expect(saved.callers.find((caller: { id: string }) => caller.id === "priya").messages).toHaveLength(3);
    expect(saved.runtime.persistence).toBe("database");
  });
});
