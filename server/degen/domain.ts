import type {
  ActionStep,
  Activity,
  Booking,
  Caller,
  Course,
  EscalationCase,
  KnowledgeRecord,
  LongHorizonTask,
  Message,
  StateResponse,
  TaskStep,
  Workspace,
} from "@shared/degen";

export const DEGEN_SLOTS = ["Thu 4:00 PM", "Sat 4:00 PM"] as const;
export const DEMO_HOLD_DAYS = 7;
export const REFUSAL_TEXT =
  "I don't have verified information on that. A counselor will check and follow up.";

export const DEGEN_KNOWLEDGE: KnowledgeRecord[] = [
  {
    id: "neet-fees",
    course: "NEET",
    title: "NEET fee and scholarship",
    text: "NEET fee is ₹85,000. Scholarship range is ₹55,000–₹75,000 depending on eligibility.",
    source: "Demo admissions fee sheet · NEET",
    tags: ["fee", "scholarship", "neet"],
  },
  {
    id: "jee-fees",
    course: "JEE",
    title: "JEE fee",
    text: "JEE fee is ₹78,000.",
    source: "Demo admissions fee sheet · JEE",
    tags: ["fee", "jee"],
  },
  {
    id: "neet-batch",
    course: "NEET",
    title: "NEET batch timing",
    text: "NEET batches run from 4:00 PM to 8:00 PM.",
    source: "Demo institute batch schedule · NEET",
    tags: ["batch", "timing", "neet"],
  },
  {
    id: "jee-batch",
    course: "JEE",
    title: "JEE batch timing",
    text: "JEE batches run from 6:00 AM to 9:00 AM.",
    source: "Demo institute batch schedule · JEE",
    tags: ["batch", "timing", "jee"],
  },
  {
    id: "refund-policy",
    course: "all",
    title: "Refund policy",
    text: "Refunds are available within 14 days with a ₹2,000 processing deduction.",
    source: "Demo institute policy sheet",
    tags: ["refund", "policy"],
  },
  {
    id: "institute-address",
    course: "all",
    title: "Institute address",
    text: "The institute is on FC Road, Pune.",
    source: "Demo institute contact sheet",
    tags: ["address", "location", "pune"],
  },
  {
    id: "demo-slots",
    course: "all",
    title: "Demo session slots",
    text: `Demo sessions are ${DEGEN_SLOTS[0]} and ${DEGEN_SLOTS[1]}. A confirmed hold lasts ${DEMO_HOLD_DAYS} days.`,
    source: "Demo admissions scheduling sheet",
    tags: ["demo", "slot", "timing"],
  },
];

const CALLER_SEEDS: Array<Pick<Caller, "id" | "name" | "initials" | "phone" | "course" | "context" | "color" | "preferences">> = [
  {
    id: "priya",
    name: "Priya Sharma",
    initials: "PS",
    phone: "+91 •••• 0142",
    course: "NEET",
    context: "Preparing for NEET; prefers an evening callback and has a ₹60,000 budget.",
    color: "#d5f86b",
    preferences: { time: "Evening", budget: "₹60,000", language: "English" },
  },
  {
    id: "rahul",
    name: "Rahul Verma",
    initials: "RV",
    phone: "+91 •••• 0277",
    course: "JEE",
    context: "Preparing for JEE; prefers a morning callback.",
    color: "#79e6f2",
    preferences: { time: "Morning", budget: "Not set", language: "English" },
  },
  {
    id: "sneha",
    name: "Sneha Patil",
    initials: "SP",
    phone: "+91 •••• 0391",
    course: "NEET",
    context: "Preparing for NEET; prefers an evening callback.",
    color: "#b99cff",
    preferences: { time: "Evening", budget: "Not set", language: "English" },
  },
];

const isoNow = () => new Date().toISOString();

export function createDemoWorkspace(): Workspace {
  return {
    version: 1,
    activeCallerId: null,
    callers: CALLER_SEEDS.map(seed => ({
      ...seed,
      status: "idle",
      messages: [],
      nextStep: "Callback not started",
      attempts: 0,
      lastContact: null,
    })),
    bookings: [],
    trace: [],
    activity: [],
    knowledge: [],
    slots: [...DEGEN_SLOTS],
    escalations: [],
    tasks: [],
  };
}

/**
 * Effective knowledge corpus for a workspace: user-added records (keyed by
 * id, latest wins) layered over the seed corpus. Seed records are sample
 * data only — anything the user adds in the Knowledge Base page is real
 * runtime data retrieved by the agent on every turn.
 */
export function workspaceKnowledge(workspace: Workspace): KnowledgeRecord[] {
  const byId = new Map<string, KnowledgeRecord>();
  for (const record of DEGEN_KNOWLEDGE) byId.set(record.id, record);
  for (const record of workspace.knowledge ?? []) byId.set(record.id, record);
  return [...byId.values()];
}

