import { createHash, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { Router } from "express";
import type { Caller, Course, StateResponse, Workspace } from "@shared/degen";
import { addActivity, addMessage, addTrace, callbackGreeting, courseKnowledge, getCaller, isAllowedSlot, newBooking, toStateResponse } from "./domain";
import { generateReply, mossConfigured } from "./moss";
import { DegenStore } from "./persistence";
import {
  buildStructuredJoin,
  extractLivePreferences,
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
  return { state: toStateResponse(workspace, store.mode, mossConfigured()), store };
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

export function createDegenRouter(): Router {
  const router = Router();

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
        for (const candidate of workspace.callers) if (candidate.id !== caller.id && candidate.status === "connected") candidate.status = "interrupted";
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
        return toStateResponse(workspace, store.mode, mossConfigured());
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
        addMutationTrace(workspace, caller, "Callback interrupted; transcript and next step retained.");
        await store.save(workspace);
        return toStateResponse(workspace, store.mode, mossConfigured());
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
        return toStateResponse(workspace, store.mode, mossConfigured());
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
        if (!isAllowedSlot(slot)) throw new HttpError(400, "That demo slot is not available.");
        addTrace(workspace, "check-demo-capacity", "READ", "success", `Checked ${slot} for ${caller.course}.`);
        const existing = workspace.bookings.find(booking => booking.callerId === caller.id && booking.course === caller.course && booking.slot === slot);
        if (existing) {
          caller.nextStep = `Booking ${existing.id} is already recorded; no duplicate was created`;
          addTrace(workspace, "persist-booking", "WRITE", "success", "Idempotent booking request returned the existing internal booking.");
          await store.save(workspace);
          return toStateResponse(workspace, store.mode, mossConfigured());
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
        addTrace(workspace, "persist-booking", "WRITE", "success", `Internal booking ${booking.id} saved; no external delivery was attempted.`);
        addActivity(workspace, caller.id, "booking", "Internal demo booked", `${booking.slot} · externalDelivery=false`);
        await store.save(workspace);
        return toStateResponse(workspace, store.mode, mossConfigured());
      });
      res.json(result);
    } catch (error) {
      sendJsonError(res, error);
    }
  });

  router.post("/turn", async (req, res) => {
    let hash: string;
    try {
      hash = sessionHash(req);
      const body = bodyObject(req);
      const text = requiredString(body.text, "text", 2000);
      await exclusive(hash, async () => {
        const store = await DegenStore.create(hash);
        const workspace = await store.load();
        const caller = connectedCaller(workspace);
        res.status(200).set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
        res.flushHeaders();
        res.write(`data: ${JSON.stringify({ type: "stage", stage: "retrieving", detail: `Filtering ${caller.course} records & recalling ${caller.name.split(" ")[0]}'s preferences…` })}\n\n`);
        const extractedPreferences = extractLivePreferences(text);
        if (Object.keys(extractedPreferences).length > 0) {
          caller.preferences = { ...caller.preferences, ...extractedPreferences };
        }
        const structuredJoin = buildStructuredJoin(workspace, caller, extractedPreferences);
        const retrieval = retrieveHybridRag(caller.course, text);
        const sources = retrieval.sources;
        const localRetrievalMs = retrieval.retrievalMs;
        const alreadyBooked = workspace.bookings.some(b => b.callerId === caller.id);
        const recommendedAction = routeNextAction(caller, sources, structuredJoin, alreadyBooked);
        const ragContext = {
          subQueries: retrieval.subQueries,
          scoredRecords: retrieval.scoredRecords,
          structuredJoin,
          recommendedAction,
        };
        addMessage(caller, "caller", text);
        addTrace(
          workspace,
          "retrieve-course-context",
          "READ",
          sources.length ? "success" : "blocked",
          sources.length
            ? `Hybrid RAG matched ${sources.length} ${caller.course} record${sources.length === 1 ? "" : "s"} (${retrieval.subQueries.join(", ") || "semantic"}) in ${localRetrievalMs.toFixed(1)} ms.`
            : "No grounded seed record matched; escalation required."
        );
        res.write(`data: ${JSON.stringify({ type: "stage", stage: "inferring", detail: sources.length ? `Hybrid RAG matched ${sources.length} ${caller.course} record${sources.length === 1 ? "" : "s"} in ${localRetrievalMs.toFixed(1)} ms · generating reply…` : "No grounded course record matched · preparing escalation…", retrievalMs: localRetrievalMs, sourceCount: sources.length })}\n\n`);
        let streamed = false;
        const result = await generateReply(caller, text, sources, delta => {
          streamed = true;
          res.write(`data: ${JSON.stringify({ type: "delta", text: delta })}\n\n`);
        }, localRetrievalMs, ragContext);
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
        res.write(`data: ${JSON.stringify({ type: "stage", stage: "persisting", detail: "Saving conversation, caller memory, and action trace to MySQL…" })}\n\n`);
        caller.status = "connected";
        caller.nextStep = result.receipt.sources.length ? "Confirm the caller's decision or schedule the next step" : "Escalate the unanswered question to admissions";
        const message = addMessage(caller, "agent", result.text, result.receipt);
        addTrace(workspace, "persist-conversation", "WRITE", "success", "Caller and agent messages, preferences, and next step persisted.");
        addActivity(workspace, caller.id, "conversation", "Callback turn saved", result.receipt.mode === "local" ? "Deterministic local response" : `${result.receipt.mode} response`);
        await store.save(workspace);
        const state = toStateResponse(workspace, store.mode, mossConfigured());
        if (!streamed) res.write(`data: ${JSON.stringify({ type: "delta", text: result.text })}\n\n`);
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

  router.post("/rag-inspect", async (req, res) => {
    try {
      const hash = sessionHash(req);
      const body = bodyObject(req);
      const query = requiredString(body.query, "query", 500);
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
        const retrieval = retrieveHybridRag(course, query);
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
