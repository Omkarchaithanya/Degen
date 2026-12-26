import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { StateResponse, Caller } from "@shared/degen";
import { api, streamTurn } from "@/lib/degen";

export type LiveStage =
  | "idle"
  | "connecting"
  | "retrieving"
  | "inferring"
  | "persisting"
  | "interrupting"
  | "recovering"
  | "booking"
  | "saving_prefs"
  | "completed";

export interface LiveTelemetry {
  stage: LiveStage;
  detail: string;
  updatedAt: number;
  retrievalMs?: number;
  sourceCount?: number;
}

const pause = (msDelay: number) =>
  new Promise(resolve => setTimeout(resolve, msDelay));

export function useDegen() {
  const [state, setState] = useState<StateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{
    callerId: string;
    text: string;
    answer: string;
  } | null>(null);
  const [live, setLive] = useState<LiveTelemetry>({
    stage: "idle",
    detail: "Standby · select a caller or launch a live scenario",
    updatedAt: Date.now(),
  });
  const [guide, setGuide] = useState("");
  const guideRun = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const lock = useRef(false);
  const settleTimer = useRef<number | null>(null);

  const emitLive = useCallback(
    (
      stage: LiveStage,
      detail: string,
      extra?: { retrievalMs?: number; sourceCount?: number },
      autoSettleMs?: number
    ) => {
      if (settleTimer.current) {
        window.clearTimeout(settleTimer.current);
        settleTimer.current = null;
      }
      setLive({
        stage,
        detail,
        updatedAt: Date.now(),
        ...(extra ?? {}),
      });
      if (autoSettleMs && autoSettleMs > 0) {
        settleTimer.current = window.setTimeout(() => {
          setLive(prev =>
            prev.stage === stage
              ? {
                  stage: "idle",
                  detail: stateRef.current?.activeCallerId
                    ? "Connected · listening for next caller turn"
                    : "Standby · select a caller or launch a live scenario",
                  updatedAt: Date.now(),
                }
              : prev
          );
          settleTimer.current = null;
        }, autoSettleMs);
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const next = await api("state");
      stateRef.current = next;
      setState(next);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function mutate(
    path: string,
    payload: unknown
  ): Promise<StateResponse> {
    const next = await api<StateResponse>(path, payload);
    stateRef.current = next;
    setState(next);
    return next;
  }

  async function act(
    path: string,
    payload: unknown,
    stage: LiveStage,
    detail: string,
    doneDetail: string
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    emitLive(stage, detail);
    try {
      const next = await mutate(path, payload);
      emitLive("completed", doneDetail, undefined, 2200);
      return next;
    } catch (e) {
      emitLive("idle", (e as Error).message);
      toast.error((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function turn(text: string) {
    const callerId = stateRef.current?.activeCallerId;
    if (!callerId)
      throw new Error("Choose a caller and start a callback first.");
    const active = stateRef.current?.callers.find(c => c.id === callerId);
    setPending({ callerId, text, answer: "" });
    emitLive(
      "retrieving",
      `Filtering ${active?.course ?? "course"} records for ${active?.name.split(" ")[0] ?? "caller"}…`
    );
    try {
      const result = await streamTurn(
        text,
        delta =>
          setPending(previous =>
            previous
              ? { ...previous, answer: previous.answer + delta }
              : previous
          ),
        stageEvent => {
          emitLive(stageEvent.stage, stageEvent.detail, {
            retrievalMs: stageEvent.retrievalMs,
            sourceCount: stageEvent.sourceCount,
          });
        }
      );
      stateRef.current = result.state;
      setState(result.state);
      const srcCount = result.message.receipt?.sources.length ?? 0;
      const retMs = result.message.receipt?.retrievalMs;
      emitLive(
        "completed",
        srcCount > 0
          ? `Grounded in ${srcCount} ${active?.course ?? "course"} record${srcCount === 1 ? "" : "s"} · saved to MySQL`
          : "Escalation flagged · conversation persisted to MySQL",
        { retrievalMs: retMs ?? undefined, sourceCount: srcCount },
        2400
      );
      return result.message;
    } finally {
      setPending(null);
    }
  }

  async function send(text: string) {
    if (lock.current || !text.trim()) return;
    lock.current = true;
    setBusy(true);
    try {
      return await turn(text.trim());
    } catch (e) {
      emitLive("idle", (e as Error).message);
      toast.error((e as Error).message);
      await load();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function callback(callerId: string) {
    const target = stateRef.current?.callers.find(c => c.id === callerId);
    const isResume = Boolean(
      target && (target.status === "interrupted" || target.messages.length > 0)
    );
    return act(
      "callback",
      { callerId },
      isResume ? "recovering" : "connecting",
      isResume
        ? `Restoring ${target?.name}'s saved checkpoint & memory from MySQL…`
        : `Connecting browser callback for ${target?.name ?? callerId} (${target?.course ?? ""})…`,
      isResume
        ? `Recovered ${target?.name}'s saved transcript & next step`
        : `Connected ${target?.name ?? callerId} · caller memory loaded`
    );
  }

  async function quickLaunch(callerId: string, question: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const target = stateRef.current?.callers.find(c => c.id === callerId);
    try {
      emitLive(
        "connecting",
        `Connecting ${target?.name ?? callerId} (${target?.course ?? ""}) for live turn…`
      );
      await mutate("callback", { callerId });
      await pause(220);
      return await turn(question);
    } catch (e) {
      emitLive("idle", (e as Error).message);
      toast.error((e as Error).message);
      await load();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function hangup() {
    const active = stateRef.current?.callers.find(
      c => c.id === stateRef.current?.activeCallerId
    );
    return act(
      "hangup",
      {},
      "interrupting",
      `Writing interruption checkpoint for ${active?.name ?? "caller"}…`,
      `Checkpoint saved · ${active?.name ?? "caller"} ready to resume`
    );
  }

  async function preferences(callerId: string, values: Caller["preferences"]) {
    const next = await act(
      "preferences",
      { callerId, preferences: values },
      "saving_prefs",
      "Updating caller preferences in MySQL workspace…",
      "Caller preferences saved & synced across callbacks"
    );
    if (next) toast.success("Caller preferences saved.");
    return next;
  }

  async function book(slot: string) {
    const next = await act(
      "book",
      { slot, confirmed: true },
      "booking",
      `Checking ${slot} capacity policy gate & persisting internal booking…`,
      `Internal demo booked for ${slot} · WhatsApp draft prepared`
    );
    if (next) toast.success("Demo booking saved. Message draft is ready.");
  }

  async function runGuide() {
    if (lock.current) return;
    const run = ++guideRun.current;
    lock.current = true;
    setBusy(true);
    const check = () => {
      if (run !== guideRun.current)
        throw new Error("Guided demo stopped. Your progress is saved.");
    };
    try {
      setGuide("1 / 5 · Starting a sample callback");
      emitLive(
        "connecting",
        "Step 1/5 · Connecting Priya Sharma (NEET) & recalling profile…"
      );
      await mutate("callback", { callerId: "priya" });
      await pause(340);
      check();

      setGuide("2 / 5 · Answering from institute records");
      await turn("Is there a seat in the NEET evening batch?");
      await pause(340);
      check();

      setGuide("3 / 5 · Remembering preferences");
      await turn(
        "My budget is 60000 and I prefer evenings. What is the NEET scholarship fee?"
      );
      await pause(340);
      check();

      setGuide("4 / 5 · Interrupting and recovering");
      emitLive(
        "interrupting",
        "Step 4/5 · Simulating hangup & saving long-horizon checkpoint…"
      );
      await mutate("hangup", {});
      await pause(360);
      check();

      emitLive(
        "recovering",
        "Step 4/5 · Reconnecting Priya with saved memory & next step…"
      );
      await mutate("callback", { callerId: "priya" });
      await pause(340);
      check();

      setGuide("5 / 5 · Confirming an internal demo booking");
      emitLive(
        "booking",
        "Step 5/5 · Checking Thu 4:00 PM capacity gate & saving internal booking…"
      );
      await mutate("book", { slot: "Thu 4:00 PM", confirmed: true });
      emitLive(
        "completed",
        "Guided flow complete · Voice, memory, recovery & booking persisted",
        undefined,
        3500
      );
      setGuide(
        "Complete · Voice-ready, remembered and recovered. Explore the saved trace."
      );
      toast.success("Guided sample flow complete.");
    } catch (e) {
      emitLive("idle", (e as Error).message);
      setGuide((e as Error).message);
      toast.error((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function stopGuide() {
    guideRun.current++;
    setGuide("Stopping after the current step…");
  }

  return {
    state,
    loading,
    error,
    busy,
    pending,
    live,
    guide,
    load,
    callback,
    quickLaunch,
    hangup,
    send,
    preferences,
    book,
    runGuide,
    stopGuide,
  };
}