export function workspaceSlots(workspace: Workspace): string[] {
  const slots = (workspace.slots ?? []).map(s => s.trim()).filter(Boolean);
  return slots.length ? [...new Set(slots)].slice(0, 8) : [...DEGEN_SLOTS];
}

export function isSeedRecordId(id: string): boolean {
  return DEGEN_KNOWLEDGE.some(record => record.id === id);
}

export function getCaller(workspace: Workspace, callerId?: string | null): Caller {
  const id = callerId || workspace.activeCallerId;
  const caller = workspace.callers.find(candidate => candidate.id === id);
  if (!caller) throw new Error("Select a caller before continuing.");
  return caller;
}

export function callbackGreeting(caller: Caller, resumed: boolean): string {
  const time = caller.preferences.time.trim();
  const budget = caller.preferences.budget.trim();
  const preferenceSummary = [
    time && time !== "Not set" ? `${time.toLowerCase()} callback` : "callback timing not set",
    budget && budget !== "Not set" ? `budget ${budget}` : "budget not set",
  ].join("; ");
  if (resumed) {
    return `Welcome back, ${caller.name.split(" ")[0]}. I restored your saved conversation and next step: ${caller.nextStep}. I still have your ${preferenceSummary}.`;
  }
  return `Hi ${caller.name.split(" ")[0]}. This demo callback is connected for ${caller.course}. I have your ${preferenceSummary}. What would you like to check first?`;
}

export function courseKnowledge(course: Course, text: string): KnowledgeRecord[] {
  const lower = text.toLowerCase();
  const wantsFee = /\b(fee|fees|cost|price|scholarship|scholar|budget)\b|₹|rupee/.test(lower);
  const wantsDemo = /\b(demo|slot|schedule|hold|session|visit)\b/.test(lower);
  const wantsBatch = /\b(batch|class|classes|timing|timings|morning|evening|hours?)\b/.test(lower);
  const wantsRefund = /\b(refund|refunds|cancel|cancellation)\b/.test(lower);
  const wantsAddress = /\b(address|where|location|pune)\b|fc road/.test(lower);
  const ids = new Set<string>();
  const matches: KnowledgeRecord[] = [];
  const add = (record: KnowledgeRecord) => { if (!ids.has(record.id)) { ids.add(record.id); matches.push(record); } };
  if (wantsFee) DEGEN_KNOWLEDGE.filter(record => record.course === course && record.tags.includes("fee")).forEach(add);
  if (wantsDemo) DEGEN_KNOWLEDGE.filter(record => record.id === "demo-slots").forEach(add);
  if (wantsBatch) DEGEN_KNOWLEDGE.filter(record => record.course === course && record.tags.includes("batch")).forEach(add);
  if (wantsRefund) DEGEN_KNOWLEDGE.filter(record => record.id === "refund-policy").forEach(add);
  if (wantsAddress) DEGEN_KNOWLEDGE.filter(record => record.id === "institute-address").forEach(add);
  return matches;
}

export function localReply(caller: Caller, text: string, sources: KnowledgeRecord[], resumed: boolean, slots: string[] = [...DEGEN_SLOTS]): string {
  const lower = text.toLowerCase();
  const prefix = resumed ? "Welcome back. I’ve restored where we left off. " : "";
  if (!sources.length) {
    return `${prefix}${REFUSAL_TEXT}`;
  }
  const customSources = sources.filter(source => source.id.startsWith("custom-"));
  if (customSources.length > 0) {
    return `${prefix}${customSources.map(source => source.text).join(" ")}`;
  }
  const courseDetails = sources.filter(source => source.course === caller.course && (source.tags.includes("fee") || source.tags.includes("batch")));
  if (courseDetails.length > 0) {
    const time = caller.preferences.time.trim();
    return `${prefix}${courseDetails.map(source => source.text).join(" ")} ${time && time !== "Not set" ? `I have your preferred callback time as ${time}.` : ""}`.trim();
  }
  if (/book|reserve|confirm|hold/.test(lower)) {
    return `${prefix}I can prepare a demo hold for ${slots.join(" or ")}. Please use the explicit confirmation action when you are ready; asking about a demo does not book it.`;
  }
  return `${prefix}${sources.map(source => source.text).join(" ")}`;
}

export function addActivity(workspace: Workspace, callerId: string, type: string, title: string, detail: string): Activity {
  const activity: Activity = { id: `activity-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, callerId, type, title, detail, at: isoNow() };
  workspace.activity.unshift(activity);
  return activity;
}

export function addTrace(workspace: Workspace, tool: string, kind: ActionStep["kind"], status: ActionStep["status"], detail: string): ActionStep {
  const step: ActionStep = { id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, tool, kind, status, detail, at: isoNow() };
  workspace.trace.unshift(step);
  return step;
}

export function addMessage(caller: Caller, role: Message["role"], text: string, receipt?: Message["receipt"]): Message {
  const message: Message = { id: `message-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, role, text, at: isoNow(), ...(receipt ? { receipt } : {}) };
  caller.messages.push(message);
  return message;
}

