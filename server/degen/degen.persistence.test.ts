import { describe, expect, it } from "vitest";
import { hashDegenSession } from "./router";
import { DegenStore } from "./persistence";

describe.skipIf(process.env.MANUS_WEBDEV_TEST_ACTIVE !== "1")("isolated Degen database persistence", () => {
  it("round-trips caller messages and bookings through MySQL snapshots", async () => {
    const sameHash = hashDegenSession(`stable-isolated-session-token-${Date.now()}-123456789`);
    const store = await DegenStore.create(sameHash);
    expect(store.mode).toBe("database");
    const workspace = await store.load();
    workspace.activeCallerId = "priya";
    workspace.callers[0].messages.push({ id: "persistence-message", role: "caller", text: "Persist me", at: new Date().toISOString() });
    workspace.callers[0].nextStep = "Persisted next step";
    await store.save(workspace);

    const second = await DegenStore.create(sameHash);
    const secondWorkspace = await second.load();
    expect(secondWorkspace.activeCallerId).toBe("priya");
    expect(secondWorkspace.callers[0].messages[0].text).toBe("Persist me");
  });
});
