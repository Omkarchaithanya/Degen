"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleDotDashed,
  PauseCircle,
  Server,
  Workflow,
} from "lucide-react";
import type { ActionStep, Activity, Booking, Caller } from "@shared/degen";

export type PlanStatus =
  "completed" | "in-progress" | "interrupted" | "blocked" | "pending";

export interface PlanSubtask {
  id: string;
  title: string;
  detail: string;
  status: PlanStatus;
  server: string;
}

export interface PlanTask {
  id: string;
  title: string;
  phase: string;
  status: PlanStatus;
  server: string;
  subtasks: PlanSubtask[];
}

export interface AgentPlanProps {
  caller?: Caller;
  bookings: Booking[];
  trace: ActionStep[];
  activity: Activity[];
  voiceListening?: boolean;
  pendingTurn?: boolean;
  className?: string;
}

function StatusGlyph({ status }: { status: PlanStatus }) {
  if (status === "completed") {
    return <CheckCircle2 size={14} color="#d5f86b" />;
  }
  if (status === "in-progress") {
    return <CircleDotDashed size={14} color="#85d9e7" />;
  }
  if (status === "interrupted") {
    return <PauseCircle size={14} color="#f2877f" />;
  }
  if (status === "blocked") {
    return <AlertCircle size={14} color="#f2877f" />;
  }
  return <Circle size={13} color="#636a76" />;
}

const STATUS_LABEL: Record<PlanStatus, string> = {
  completed: "done",
  "in-progress": "active",
  interrupted: "checkpoint",
  blocked: "blocked",
  pending: "queued",
};

const STATUS_COLOR: Record<PlanStatus, string> = {
  completed: "#d5f86b",
  "in-progress": "#85d9e7",
  interrupted: "#f2877f",
  blocked: "#f2877f",
  pending: "#7d8490",
};

function derivePlan(
  caller: Caller | undefined,
  bookings: Booking[],
  trace: ActionStep[],
  activity: Activity[],
  voiceListening: boolean,
  pendingTurn: boolean
): PlanTask[] {
  const callerBookings = caller
    ? bookings.filter(b => b.callerId === caller.id)
    : [];
  const callerTurns = caller
    ? caller.messages.filter(m => m.role === "caller")
    : [];
  const agentReceipts = caller
    ? caller.messages.filter(m => m.role === "agent" && m.receipt)
    : [];
  const grounded = agentReceipts.some(
    m => (m.receipt?.sources.length ?? 0) > 0
  );
  const interrupted = caller?.status === "interrupted";
  const connected = caller?.status === "connected";
  const recovered = activity.some(ev =>
    /resum|recover|prior conversation restored/i.test(
      ev.type + ev.title + ev.detail
    )
  );
  const hasBlocked = trace.some(step => step.status === "blocked");
  const hasCapacityCheck = trace.some(
    step => step.tool === "check-demo-capacity"
  );
  const hasPrefs = Boolean(
    caller &&
    (caller.preferences.time ||
      caller.preferences.budget ||
      caller.preferences.language)
  );
  const booked = callerBookings.length > 0;

  const phase1Status: PlanStatus = !caller
    ? "pending"
    : connected || caller.attempts > 0
      ? "completed"
      : "in-progress";

  const phase2Status: PlanStatus = pendingTurn
    ? "in-progress"
    : grounded
      ? "completed"
      : connected
        ? "in-progress"
        : "pending";

  const phase3Status: PlanStatus = interrupted
    ? "interrupted"
    : recovered
      ? "completed"
      : caller && caller.messages.length > 0
        ? "in-progress"
        : "pending";

  const phase4Status: PlanStatus = booked
    ? "completed"
    : hasBlocked
      ? "blocked"
      : hasCapacityCheck || (connected && callerTurns.length > 0)
        ? "in-progress"
        : "pending";

  return [
    {
      id: "phase-voice",
      phase: "01 · VOICE AI",
      title: "Reconnect missed caller",
      status: phase1Status,
      server: "browser-voice",
      subtasks: [
        {
          id: "sub-select",
          title: caller
            ? `Caller selected: ${caller.name} (${caller.course})`
            : "Select a synthetic missed caller",
          detail: caller
            ? `${caller.attempts} callback attempt${caller.attempts === 1 ? "" : "s"} recorded`
            : "Pick Priya, Rahul, or Sneha from the queue.",
          status: caller && caller.attempts > 0 ? "completed" : "pending",
          server: "queue-router",
        },
        {
          id: "sub-speech",
          title: voiceListening
            ? "Browser speech input live"
            : "Browser voice channel ready (typed fallback active)",
          detail:
            "Optional Web Speech input & TTS output; no telephone network call is placed.",
          status: voiceListening
            ? "in-progress"
            : connected
              ? "completed"
              : "pending",
          server: "web-speech",
        },
      ],
    },
    {
      id: "phase-memory",
      phase: "02 · PERSONAL AGENT",
      title: "Retrieve course facts & recall memory",
      status: phase2Status,
      server: "moss-index",
      subtasks: [
        {
          id: "sub-ground",
          title: grounded
            ? `Grounded in ${caller?.course} records`
            : `Filter ${caller?.course ?? "course"} knowledge`,
          detail: grounded
            ? `${agentReceipts.length} receipt${agentReceipts.length === 1 ? "" : "s"} with explicit timing and source citations.`
            : "Fees, scholarships, batch timings, refund, and address stay course-isolated.",
          status: pendingTurn
            ? "in-progress"
            : grounded
              ? "completed"
              : "pending",
          server: "course-retrieval",
        },
        {
          id: "sub-prefs",
          title: "Persist caller preferences",
          detail: caller
            ? `Time: ${caller.preferences.time || "—"} · Budget: ${caller.preferences.budget || "—"} · Lang: ${caller.preferences.language || "English"}`
            : "Preferences stay attached to each caller across sessions.",
          status:
            hasPrefs && caller && caller.attempts > 0 ? "completed" : "pending",
          server: "memory-store",
        },
      ],
    },
    {
      id: "phase-horizon",
      phase: "03 · LONG-HORIZON",
      title: "Checkpoint & interruption recovery",
      status: phase3Status,
      server: "mysql-snapshot",
      subtasks: [
        {
          id: "sub-checkpoint",
          title: interrupted
            ? "Interrupted · checkpoint preserved"
            : "Snapshot persisted per workspace",
          detail: caller
            ? `Next step: ${caller.nextStep}`
            : "Transcript, preferences, and action trace survive reload.",
          status: interrupted
            ? "interrupted"
            : caller && caller.messages.length > 0
              ? "completed"
              : "pending",
          server: "drizzle-db",
        },
        {
          id: "sub-resume",
          title: recovered
            ? "Resumed with saved conversation context"
            : "Ready to resume after hangup or refresh",
          detail: recovered
            ? "Prior transcript and next step were restored without losing history."
            : "Press Interrupt, then Resume with saved memory to verify recovery.",
          status: recovered
            ? "completed"
            : interrupted
              ? "in-progress"
              : "pending",
          server: "recovery-gate",
        },
      ],
    },
    {
      id: "phase-action",
      phase: "04 · ACTION LAYER",
      title: "Policy-gated internal booking & draft",
      status: phase4Status,
      server: "policy-gate",
      subtasks: [
        {
          id: "sub-capacity",
          title: "Check allowed slots & seat capacity",
          detail: hasBlocked
            ? "Capacity policy blocked a duplicate synthetic NEET seat."
            : "Validates Thu 4:00 PM / Sat 4:00 PM and prevents duplicates.",
          status: hasBlocked
            ? "blocked"
            : booked || hasCapacityCheck
              ? "completed"
              : "pending",
          server: "slot-guard",
        },
        {
          id: "sub-booking",
          title: booked
            ? `Confirmed internally · ${callerBookings[0].slot}`
            : "Await explicit user confirmation",
          detail: booked
            ? `${callerBookings[0].id} saved · WhatsApp message kept as draft (externalDelivery: false).`
            : "Questions propose a demo only; confirmation button writes the internal record.",
          status: booked
            ? "completed"
            : connected && callerTurns.length > 0
              ? "in-progress"
              : "pending",
          server: "booking-store",
        },
      ],
    },
  ];
}

