"use client";

import { motion } from "framer-motion";
import {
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
import { ms, shortTime } from "@/lib/degen";

export interface AiAgentPipelineProps {
  state: StateResponse;
  caller?: Caller;
  pendingTurn?: boolean;
  voiceListening?: boolean;
  className?: string;
}

export function AiAgentPipeline({
  state,
  caller,
  pendingTurn = false,
  voiceListening = false,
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
  const recentLogs = state.trace.slice(0, 6);

  const triggerActive = Boolean(
    caller?.status === "connected" || voiceListening
  );
  const retrievalActive = Boolean(
    pendingTurn || (latestReceipt && latestReceipt.retrievalMs != null)
  );
  const inferenceActive = Boolean(pendingTurn || latestReceipt);
  const memoryActive = Boolean(
    caller && (caller.messages.length > 0 || caller.attempts > 0)
  );
  const capacityActive = state.trace.some(
    t => t.tool === "check-demo-capacity"
  );
  const bookingActive = callerBooked || state.bookings.length > 0;
  const draftActive = bookingActive;

  return (
    <section
      data-testid="ai-agent-pipeline"
      className={`panel pipeline-panel ${className}`}
      aria-label="Live AI agent execution pipeline"
    >
      <div className="panel-header">
        <h2>
          <Zap size={14} color="var(--lime)" />
          Live agent execution pipeline
        </h2>
        <div className="pipeline-header-badges">
          <span className="pill cyan">
            {latestReceipt?.mode === "moss"
              ? "MOSS FASTLANE-1"
              : latestReceipt?.mode === "fallback"
                ? "MOSS FALLBACK · LOCAL"
                : "DETERMINISTIC LOCAL"}
          </span>
          <span className="pill">
            {state.trace.length} trace step{state.trace.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <div className="pipeline-body">
        <div className="pipeline-stage-wrap">
          <div className="pipeline-flow">
            {/* Stage 1: Trigger */}
            <motion.div
              className={`pipe-node ${triggerActive ? "active lime" : ""}`}
              animate={
                pendingTurn || voiceListening
                  ? {
                      borderColor: [
                        "rgba(213,248,107,0.35)",
                        "rgba(213,248,107,0.85)",
                        "rgba(213,248,107,0.35)",
                      ],
                    }
                  : undefined
              }
              transition={{ duration: 1.6, repeat: Infinity }}
            >
              <div className="pipe-node-top">
                <Radio size={13} color="var(--lime)" />
                <span>01 · TRIGGER</span>
              </div>
              <b>
                {voiceListening ? "Browser Voice Input" : "Callback / Turn"}
              </b>
              <small>
                {caller
                  ? `${caller.name} · ${caller.course}`
                  : "Awaiting caller selection"}
              </small>
            </motion.div>

            <div className="pipe-connector" aria-hidden="true">
              <span className={`pipe-wire ${triggerActive ? "lit" : ""}`} />
              {(triggerActive || pendingTurn) && (
                <motion.span
                  className="pipe-packet lime"
                  animate={{ x: [0, 26], opacity: [0, 1, 0] }}
                  transition={{
                    duration: 1.1,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}
            </div>

            {/* Stage 2: Retrieval */}
            <motion.div
              className={`pipe-node ${retrievalActive ? "active cyan" : ""}`}
              animate={
                pendingTurn
                  ? {
                      borderColor: [
                        "rgba(133,217,231,0.35)",
                        "rgba(133,217,231,0.85)",
                        "rgba(133,217,231,0.35)",
                      ],
                    }
                  : undefined
              }
              transition={{ duration: 1.4, repeat: Infinity }}
            >
              <div className="pipe-node-top">
                <Database size={13} color="var(--cyan)" />
                <span>02 · RETRIEVAL</span>
              </div>
              <b>Course-Filtered Index</b>
              <small>
                {latestReceipt
                  ? `${latestReceipt.mode === "moss" ? "X-Moss-Retrieve-Ms" : "Local lookup"}: ${ms(latestReceipt.retrievalMs)} ms · ${latestReceipt.sources.length} src`
                  : `${state.knowledge.length} synthetic records ready`}
              </small>
            </motion.div>

            <div className="pipe-connector" aria-hidden="true">
              <span
                className={`pipe-wire ${retrievalActive ? "lit cyan" : ""}`}
              />
              {(retrievalActive || pendingTurn) && (
                <motion.span
                  className="pipe-packet cyan"
                  animate={{ x: [0, 26], opacity: [0, 1, 0] }}
                  transition={{
                    duration: 1.1,
                    delay: 0.25,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}
            </div>

            {/* Stage 3: Inference Agent */}
            <motion.div
              className={`pipe-node core ${inferenceActive ? "active violet" : ""}`}
              animate={pendingTurn ? { scale: [1, 1.02, 1] } : undefined}
              transition={{ duration: 1.1, repeat: Infinity }}
            >
              <div className="pipe-node-top">
                <BrainCircuit size={13} color="var(--violet)" />
                <span>03 · INFERENCE CORE</span>
              </div>
              <b>
                {latestReceipt?.mode === "moss"
                  ? "moss/fastlane-1"
                  : "Local Rules Engine"}
              </b>
              <small>
                {latestReceipt?.mode === "moss"
                  ? `TTFT ${ms(latestReceipt.ttftMs)} ms · ${latestReceipt.intent}`
                  : latestReceipt
                    ? `TTFT — (local) · ${ms(latestReceipt.processingMs)} ms`
                    : "Streaming SSE · keys server-only"}
              </small>
            </motion.div>

            <div className="pipe-connector" aria-hidden="true">
              <span
                className={`pipe-wire ${inferenceActive ? "lit violet" : ""}`}
              />
              {inferenceActive && (
                <motion.span
                  className="pipe-packet violet"
                  animate={{ x: [0, 26], opacity: [0, 1, 0] }}
                  transition={{
                    duration: 1.2,
                    delay: 0.45,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}
            </div>

            {/* Stage 4: Parallel Bounded Action Fan-Out */}
            <div className="pipe-fanout">
              <div className={`pipe-tool ${memoryActive ? "lit" : ""}`}>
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
              <div className={`pipe-tool ${capacityActive ? "lit" : ""}`}>
                <ShieldCheck size={12} color="var(--cyan)" />
                <div>
                  <b>Capacity Policy Gate</b>
                  <span>
                    {blockedCount > 0
                      ? `${blockedCount} conflict blocked`
                      : `${state.slots.length} allowed slots`}
                  </span>
                </div>
              </div>
              <div className={`pipe-tool ${bookingActive ? "lit lime" : ""}`}>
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
            {recentLogs.length ? (
              recentLogs.map(step => (
                <div
                  key={step.id}
                  className={`pipe-log-row ${step.status === "blocked" ? "blocked" : ""}`}
                >
                  <time>{shortTime(step.at)}</time>
                  <span className="pipe-log-kind">{step.kind}</span>
                  <b>{step.tool}</b>
                  <p>{step.detail}</p>
                </div>
              ))
            ) : (
              <div className="pipe-log-empty">
                Start a callback or run the guided demo to watch real READ/WRITE
                steps stream across the pipeline.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