export function runtimeFor(
  mossConfigured: boolean,
  persistence: "database" | "memory",
  brainInfo?: { llmConfigured: boolean; brain: string; model: string }
): StateResponse["runtime"] {
  return {
    mossConfigured,
    llmConfigured: brainInfo?.llmConfigured ?? false,
    brain: brainInfo?.brain ?? (mossConfigured ? "Moss Fastlane-1" : "Local rules (no model configured)"),
    model: brainInfo?.model ?? "moss/fastlane-1",
    persistence,
    telephony: false,
    calendar: false,
    whatsapp: false,
  };
}

export function toStateResponse(
  workspace: Workspace,
  persistence: "database" | "memory",
  mossConfigured: boolean,
  brainInfo?: { llmConfigured: boolean; brain: string; model: string }
): StateResponse {
  return {
    ...workspace,
    knowledge: workspaceKnowledge(workspace),
    slots: workspaceSlots(workspace),
    runtime: runtimeFor(mossConfigured, persistence, brainInfo),
  };
}

export function isAllowedSlot(workspace: Workspace, slot: string): boolean {
  return workspaceSlots(workspace).includes(slot);
}

export function newBooking(workspace: Workspace, caller: Caller, slot: string): Booking {
  return {
    id: `booking-${caller.id}-${workspace.bookings.length + 1}`,
    callerId: caller.id,
    callerName: caller.name,
    course: caller.course,
    slot,
    createdAt: isoNow(),
    messageDraft: `WhatsApp draft only: ${caller.name} requested a ${caller.course} demo on ${slot}. Please confirm through the admissions desk.`,
    externalDelivery: false,
  };
}

export function addEscalation(
  workspace: Workspace,
  caller: Caller,
  question: string,
  reason: string,
  evidenceIds: string[] = []
): EscalationCase {
  const existing = (workspace.escalations ?? []).find(
    e => e.callerId === caller.id && e.question === question && e.status === "open"
  );
  if (existing) return existing;
  const escalation: EscalationCase = {
    id: `esc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    callerId: caller.id,
    callerName: caller.name,
    question,
    reason,
    evidenceIds,
    status: "open",
    assignedTo: "Admissions Desk",
    createdAt: isoNow(),
    resolvedAt: null,
  };
  workspace.escalations = [escalation, ...(workspace.escalations ?? [])];
  return escalation;
}

export function upsertTask(
  workspace: Workspace,
  taskInput: {
    idempotencyKey: string;
    callerId: string;
    kind: LongHorizonTask["kind"];
    status: LongHorizonTask["status"];
    step: TaskStep;
    checkpoint: Record<string, unknown>;
    actionResultRef?: string;
    failureReason?: string;
  }
): LongHorizonTask {
  const tasks = [...(workspace.tasks ?? [])];
  const now = isoNow();
  const idx = tasks.findIndex(t => t.idempotencyKey === taskInput.idempotencyKey);
  if (idx >= 0) {
    const existing = tasks[idx];
    const updated: LongHorizonTask = {
      ...existing,
      status: taskInput.status,
      steps: [...existing.steps, taskInput.step],
      checkpoint: { ...existing.checkpoint, ...taskInput.checkpoint },
      ...(taskInput.actionResultRef ? { actionResultRef: taskInput.actionResultRef } : {}),
      ...(taskInput.failureReason ? { failureReason: taskInput.failureReason } : {}),
      retries: taskInput.status === "failed" ? existing.retries + 1 : existing.retries,
      updatedAt: now,
    };
    tasks[idx] = updated;
    workspace.tasks = tasks;
    return updated;
  }
  const created: LongHorizonTask = {
    id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    callerId: taskInput.callerId,
    kind: taskInput.kind,
    status: taskInput.status,
    steps: [taskInput.step],
    checkpoint: taskInput.checkpoint,
    ...(taskInput.actionResultRef ? { actionResultRef: taskInput.actionResultRef } : {}),
    ...(taskInput.failureReason ? { failureReason: taskInput.failureReason } : {}),
    idempotencyKey: taskInput.idempotencyKey,
    retries: 0,
    createdAt: now,
    updatedAt: now,
  };
  workspace.tasks = [created, ...tasks].slice(0, 50);
  return created;
}

export function interruptCallerTasks(workspace: Workspace, callerId: string): void {
  const now = isoNow();
  workspace.tasks = (workspace.tasks ?? []).map(task => {
    if (task.callerId !== callerId || (task.status !== "running" && task.status !== "pending")) {
      return task;
    }
    return {
      ...task,
      status: "interrupted",
      steps: [...task.steps, { name: "interrupted", status: "interrupted", detail: "Caller disconnected; checkpoint saved", at: now }],
      updatedAt: now,
    };
  });
}
