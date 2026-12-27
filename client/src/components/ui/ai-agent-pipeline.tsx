"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Activity as ActivityIcon,
  BrainCircuit,
  CalendarCheck2,
  Database,
  FileText,
  Radio,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import type { Caller, StateResponse } from "@shared/degen";
import type { LiveTelemetry } from "@/components/degen/useDegen";
import { ms, shortTime } from "@/lib/degen";

export interface AiAgentPipelineProps {
  state: StateResponse;
  caller?: Caller;
  live?: LiveTelemetry;
  pendingTurn?: boolean;
  voiceListening?: boolean;
  voiceSpeaking?: boolean;
  className?: string;
}

const STAGE_LABELS: Record<string, string> = {
  idle: "STANDBY",
  connecting: "CONNECTING",
  listening: "LISTENING",
  retrieving: "RETRIEVING",
  inferring: "INFERRING",
  persisting: "PERSISTING",
  interrupting: "CHECKPOINTING",
  recovering: "RECOVERING",
  booking: "POLICY GATE",
  saving_prefs: "SYNCING MEMORY",
  speaking: "SPEAKING",
  completed: "SYNCED",
};

export function AiAgentPipeline({
  state,
  caller,
  live,
  pendingTurn = false,
  voiceListening = false,
  voiceSpeaking = false,
  className = "",
}: AiAgentPipelineProps) {
  const allReceipts = state.callers
    .flatMap(c => c.messages)
    .map(m => m.receipt)
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  const latestReceipt =
    caller?.messages.filter(m => m.receipt).at(-1)?.receipt ??
    allReceipts.at(-1);

  const liveMoss = allReceipts.filter(
    r => r.mode === "moss" && r.ttftMs != null
  );
  const callerBooked = Boolean(
    caller && state.bookings.some(b => b.callerId === caller.id)
  );
  const blockedCount = state.trace.filter(s => s.status === "blocked").length;
  const recentLogs = state.trace.slice(0, 7);

  const activeStage = voiceListening
    ? "listening"
    : live && live.stage !== "idle"
      ? live.stage
      : voiceSpeaking
        ? "speaking"
        : pendingTurn
          ? "inferring"
          : "idle";

  const isWorking = activeStage !== "idle" && activeStage !== "completed";

  const triggerLive =
    activeStage === "connecting" ||
    activeStage === "listening" ||
    activeStage === "recovering";
  const retrievalLive = activeStage === "retrieving";
  const inferenceLive =
    activeStage === "inferring" || activeStage === "speaking" || pendingTurn;
  const actionLive =
    activeStage === "persisting" ||
    activeStage === "booking" ||
    activeStage === "interrupting" ||
    activeStage === "saving_prefs";

  const triggerActive = Boolean(
    triggerLive || caller?.status === "connected" || voiceListening
  );
  const retrievalActive = Boolean(
    retrievalLive ||
    pendingTurn ||
    (latestReceipt && latestReceipt.retrievalMs != null)
  );
  const inferenceActive = Boolean(inferenceLive || latestReceipt);
  const memoryActive = Boolean(
    activeStage === "saving_prefs" ||
    activeStage === "persisting" ||
    activeStage === "recovering" ||
    (caller && (caller.messages.length > 0 || caller.attempts > 0))
  );
  const capacityActive =
    activeStage === "booking" ||
    state.trace.some(t => t.tool === "check-demo-capacity");
  const bookingActive =
    activeStage === "booking" || callerBooked || state.bookings.length > 0;
  const draftActive = bookingActive;

  const tickerText = voiceListening
    ? "Microphone live · capturing caller speech before streaming to backend…"
    : voiceSpeaking
      ? `Speaking grounded reply to ${caller?.name.split(" ")[0] ?? "caller"}…`
      : live?.detail ||
        (caller
          ? `Monitoring ${caller.name} (${caller.course}) · ready for next turn or policy-gated action`
          : "Standby · connect a caller or click Run guided demo to watch live execution");

  return (
    <section
      data-testid="ai-agent-pipeline"
      data-stage={activeStage}
      className={`panel pipeline-panel ${isWorking ? "working" : ""} ${className}`}
      aria-label="Live AI agent execution pipeline"
    >
      <div className="panel-header">
        <h2>
          <Zap size={14} color="var(--lime)" />
          Live agent execution pipeline
        </h2>
        <div className="pipeline-header-badges">
          <span
            className={`pill ${isWorking ? "lime" : activeStage === "completed" ? "cyan" : ""}`}
          >
            <span
              className={`live-dot ${isWorking ? "pulsing" : ""}`}
              aria-hidden="true"
            />
            {STAGE_LABELS[activeStage] ?? activeStage.toUpperCase()}
          </span>
          <span className="pill cyan">
            {latestReceipt?.mode === "moss"
              ? "MOSS FASTLANE-1"
              : latestReceipt?.mode === "llm"
                ? `LIVE LLM · ${(latestReceipt.brain ?? "MODEL").toUpperCase()}`
                : latestReceipt?.mode === "local"
                  ? "LOCAL FALLBACK · MODEL UNAVAILABLE"
                  : state.runtime?.brain
                    ? state.runtime.brain.toUpperCase()
                    : "STANDBY"}
          </span>
          <span className="pill">
            {state.trace.length} trace step{state.trace.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Live real-time stage ticker */}
      <div className={`pipeline-ticker ${isWorking ? "active" : ""}`}>
        <ActivityIcon
          size={12}
          color={isWorking ? "var(--lime)" : "var(--cyan)"}
        />
        <span className="ticker-label">
          {isWorking ? "LIVE NOW" : "PIPELINE"}
        </span>
        <span className="ticker-text">{tickerText}</span>
        {live?.retrievalMs != null && (
          <span className="ticker-metric">
            {ms(live.retrievalMs)} ms lookup
          </span>
        )}
      </div>

      <div className="pipeline-body">
        <div className="pipeline-stage-wrap">
          <div className="pipeline-flow">
            {/* Stage 1: Trigger */}
            <motion.div
              className={`pipe-node ${triggerActive ? "active lime" : ""} ${triggerLive ? "live-focus" : ""}`}
              animate={
                triggerLive
                  ? {
                      borderColor: [
                        "rgba(213,248,107,0.45)",
                        "rgba(213,248,107,0.95)",
                        "rgba(213,248,107,0.45)",
                      ],
                    }
                  : undefined
              }
              transition={{ duration: 1.1, repeat: Infinity }}
            >
              <div className="pipe-node-top">
                <Radio size={13} color="var(--lime)" />
                <span>01 · TRIGGER</span>
                <em className={`pipe-chip ${triggerLive ? "live" : ""}`}>
                  {triggerLive ? "LIVE" : triggerActive ? "ON" : "IDLE"}
                </em>
              </div>
              <b>
                {voiceListening
                  ? "Browser Voice Input"
                  : activeStage === "recovering"
                    ? "Recovery Reconnect"
                    : "Callback / Turn"}
              </b>
              <small>
                {caller
                  ? `${caller.name} · ${caller.course}`
                  : "Awaiting caller selection"}
              </small>
            </motion.div>

            <div className="pipe-connector" aria-hidden="true">
              <span className={`pipe-wire ${triggerActive ? "lit" : ""}`} />
              {(triggerActive || isWorking) && (
                <motion.span
                  className="pipe-packet lime"
                  animate={{ x: [0, 26], opacity: [0, 1, 0] }}
                  transition={{
                    duration: triggerLive || retrievalLive ? 0.65 : 1.35,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}
            </div>

            {/* Stage 2: Retrieval */}
            <motion.div
              className={`pipe-node ${retrievalActive ? "active cyan" : ""} ${retrievalLive ? "live-focus" : ""}`}
              animate={
                retrievalLive
                  ? {
                      borderColor: [
                        "rgba(133,217,231,0.45)",
                        "rgba(133,217,231,0.98)",
                        "rgba(133,217,231,0.45)",
                      ],
                    }
                  : undefined
              }
              transition={{ duration: 1.0, repeat: Infinity }}
            >
              <div className="pipe-node-top">
                <Database size={13} color="var(--cyan)" />
                <span>02 · RETRIEVAL</span>
                <em className={`pipe-chip ${retrievalLive ? "live cyan" : ""}`}>
                  {retrievalLive ? "LIVE" : retrievalActive ? "HIT" : "IDLE"}
                </em>
              </div>
              <b>Course-Filtered Index</b>
              <small>
                {retrievalLive
                  ? `Scanning ${caller?.course ?? "course"} records…`
                  : latestReceipt
                    ? `${latestReceipt.mode === "moss" ? "X-Moss-Retrieve-Ms" : "Hybrid RAG"}: ${ms(latestReceipt.retrievalMs)} ms · ${latestReceipt.sources.length} src${latestReceipt.rag?.scoredRecords[0] ? ` (${latestReceipt.rag.scoredRecords[0].hybridScore.toFixed(2)})` : ""}${latestReceipt.rag?.cacheHit ? " · cache" : ""}`
                    : `${state.knowledge.length} synthetic records ready`}
              </small>
            </motion.div>

            <div className="pipe-connector" aria-hidden="true">
              <span
                className={`pipe-wire ${retrievalActive ? "lit cyan" : ""}`}
              />
              {(retrievalActive || isWorking) && (
                <motion.span
                  className="pipe-packet cyan"
                  animate={{ x: [0, 26], opacity: [0, 1, 0] }}
                  transition={{
                    duration: retrievalLive || inferenceLive ? 0.65 : 1.35,
                    delay: 0.2,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}
            </div>

            {/* Stage 3: Inference Agent */}
            <motion.div
              className={`pipe-node core ${inferenceActive ? "active violet" : ""} ${inferenceLive ? "live-focus" : ""}`}
              animate={
                inferenceLive
                  ? {
                      borderColor: [
                        "rgba(185,165,249,0.45)",
                        "rgba(185,165,249,0.98)",
                        "rgba(185,165,249,0.45)",
                      ],
                    }
                  : undefined
              }
              transition={{ duration: 1.0, repeat: Infinity }}
            >
              <div className="pipe-node-top">
                <BrainCircuit size={13} color="var(--violet)" />
                <span>03 · INFERENCE CORE</span>
                <em
                  className={`pipe-chip ${inferenceLive ? "live violet" : ""}`}
                >
                  {inferenceLive ? "LIVE" : inferenceActive ? "DONE" : "IDLE"}
                </em>
              </div>
              <b>
                {latestReceipt?.mode === "moss"
                  ? "moss/fastlane-1"
                  : latestReceipt?.mode === "llm"
                    ? (latestReceipt.brain ?? "Live LLM")
                    : latestReceipt?.mode === "local"
                      ? "Local fallback (model unavailable)"
                      : (state.runtime?.brain ?? "Standby")}
              </b>
              <small>
                {inferenceLive
                  ? voiceSpeaking
                    ? "Speaking grounded answer…"
                    : "Streaming SSE response…"
                  : latestReceipt?.mode === "moss"
                    ? `TTFT ${ms(latestReceipt.ttftMs)} ms · ${latestReceipt.intent}`
                    : latestReceipt?.mode === "llm"
                      ? `Full turn ${ms(latestReceipt.processingMs)} ms · no token TTFT (non-streaming model) · ${latestReceipt.intent}`
                      : latestReceipt
                        ? `TTFT — (local fallback) · ${ms(latestReceipt.processingMs)} ms`
                        : "Streaming SSE · keys server-only"}
              </small>
            </motion.div>

            <div className="pipe-connector" aria-hidden="true">
              <span
                className={`pipe-wire ${inferenceActive || actionLive ? "lit violet" : ""}`}
              />
              {(inferenceActive || actionLive) && (
                <motion.span
                  className="pipe-packet violet"
                  animate={{ x: [0, 26], opacity: [0, 1, 0] }}
                  transition={{
                    duration: actionLive ? 0.65 : 1.35,
                    delay: 0.35,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}
            </div>

            {/* Stage 4: Parallel Bounded Action Fan-Out */}
            <div className="pipe-fanout">
              <div
                className={`pipe-tool ${memoryActive ? "lit" : ""} ${activeStage === "saving_prefs" || activeStage === "persisting" || activeStage === "recovering" ? "live-focus" : ""}`}
              >
                <BrainCircuit size={12} color="var(--violet)" />
                <div>
                  <b>Caller Memory</b>
                  <span>
                    {caller
                      ? `${caller.messages.length} msgs · ${caller.preferences.budget || "no budget"}`
                      : "Scoped by session"}
                  </span>
                </div>
              </div>
              <div
                className={`pipe-tool ${capacityActive ? "lit" : ""} ${activeStage === "booking" ? "live-focus" : ""}`}
              >
                <ShieldCheck size={12} color="var(--cyan)" />
                <div>
                  <b>Policy &amp; Post-Check</b>
                  <span>
                    {blockedCount > 0
                      ? `${blockedCount} conflict blocked`
                      : latestReceipt?.rag?.postCheck.passed
                        ? `4/4 RAG checks · ${state.slots.length} slots`
                        : `${state.slots.length} allowed slots`}
                  </span>
                </div>
              </div>
              <div
                className={`pipe-tool ${bookingActive ? "lit lime" : ""} ${activeStage === "booking" ? "live-focus" : ""}`}
              >
                <CalendarCheck2 size={12} color="var(--lime)" />
                <div>
                  <b>Internal Booking</b>
                  <span>
                    {state.bookings.length > 0
                      ? `${state.bookings.length} saved · idempotent`
                      : "Requires confirmation"}
                  </span>
                </div>
              </div>
              <div className={`pipe-tool ${draftActive ? "lit" : ""}`}>
                <FileText size={12} color="#adb4be" />
                <div>
                  <b>WhatsApp Draft</b>
                  <span>
                    {draftActive
                      ? "Draft ready · external off"
                      : "Draft only · external off"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Hackathon Judging Pillars Live Telemetry Bar */}
          <div className="pipeline-stats">
            <div>
              <span>SPEED</span>
              <b>
                {liveMoss.length
                  ? `${ms(liveMoss[liveMoss.length - 1].ttftMs)} ms TTFT`
                  : latestReceipt?.mode === "llm"
                    ? `${ms(latestReceipt.processingMs)} ms full turn`
                    : latestReceipt
                      ? `${ms(latestReceipt.retrievalMs)} ms lookup`
                      : "Awaiting turn"}
              </b>
            </div>
            <div>
              <span>ACTION LAYER</span>
              <b>
                {state.trace.filter(s => s.status === "success").length} passed
                · {blockedCount} gated
              </b>
            </div>
            <div>
              <span>USEFULNESS</span>
              <b>
                {allReceipts.filter(r => r.sources.length > 0).length} grounded
                replies
              </b>
            </div>
            <div>
              <span>EXECUTION</span>
              <b>
                {state.runtime.persistence === "database"
                  ? "MySQL persisted"
                  : "Memory only"}{" "}
                · {state.bookings.length} booked
              </b>
            </div>
          </div>
        </div>

        {/* Scrolling Real Execution Log */}
        <div className="pipeline-log">
          <div className="pipeline-log-head">
            <Terminal size={12} color="var(--cyan)" />
            <span>EXECUTION STREAM</span>
            <small>{state.trace.length} events</small>
          </div>
          <div className="pipeline-log-rows">
            <AnimatePresence initial={false}>
              {isWorking && (
                <motion.div
                  key={`live-${activeStage}`}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="pipe-log-row inflight"
                >
                  <span className="pipe-log-kind live">LIVE</span>
                  <b>{STAGE_LABELS[activeStage] ?? activeStage}</b>
                  <p>{tickerText}</p>
                </motion.div>
              )}
              {recentLogs.length ? (
                recentLogs.map(step => (
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`pipe-log-row ${step.status === "blocked" ? "blocked" : ""}`}
                  >
                    <time>{shortTime(step.at)}</time>
                    <span
                      className={`pipe-log-kind ${step.kind === "WRITE" ? "write" : ""}`}
                    >
                      {step.kind}
                    </span>
                    <b>{step.tool}</b>
                    <p>{step.detail}</p>
                  </motion.div>
                ))
              ) : !isWorking ? (
                <div className="pipe-log-empty">
                  Start a callback, pick a quick scenario, or run the guided
                  demo to watch real READ/WRITE steps stream live.
                </div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
