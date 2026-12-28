import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  FileText,
  Headphones,
  KeyRound,
  Layers3,
  Mic,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import type {
  Caller,
  Course,
  KnowledgeRecord,
  RagScoredRecord,
  RagTelemetry,
  StateResponse,
} from "@shared/degen";
import { Link } from "wouter";
import { api, downloadJson, ms, shortTime } from "@/lib/degen";
import {
  Badge,
  Empty,
  Panel,
  ResourceLink,
  SectionHeading,
} from "./Primitives";
import { AiAgentPipeline } from "@/components/ui/ai-agent-pipeline";
import { AgentsOdysseyAscii } from "@/components/ui/agents-odyssey-ascii";
import type { useDegen } from "./useDegen";
type Agent = ReturnType<typeof useDegen>;
export function Callers({
  agent,
  onEdit,
  onOpen,
}: {
  agent: Agent;
  onEdit: (caller: Caller) => void;
  onOpen: (id: string) => void;
}) {
  const state = agent.state!;
  const [query, setQuery] = useState("");
  return (
    <>
      <SectionHeading
        eyebrow="Personal agents"
        title="They shouldn’t have to repeat themselves."
      />
      <div className="page-toolbar">
        <label className="queue-search">
          <Search size={14} />
          <input
            aria-label="Search caller memory"
            placeholder="Find a caller or course…"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <Badge tone="violet">PER-CALLER MEMORY</Badge>
      </div>
      <div className="directory-grid">
        {state.callers
          .filter(caller =>
            (caller.name + caller.course)
              .toLowerCase()
              .includes(query.toLowerCase())
          )
          .map(caller => (
            <Panel className="directory-card" key={caller.id}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span className={"avatar " + caller.color}>
                  {caller.initials}
                </span>
                <Badge
                  tone={
                    caller.status === "connected"
                      ? "lime"
                      : caller.status === "interrupted"
                        ? "coral"
                        : ""
                  }
                >
                  {caller.status}
                </Badge>
              </div>
              <h2>{caller.name}</h2>
              <p>{caller.context}</p>
              <div className="preference-grid">
                <div>
                  <span className="mini-label">Programme</span>
                  <b>{caller.course}</b>
                </div>
                <div>
                  <span className="mini-label">Preference</span>
                  <b>{caller.preferences.time || "Not set"}</b>
                </div>
                <div>
                  <span className="mini-label">Budget</span>
                  <b>{caller.preferences.budget || "Not set"}</b>
                </div>
                <div>
                  <span className="mini-label">Language</span>
                  <b>{caller.preferences.language || "English"}</b>
                </div>
              </div>
              <div className="memory-note">
                {
                  caller.messages.filter(value => value.role === "caller")
                    .length
                }{" "}
                caller turns · {caller.attempts} callback starts
                <br />
                {caller.nextStep}
              </div>
              <button
                className="btn subtle"
                onClick={() => onEdit(caller)}
                disabled={agent.busy}
              >
                <BrainCircuit size={12} />
                Edit remembered preferences
              </button>
              <button
                className="btn primary"
                onClick={() => onOpen(caller.id)}
                disabled={agent.busy}
              >
                <Phone size={12} />
                {caller.messages.length
                  ? "Resume conversation"
                  : "Start callback"}
                <ArrowUpRight size={13} />
              </button>
            </Panel>
          ))}
      </div>
      <p className="page-footer">
        Sample profiles are labelled in the workspace; callers you add and
        all edits/conversations are saved to your isolated workspace.
      </p>
    </>
  );
}
export function Knowledge({
  state,
  onSource,
  agent,
}: {
  state: StateResponse;
  onSource: (record: KnowledgeRecord) => void;
  agent?: Agent;
}) {
  const [course, setCourse] = useState("all");
  const [query, setQuery] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftText, setDraftText] = useState("");
  const [draftCourse, setDraftCourse] = useState<"NEET" | "JEE" | "all">("all");
  const [draftTags, setDraftTags] = useState("");
  const [slotsText, setSlotsText] = useState(state.slots.join(", "));
  const customCount = state.knowledge.filter(r => r.id.startsWith("custom-")).length;
  const [ragCourse, setRagCourse] = useState<Course>("NEET");
  const [ragQuery, setRagQuery] = useState(
    "My budget is ₹60,000 — what is the fee, evening batch timing, and refund policy?"
  );
  const [ragBusy, setRagBusy] = useState(false);
  const [ragResult, setRagResult] = useState<{
    course: Course;
    query: string;
    retrievalMs: number;
    subQueries: string[];
    scoredRecords: RagScoredRecord[];
    sources: KnowledgeRecord[];
    structuredJoin: RagTelemetry["structuredJoin"];
    recommendedAction: string;
  } | null>(null);

  async function inspectRag(nextCourse = ragCourse, nextQuery = ragQuery) {
    if (!nextQuery.trim()) return;
    setRagBusy(true);
    try {
      const data = await api<{
        course: Course;
        query: string;
        retrievalMs: number;
        subQueries: string[];
        scoredRecords: RagScoredRecord[];
        sources: KnowledgeRecord[];
        structuredJoin: RagTelemetry["structuredJoin"];
        recommendedAction: string;
      }>("rag-inspect", {
        course: nextCourse,
        query: nextQuery.trim(),
      });
      setRagResult(data);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not run Hybrid RAG inspection."
      );
    } finally {
      setRagBusy(false);
    }
  }
  const visible = state.knowledge.filter(
    record =>
      (course === "all" ||
        record.course === course ||
        record.course === "all") &&
      (record.text + record.title + record.tags.join(" "))
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  return (
    <>
      <SectionHeading
        eyebrow="Grounded, never guessed"
        title="One source of truth."
      />
      <Panel className="rag-sandbox" data-testid="rag-inspector">
        <div className="rag-sandbox-head">
          <div>
            <div className="eyebrow" style={{ marginBottom: 4 }}>
              4-STEP STREAMING RAG INSPECTOR · CONFLUENT + MOSS
            </div>
            <h2>Hybrid Retrieval, Query Decomposition &amp; Live Budget Join</h2>
          </div>
          <Badge tone="violet">
            <BrainCircuit size={11} />
            READ-ONLY SANDBOX
          </Badge>
        </div>
        <form
          className="rag-sandbox-form"
          onSubmit={event => {
            event.preventDefault();
            void inspectRag();
          }}
        >
          <div className="rag-course-switch" role="group" aria-label="RAG course filter">
            {(["NEET", "JEE"] as Course[]).map(option => (
              <button
                key={option}
                type="button"
                className={ragCourse === option ? "active" : ""}
                onClick={() => setRagCourse(option)}
              >
                {option}
              </button>
            ))}
          </div>
          <input
            value={ragQuery}
            onChange={event => setRagQuery(event.target.value)}
            placeholder="Ask a compound admissions question with budget or timing…"
            aria-label="Hybrid RAG test query"
          />
          <button className="btn btn-primary" type="submit" disabled={ragBusy}>
            <Zap size={13} />
            {ragBusy ? "Scoring…" : "Inspect RAG"}
          </button>
        </form>
        {ragResult && (
          <div className="rag-sandbox-grid">
            <div className="rag-step-box">
              <span>STEP 1 · STRUCTURED JOIN &amp; BUDGET FIT</span>
              <b>{ragResult.structuredJoin.seatCapacity}</b>
              <p>
                {ragResult.structuredJoin.budgetFit ??
                  "No explicit budget detected in query or saved caller memory."}
              </p>
            </div>
            <div className="rag-step-box">
              <span>STEP 2 · DECOMPOSED SUB-QUERIES ({ragResult.retrievalMs.toFixed(1)} ms)</span>
              <div className="tag-row" style={{ marginTop: 6 }}>
                {(ragResult.subQueries.length
                  ? ragResult.subQueries
                  : ["semantic-fallback"]
                ).map(sub => (
                  <Badge key={sub} tone="cyan">
                    {sub}
                  </Badge>
                ))}
              </div>
              <div className="rag-score-list">
                {ragResult.scoredRecords.length ? (
                  ragResult.scoredRecords.map(score => (
                    <div className="rag-score-row" key={score.id}>
                      <b>{score.title}</b>
                      <small>
                        hybrid {score.hybridScore.toFixed(2)} · lex{" "}
                        {score.lexicalScore.toFixed(2)} · sem{" "}
                        {score.semanticScore.toFixed(2)}
                      </small>
                    </div>
                  ))
                ) : (
                  <p>No grounded course record matched; escalation triggered.</p>
                )}
              </div>
            </div>
            <div className="rag-step-box">
              <span>STEP 3–4 · ACTION LAYER ROUTER &amp; POLICY GUARD</span>
              <b>{ragResult.recommendedAction}</b>
              <p>
                Hard course pre-filter: {ragResult.course} + shared policy only.
                Post-processing enforces currency grounding, PII hygiene, and
                explicit booking confirmation.
              </p>
            </div>
          </div>
        )}
      </Panel>
      <div className="page-toolbar">
        <label className="queue-search">
          <Search size={14} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search fees, policies or timings…"
            aria-label="Search knowledge base"
          />
        </label>
        <Badge tone="cyan">
          {state.knowledge.length} RECORDS · {customCount} YOURS
        </Badge>
      </div>
      {agent && (
        <>
          <Panel className="knowledge-editor">
            <div className="panel-header">
              <h2>
                <FileText size={14} />
                Add your own knowledge
              </h2>
              <Badge tone="lime">LIVE RETRIEVAL</Badge>
            </div>
            <p className="subtle-caption" style={{ marginBottom: 10 }}>
              Records you save here are retrieved by the live agent on the
              next turn — no redeploy, no code edit. Seed records below are
              labelled samples you can keep or ignore.
            </p>
            <form
              onSubmit={event => {
                event.preventDefault();
                if (!draftTitle.trim() || !draftText.trim()) return;
                void agent.addKnowledge({
                  title: draftTitle.trim(),
                  text: draftText.trim(),
                  course: draftCourse,
                  tags: draftTags
                    .split(",")
                    .map(t => t.trim().toLowerCase())
                    .filter(Boolean),
                });
                setDraftTitle("");
                setDraftText("");
                setDraftTags("");
              }}
            >
              <input
                className="field-input"
                value={draftTitle}
                onChange={event => setDraftTitle(event.target.value)}
                placeholder="Record title — e.g. Hostel & WiFi policy"
                aria-label="Knowledge record title"
                maxLength={120}
              />
              <textarea
                className="field-input"
                value={draftText}
                onChange={event => setDraftText(event.target.value)}
                placeholder="Exact facts the agent may quote — fees, timings, policies…"
                aria-label="Knowledge record text"
                maxLength={4000}
                rows={3}
              />
              <div className="add-caller-row">
                <select
                  value={draftCourse}
                  onChange={event =>
                    setDraftCourse(event.target.value as "NEET" | "JEE" | "all")
                  }
                  aria-label="Knowledge course"
                >
                  <option value="all">All courses</option>
                  <option value="NEET">NEET</option>
                  <option value="JEE">JEE</option>
                </select>
                <input
                  value={draftTags}
                  onChange={event => setDraftTags(event.target.value)}
                  placeholder="tags, comma separated"
                  aria-label="Knowledge tags"
                />
                <button
                  className="btn primary small"
                  type="submit"
                  disabled={agent.busy || !draftTitle.trim() || !draftText.trim()}
                >
                  Save record
                </button>
              </div>
            </form>
            <form
              className="slots-editor"
              onSubmit={event => {
                event.preventDefault();
                const slots = slotsText
                  .split(",")
                  .map(s => s.trim())
                  .filter(Boolean);
                if (slots.length) void agent.updateSlots(slots);
              }}
            >
              <label className="field-label" htmlFor="demo-slots-input">
                Demo slots (comma separated)
              </label>
              <div className="add-caller-row">
                <input
                  id="demo-slots-input"
                  className="field-input"
                  value={slotsText}
                  onChange={event => setSlotsText(event.target.value)}
                  aria-label="Demo slot labels"
                />
                <button className="btn subtle small" type="submit" disabled={agent.busy}>
                  Save slots
                </button>
              </div>
            </form>
          </Panel>
        </>
      )}
      <div className="knowledge-layout">
        <Panel className="knowledge-sidebar">
          {[
            ["all", "All knowledge"],
            ["NEET", "NEET admissions"],
            ["JEE", "JEE admissions"],
          ].map(([value, label]) => (
            <button
              key={value}
              onClick={() => setCourse(value)}
              className={course === value ? "active" : ""}
            >
              <BookOpen size={13} />
              {label}
            </button>
          ))}
        </Panel>
        <div className="knowledge-list">
          {visible.length ? (
            visible.map(record => (
              <Panel className="knowledge-item" key={record.id}>
                <div className="item-top">
                  <span className="knowledge-icon">
                    <FileText size={17} />
                  </span>
                  <div>
                    <h2>{record.title}</h2>
                    <small>
                      {record.source} ·{" "}
                      {record.course === "all"
                        ? "Shared policy"
                        : record.course}
                      {record.id.startsWith("custom-") ? " · Your record" : " · Sample"}
                    </small>
                  </div>
                  {agent && record.id.startsWith("custom-") && (
                    <button
                      className="btn subtle small"
                      onClick={() => void agent.deleteKnowledge(record.id)}
                      disabled={agent.busy}
                      aria-label={`Remove ${record.title}`}
                    >
                      Remove
                    </button>
                  )}
                  <button
                    className="icon-button"
                    onClick={() => onSource(record)}
                    style={{ marginLeft: "auto" }}
                    aria-label={`Inspect ${record.title}`}
                  >
                    <ArrowUpRight size={13} />
                  </button>
                </div>
                <p>{record.text}</p>
                <div className="tag-row">
                  {record.tags.map(tag => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </div>
              </Panel>
            ))
          ) : (
            <Panel>
              <Empty title="No matching records">
                Try a different phrase or clear the filter.
              </Empty>
            </Panel>
          )}
        </div>
      </div>
      <div className="evidence-note">
        Sample records are labelled “Sample”. Records you add are labelled
        “Your record” and are retrieved live. Unknown questions are escalated
        rather than filled with invented facts. In Moss mode, the named Moss
        index must contain the same current information.
      </div>
    </>
  );
}
export function ActivityPage({ state }: { state: StateResponse }) {
  const activeCaller = state.callers.find(c => c.id === state.activeCallerId);
  return (
    <>
      <SectionHeading
        eyebrow="Long-horizon agents"
        title="Every step. Every outcome."
      >
        <button
          className="btn subtle"
          onClick={() =>
            downloadJson(
              { bookings: state.bookings, activity: state.activity },
              "degen-drive-activity.json"
            )
          }
        >
          <Download size={13} />
          Export activity
        </button>
      </SectionHeading>
      <AiAgentPipeline
        state={state}
        caller={activeCaller}
        className="activity-pipeline"
      />
      <div className="activity-layout">
        <Panel>
          <div className="panel-header">
            <h2>
              <CheckCircle2 size={14} />
              Bookings
            </h2>
            <Badge tone="lime">{state.bookings.length} SAVED</Badge>
          </div>
          {state.bookings.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Caller</th>
                    <th>Demo slot</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {state.bookings.map(booking => (
                    <tr key={booking.id}>
                      <td>
                        {booking.callerName}
                        <small>{booking.id}</small>
                      </td>
                      <td>
                        {booking.slot}
                        <small>{booking.course}</small>
                      </td>
                      <td>
                        <Badge tone="lime">Booked internally</Badge>
                        <small>No external delivery</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ padding: 17 }}>
                {state.bookings.map(booking => (
                  <div
                    className="knowledge-item"
                    key={booking.id}
                    style={{
                      padding: "13px 0",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <span className="mini-label">
                      Message draft · {booking.callerName}
                    </span>
                    <p style={{ fontSize: 11 }}>{booking.messageDraft}</p>
                    <small className="text-muted">
                      Prepared only · WhatsApp not connected
                    </small>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <Empty
              title="A booking, not another follow-up."
              icon={<ClipboardList size={22} />}
            >
              Confirm a free demo from the callback workspace. Its saved outcome
              and message draft appear here.
            </Empty>
          )}
        </Panel>
        <Panel>
          <div className="panel-header">
            <h2>Decision history</h2>
            <Badge>{state.activity.length} EVENTS</Badge>
          </div>
          {state.activity.length ? (
            <div className="timeline">
              {state.activity
                .slice()
                .reverse()
                .map(event => (
                  <div key={event.id} className="activity-event">
                    <span className="event-icon">
                      <Workflow size={13} />
                    </span>
                    <div>
                      <b>{event.title}</b>
                      <p>{event.detail}</p>
                      <time>
                        {shortTime(event.at)} ·{" "}
                        {state.callers.find(
                          caller => caller.id === event.callerId
                        )?.name || "Workspace"}
                      </time>
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <Empty title="The history starts with you.">
              Start a callback to record the agent’s decisions, interruptions
              and recovery steps.
            </Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
export function Evidence({ state }: { state: StateResponse }) {
  const receipts = state.callers
    .flatMap(caller => caller.messages)
    .filter(message => message.receipt)
    .map(message => ({ ...message.receipt!, at: message.at }));
  const live = receipts.filter(
    receipt => receipt.mode === "moss" && receipt.ttftMs != null
  );
  const llmReceipts = receipts.filter(receipt => receipt.mode === "llm");
  const recovered = state.activity.some(event =>
    /resum|recover|prior conversation restored/i.test(
      event.type + event.title + event.detail
    )
  );
  async function exportEvidence() {
    try {
      const data = await api<unknown>("export");
      downloadJson(data, "degen-drive-evidence.json");
    } catch (error) {
      toast.error((error as Error).message);
    }
  }
  return (
    <>
      <SectionHeading eyebrow="Show the work" title="Proof, not promises.">
        <button className="btn primary" onClick={() => void exportEvidence()}>
          <Download size={13} />
          Export evidence
        </button>
      </SectionHeading>
      <AgentsOdysseyAscii
        active={live.length > 0 || recovered}
        height={48}
        label="SHOW THE WORK · VERIFIABLE TRI-AGENT EVIDENCE"
      />
      <div className="evidence-grid">
        <Panel className="theme-proof">
          <div className="proof-icon">
            <Mic size={18} />
          </div>
          <h2>Voice AI</h2>
          <p>
            User-started browser speech input and agent audio, backed by the
            same conversation API. Phone-network calls are not connected.
          </p>
          <Badge>Browser-dependent · permission required</Badge>
        </Panel>
        <Panel className="theme-proof">
          <div className="proof-icon">
            <BrainCircuit size={18} />
          </div>
          <h2>Personal Agents</h2>
          <p>
            Course, budget, language and preferred times follow each caller.
            Past conversation context is reused, not reset.
          </p>
          <Badge tone="violet">
            {state.callers.reduce(
              (sum, caller) => sum + caller.messages.length,
              0
            )}{" "}
            messages retained
          </Badge>
        </Panel>
        <Panel className="theme-proof">
          <div className="proof-icon">
            <Workflow size={18} />
          </div>
          <h2>Long-Horizon Agents</h2>
          <p>
            Interrupt, resume, inspect decisions and confirm a booking. The
            state survives refresh through database persistence.
          </p>
          <Badge tone={recovered ? "cyan" : ""}>
            {recovered ? "Recovery recorded" : "Try interrupt → resume"}
          </Badge>
        </Panel>
      </div>
      <Panel>
        <div className="panel-header">
          <h2>
            <Zap size={14} />
            Latency receipts
          </h2>
          <Badge tone={live.length || llmReceipts.length ? "lime" : "coral"}>
            {live.length
              ? `${live.length} LIVE MOSS SAMPLES`
              : llmReceipts.length
                ? `${llmReceipts.length} LIVE LLM TURNS · NO MOSS TTFT`
                : "NO LIVE MODEL PROOF YET"}
          </Badge>
        </div>
        {receipts.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Mode / intent</th>
                  <th>TTFT</th>
                  <th>Retrieval</th>
                  <th>Tool / Chunk</th>
                  <th>Processing</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((receipt, index) => (
                  <tr key={index}>
                    <td>{shortTime(receipt.at)}</td>
                    <td>
                      <Badge
                        tone={
                          receipt.mode === "moss" || receipt.mode === "llm"
                            ? "lime"
                            : receipt.mode === "local" || receipt.mode === "fallback"
                              ? "coral"
                              : ""
                        }
                      >
                        {receipt.mode}
                      </Badge>
                      <small>{receipt.intent}</small>
                    </td>
                    <td>
                      {receipt.ttftMs == null
                        ? "Not applicable"
                        : `${ms(receipt.ttftMs)} ms`}
                      <small>
                        {receipt.mode === "moss" && receipt.ttftMs != null
                          ? receipt.ttftMs < 200
                            ? "Below 200 ms"
                            : "Above target"
                          : receipt.mode === "llm"
                            ? "Non-streaming model · full turn at right"
                            : "No model token emitted"}
                      </small>
                    </td>
                    <td>
                      {receipt.retrievalMs == null ? "—" : `${ms(receipt.retrievalMs)} ms`}
                      <small>
                        {receipt.mode === "moss"
                          ? receipt.retrievalMs != null
                            ? "Moss timing header"
                            : "Header absent"
                          : "Hybrid RAG lookup"}
                      </small>
                    </td>
                    <td>
                      {receipt.toolName ?? "—"}
                      <small>{receipt.chunkId ?? "no chunk"}</small>
                    </td>
                    <td>{ms(receipt.processingMs)} ms</td>
                    <td>
                      {receipt.sources.map(source => source.id).join(", ") ||
                        "Escalated"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Measurements begin with a conversation."
            icon={<Zap size={22} />}
          >
            Run a callback. Each receipt names the brain that answered
            (Moss, live LLM, or labelled local fallback).
          </Empty>
        )}
      </Panel>
      <div className="evidence-note">
        <b>What counts as proof?</b> Moss TTFT is the elapsed time from the
        upstream request to its first text token. Retrieval comes from{" "}
        <code>X-Moss-Retrieve-Ms</code>. Live LLM turns report full processing time;
        labelled local fallbacks produce no model tokens, so TTFT stays blank. The 200 ms / 10 ms figures are
        targets—not invented results. Browser speech and network timing are not
        included in inference TTFT.
      </div>
      <p className="section-subtitle">
        All three themes support one workflow. Select only the theme(s) allowed
        by the hackathon entry form; multi-track eligibility has not been
        verified.
      </p>
      <div className="source-links">
        <ResourceLink href="https://app.hidevs.xyz/hackathons/moss-inference-hackathon-2027?tab=info">
          Official requirements
        </ResourceLink>
        <ResourceLink href="https://docs.moss.dev/docs/inference/streaming">
          Moss streaming
        </ResourceLink>
        <ResourceLink href="https://docs.moss.dev/docs/inference/retrieval">
          Retrieval timing
        </ResourceLink>
        <ResourceLink href="https://blog.cloudflare.com/code-mode/">
          Code Mode inspiration
        </ResourceLink>
        <ResourceLink href="https://www.anthropic.com/engineering/building-effective-agents">
          Agent patterns
        </ResourceLink>
      </div>
    </>
  );
}
export function Settings({ state }: { state: StateResponse }) {
  return (
    <>
      <SectionHeading
        eyebrow="Integration readiness"
        title="Know what’s connected."
      />
      <div className="settings-grid">
        <Panel className="integration-card">
          <div className="integration-top">
            <span className="integration-icon">
              <Zap size={20} />
            </span>
            <h2>Live agent brain</h2>
            <Badge tone={state.runtime.mossConfigured || state.runtime.llmConfigured ? "lime" : "coral"}>
              {state.runtime.brain}
            </Badge>
          </div>
          <p>
            Server-only integration with streaming and colocated index
            retrieval. Configured credentials do not prove a successful live
            call—see Evidence for actual receipts.
          </p>
          <pre>
            Active brain: {state.runtime.brain}
            <br />
            Model: {state.runtime.model}
            <br />
            Moss keys: {state.runtime.mossConfigured ? "configured" : "not set — live LLM active"}
            <br />
            MOSS_PROJECT_ID / MOSS_PROJECT_KEY / MOSS_INDEX=institute
          </pre>
          <p className="subtle-caption">
            Add credentials through the project’s protected settings, never in
            the chat, browser bundle or repository.
          </p>
          <ResourceLink href="https://docs.moss.dev/docs/start/inference-quickstart">
            Moss setup guide
          </ResourceLink>
        </Panel>
        <Panel className="integration-card">
          <div className="integration-top">
            <span className="integration-icon">
              <Database size={20} />
            </span>
            <h2>Workspace memory</h2>
            <Badge
              tone={state.runtime.persistence === "database" ? "lime" : "coral"}
            >
              {state.runtime.persistence === "database"
                ? "Database backed"
                : "Memory only"}
            </Badge>
          </div>
          <p>
            Caller preferences, transcripts, bookings and decision history are
            scoped to this browser’s demo workspace. Database state survives
            application restarts.
          </p>
          <div className="memory-note">
            Callers you add are stored in this workspace only. The browser
            holds a workspace access token — do not share it.
          </div>
          <Link className="btn subtle" href="/callers">
            <BrainCircuit size={13} />
            Inspect caller memory
          </Link>
        </Panel>
        <Panel className="integration-card">
          <div className="integration-top">
            <span className="integration-icon">
              <Headphones size={20} />
            </span>
            <h2>Browser voice</h2>
            <Badge>Optional</Badge>
          </div>
          <p>
            Click the microphone while a callback is connected. Compatible
            browsers request microphone permission. Turn on agent audio using
            the speaker control. Typed input always remains available.
          </p>
          <p className="subtle-caption">
            Browser recognition support and privacy behavior vary. A secure
            HTTPS context and permission are required; this is not a telephony
            integration.
          </p>
        </Panel>
        <Panel className="integration-card">
          <div className="integration-top">
            <span className="integration-icon">
              <Phone size={19} />
            </span>
            <h2>External actions</h2>
            <Badge tone="coral">Not connected</Badge>
          </div>
          <p>
            Phone calls, external calendars and WhatsApp delivery are not wired.
            Confirming a demo saves an internal booking and prepares a message
            draft. No external message or event is claimed.
          </p>
          <div className="source-links">
            <Badge>Telephony: off</Badge>
            <Badge>Calendar: off</Badge>
            <Badge>WhatsApp: off</Badge>
          </div>
        </Panel>
      </div>
    </>
  );
}
