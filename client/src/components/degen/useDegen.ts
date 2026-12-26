import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { StateResponse, Caller } from "@shared/degen";
import { api, streamTurn } from "@/lib/degen";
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
  const [guide, setGuide] = useState("");
  const guideRun = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const lock = useRef(false);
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
  async function act(path: string, payload: unknown) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      return await mutate(path, payload);
    } catch (e) {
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
    setPending({ callerId, text, answer: "" });
    try {
      const result = await streamTurn(text, delta =>
        setPending(previous =>
          previous ? { ...previous, answer: previous.answer + delta } : previous
        )
      );
      stateRef.current = result.state;
      setState(result.state);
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
      toast.error((e as Error).message);
      await load();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function callback(callerId: string) {
    return act("callback", { callerId });
  }
  async function hangup() {
    return act("hangup", {});
  }
  async function preferences(callerId: string, values: Caller["preferences"]) {
    const next = await act("preferences", { callerId, preferences: values });
    if (next) toast.success("Caller preferences saved.");
    return next;
  }
  async function book(slot: string) {
    const next = await act("book", { slot, confirmed: true });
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
      await mutate("callback", { callerId: "priya" });
      check();
      setGuide("2 / 5 · Answering from institute records");
      await turn("Is there a seat in the NEET evening batch?");
      check();
      setGuide("3 / 5 · Remembering preferences");
      await turn(
        "My budget is 60000 and I prefer evenings. What is the NEET scholarship fee?"
      );
      check();
      setGuide("4 / 5 · Interrupting and recovering");
      await mutate("hangup", {});
      check();
      await mutate("callback", { callerId: "priya" });
      check();
      setGuide("5 / 5 · Confirming an internal demo booking");
      await mutate("book", { slot: "Thu 4:00 PM", confirmed: true });
      setGuide(
        "Complete · Voice-ready, remembered and recovered. Explore the saved trace."
      );
      toast.success("Guided sample flow complete.");
    } catch (e) {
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
    guide,
    load,
    callback,
    hangup,
    send,
    preferences,
    book,
    runGuide,
    stopGuide,
  };
}
