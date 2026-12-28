import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Check,
  CheckCircle2,
  Clock3,
  FileText,
  History,
  Info,
  Mic,
  Pencil,
  Phone,
  PhoneOff,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Workflow,
  Zap,
} from "lucide-react";
import type { Caller, KnowledgeRecord, Message } from "@shared/degen";
import { Link } from "wouter";
import { shortTime, ms } from "@/lib/degen";
import {
  Badge,
  Empty,
  Metric,
  Panel,
  SectionHeading,
  Waveform,
} from "./Primitives";
import { AgentsOdysseyAscii } from "@/components/ui/agents-odyssey-ascii";
import {
  AsciiVoiceOrb,
  type VoiceOrbState,
} from "@/components/ui/ascii-voice-orb";
import GlyphMoundVoiceInput, {
  type GlyphMoundVariant,
} from "@/components/ui/glyph-mound-voice-input";
import {
  ParticleAgent,
  type ParticleAgentMode,
} from "@/components/ui/particle-agent";
import { AgentPlan } from "@/components/ui/agent-plan";
import { AiAgentPipeline } from "@/components/ui/ai-agent-pipeline";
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
              ) : receipt.mode === "llm" ? (
                <Badge tone="lime">
                  <Zap size={10} />
                  Live LLM · {ms(receipt.processingMs)} ms
                </Badge>
              ) : (
                <Badge tone="coral">
                  Local fallback · {ms(receipt.processingMs)} ms
                </Badge>
              )}
              <Badge tone="cyan">
                {receipt.mode === "moss" ? "Moss retrieval" : "Hybrid RAG"}{" "}
                {ms(receipt.retrievalMs)} ms
              </Badge>
              <Badge tone="violet">
                Tool: {receipt.toolName ?? "—"}
              </Badge>
              <Badge>
                Chunk: {receipt.chunkId ?? "—"}
              </Badge>
              <Badge>{receipt.intent}</Badge>
              {receipt.rag?.postCheck && (
                <Badge tone={receipt.rag.postCheck.passed ? "lime" : "coral"}>
                  <ShieldCheck size={10} />
                  {receipt.rag.postCheck.passed
                    ? "4/4 post-checks"
                    : "Guardrail flagged"}
                </Badge>
              )}
              {receipt.rag && receipt.rag.scoredRecords.length > 0 && (
                <Badge tone="violet">
                  RAG {receipt.rag.scoredRecords[0].hybridScore.toFixed(2)}
                  {receipt.rag.subQueries.length > 1
                    ? ` · ${receipt.rag.subQueries.length} sub-queries`
                    : ""}
                </Badge>
              )}
              {receipt.rag?.cacheHit && <Badge tone="cyan">Cache hit</Badge>}
              {receipt.mode === "local" && (
                <Badge tone="coral">Model unavailable · local fallback</Badge>
              )}
            </div>
            {receipt.plan && receipt.plan.length > 0 && (
              <div className="rag-budget-note">
                <Workflow size={11} color="var(--cyan)" />
                <span>
                  {receipt.brain ? `${receipt.brain} plan: ` : "Agent plan: "}
                  {receipt.plan.map(step => step.tool).join(" → ")}
                </span>
              </div>
            )}
            {receipt.rag?.structuredJoin.budgetFit && (
              <div className="rag-budget-note">
                <BrainCircuit size={11} color="var(--violet)" />
                <span>{receipt.rag.structuredJoin.budgetFit}</span>
              </div>
            )}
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
  const [moundVariant, setMoundVariant] = useState<GlyphMoundVariant>("glyph");
  const [planTab, setPlanTab] = useState<"plan" | "trace">("plan");
  const [agentPreview, setAgentPreview] = useState<"live" | ParticleAgentMode>(
    "live"
  );
  const [newCallerName, setNewCallerName] = useState("");
  const [newCallerCourse, setNewCallerCourse] = useState<"NEET" | "JEE">("NEET");
  const [newCallerContext, setNewCallerContext] = useState("");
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

  // Derive real Voice Orb state from live browser speech & SSE stream
  const isPendingTurn = Boolean(
    agent.pending && caller && agent.pending.callerId === caller.id
  );
  const liveStage = agent.live.stage;

  const orbState: VoiceOrbState = voice.listening
    ? "listening"
    : isPendingTurn ||
        liveStage === "retrieving" ||
        liveStage === "inferring" ||
        liveStage === "persisting" ||
        liveStage === "booking"
      ? "thinking"
      : voice.speaking
        ? "speaking"
        : "idle";

  // Derive real Particle Agent mode from live workspace execution
  const liveParticleMode: ParticleAgentMode = voice.listening
    ? "listening"
    : liveStage === "retrieving" || liveStage === "connecting"
      ? "research"
      : liveStage === "inferring" || isPendingTurn
        ? "thinking"
        : liveStage === "booking" || liveStage === "persisting"
          ? "analyse"
          : liveStage === "interrupting" || liveStage === "recovering"
            ? "review"
            : voice.speaking
              ? "voice"
              : caller?.status === "interrupted"
                ? "review"
                : bookings.length > 0
                  ? "analyse"
                  : connected && (caller?.messages.length ?? 0) > 1
                    ? "research"
                    : "idle";

  const activeParticleMode =
    agentPreview === "live" ? liveParticleMode : agentPreview;

  const particleCaption =
    agentPreview !== "live"
      ? `Previewing ${agentPreview} formation`
      : voice.listening
        ? "Listening · browser microphone live"
        : voice.speaking
          ? `Speaking reply to ${caller?.name.split(" ")[0] ?? "caller"}`
          : agent.live.stage !== "idle"
            ? agent.live.detail
            : caller
              ? `Tracking ${caller.name.split(" ")[0]} · ${caller.course} memory active`
              : "Standby · cursor tracking";

  const sampleVoicePhrase =
    caller?.course === "JEE"
      ? "What is the JEE\u00a0fee and morning batch\u00a0timing?"
      : "What is the NEET\u00a0fee with scholarship for evening\u00a0batches?";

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
          Guided walkthrough (sample caller)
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

      <AgentsOdysseyAscii
        active={Boolean(connected || voice.listening || agent.pending)}
        height={46}
        label="DEGEN DRIVE · AGENTS ODYSSEY TERMINAL"
      />

      {agent.guide && (
        <div className="guide-banner">
          <Sparkles size={15} />
          <span>{agent.guide}</span>
          {agent.busy && <button onClick={agent.stopGuide}>Stop walkthrough</button>}
        </div>
      )}

      <div className="metrics-grid">
        <Metric
          label="Missed-call queue"
          value={state.callers.filter(value => value.status === "idle").length}
          note="Workspace callers · ready to reconnect"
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
            latest
              ? `Retrieval ${ms(latest.retrievalMs)} ms · Tool ${latest.toolName ?? "—"} · Chunk ${latest.chunkId ?? "—"}`
              : "Not measured · add Moss credentials"
          }
          icon={<Zap size={14} />}
        />
      </div>

      <div className="workspace-grid">
        {/* Left Column: Missed-call Queue + Particle Agent Persona */}
        <div className="queue-stack">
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
              <span>Your workspace callers</span>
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
            <form
              className="add-caller-form"
              onSubmit={event => {
                event.preventDefault();
                void agent.addCaller({
                  name: newCallerName.trim(),
                  course: newCallerCourse,
                  context: newCallerContext.trim() || undefined,
                });
                setNewCallerName("");
                setNewCallerContext("");
              }}
            >
              <span className="mini-label">Add a real caller</span>
              <input
                value={newCallerName}
                onChange={event => setNewCallerName(event.target.value)}
                placeholder="Caller name"
                aria-label="New caller name"
                maxLength={80}
              />
              <div className="add-caller-row">
                <select
                  value={newCallerCourse}
                  onChange={event =>
                    setNewCallerCourse(event.target.value as "NEET" | "JEE")
                  }
                  aria-label="New caller course"
                >
                  <option value="NEET">NEET</option>
                  <option value="JEE">JEE</option>
                </select>
                <input
                  value={newCallerContext}
                  onChange={event => setNewCallerContext(event.target.value)}
                  placeholder="Context (optional)"
                  aria-label="New caller context"
                  maxLength={240}
                />
              </div>
              <button
                className="btn subtle small"
                type="submit"
                disabled={agent.busy || !newCallerName.trim()}
              >
                Add caller
              </button>
            </form>
            <div className="queue-footer">
              <ShieldCheck size={15} />
              <span>
                No real phone calls are placed from this workspace. Callers
                you add here are saved with their own memory.
              </span>
            </div>
          </Panel>

          <Panel className="particle-card">
            <div className="context-title" style={{ marginBottom: 10 }}>
              <h2>
                <Sparkles size={13} color="var(--cyan)" />
                Particle agent
              </h2>
              <Badge tone={agentPreview === "live" ? "lime" : "violet"}>
                {agentPreview === "live" ? "LIVE" : "PREVIEW"}
              </Badge>
            </div>
            <ParticleAgent
              mode={activeParticleMode}
              caption={particleCaption}
              height={198}
            />
            <div
              className="particle-chips"
              role="group"
              aria-label="Particle agent mode"
            >
              {(
                [
                  ["live", "Live"],
                  ["voice", "Voice"],
                  ["research", "Research"],
                  ["thinking", "Think"],
                  ["analyse", "Policy"],
                ] as const
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  type="button"
                  className={agentPreview === modeKey ? "active" : ""}
                  onClick={() => setAgentPreview(modeKey)}
                >
                  {label}
                </button>
              ))}
            </div>
          </Panel>
        </div>

        {/* Center Column: Voice AI Stage (ASCII Voice Orb + Transcript + Glyph Mound Voice Input + Composer) */}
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

              <div className="voice-orb-stage">
                <AsciiVoiceOrb
                  state={orbState}
                  level={
                    voice.listening
                      ? 0.85
                      : voice.speaking
                        ? 0.9
                        : isPendingTurn || liveStage !== "idle"
                          ? 0.65
                          : 0.2
                  }
                  size={70}
                  charSize={6.5}
                />
                <div className="voice-orb-meta">
                  <div className="voice-orb-top">
                    <Badge
                      tone={
                        orbState === "listening" || orbState === "speaking"
                          ? "lime"
                          : orbState === "thinking"
                            ? "violet"
                            : "cyan"
                      }
                    >
                      ORB · {orbState.toUpperCase()}
                    </Badge>
                    <span className="orb-status-text">
                      {voice.listening
                        ? "Pulling voice ripples in…"
                        : agent.live.stage !== "idle" &&
                            agent.live.stage !== "completed"
                          ? agent.live.detail
                          : voice.speaking
                            ? "Speaking grounded response…"
                            : "Voice orb breathing · ready"}
                    </span>
                  </div>
                  <Waveform active={voice.listening || voice.speaking} />
                </div>
                <div className="voice-orb-actions">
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
                <div className="mound-wrap">
                  <div className="mound-head">
                    <span>
                      <Mic size={10} color="var(--lime)" />
                      Glyph Mound Voice Input
                    </span>
                    <div
                      className="mound-toggle"
                      role="group"
                      aria-label="Glyph mound style"
                    >
                      <button
                        type="button"
                        className={moundVariant === "glyph" ? "active" : ""}
                        onClick={() => setMoundVariant("glyph")}
                      >
                        Glyph
                      </button>
                      <button
                        type="button"
                        className={moundVariant === "dots" ? "active" : ""}
                        onClick={() => setMoundVariant("dots")}
                      >
                        Dots
                      </button>
                    </div>
                  </div>
                  <GlyphMoundVoiceInput
                    variant={moundVariant}
                    phrase={sampleVoicePhrase}
                    placeholder={
                      connected
                        ? "Tap mound mic for voice dictation take"
                        : "Resume callback to activate voice mound"
                    }
                    listeningLabel="Listening to caller…"
                    autoPlay={false}
                    inline
                    cardHeight={96}
                    disabled={!connected || agent.busy}
                    externalPhase={
                      voice.listening
                        ? "listening"
                        : agent.pending?.callerId === caller.id
                          ? "thinking"
                          : "idle"
                    }
                    onTranscript={spoken => {
                      if (connected && !agent.busy) void send(spoken);
                    }}
                  />
                </div>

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
            <div className="standby-fill">
              <Empty
                title="A second chance starts here."
                icon={<AsciiVoiceOrb state="idle" size={104} charSize={7} />}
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
                <div style={{ width: "100%", maxWidth: 390, marginTop: 14 }}>
                  <GlyphMoundVoiceInput
                    variant={moundVariant}
                    phrase="Is there a seat in the NEET\u00a0evening batch with scholarship?"
                    placeholder="Tap mic to connect & speak"
                    autoPlay={false}
                    inline
                    cardHeight={92}
                    disabled={agent.busy}
                    onMicPress={() => {
                      void agent.callback(state.callers[0].id);
                      return true;
                    }}
                  />
                </div>
              </Empty>

              <div className="standby-dock">
                <div className="standby-dock-head">
                  <Sparkles size={12} color="var(--lime)" />
                  <span>INSTANT LIVE SCENARIOS · ONE CLICK</span>
                </div>
                <div className="standby-scenarios">
                  {[
                    {
                      callerId: "priya",
                      tag: "NEET · Priya",
                      label: "Ask fees & scholarship",
                      prompt:
                        "What is the NEET fee and scholarship range for evening batches?",
                    },
                    {
                      callerId: "rahul",
                      tag: "JEE · Rahul",
                      label: "Check morning timings & fee",
                      prompt: "What is the JEE fee and morning batch timing?",
                    },
                    {
                      callerId: "sneha",
                      tag: "NEET · Sneha",
                      label: "Check demo slots & refund",
                      prompt:
                        "What demo session slots are available and what is the refund policy?",
                    },
                  ].map(item => (
                    <button
                      key={item.callerId}
                      type="button"
                      className="scenario-chip"
                      disabled={agent.busy}
                      onClick={() =>
                        void agent.quickLaunch(item.callerId, item.prompt)
                      }
                    >
                      <small>{item.tag}</small>
                      <b>{item.label}</b>
                      <ArrowRight size={11} />
                    </button>
                  ))}
                </div>
                <div className="standby-pillars">
                  <div>
                    <span>VOICE AI</span>
                    <b>Orb + Glyph Mound</b>
                  </div>
                  <div>
                    <span>PERSONAL MEMORY</span>
                    <b>{state.knowledge.length} course records</b>
                  </div>
                  <div>
                    <span>LONG-HORIZON</span>
                    <b>MySQL checkpoints</b>
                  </div>
                  <div>
                    <span>ACTION LAYER</span>
                    <b>{state.slots.length} policy-gated slots</b>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Panel>

        {/* Right Column: Personal Memory + Long-Horizon Agent Plan / Action Trace + Explicit Booking */}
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
                {planTab === "plan" ? "Agent plan" : "Action trace"}
              </h2>
              <div
                className="plan-tabs"
                role="tablist"
                aria-label="Execution view"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={planTab === "plan"}
                  className={planTab === "plan" ? "active" : ""}
                  onClick={() => setPlanTab("plan")}
                >
                  Plan
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={planTab === "trace"}
                  className={planTab === "trace" ? "active" : ""}
                  onClick={() => setPlanTab("trace")}
                >
                  Trace
                </button>
              </div>
            </div>

            {planTab === "plan" ? (
              <AgentPlan
                caller={caller}
                bookings={state.bookings}
                trace={state.trace}
                activity={state.activity}
                voiceListening={voice.listening}
                pendingTurn={isPendingTurn}
              />
            ) : state.trace.length ? (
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

      {/* Full-width Live AI Agent Pipeline (Speed · Action Layer · Usefulness · Execution) */}
      <AiAgentPipeline
        state={state}
        caller={caller}
        live={agent.live}
        pendingTurn={Boolean(agent.pending)}
        voiceListening={voice.listening}
        voiceSpeaking={voice.speaking}
      />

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
            : latest?.mode === "llm"
              ? `Last turn · ${latest.brain ?? "Live LLM"}`
              : latest?.mode === "local"
                ? "Last turn · local fallback (model unavailable)"
                : state.runtime.brain}
        </span>
      </div>
    </>
  );
}
