export type Course = "NEET" | "JEE";
export type CallStatus = "idle" | "connected" | "interrupted" | "completed";
export type AgentMode = "moss" | "llm" | "local" | "fallback";
export interface PlanStep {
  tool: string;
  detail: string;
}
export interface KnowledgeRecord {
  id: string;
  course: Course | "all";
  title: string;
  text: string;
  source: string;
  tags: string[];
}
export interface RagScoredRecord {
  id: string;
  title: string;
  source: string;
  course: Course | "all";
  hybridScore: number;
  lexicalScore: number;
  semanticScore: number;
  matchedTerms: string[];
}
export interface RagPostCheck {
  courseIsolated: boolean;
  numbersVerified: boolean;
  piiSafe: boolean;
  policyCompliant: boolean;
  passed: boolean;
  notes: string[];
}
export interface RagTelemetry {
  subQueries: string[];
  scoredRecords: RagScoredRecord[];
  cacheHit: boolean;
  structuredJoin: {
    course: Course;
    seatCapacity: string;
    budgetFit: string | null;
    extractedPreferences: Partial<Caller["preferences"]>;
  };
  recommendedAction: string;
  postCheck: RagPostCheck;
}
export interface Receipt {
  mode: AgentMode;
  ttftMs: number | null;
  providerTtftMs?: number | null;
  retrievalMs: number | null;
  processingMs: number;
  intent: string;
  toolName?: string | null;
  chunkId?: string | null;
  sources: KnowledgeRecord[];
  rag?: RagTelemetry;
  /** Real tool steps the live planner executed for this turn. */
  plan?: PlanStep[];
  /** Human-readable brain that produced the answer (e.g. "Live LLM · gpt-6-luna"). */
  brain?: string;
  error?: string;
}
export interface EscalationCase {
  id: string;
  callerId: string;
  callerName: string;
  question: string;
  reason: string;
  evidenceIds: string[];
  status: "open" | "resolved";
  assignedTo: string;
  createdAt: string;
  resolvedAt: string | null;
}
export interface TaskStep {
  name: string;
  status: "pending" | "running" | "completed" | "failed" | "blocked" | "interrupted";
  detail?: string;
  at: string;
}
export interface LongHorizonTask {
  id: string;
  callerId: string;
  kind: "callback_turn" | "demo_booking" | "escalation";
  status: "pending" | "running" | "completed" | "failed" | "blocked" | "interrupted";
  steps: TaskStep[];
  checkpoint: Record<string, unknown>;
  actionResultRef?: string;
  idempotencyKey: string;
  retries: number;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}
export interface Message {
  id: string;
  role: "caller" | "agent";
  text: string;
  at: string;
  receipt?: Receipt;
}
export interface Caller {
  id: string;
  name: string;
  initials: string;
  phone: string;
  course: Course;
  context: string;
  color: string;
  status: CallStatus;
  preferences: { time: string; budget: string; language: string };
  messages: Message[];
  nextStep: string;
  attempts: number;
  lastContact: string | null;
}
export interface ActionStep {
  id: string;
  tool: string;
  kind: "READ" | "WRITE";
  status: "success" | "blocked" | "pending";
  detail: string;
  at: string;
}
export interface Booking {
  id: string;
  callerId: string;
  callerName: string;
  course: Course;
  slot: string;
  createdAt: string;
  messageDraft: string;
  externalDelivery: false;
}
export interface Activity {
  id: string;
  callerId: string;
  type: string;
  title: string;
  detail: string;
  at: string;
}
export interface Workspace {
  version: 1;
  activeCallerId: string | null;
  callers: Caller[];
  bookings: Booking[];
  trace: ActionStep[];
  activity: Activity[];
  /** User-managed knowledge records layered on top of the seed corpus. */
  knowledge?: KnowledgeRecord[];
  /** User-managed demo slot labels. Defaults to the seed slots. */
  slots?: string[];
  /** Durable admissions escalation cases persisted across sessions. */
  escalations?: EscalationCase[];
  /** Durable long-horizon task checkpoints for recovery and idempotency. */
  tasks?: LongHorizonTask[];
}
export interface StateResponse extends Workspace {
  knowledge: KnowledgeRecord[];
  slots: string[];
  runtime: {
    mossConfigured: boolean;
    llmConfigured: boolean;
    brain: string;
    model: string;
    persistence: "database" | "memory";
    telephony: false;
    calendar: false;
    whatsapp: false;
  };
}
export interface StreamComplete {
  state: StateResponse;
  message: Message;
}
