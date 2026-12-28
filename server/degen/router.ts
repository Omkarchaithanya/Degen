import { createHash, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { Router } from "express";
import type { Caller, Course, KnowledgeRecord, StateResponse, Workspace } from "@shared/degen";
import { activeBrainLabel, generateAgentReply, llmConfigured } from "./agent";
import {
  addActivity,
  addEscalation,
  addMessage,
  addTrace,
  callbackGreeting,
  DEGEN_KNOWLEDGE,
  getCaller,
  interruptCallerTasks,
  isAllowedSlot,
  isSeedRecordId,
  newBooking,
  toStateResponse,
  upsertTask,
  workspaceKnowledge,
  workspaceSlots,
} from "./domain";
import { mossConfigured, mossModel, syncMossIndex } from "./moss";
import { DegenStore } from "./persistence";
import {
  buildStructuredJoin,
  cleanQueryText,
  extractLivePreferences,
  isPromptInjection,
  maskPii,
  retrieveHybridRag,
  routeNextAction,
} from "./rag";

const SESSION_HEADER = "X-Degen-Session";
const sessionQueues = new Map<string, Promise<unknown>>();

export function hashDegenSession(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

function sessionHash(req: Request): string {
  const raw = req.get(SESSION_HEADER);
  if (!raw || raw.length < 16 || raw.length > 256 || !/^[A-Za-z0-9._~-]+$/.test(raw)) {
    throw new HttpError(400, "A valid high-entropy X-Degen-Session header is required.");
  }
  return hashDegenSession(raw);
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function bodyObject(req: Request): Record<string, unknown> {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) throw new HttpError(400, "A JSON object body is required.");
  return req.body as Record<string, unknown>;
}

function requiredString(value: unknown, field: string, max = 240): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > max) throw new HttpError(400, `${field} must be a non-empty string.`);
  return value.trim();
}

function optionalString(value: unknown, field: string, max = 160): string | undefined {
  if (value === undefined) return undefined;
  return requiredString(value, field, max);
}

function optionalPreference(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 80) throw new HttpError(400, `${field} must be a string of 80 characters or fewer.`);
  return value.trim();
}

function sendJsonError(res: Response, error: unknown): void {
  const status = error instanceof HttpError ? error.status : 503;
  const message = error instanceof Error ? error.message : "The Degen workspace could not be updated.";
  if (!res.headersSent) res.status(status).json({ error: message });
}

async function exclusive<T>(hash: string, operation: () => Promise<T>): Promise<T> {
  const previous = sessionQueues.get(hash) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  sessionQueues.set(hash, current);
  try {
    return await current;
  } finally {
    if (sessionQueues.get(hash) === current) sessionQueues.delete(hash);
  }
}

async function readState(hash: string): Promise<{ state: StateResponse; store: DegenStore }> {
  const store = await DegenStore.create(hash);
  const workspace = await store.load();
  return { state: stateFor(workspace, store.mode), store };
}

function brainInfo() {
  return {
    llmConfigured: llmConfigured(),
    brain: activeBrainLabel(),
    model: mossConfigured() ? mossModel() : process.env.DEGEN_LLM_MODEL || "gpt-6-luna",
  };
}

function stateFor(workspace: Workspace, mode: "database" | "memory"): StateResponse {
  return toStateResponse(workspace, mode, mossConfigured(), brainInfo());
}

function callerIdFrom(body: Record<string, unknown>): string | undefined {
  return optionalString(body.callerId, "callerId", 80);
}

function preferencesFrom(body: Record<string, unknown>): { time?: string; budget?: string; language?: string } {
  const nested = body.preferences && typeof body.preferences === "object" && !Array.isArray(body.preferences) ? body.preferences as Record<string, unknown> : body;
  return {
    time: optionalPreference(nested.time, "time"),
    budget: optionalPreference(nested.budget, "budget"),
    language: optionalPreference(nested.language, "language"),
  };
}

function connectedCaller(workspace: Workspace, callerId?: string): Caller {
  let caller: Caller;
  try {
    caller = getCaller(workspace, callerId);
  } catch {
    throw new HttpError(409, "Connect a caller before continuing this action.");
  }
  if (caller.status !== "connected") throw new HttpError(409, "Connect this caller before continuing this action.");
  return caller;
}

function addMutationTrace(workspace: Parameters<typeof addTrace>[0], caller: Caller, detail: string): void {
  addTrace(workspace, "workspace-write", "WRITE", "success", detail);
  addActivity(workspace, caller.id, "workspace", "Workspace updated", detail);
}

