import { eq } from "drizzle-orm";
import { degenSnapshots } from "../../drizzle/schema";
import { getDb } from "../db";
import type { Workspace } from "@shared/degen";
import { createDemoWorkspace } from "./domain";

const memorySnapshots = new Map<string, Workspace>();

export type PersistenceMode = "database" | "memory";

export function resetMemorySnapshots(): void {
  memorySnapshots.clear();
}

function databaseWasRequested(): boolean {
  return Boolean(process.env.DATABASE_URL) && process.env.DEGEN_STORAGE !== "memory";
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function decodeSnapshot(value: unknown): Workspace {
  const snapshot = typeof value === "string" ? JSON.parse(value) : value;
  if (!snapshot || typeof snapshot !== "object" || (snapshot as { version?: unknown }).version !== 1) {
    throw new Error("Degen snapshot is invalid.");
  }
  return snapshot as Workspace;
}

export class DegenStore {
  readonly mode: PersistenceMode;

  private constructor(private readonly sessionHash: string, mode: PersistenceMode) {
    this.mode = mode;
  }

  static async create(sessionHash: string): Promise<DegenStore> {
    if (!databaseWasRequested()) return new DegenStore(sessionHash, "memory");
    const db = await getDb();
    if (!db) throw new Error("Degen database is configured but unavailable; no in-memory success was recorded.");
    return new DegenStore(sessionHash, "database");
  }

  async load(): Promise<Workspace> {
    if (this.mode === "memory") return clone(memorySnapshots.get(this.sessionHash) ?? createDemoWorkspace());
    const db = await getDb();
    if (!db) throw new Error("Degen database became unavailable while reading the workspace.");
    const rows = await db.select().from(degenSnapshots).where(eq(degenSnapshots.sessionHash, this.sessionHash)).limit(1);
    return rows[0] ? decodeSnapshot(rows[0].snapshot) : createDemoWorkspace();
  }

  async save(workspace: Workspace): Promise<void> {
    const snapshot = clone(workspace);
    if (this.mode === "memory") {
      memorySnapshots.set(this.sessionHash, snapshot);
      return;
    }
    const db = await getDb();
    if (!db) throw new Error("Degen database became unavailable while saving the workspace.");
    await db.insert(degenSnapshots).values({ sessionHash: this.sessionHash, snapshot }).onDuplicateKeyUpdate({ set: { snapshot } });
  }
}
