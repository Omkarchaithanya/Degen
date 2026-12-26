import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Headphones,
  History,
  Info,
  Mic,
  Pencil,
  Phone,
  PhoneOff,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Workflow,
  Zap,
} from "lucide-react";
import type {
  Caller,
  KnowledgeRecord,
  Message,
  StateResponse,
} from "@shared/degen";
import { Link } from "wouter";
import { shortTime, ms } from "@/lib/degen";
import {
  Badge,
  Empty,
  Mark,
  Metric,
  Panel,
  SectionHeading,
  Waveform,
} from "./Primitives";
import type { useDegen } from "./useDegen";
import type { useVoice } from "./useVoice";
type Agent = ReturnType<typeof useDegen>;
type Voice = ReturnType<typeof useVoice>;
function elapsed(at: string | null) {
  if (!at) return "00:00";
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(at).getTime()) / 1000)
  );
  return (
    String(Math.floor(seconds / 60)).padStart(2, "0") +
    ":" +
    String(seconds % 60).padStart(2, "0")
  );
}
export function Transcript({
  caller,
  message,
  onSource,
}: {
  caller: Caller;
  message: Message;
  onSource: (source: KnowledgeRecord) => void;
}) {
  const receipt = message.receipt;
  return (
    <div className={"transcript-row " + message.role}>
      {message.role === "agent" ? (
        <span className="agent-token">
          <Sparkles size={13} />
        </span>
      ) : (
        <span className={"avatar " + caller.color}>{caller.initials}</span>
      )}
      <div className="message-content">
        <div className="message-author">
          <b>
            {message.role === "agent"
              ? "Degen Drive"
              : caller.name.split(" ")[0]}
          </b>
          {message.role === "agent" && <Badge tone="lime">AGENT</Badge>}
          <time>{shortTime(message.at)}</time>
        </div>
        <p className="message-text">{message.text}</p>
        {receipt && (
          <>
            <div className="message-receipts">
              {receipt.mode === "moss" ? (
                <Badge
                  tone={
                    receipt.ttftMs != null && receipt.ttftMs < 200
                      ? "lime"
                      : "coral"
                  }
                >
                  <Zap size={10} />
                  TTFT {ms(receipt.ttftMs)} ms
                </Badge>
              ) : (
                <Badge>Local rules · {ms(receipt.processingMs)} ms</Badge>
              )}
              <Badge tone="cyan">
                {receipt.mode === "moss" ? "Moss retrieval" : "Local lookup"}{" "}
                {ms(receipt.retrievalMs)} ms
              </Badge>
              <Badge>{receipt.intent}</Badge>
              {receipt.mode === "fallback" && (
                <Badge tone="coral">Moss failed · local fallback</Badge>
              )}
            </div>
            {receipt.sources.length > 0 && (
              <div className="message-source">
                <FileText size={11} />
                <button onClick={() => onSource(receipt.sources[0])}>
                  {receipt.sources[0].source}
                  {receipt.sources.length > 1
                    ? ` +${receipt.sources.length - 1}`
                    : ""}
                </button>
                <ArrowUpRight size={11} />
              </div>
            )}
            {receipt.error && <p className="subtle-caption">{receipt.error}</p>}
          </>
        )}
      </div>
    </div>
  );
}
export default function Workspace({
  agent,
  voice,
  onEdit,
  onSource,
}: {
  agent: Agent;
  voice: Voice;
  onEdit: (caller: Caller) => void;
  onSource: (record: KnowledgeRecord) => void;
}) {
  const state = agent.state!;
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [slot, setSlot] = useState(state.slots[0] || "Thu 4:00 PM");
  const [, tick] = useState(0);
  const thread = useRef<HTMLDivElement>(null);
  const caller = state.callers.find(value => value.id === state.activeCallerId);
  const connected = caller?.status === "connected";
  const messages = state.callers.flatMap(value => value.messages);
  const receipts = messages
    .map(value => value.receipt)
    .filter(value => Boolean(value));
  const live = receipts.filter(
    value => value?.mode === "moss" && value.ttftMs != null
  );
  const latest = receipts.at(-1);
  const avg = live.length
    ? live.reduce((sum, value) => sum + value!.ttftMs!, 0) / live.length
    : null;
  const bookings = state.bookings.filter(
    value => value.callerId === caller?.id
  );
  const visible = state.callers.filter(value =>
    (value.name + value.course + value.context)
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  useEffect(() => {
    if (!connected) return;
    const timer = setInterval(() => tick(value => value + 1), 1000);
    return () => clearInterval(timer);
  }, [connected, caller?.lastContact]);
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [caller?.messages.length, agent.pending?.answer]);
  async function send(value = text) {
    if (!value.trim()) return;
    setText("");
    const answer = await agent.send(value);
    if (answer) voice.speak(answer.text);
  }
  return (
    <>
      <SectionHeading
        eyebrow="Your admissions co-pilot"
        title="No lead left hanging."
      >
        <button
          className="btn subtle"
          onClick={() => void agent.runGuide()}
          disabled={agent.busy}
        >
          <Radio size={14} />
          Run guided demo
        </button>
        <button
          className="btn primary"
          onClick={() =>
            void agent.callback(visible[0]?.id || state.callers[0].id)
          }
          disabled={agent.busy}
        >
          <Phone size={13} />
          Start a callback
          <ArrowUpRight size={13} />
        </button>
      </SectionHeading>
      {agent.guide && (
        <div className="guide-banner">
          <Sparkles size={15} />
          <span>{agent.guide}</span>
          {agent.busy && <button onClick={agent.stopGuide}>Stop demo</button>}
        </div>
      )}
      <div className="metrics-grid">
        <Metric
          label="Missed-call queue"
          value={state.callers.filter(value => value.status === "idle").length}
          note="Synthetic callers · ready to reconnect"
          icon={<Phone size={14} />}
        />
        <Metric
          label="Callbacks started"
          value={state.callers.reduce((sum, value) => sum + value.attempts, 0)}
          note="Actual starts in your workspace"
          icon={<Radio size={14} />}
        />
        <Metric
          label="Demos booked"
          value={state.bookings.length}
          note="Saved internal booking records"
          icon={<CheckCircle2 size={14} />}
        />
        <Metric
          label={live.length ? "Measured Moss TTFT" : "Moss TTFT"}
          value={avg == null ? "—" : ms(avg)}
          unit="ms"
          note={
            live.length
              ? `${live.length} live turn${live.length === 1 ? "" : "s"} · goal <200 ms`
              : "Not measured · add Moss credentials"
          }
          icon={<Zap size={14} />}
        />
      </div>
      <div className="workspace-grid">
        <Panel className="queue-panel">
          <div className="panel-header">
            <h2>
              Callback queue <Badge>{state.callers.length}</Badge>
            </h2>
            <Phone size={13} className="text-muted" />
          </div>
          <label className="queue-search">
            <Search size={13} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search callers…"
              aria-label="Search callback queue"
            />
          </label>
          <div className="queue-tabs">
            <b>All callers</b>
            <span>Sample workspace</span>
            <Info size={10} />
          </div>
          <div className="queue-list">
            {visible.map(value => (
              <button
                key={value.id}
                className={
                  "caller-row " + (caller?.id === value.id ? "selected" : "")
                }
                onClick={() => {
                  voice.stop();
                  void agent.callback(value.id);
                }}
                disabled={agent.busy}
              >
                <div className="caller-main">
                  <span className={"avatar " + value.color}>
                    {value.initials}
                  </span>
                  <div>
                    <b>{value.name}</b>
                    <small>{value.phone}</small>
                  </div>
                </div>
                <p className="caller-detail">{value.context}</p>
                <div className="caller-bottom">
                  <Badge
                    tone={
                      value.status === "connected"
                        ? "lime"
                        : value.status === "interrupted"
                          ? "coral"
                          : ""
                    }
                  >
                    {value.status === "idle" ? "Missed call" : value.status}
                  </Badge>
                  <span>
                    {value.course} ·{" "}
                    {value.attempts
                      ? `Attempt ${value.attempts}`
                      : "New caller"}
                  </span>
                </div>
              </button>
            ))}
          </div>
          {visible.length === 0 && (
            <Empty title="No matching callers">
              Try a different name or course.
            </Empty>
          )}
          <div className="queue-footer">
            <ShieldCheck size={15} />
            <span>
              Demo data only. No real phone calls are placed from this
              workspace.
            </span>
          </div>
        </Panel>
        <Panel className="conversation-panel">
          <div className="panel-header">
            <h2>
              <Radio size={14} />
              Live conversation
            </h2>
            <Badge
              tone={
                connected
                  ? "lime"
                  : caller?.status === "interrupted"
                    ? "coral"
                    : ""
              }
            >
              <span className="status-dot" />
              {connected
                ? "Connected · browser demo"
                : caller?.status === "interrupted"
                  ? "Interrupted · saved"
                  : "Standby"}
            </Badge>
          </div>
          {caller ? (
            <>
              <div className="call-banner">
                <span className={"avatar " + caller.color}>
                  {caller.initials}
                </span>
                <div className="call-title">
                  <b>{caller.name}</b>
                  <small>
                    {caller.course} admissions ·{" "}
                    {caller.preferences.time || "Time not set"}
                  </small>
                </div>
                <div className="call-time">
                  {elapsed(caller.lastContact)}
                  <small>
                    {connected ? "Session elapsed" : "Last session"}
                  </small>
                </div>
              </div>
              <div className="call-controls">
                <div className="audio-label">
                  <Waveform active={voice.listening || voice.speaking} />
                  <span>
                    {voice.listening
                      ? "Listening…"
                      : voice.speaking
                        ? "Agent speaking"
                        : "Voice ready"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <button
                    className="icon-button"
                    title={
                      voice.audio ? "Turn audio off" : "Enable agent audio"
                    }
                    aria-label={
                      voice.audio ? "Turn audio off" : "Enable agent audio"
                    }
                    onClick={() => voice.setAudio(!voice.audio)}
                  >
                    {voice.audio ? (
                      <Volume2 size={13} />
                    ) : (
                      <VolumeX size={13} />
                    )}
                  </button>
                  <button
                    className="btn danger small"
                    onClick={() => {
                      voice.stop();
                      void agent.hangup();
                    }}
                    disabled={!connected || agent.busy}
                  >
                    <PhoneOff size={11} />
                    Interrupt
                  </button>
                </div>
              </div>
              <div className="thread" ref={thread} aria-live="polite">
                {caller.messages.map(message => (
                  <Transcript
                    key={message.id}
                    caller={caller}
                    message={message}
                    onSource={onSource}
                  />
                ))}
                {agent.pending?.callerId === caller.id && (
                  <>
                    <Transcript
                      caller={caller}
                      message={{
                        id: "pending-caller",
                        role: "caller",
                        text: agent.pending.text,
                        at: new Date().toISOString(),
                      }}
                      onSource={onSource}
                    />
                    <div className="transcript-row">
                      <span className="agent-token">
                        <Sparkles size={13} />
                      </span>
                      <div className="message-content">
                        <div className="message-author">
                          <b>Degen Drive</b>
                          <Badge tone="lime">RESPONDING</Badge>
                        </div>
                        <p className="message-text">
                          {agent.pending.answer || (
                            <span className="typing-dot">
                              <i />
                              <i />
                              <i />
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>
              {!connected && (
                <div style={{ padding: "8px 13px", background: "#27291f" }}>
                  <button
                    className="btn primary small"
                    onClick={() => void agent.callback(caller.id)}
                    disabled={agent.busy}
                  >
                    <History size={11} />
                    Resume with saved memory
                  </button>
                </div>
              )}
              <div className="composer-wrap">
                <form
                  className="composer"
                  onSubmit={event => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <input
                    value={text}
                    onChange={event => setText(event.target.value)}
                    disabled={!connected || agent.busy}
                    placeholder={
                      connected
                        ? "Ask about fees, a batch, or a demo…"
                        : "Resume the callback to continue…"
                    }
                    aria-label="Message as caller"
                  />
                  <button
                    className={
                      "mic-button " + (voice.listening ? "listening" : "")
                    }
                    type="button"
                    onClick={voice.listen}
                    disabled={!connected || agent.busy}
                    title={
                      voice.supported
                        ? "Speak as the caller"
                        : "Voice may require Chrome or Edge"
                    }
                    aria-label="Speak as the caller"
                  >
                    {voice.listening ? <Square size={13} /> : <Mic size={14} />}
                  </button>
                  <button
                    className="send-button"
                    disabled={!connected || agent.busy || !text.trim()}
                    aria-label="Send message"
                  >
                    <ArrowRight size={15} />
                  </button>
                </form>
                <div className="quick-replies">
                  {["Fees & scholarship", "Batch timings", "Free demo?"].map(
                    (label, index) => (
                      <button
                        key={label}
                        disabled={!connected || agent.busy}
                        onClick={() =>
                          void send(
                            [
                              `What is the ${caller.course} fee with scholarship?`,
                              `What are the ${caller.course} batch timings?`,
                              "Can I book a free demo?",
                            ][index]
                          )
                        }
                      >
                        {label}
                      </button>
                    )
                  )}
                </div>
              </div>
            </>
          ) : (
            <div style={{ display: "flex", flex: 1, minHeight: 486 }}>
              <Empty
                title="A second chance starts here."
                icon={<Headphones size={23} />}
              >
                <span>
                  Choose a caller. Answer from the institute’s records, remember
                  their preferences, and turn the conversation into a booking.
                </span>
                <br />
                <button
                  className="btn primary"
                  onClick={() => void agent.callback(state.callers[0].id)}
                  disabled={agent.busy}
                >
                  <Phone size={12} />
                  Call back {state.callers[0].name.split(" ")[0]}
                </button>
                <Waveform tall />
              </Empty>
            </div>
          )}
        </Panel>
        <div className="context-stack">
          <Panel className="context-card">
            <div className="context-title">
              <h2>
                <BrainCircuit size={14} color="var(--violet)" />
                Caller memory
              </h2>
              {caller && (
                <button
                  className="icon-button"
                  onClick={() => onEdit(caller)}
                  aria-label="Edit caller preferences"
                >
                  <Pencil size={12} />
                </button>
              )}
            </div>
            {caller ? (
              <>
                <div className="preference-grid">
                  <div>
                    <span className="mini-label">Course</span>
                    <b>{caller.course} programme</b>
                  </div>
                  <div>
                    <span className="mini-label">Prefers</span>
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
                  {caller.messages.length
                    ? `${caller.messages.filter(message => message.role === "caller").length} caller turns remembered. ${caller.status === "interrupted" ? "Conversation checkpoint saved for recovery." : "Preferences travel with the caller, not the call."}`
                    : "Sample profile. Preferences are stored with this caller."}
                </div>
                <span className="mini-label">Next best step</span>
                <div className="next-step">{caller.nextStep}</div>
                <Link
                  className="resource-link"
                  style={{ border: 0, padding: "12px 0 0", fontSize: 9 }}
                  href="/callers"
                >
                  View all caller memory
                  <ArrowUpRight size={11} />
                </Link>
              </>
            ) : (
              <>
                <div className="preference-grid">
                  <div>
                    <span className="mini-label">Course</span>
                    <b>—</b>
                  </div>
                  <div>
                    <span className="mini-label">Prefers</span>
                    <b>—</b>
                  </div>
                </div>
                <div className="memory-note">
                  Select a caller to recall their preferences and conversation
                  history.
                </div>
              </>
            )}
          </Panel>
          <Panel className="context-card">
            <div className="context-title">
              <h2>
                <Workflow size={13} color="var(--cyan)" />
                Action trace
              </h2>
              <Badge>POLICY GATED</Badge>
            </div>
            {state.trace.length ? (
              state.trace
                .slice(0, 5)
                .reverse()
                .map(step => (
                  <div className="trace-row" key={step.id}>
                    <span
                      className={
                        "trace-dot " +
                        (step.status === "blocked" ? "blocked" : "")
                      }
                    >
                      {step.status === "success" ? (
                        <Check size={9} />
                      ) : step.status === "blocked" ? (
                        <Square size={7} />
                      ) : (
                        <Clock3 size={9} />
                      )}
                    </span>
                    <div className="trace-body">
                      <b>
                        {step.tool}
                        <span className="kind">{step.kind}</span>
                      </b>
                      <p>{step.detail}</p>
                    </div>
                  </div>
                ))
            ) : (
              <>
                <div className="trace-row">
                  <span className="trace-dot">
                    <ShieldCheck size={9} />
                  </span>
                  <div className="trace-body">
                    <b>Waiting for a next step</b>
                    <p>
                      Reads can run. Booking needs your explicit confirmation.
                    </p>
                  </div>
                </div>
                <div className="subtle-caption">
                  Actual tool steps appear here as they execute.
                </div>
              </>
            )}
            {caller && bookings.length > 0
              ? bookings.map(booking => (
                  <div key={booking.id} className="booking-mini">
                    <CheckCircle2 size={16} color="var(--lime)" />
                    <div>
                      <b>Demo booked · {booking.slot}</b>
                      <p>
                        {booking.id} · {booking.course}
                        <br />
                        Saved internally. External calendar not connected.
                      </p>
                    </div>
                  </div>
                ))
              : caller &&
                connected && (
                  <>
                    <span className="mini-label">Confirm a free demo</span>
                    <div className="book-control">
                      <select
                        value={slot}
                        onChange={event => setSlot(event.target.value)}
                        aria-label="Choose demo slot"
                      >
                        {state.slots.map(value => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                      <button
                        className="btn primary small"
                        onClick={() => void agent.book(slot)}
                        disabled={agent.busy}
                      >
                        <Check size={11} />
                        Confirm
                      </button>
                    </div>
                    <p className="subtle-caption">
                      This confirms a sample booking in your workspace, not an
                      external calendar event.
                    </p>
                  </>
                )}
          </Panel>
        </div>
      </div>
      <div className="bottom-strip">
        <div className="capabilities">
          <span>
            <Mic size={12} />
            Voice AI
          </span>
          <span>
            <BrainCircuit size={12} />
            Personal memory
          </span>
          <span>
            <Workflow size={12} />
            Long-horizon recovery
          </span>
        </div>
        <span>
          {state.runtime.persistence === "database"
            ? "Database-backed workspace"
            : "Memory only · persistence unavailable"}{" "}
          ·{" "}
          {latest?.mode === "moss"
            ? "Last turn on Moss"
            : latest?.mode === "fallback"
              ? "Moss error · local fallback"
              : "Local rules mode"}
        </span>
      </div>
    </>
  );
}