const CALLER_COLORS = ["#d5f86b", "#79e6f2", "#b99cff", "#ffb86b", "#7bf1a8", "#ff9ecf"];

function initialsFor(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "")
    .join("") || "?";
}

function knowledgeFrom(body: Record<string, unknown>): Omit<KnowledgeRecord, "id"> {
  const title = requiredString(body.title, "title", 120);
  const text = requiredString(body.text, "text", 4000);
  const rawCourse = optionalString(body.course, "course", 16) ?? "all";
  if (rawCourse !== "NEET" && rawCourse !== "JEE" && rawCourse !== "all") {
    throw new HttpError(400, "course must be NEET, JEE, or all.");
  }
  const source = optionalString(body.source, "source", 160) ?? "Workspace knowledge (user-added)";
  const rawTags = Array.isArray(body.tags)
    ? body.tags.filter((t): t is string => typeof t === "string").map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 12)
    : typeof body.tags === "string"
      ? body.tags.split(",").map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 12)
      : [];
  return { title, text, course: rawCourse, source, tags: rawTags.length ? rawTags : ["custom"] };
}

function slotsFrom(body: Record<string, unknown>): string[] {
  const raw = body.slots;
  const list = Array.isArray(raw)
    ? raw.filter((s): s is string => typeof s === "string")
    : typeof raw === "string"
      ? raw.split(",")
      : null;
  if (!list) throw new HttpError(400, "slots must be a list of labels.");
  const cleaned = [...new Set(list.map(s => s.trim()).filter(Boolean))].slice(0, 8);
  if (!cleaned.length) throw new HttpError(400, "Provide at least one demo slot label.");
  for (const slot of cleaned) {
    if (slot.length > 80) throw new HttpError(400, "Each slot label must be 80 characters or fewer.");
  }
  return cleaned;
}