export function AgentPlan({
  caller,
  bookings,
  trace,
  activity,
  voiceListening = false,
  pendingTurn = false,
  className = "",
}: AgentPlanProps) {
  const tasks = derivePlan(
    caller,
    bookings,
    trace,
    activity,
    voiceListening,
    pendingTurn
  );

  const [expanded, setExpanded] = useState<string[]>([
    "phase-horizon",
    "phase-action",
  ]);

  const toggle = (id: string) => {
    setExpanded(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const completedCount = tasks.filter(t => t.status === "completed").length;

  return (
    <div
      data-testid="agent-plan"
      className={`agent-plan-root ${className}`}
      aria-label="Long-horizon agent plan"
    >
      <div className="agent-plan-summary">
        <span className="agent-plan-progress">
          <Workflow size={11} color="#85d9e7" />
          {completedCount}/{tasks.length} phases complete
        </span>
        <span className="agent-plan-bar" aria-hidden="true">
          <motion.i
            initial={false}
            animate={{ width: `${(completedCount / tasks.length) * 100}%` }}
            transition={{ duration: 0.28, ease: "easeOut" }}
          />
        </span>
      </div>

      <div className="agent-plan-list">
        {tasks.map(task => {
          const open = expanded.includes(task.id);
          return (
            <div
              key={task.id}
              className={`plan-task ${open ? "open" : ""} ${task.status}`}
            >
              <button
                type="button"
                className="plan-task-header"
                onClick={() => toggle(task.id)}
                aria-expanded={open}
              >
                <span className="plan-status-icon">
                  <StatusGlyph status={task.status} />
                </span>
                <div className="plan-task-meta">
                  <span className="plan-phase">{task.phase}</span>
                  <b>{task.title}</b>
                </div>
                <span
                  className="plan-state-pill"
                  style={{ color: STATUS_COLOR[task.status] }}
                >
                  {STATUS_LABEL[task.status]}
                </span>
                <ChevronDown
                  size={13}
                  className={`plan-chevron ${open ? "rotated" : ""}`}
                />
              </button>

              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    style={{ overflow: "hidden" }}
                  >
                    <div className="plan-subtasks">
                      {task.subtasks.map(sub => (
                        <div key={sub.id} className="plan-subtask">
                          <span className="plan-sub-dot">
                            <StatusGlyph status={sub.status} />
                          </span>
                          <div className="plan-sub-body">
                            <div className="plan-sub-top">
                              <span>{sub.title}</span>
                              <span className="plan-server-tag">
                                <Server size={9} />
                                {sub.server}
                              </span>
                            </div>
                            <p>{sub.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
