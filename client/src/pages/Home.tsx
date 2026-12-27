import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  LayoutDashboard,
  Loader2,
  Menu,
  Phone,
  Radio,
  Settings2,
  ShieldCheck,
  Sparkles,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import type { Caller, KnowledgeRecord } from "@shared/degen";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge, Mark } from "@/components/degen/Primitives";
import { useDegen } from "@/components/degen/useDegen";
import { useVoice } from "@/components/degen/useVoice";
import Workspace from "@/components/degen/Workspace";
import {
  ActivityPage,
  Callers,
  Evidence,
  Knowledge,
  Settings,
} from "@/components/degen/Pages";
const navigation = [
  { path: "/", title: "Callback workspace", icon: LayoutDashboard },
  { path: "/callers", title: "Caller memory", icon: BrainCircuit },
  { path: "/knowledge", title: "Knowledge base", icon: BookOpen },
  { path: "/activity", title: "Activity & bookings", icon: Activity },
  { path: "/evidence", title: "Judge evidence", icon: ShieldCheck },
  { path: "/settings", title: "Integrations", icon: Settings2 },
];
export default function Home() {
  const [path, navigate] = useLocation();
  const agent = useDegen();
  const [menu, setMenu] = useState(false);
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 720px)").matches
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 720px)");
    const changed = () => {
      setMobile(media.matches);
      setMenu(false);
    };
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(false);
        document.querySelector<HTMLButtonElement>(".menu-button")?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menu]);
  const [editing, setEditing] = useState<Caller | null>(null);
  const [prefs, setPrefs] = useState({ time: "", budget: "", language: "" });
  const [source, setSource] = useState<KnowledgeRecord | null>(null);
  const voice = useVoice(
    text => {
      void agent.send(text).then(answer => {
        if (answer) voice.speak(answer.text);
      });
    },
    text => toast.error(text)
  );
  const state = agent.state;
  const title =
    navigation.find(item => item.path === path)?.title || "Callback workspace";
  function edit(caller: Caller) {
    setEditing(caller);
    setPrefs({ ...caller.preferences });
  }
  async function openCaller(id: string) {
    voice.stop();
    const next = await agent.callback(id);
    if (next) navigate("/");
  }
  return (
    <div className="app-shell">
      {menu && (
        <button
          className="mobile-overlay"
          onClick={() => setMenu(false)}
          aria-label="Close navigation"
        />
      )}
      <aside
        id="degen-navigation"
        className={"sidebar " + (menu ? "open" : "")}
        inert={mobile && !menu}
        aria-hidden={mobile && !menu ? true : undefined}
      >
        <Link className="wordmark" href="/" onClick={() => setMenu(false)}>
          <Mark />
          <span className="brand-name">
            degen drive<span style={{ color: "var(--lime)" }}>.</span>
          </span>
        </Link>
        <div className="workspace-switch">
          <span className="workspace-icon">AC</span>
          <div>
            <b>Apex Careers</b>
            <small>Demo institute · Pune</small>
          </div>
          <ChevronDown
            size={12}
            style={{ marginLeft: "auto", color: "#83878e" }}
          />
        </div>
        <span className="nav-label">Workspace</span>
        <nav aria-label="Main navigation">
          {navigation.map(({ path: itemPath, title: label, icon: Icon }) => (
            <Link
              key={itemPath}
              href={itemPath}
              className={"nav-link " + (path === itemPath ? "active" : "")}
              aria-label={label}
              aria-current={path === itemPath ? "page" : undefined}
              title={label}
              onClick={() => setMenu(false)}
            >
              <Icon size={16} />
              <span>{label}</span>
              {itemPath === "/" && state && (
                <span className="nav-count" aria-hidden="true">
                  {
                    state.callers.filter(caller => caller.status === "idle")
                      .length
                  }
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="side-card">
          <Sparkles size={16} color="var(--lime)" />
          <b>One agent. Three strengths.</b>
          <p>Voice that responds. Memory that stays. Actions that finish.</p>
          <Link href="/evidence">
            See the proof
            <ArrowUpRight size={12} />
          </Link>
        </div>
        <div className="account-footer">
          <span className="avatar blue">DR</span>
          <div>
            <b>Demo workspace</b>
            <small>Isolated to this browser</small>
          </div>
          <ChevronDown
            size={12}
            style={{ marginLeft: "auto", color: "#83878e" }}
          />
        </div>
      </aside>
      <main className="app-main">
        <header className="topbar">
          <button
            className="menu-button"
            onClick={() => setMenu(true)}
            aria-label="Open navigation"
            aria-expanded={menu}
            aria-controls="degen-navigation"
          >
            <Menu size={19} />
          </button>
          <span>Apex Careers</span>
          <ChevronRight size={11} />
          <span className="crumb">{title}</span>
          <div className="topbar-right">
            <Badge tone={state?.runtime.mossConfigured || state?.runtime.llmConfigured ? "lime" : "coral"}>
              <span className="status-dot" />
              {state?.runtime.mossConfigured
                ? "Moss Fastlane live"
                : state?.runtime.llmConfigured
                  ? `Live agent · ${state.runtime.model}`
                  : "Local fallback only"}
            </Badge>
            <span className="topbar-label" style={{ fontSize: 10 }}>
              Sample + your data
            </span>
            <Link
              className="icon-button"
              href="/settings"
              aria-label="Integration help"
            >
              <CircleHelp size={15} />
            </Link>
          </div>
        </header>
        <div className="content">
          {agent.error && (
            <div className="error-panel">
              <ShieldCheck size={19} />
              <div style={{ flex: 1 }}>
                <b>Workspace couldn’t load.</b>
                <p style={{ fontSize: 11, marginTop: 5 }}>{agent.error}</p>
              </div>
              <button className="btn subtle" onClick={() => void agent.load()}>
                Try again
              </button>
            </div>
          )}
          {agent.loading ? (
            <>
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Connecting your workspace</span>
                  <h1>Pick up where they left off.</h1>
                </div>
              </div>
              <div className="skeleton-grid">
                <div className="skeleton" />
                <div className="skeleton" />
                <div className="skeleton" />
                <div className="skeleton big" />
                <div className="skeleton" />
              </div>
            </>
          ) : (
            state && (
              <>
                {path === "/" ? (
                  <Workspace
                    agent={agent}
                    voice={voice}
                    onEdit={edit}
                    onSource={setSource}
                  />
                ) : path === "/callers" ? (
                  <Callers
                    agent={agent}
                    onEdit={edit}
                    onOpen={id => void openCaller(id)}
                  />
                ) : path === "/knowledge" ? (
                  <Knowledge state={state} onSource={setSource} agent={agent} />
                ) : path === "/activity" ? (
                  <ActivityPage state={state} />
                ) : path === "/evidence" ? (
                  <Evidence state={state} />
                ) : (
                  <Settings state={state} />
                )}
              </>
            )
          )}
        </div>
      </main>
      <Dialog
        open={!!editing}
        onOpenChange={open => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="dialog-title">
              Remember what matters.
            </DialogTitle>
            <DialogDescription className="dialog-description">
              Preferences for {editing?.name}. These stay with this caller
              across interruptions and future conversations.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={event => {
              event.preventDefault();
              if (editing)
                void agent.preferences(editing.id, prefs).then(next => {
                  if (next) setEditing(null);
                });
            }}
          >
            <label className="field-label" htmlFor="preferred-time">
              Preferred timing
            </label>
            <input
              className="field-input"
              id="preferred-time"
              value={prefs.time}
              maxLength={80}
              onChange={event =>
                setPrefs(previous => ({
                  ...previous,
                  time: event.target.value,
                }))
              }
              placeholder="Evenings after school"
            />
            <label className="field-label" htmlFor="caller-budget">
              Budget
            </label>
            <input
              className="field-input"
              id="caller-budget"
              value={prefs.budget}
              maxLength={80}
              onChange={event =>
                setPrefs(previous => ({
                  ...previous,
                  budget: event.target.value,
                }))
              }
              placeholder="₹60,000"
            />
            <label className="field-label" htmlFor="caller-language">
              Preferred language
            </label>
            <input
              className="field-input"
              id="caller-language"
              value={prefs.language}
              maxLength={80}
              onChange={event =>
                setPrefs(previous => ({
                  ...previous,
                  language: event.target.value,
                }))
              }
              placeholder="English"
            />
            <DialogFooter style={{ marginTop: 22 }}>
              <button
                type="button"
                className="btn subtle"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button className="btn primary" disabled={agent.busy}>
                <Check size={13} />
                Save preferences
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!source}
        onOpenChange={open => {
          if (!open) setSource(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="dialog-title">{source?.title}</DialogTitle>
            <DialogDescription className="dialog-description">
              {source?.source} · {source?.id.startsWith("custom-") ? "Your workspace record" : "Sample record"}
            </DialogDescription>
          </DialogHeader>
          <p className="source-body">{source?.text}</p>
          <div
            style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}
          >
            {source?.tags.map(tag => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
          <p className="subtle-caption">
            {source?.id.startsWith("custom-")
              ? "This record was added in your workspace and is retrieved live on every turn."
              : "This is a labelled sample seed record, not a real institute document. Records you add in Knowledge are retrieved live; in Moss mode the named Moss index must contain current data."}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