export function createDegenRouter(): Router {
  const router = Router();
  if (mossConfigured()) {
    void syncMossIndex(DEGEN_KNOWLEDGE);
  }

  router.get("/state", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const result = await exclusive(hash, () => readState(hash));
      res.json(result.state);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/callback", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const id = requiredString(body.callerId, "callerId", 80);
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const caller = getCaller(workspace, id);
        for (const candidate of workspace.callers) if (candidate.id !== caller.id && candidate.status === "connected") {
          candidate.status = "interrupted";
          interruptCallerTasks(workspace, candidate.id);
        }
        const savedNextStep = caller.nextStep;
        const resumed = caller.messages.length > 0 || savedNextStep !== "Callback not started" || workspace.bookings.some(booking => booking.callerId === caller.id);
        workspace.activeCallerId = caller.id;
        caller.status = "connected";
        caller.lastContact = new Date().toISOString();
        caller.attempts += 1;
        caller.nextStep = resumed ? "Resume the saved conversation and confirm the next step" : "Ask what the caller needs and ground the answer";
        addMessage(caller, "agent", callbackGreeting({ ...caller, nextStep: savedNextStep }, resumed));
        addTrace(workspace, "read-caller", "READ", "success", `Loaded ${caller.name}'s saved context.`);
        addMutationTrace(workspace, caller, resumed ? "Callback connected; prior conversation restored." : "Callback connected; no prior history was assumed.");
        await store.save(workspace);
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/hangup", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = req.body && typeof req.body === "object" ? req.body as Record<string, unknown> : {};
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const caller = getCaller(workspace, callerIdFrom(body));
        caller.status = "interrupted";
        caller.nextStep = "Resume this caller with the saved transcript and decisions";
        interruptCallerTasks(workspace, caller.id);
        addMutationTrace(workspace, caller, "Callback interrupted; transcript and next step retained.");
        await store.save(workspace);
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/preferences", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const caller = getCaller(workspace, callerIdFrom(body));
        const next = preferencesFrom(body);
        if (next.time === undefined && next.budget === undefined && next.language === undefined) throw new HttpError(400, "Provide at least one preference.");
        caller.preferences = { ...caller.preferences, ...next };
        caller.nextStep = "Use the saved preferences in the next callback";
        addMutationTrace(workspace, caller, "Caller preferences saved to the workspace.");
        await store.save(workspace);
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/book", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const slot = requiredString(body.slot, "slot", 80);
      if (body.confirmed !== true) throw new HttpError(400, "Explicit confirmation is required to book this demo.");
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const caller = connectedCaller(workspace, callerIdFrom(body));
        if (!isAllowedSlot(workspace, slot)) throw new HttpError(400, "That demo slot is not available.");
        addTrace(workspace, "check-demo-capacity", "READ", "success", `Checked ${slot} for ${caller.course}.`);
        const existing = workspace.bookings.find(booking => booking.callerId === caller.id && booking.course === caller.course && booking.slot === slot);
        if (existing) {
          caller.nextStep = `Booking ${existing.id} is already recorded; no duplicate was created`;
          addTrace(workspace, "persist-booking", "WRITE", "success", "Idempotent booking request returned the existing internal booking.");
          await store.save(workspace);
          return stateFor(workspace, store.mode);
        }
        if (caller.course === "NEET" && workspace.bookings.some(booking => booking.course === "NEET")) {
          addTrace(workspace, "persist-booking", "WRITE", "blocked", "The single synthetic NEET seat is already held in this workspace.");
          addActivity(workspace, caller.id, "booking", "Booking blocked", "The single synthetic NEET seat is already held in this workspace.");
          await store.save(workspace);
          throw new HttpError(409, "The single NEET demo seat is already held in this workspace.");
        }
        const booking = newBooking(workspace, caller, slot);
        workspace.bookings.push(booking);
        caller.nextStep = `Follow up on the internal ${booking.slot} booking; WhatsApp remains a draft only`;
        upsertTask(workspace, {
          idempotencyKey: `book:${caller.id}:${caller.course}:${slot}`,
          callerId: caller.id,
          kind: "demo_booking",
          status: "completed",
          step: { name: "persist-booking", status: "completed", detail: `Booked ${slot} internally`, at: new Date().toISOString() },
          checkpoint: { slot, bookingId: booking.id },
          actionResultRef: booking.id,
        });
        addTrace(workspace, "persist-booking", "WRITE", "success", `Internal booking ${booking.id} saved; no external delivery was attempted.`);
        addActivity(workspace, caller.id, "booking", "Internal demo booked", `${booking.slot} · externalDelivery=false`);
        await store.save(workspace);
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/turn", async (req, res) => {
    const requestStartedAt = performance.now();
    let hash: string;
    try {
      hash = sessionHash(req);
      const body = bodyObject(req);
      const rawText = cleanQueryText(requiredString(body.text, "text", 2000));
      const text = maskPii(rawText).sanitized;
      await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const caller = connectedCaller(workspace);
        const corpus = workspaceKnowledge(workspace);
        const slots = workspaceSlots(workspace);
        res.status(200).set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
        res.flushHeaders();
        const extractedPreferences = extractLivePreferences(text);
        if (Object.keys(extractedPreferences).length > 0) {
          caller.preferences = { ...caller.preferences, ...extractedPreferences };
        }
        const structuredJoin = buildStructuredJoin(workspace, caller, extractedPreferences);
        const alreadyBooked = workspace.bookings.some(b => b.callerId === caller.id);

        // On the Moss hot path, skip local trigram RAG before inference so Moss
        // performs colocated retrieval once. Local RAG runs only as fallback.
        const injectionBlocked = isPromptInjection(text);
        const useMossHotPath = mossConfigured() && !injectionBlocked;
        const retrieval = useMossHotPath || injectionBlocked ? null : retrieveHybridRag(caller.course, text, corpus);
        const sources = retrieval?.sources ?? [];
        const localRetrievalMs = retrieval?.retrievalMs ?? null;
        const recommendedAction = routeNextAction(caller, sources, structuredJoin, alreadyBooked);
        const ragContext = retrieval
          ? {
              subQueries: retrieval.subQueries,
              scoredRecords: retrieval.scoredRecords,
              structuredJoin,
              recommendedAction,
            }
          : {
              subQueries: [],
              scoredRecords: [],
              structuredJoin,
              recommendedAction,
            };

        addMessage(caller, "caller", text);
        const turnTaskKey = `turn:${caller.id}:${caller.messages.length}`;
        upsertTask(workspace, {
          idempotencyKey: turnTaskKey,
          callerId: caller.id,
          kind: "callback_turn",
          status: "running",
          step: { name: "turn-started", status: "running", detail: text.slice(0, 80), at: new Date().toISOString() },
          checkpoint: { messageCount: caller.messages.length, course: caller.course },
        });
        await store.save(workspace);

        const brain = brainInfo().brain;
        if (!useMossHotPath) {
          res.write(`data: ${JSON.stringify({ type: "stage", stage: "retrieving", detail: `Filtering ${caller.course} records & recalling ${caller.name.split(" ")[0]}'s preferences…` })}\n\n`);
          addTrace(
            workspace,
            "retrieve-course-context",
            "READ",
            sources.length ? "success" : "blocked",
            sources.length
              ? `Hybrid RAG matched ${sources.length} ${caller.course} record${sources.length === 1 ? "" : "s"} (${retrieval!.subQueries.join(", ") || "semantic"}) in ${localRetrievalMs!.toFixed(1)} ms.`
              : "No grounded record matched; escalation required."
          );
          res.write(`data: ${JSON.stringify({ type: "stage", stage: "inferring", detail: sources.length ? `Hybrid RAG matched ${sources.length} ${caller.course} record${sources.length === 1 ? "" : "s"} in ${localRetrievalMs!.toFixed(1)} ms · ${brain} planning tools…` : `No grounded course record matched · ${brain} preparing escalation…`, retrievalMs: localRetrievalMs, sourceCount: sources.length })}\n\n`);
        }

        let streamed = false;
        let replaced = false;
        const result = await generateAgentReply(
          {
            workspace,
            workspaceScope: hash,
            caller,
            knowledge: corpus,
            history: caller.messages,
            sources,
            localRetrievalMs,
            requestStartedAt,
            ragContext,
            retrieve: query => retrieveHybridRag(caller.course, query, corpus).sources,
            checkSlots: () => ({
              slots,
              booked: workspace.bookings.some(b => b.callerId === caller.id),
              seatNote: structuredJoin.seatCapacity,
            }),
            escalate: reason => {
              const esc = addEscalation(workspace, caller, text, reason, sources.map(s => s.id));
              return { escalationId: esc.id, status: esc.status };
            },
            onTool: (tool, detail) => {
              const kind = tool === "escalate_to_admissions" ? "blocked" : "success";
              addTrace(workspace, tool, "READ", kind as "success" | "blocked", detail);
            },
            onReplace: replacementText => {
              replaced = true;
              streamed = true;
              res.write(`data: ${JSON.stringify({ type: "replace", text: replacementText })}\n\n`);
            },
          },
          delta => {
            streamed = true;
            res.write(`data: ${JSON.stringify({ type: "delta", text: delta })}\n\n`);
          }
        );
        result.receipt.plan = result.plan;
        const postCheck = result.receipt.rag?.postCheck;
        if (postCheck) {
          addTrace(
            workspace,
            "post-process-guardrail",
            "READ",
            postCheck.passed ? "success" : "blocked",
            postCheck.passed
              ? `Verified 4/4 RAG checks (course isolation, currency grounding, PII hygiene, booking policy)${result.receipt.rag?.cacheHit ? " · cache hit" : ""}.`
              : `Post-processing flagged: ${postCheck.notes.join(" ")}`
          );
        }
        res.write(`data: ${JSON.stringify({ type: "stage", stage: "persisting", detail: "Saving conversation, caller memory, and action trace to workspace…" })}\n\n`);
        caller.status = "connected";
        caller.nextStep = result.receipt.sources.length ? "Confirm the caller's decision or schedule the next step" : "Escalate the unanswered question to admissions";
        const message = addMessage(caller, "agent", result.text, result.receipt);
        upsertTask(workspace, {
          idempotencyKey: turnTaskKey,
          callerId: caller.id,
          kind: "callback_turn",
          status: result.receipt.intent === "escalation" ? "blocked" : "completed",
          step: { name: "turn-completed", status: "completed", detail: `mode=${result.receipt.mode} tool=${result.receipt.toolName ?? "none"}`, at: new Date().toISOString() },
          checkpoint: { messageId: message.id, mode: result.receipt.mode, chunkId: result.receipt.chunkId },
          actionResultRef: message.id,
        });
        addTrace(workspace, "persist-conversation", "WRITE", "success", "Caller and agent messages, preferences, and next step persisted.");
        addActivity(workspace, caller.id, "conversation", "Callback turn saved", `${result.receipt.mode} response · ${result.receipt.brain ?? brain}`);
        await store.save(workspace);
        const state = stateFor(workspace, store.mode);
        if (!streamed && !replaced) res.write(`data: ${JSON.stringify({ type: "delta", text: result.text })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "complete", state, message })}\n\n`);
      });
      res.end();
    } catch (error) {
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ type: "error", error: error instanceof Error ? error.message : "The callback could not be completed." })}\n\n`);
        res.end();
      } else sendJsonError(res, error);
    }
  });

  router.post("/callers", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const name = requiredString(body.name, "name", 80);
      const rawCourse = optionalString(body.course, "course", 16) ?? "NEET";
      if (rawCourse !== "NEET" && rawCourse !== "JEE") throw new HttpError(400, "course must be NEET or JEE.");
      const course: Course = rawCourse;
      const phone = optionalString(body.phone, "phone", 40) ?? "Added in workspace";
      const context = optionalString(body.context, "context", 240) ?? `${course} admissions enquiry.`;
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const id = `caller-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const caller: Caller = {
          id,
          name,
          initials: initialsFor(name),
          phone,
          course,
          context,
          color: CALLER_COLORS[workspace.callers.length % CALLER_COLORS.length],
          status: "idle",
          preferences: { time: "Not set", budget: "Not set", language: "English" },
          messages: [],
          nextStep: "Callback not started",
          attempts: 0,
          lastContact: null,
        };
        workspace.callers.push(caller);
        addTrace(workspace, "workspace-write", "WRITE", "success", `Caller ${name} added to the workspace.`);
        addActivity(workspace, caller.id, "caller", "Caller added", `${name} · ${course}`);
        await store.save(workspace);
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/knowledge", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const draft = knowledgeFrom(body);
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const record: KnowledgeRecord = {
          id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          ...draft,
        };
        workspace.knowledge = [...(workspace.knowledge ?? []), record];
        const active = workspace.callers.find(c => c.id === workspace.activeCallerId);
        addTrace(workspace, "workspace-write", "WRITE", "success", `Knowledge record "${record.title}" added; the agent will retrieve it on future turns.`);
        if (active) addActivity(workspace, active.id, "knowledge", "Knowledge added", record.title);
        await store.save(workspace);
        if (mossConfigured()) {
          await syncMossIndex(workspaceKnowledge(workspace));
        }
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.delete("/knowledge/:id", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const id = req.params.id;
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        if (isSeedRecordId(id)) throw new HttpError(400, "Seed sample records cannot be deleted; add your own records instead.");
        const before = (workspace.knowledge ?? []).length;
        workspace.knowledge = (workspace.knowledge ?? []).filter(r => r.id !== id);
        if (workspace.knowledge.length === before) throw new HttpError(404, "Knowledge record not found in this workspace.");
        addTrace(workspace, "workspace-write", "WRITE", "success", `Knowledge record ${id} removed from the workspace.`);
        await store.save(workspace);
        if (mossConfigured()) {
          await syncMossIndex(workspaceKnowledge(workspace));
        }
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/slots", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const slots = slotsFrom(body);
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        workspace.slots = slots;
        const active = workspace.callers.find(c => c.id === workspace.activeCallerId);
        addTrace(workspace, "workspace-write", "WRITE", "success", `Demo slots updated: ${slots.join(", ")}.`);
        if (active) addActivity(workspace, active.id, "slots", "Demo slots updated", slots.join(" · "));
        await store.save(workspace);
        return stateFor(workspace, store.mode);
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/rag-inspect", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const rawQuery = cleanQueryText(requiredString(body.query, "query", 500));
      const pii = maskPii(rawQuery);
      const query = pii.sanitized;
      const injectionBlocked = isPromptInjection(query);
      const rawCourse = optionalString(body.course, "course", 16) ?? "NEET";
      if (rawCourse !== "NEET" && rawCourse !== "JEE") {
        throw new HttpError(400, "course must be NEET or JEE.");
      }
      const course: Course = rawCourse;
      const result = await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const sampleCaller =
          workspace.callers.find(c => c.course === course) ?? workspace.callers[0];
        const extractedPreferences = extractLivePreferences(query);
        const previewCaller: Caller = {
          ...sampleCaller,
          course,
          preferences: {
            ...sampleCaller.preferences,
            ...extractedPreferences,
          },
        };
        const structuredJoin = buildStructuredJoin(
          workspace,
          previewCaller,
          extractedPreferences
        );
        const retrieval = retrieveHybridRag(course, query, workspaceKnowledge(workspace));
        const alreadyBooked = workspace.bookings.some(
          b => b.callerId === sampleCaller.id
        );
        const recommendedAction = routeNextAction(
          previewCaller,
          retrieval.sources,
          structuredJoin,
          alreadyBooked
        );
        return {
          course,
          query,
          piiMasked: !pii.piiSafe,
          injectionBlocked,
          retrievalMs: retrieval.retrievalMs,
          subQueries: retrieval.subQueries,
          scoredRecords: retrieval.scoredRecords,
          sources: retrieval.sources,
          structuredJoin,
          recommendedAction,
        };
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.get("/export", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const result = await exclusive(hash, () => readState(hash));
      res.set("Content-Disposition", `attachment; filename="degen-drive-export-${randomUUID()}.json"`).json({ exportedAt: new Date().toISOString(), ...result.state });
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  return router;
}
