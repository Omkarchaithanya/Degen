export type Course = "NEET" | "JEE";
export type CallStatus = "idle" | "connected" | "interrupted" | "completed";
export type AgentMode = "local" | "moss" | "fallback";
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
  retrievalMs: number | null;
  processingMs: number;
  intent: string;
  sources: KnowledgeRecord[];
  rag?: RagTelemetry;
  error?: string;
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
}
export interface StateResponse extends Workspace {
  knowledge: KnowledgeRecord[];
  slots: string[];
  runtime: {
    mossConfigured: boolean;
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
