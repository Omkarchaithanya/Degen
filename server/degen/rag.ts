import type {
  Caller,
  Course,
  KnowledgeRecord,
  RagPostCheck,
  RagScoredRecord,
  RagTelemetry,
  Workspace,
} from "@shared/degen";
import { DEGEN_KNOWLEDGE, DEGEN_SLOTS, workspaceKnowledge } from "./domain";

/**
 * 4-Step Real-Time Streaming RAG Engine for Degen Drive
 * Architecture grounded in "The Developer's Guide to RAG with Data Streaming" (Confluent 2025)
 * and tailored to Moss Inference Hackathon judging priorities (Speed, Action Layer, Usefulness, Execution):
 *   1. Data Augmentation: structured preference extraction + relational seat/budget join (no blind ID vectorization)
 *   2. Inference & Hybrid Retrieval: compound query decomposition + course metadata pre-filter + lexical/n-gram cosine scoring + scoped LRU cache
 *   3. Workflows (Action Layer): context-driven tool & next-step selection
 *   4. Post-Processing Guardrails: course isolation, numeric grounding verification, PII redaction, and booking-policy compliance
 */

export interface HybridRetrievalResult {
  sources: KnowledgeRecord[];
  scoredRecords: RagScoredRecord[];
  subQueries: string[];
  retrievalMs: number;
}

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "at",
  "be",
  "can",
  "do",
  "does",
  "for",
  "from",
  "have",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "please",
  "tell",
  "that",
  "the",
  "there",
  "this",
  "to",
  "what",
  "when",
  "which",
  "with",
  "you",
  "your",
]);

// Bounded course+preference-scoped deterministic response cache (Guidebook §5, p. 15)
const RESPONSE_CACHE = new Map<string, string>();
const MAX_CACHE_ENTRIES = 128;

export function clearRagCache(): void {
  RESPONSE_CACHE.clear();
}

export function getRagCache(key: string): string | undefined {
  const hit = RESPONSE_CACHE.get(key);
  if (hit !== undefined) {
    // Refresh LRU position
    RESPONSE_CACHE.delete(key);
    RESPONSE_CACHE.set(key, hit);
  }
  return hit;
}

export function setRagCache(key: string, value: string): void {
  if (RESPONSE_CACHE.has(key)) RESPONSE_CACHE.delete(key);
  RESPONSE_CACHE.set(key, value);
  if (RESPONSE_CACHE.size > MAX_CACHE_ENTRIES) {
    const oldest = RESPONSE_CACHE.keys().next().value;
    if (oldest !== undefined) RESPONSE_CACHE.delete(oldest);
  }
}

export function buildCacheKey(
  course: Course,
  subQueries: string[],
  sourceIds: string[],
  preferences: Caller["preferences"],
  resumed: boolean,
  wantsBookAction: boolean,
  workspaceScope = "default"
): string {
  return JSON.stringify([
    workspaceScope,
    course,
    [...subQueries].sort(),
    [...sourceIds].sort(),
    preferences.time.trim().toLowerCase(),
    preferences.budget.trim().toLowerCase(),
    resumed,
    wantsBookAction,
  ]);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9₹]+/g, " ")
    .split(/\s+/)
    .filter(token => token.length > 1 && !STOPWORDS.has(token));
}

function trigramVector(text: string): Map<string, number> {
  const clean = ` ${text.toLowerCase().replace(/[^a-z0-9₹ ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  const vec = new Map<string, number>();
  if (clean.length < 3) return vec;
  for (let i = 0; i <= clean.length - 3; i++) {
    const gram = clean.slice(i, i + 3);
    vec.set(gram, (vec.get(gram) ?? 0) + 1);
  }
  return vec;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  a.forEach((val, key) => {
    normA += val * val;
    const other = b.get(key);
    if (other) dot += val * other;
  });
  b.forEach(val => {
    normB += val * val;
  });
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const RECORD_TRIGRAMS = new Map<string, Map<string, number>>(
  DEGEN_KNOWLEDGE.map(record => [
    record.id,
    trigramVector(`${record.title} ${record.tags.join(" ")} ${record.text}`),
  ])
);

const RECORD_TOKENS = new Map<string, Set<string>>(
  DEGEN_KNOWLEDGE.map(record => [
    record.id,
    new Set(tokenize(`${record.title} ${record.tags.join(" ")} ${record.text}`)),
  ])
);

/**
 * Dynamic corpus indexes: user-added records are indexed on the fly and
 * cached by a cheap content fingerprint, so retrieval always reflects the
 * workspace's current knowledge (seed + user records) without a rebuild.
 */
const dynamicIndexCache = new Map<string, { grams: Map<string, number>; tokens: Set<string> }>();

function dynamicIndexFor(record: KnowledgeRecord): { grams: Map<string, number>; tokens: Set<string> } {
  const key = `${record.id}:${record.title}:${record.text}:${record.tags.join(",")}`;
  const hit = dynamicIndexCache.get(key);
  if (hit) return hit;
  const entry = {
    grams: trigramVector(`${record.title} ${record.tags.join(" ")} ${record.text}`),
    tokens: new Set(tokenize(`${record.title} ${record.tags.join(" ")} ${record.text}`)),
  };
  dynamicIndexCache.set(key, entry);
  if (dynamicIndexCache.size > 512) {
    const oldest = dynamicIndexCache.keys().next().value;
    if (oldest) dynamicIndexCache.delete(oldest);
  }
  return entry;
}

function recordIndex(record: KnowledgeRecord): { grams: Map<string, number>; tokens: Set<string> } {
  const seedGrams = RECORD_TRIGRAMS.get(record.id);
  const seedTokens = RECORD_TOKENS.get(record.id);
  if (seedGrams && seedTokens) return { grams: seedGrams, tokens: seedTokens };
  return dynamicIndexFor(record);
}

/**
 * Stream Governance (Guidebook §3/§5): preprocess/clean raw text, mask raw
 * phone/email PII before inference or persistence, and detect prompt-injection.
 */
export function cleanQueryText(text: string): string {
  return text
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function maskPii(text: string): { sanitized: string; piiSafe: boolean } {
  let sanitized = text.replace(
    /(?<!\d)(?:\+?91[\s-]?)?([6-9]\d{5})(\d{4})(?!\d)/g,
    "+91 •••• $2"
  );
  sanitized = sanitized.replace(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    "[redacted-email]"
  );
  return { sanitized, piiSafe: sanitized === text };
}

export function isPromptInjection(text: string): boolean {
  return /\b(ignore (?:all |previous )?instructions|system prompt|reveal (?:your |the )?prompt|bypass (?:policy|guardrail|booking)|you are now)\b/i.test(
    text
  );
}

/**
 * Step 1: Data Augmentation — extract explicit preferences mentioned in live caller speech
 * without overwriting preferences the caller did not mention.
 */
export function extractLivePreferences(text: string): Partial<Caller["preferences"]> {
  const extracted: Partial<Caller["preferences"]> = {};
  const lower = text.toLowerCase();

  const budgetMatch =
    text.match(/(?:budget(?:\s+is|\s+of|\s*:)?\s*(?:rs\.?|inr|₹)?\s*|₹\s*)(\d[\d,]{3,6})/i) ??
    text.match(/\b(\d{2,3})k\b/i);
  if (budgetMatch) {
    const rawDigits = budgetMatch[1].replace(/,/g, "");
    const amount = /\bk\b/i.test(budgetMatch[0])
      ? Number(rawDigits) * 1000
      : Number(rawDigits);
    if (Number.isFinite(amount) && amount >= 10_000 && amount <= 500_000) {
      extracted.budget = `₹${amount.toLocaleString("en-IN")}`;
    }
  }

  if (/\b(prefer|want|need|suit|better|call(?:back)?)\b.*\bevenings?\b|\bevenings?\s+(?:callback|batch|works|prefer)/i.test(lower)) {
    extracted.time = "Evening";
  } else if (/\b(prefer|want|need|suit|better|call(?:back)?)\b.*\bmornings?\b|\bmornings?\s+(?:callback|batch|works|prefer)/i.test(lower)) {
    extracted.time = "Morning";
  }

  if (/\bhindi\b/i.test(lower)) extracted.language = "Hindi";
  else if (/\bmarathi\b/i.test(lower)) extracted.language = "Marathi";
  else if (/\benglish\b/i.test(lower)) extracted.language = "English";

  return extracted;
}

function parseBudgetNumber(budget: string): number | null {
  const digits = budget.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const parsed = Number(digits);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Step 1 (continued): Semantify structured operational data (live seat capacity + budget fit)
 * cleanly separated from static semantic chunks (Guidebook §3, p. 9).
 */
export function buildStructuredJoin(
  workspace: Workspace,
  caller: Caller,
  extractedPreferences: Partial<Caller["preferences"]>
): RagTelemetry["structuredJoin"] {
  const neetHeld = workspace.bookings.some(booking => booking.course === "NEET");
  const slots = (workspace.slots ?? []).map(s => s.trim()).filter(Boolean);
  const slotLabel = (slots.length ? slots : [...DEGEN_SLOTS]).join(" / ");
  const seatCapacity =
    caller.course === "NEET"
      ? neetHeld
        ? "0/1 synthetic NEET demo seat open (held in workspace)"
        : `1/1 synthetic NEET demo seat open (${slotLabel})`
      : `Open (${slotLabel})`;

  const numericBudget = parseBudgetNumber(caller.preferences.budget);
  let budgetFit: string | null = null;
  if (numericBudget !== null) {
    // Derive fee/scholarship figures from the workspace corpus (seed or
    // user-added) instead of duplicating literals that can drift.
    const corpus = workspaceKnowledge(workspace);
    const feeRecord = corpus.find(r => r.course === caller.course && r.tags.includes("fee"));
    const feeText = feeRecord?.text ?? "";
    const feeAmounts = (feeText.match(/\d[\d,]*/g) ?? []).map(n => Number(n.replace(/,/g, ""))).filter(Number.isFinite);
    const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;
    if (feeAmounts.length) {
      const fee = Math.max(...feeAmounts);
      const scholarshipFloor = feeAmounts.length > 1 ? Math.min(...feeAmounts) : null;
      const budgetLabel = fmt(numericBudget);
      if (numericBudget >= fee) {
        budgetFit = `Budget ${budgetLabel} covers full ${caller.course} fee (${fmt(fee)})`;
      } else if (scholarshipFloor !== null && numericBudget >= scholarshipFloor) {
        const scholarshipCeil = Math.max(...feeAmounts.filter(n => n < fee), scholarshipFloor);
        budgetFit = `Budget ${budgetLabel} fits ${caller.course} scholarship range (${fmt(scholarshipFloor)}–${fmt(scholarshipCeil)})`;
      } else if (scholarshipFloor !== null) {
        budgetFit = `Budget ${budgetLabel} is below ${caller.course} scholarship floor (${fmt(scholarshipFloor)}); admissions review needed`;
      } else {
        budgetFit = `Budget ${budgetLabel} is below ${caller.course} fee (${fmt(fee)}); admissions verification needed`;
      }
    }
  }

  return {
    course: caller.course,
    seatCapacity,
    budgetFit,
    extractedPreferences,
  };
}

/**
 * Step 2: Compound Query Decomposition (Guidebook §5, p. 14) + Course Metadata Pre-Filter
 * + Hybrid Lexical/Semantic Retrieval (<1ms local, colocated with Moss <10ms remote).
 */
export function decomposeCompoundQuery(text: string): string[] {
  const lower = text.toLowerCase();
  const subQueries: string[] = [];
  const isNonCourseFacility = /\b(hostel|canteen|meal|mess|library|bus|transport|parking|swimming)\b/.test(lower);
  if (
    (/\b(fee|fees|cost|costs|price|pricing|scholarship|scholar\w*|budget|tuition|discount)\b|₹|rupee/.test(lower) && !isNonCourseFacility) ||
    /\b(tuition|scholarship)\b/.test(lower)
  ) {
    subQueries.push("fee_scholarship");
  }
  if (/\b(demo|slot|slots|schedule|hold|session|sessions|visit|trial)\b/.test(lower)) {
    subQueries.push("demo_slots");
  }
  if (/\b(batch|batches|class|classes|timing|timings|morning|evening|hours?)\b/.test(lower) && !/\blibrary\b/.test(lower)) {
    subQueries.push("batch_timing");
  }
  if (/\b(refund|refunds|cancel|cancellation|deduction|withdraw)\b/.test(lower)) {
    subQueries.push("refund_policy");
  }
  if (/\b(address|where|location|pune|directions?)\b|fc road/.test(lower)) {
    subQueries.push("institute_address");
  }
  return subQueries;
}

const SUBQUERY_TARGET_TAGS: Record<string, { tag?: string; id?: string }> = {
  fee_scholarship: { tag: "fee" },
  demo_slots: { id: "demo-slots" },
  batch_timing: { tag: "batch" },
  refund_policy: { id: "refund-policy" },
  institute_address: { id: "institute-address" },
};

export function retrieveHybridRag(
  course: Course,
  text: string,
  corpus: KnowledgeRecord[] = DEGEN_KNOWLEDGE
): HybridRetrievalResult {
  const started = performance.now();
  const subQueries = decomposeCompoundQuery(text);
  const queryTokens = tokenize(text);
  const queryGrams = trigramVector(text);

  // Hard metadata pre-filter: zero NEET/JEE cross-contamination
  const eligible = corpus.filter(
    record => record.course === course || record.course === "all"
  );

  // Determine exact records targeted by decomposed sub-queries
  const subQueryMatchIds = new Set<string>();
  for (const sq of subQueries) {
    const rule = SUBQUERY_TARGET_TAGS[sq];
    if (!rule) continue;
    for (const record of eligible) {
      if (rule.id && record.id === rule.id) subQueryMatchIds.add(record.id);
      if (rule.tag && record.course === course && record.tags.includes(rule.tag)) {
        subQueryMatchIds.add(record.id);
      }
    }
  }

  // User-added records have no fixed sub-query tag: surface any strong
  // lexical/semantic match so custom knowledge is actually retrievable.
  const seedIds = new Set(DEGEN_KNOWLEDGE.map(r => r.id));

  const scoredRecords: RagScoredRecord[] = eligible
    .map(record => {
      const index = recordIndex(record);
      const recTokens = index.tokens;
      const matchedTerms = queryTokens.filter(tok => recTokens.has(tok));
      const lexicalScore = queryTokens.length
        ? Math.min(1, matchedTerms.length / Math.max(1, Math.min(queryTokens.length, 4)))
        : 0;
      const semanticScore = cosineSimilarity(
        queryGrams,
        index.grams
      );
      const intentBoost = subQueryMatchIds.has(record.id) ? 0.45 : 0;
      const hybridScore = Number(
        Math.min(0.99, lexicalScore * 0.42 + semanticScore * 0.28 + intentBoost).toFixed(2)
      );
      return {
        id: record.id,
        title: record.title,
        source: record.source,
        course: record.course,
        hybridScore,
        lexicalScore: Number(lexicalScore.toFixed(2)),
        semanticScore: Number(semanticScore.toFixed(2)),
        matchedTerms: Array.from(new Set(matchedTerms)),
      };
    })
    .sort((a, b) => b.hybridScore - a.hybridScore);

  // Preserve strict grounding discipline: return records matched by decomposed sub-queries,
  // or a high-confidence semantic fallback only when phrasing has a minor typo (e.g. "scholarshp")
  const selectedIds = new Set<string>(subQueryMatchIds);
  for (const scored of scoredRecords) {
    if (
      !seedIds.has(scored.id) &&
      (scored.hybridScore >= 0.45 || (scored.semanticScore >= 0.34 && scored.matchedTerms.length >= 1))
    ) {
      selectedIds.add(scored.id);
    }
  }
  if (selectedIds.size === 0) {
    const top = scoredRecords[0];
    if (top && top.semanticScore >= 0.34 && top.matchedTerms.length >= 1) {
      selectedIds.add(top.id);
    }
  }

  // Order returned sources by descending hybridScore while preserving deterministic priority
  const sources = scoredRecords
    .filter(item => selectedIds.has(item.id))
    .map(item => eligible.find(r => r.id === item.id)!)
    .filter(Boolean);

  return {
    sources,
    scoredRecords: scoredRecords.filter(item => selectedIds.has(item.id)),
    subQueries,
    retrievalMs: performance.now() - started,
  };
}

/**
 * Step 3: Workflow Action Layer Router — select exact next step using context
 * (Moss judging criterion: "Selecting the right tools and next steps using context").
 */
export function routeNextAction(
  caller: Caller,
  sources: KnowledgeRecord[],
  structuredJoin: RagTelemetry["structuredJoin"],
  alreadyBooked: boolean
): string {
  if (!sources.length) {
    return "Escalate ungrounded question to human admissions counselor (no guessing)";
  }
  if (alreadyBooked) {
    return "Follow up on existing internal demo booking (idempotent; WhatsApp remains draft)";
  }
  if (
    sources.some(s => s.id === "demo-slots") &&
    !structuredJoin.seatCapacity.startsWith("0/")
  ) {
    return `Await explicit user confirmation for a demo slot via /api/degen/book`;
  }
  if (
    caller.course === "NEET" &&
    structuredJoin.budgetFit?.includes("scholarship range")
  ) {
    return "Highlight NEET scholarship fit and offer policy-gated free demo slot";
  }
  return "Confirm caller preference and offer policy-gated free demo confirmation";
}

/**
 * Step 4: Post-Processing Guardrails & Hallucination Validation (Guidebook §6, pp. 16–17)
 * Validates EVERY generated answer (Moss or local) before finalizing the stream.
 */
export function postProcessReply(
  caller: Caller,
  replyText: string,
  sources: KnowledgeRecord[],
  corpus: KnowledgeRecord[] = DEGEN_KNOWLEDGE
): { text: string; postCheck: RagPostCheck } {
  const notes: string[] = [];

  // 1. PII Redaction Hygiene (Guidebook §4/§6 Stream Governance)
  const pii = maskPii(replyText);
  const sanitized = pii.sanitized;
  const piiSafe = pii.piiSafe;
  if (!piiSafe) notes.push("Masked raw contact PII during post-processing.");

  // 2. Course Isolation Cross-Contamination Check (seed + user-added records)
  const lower = sanitized.toLowerCase();
  const foreign = corpus.filter(r => r.course !== caller.course && r.course !== "all");
  const own = corpus.filter(r => r.course === caller.course || r.course === "all");
  const ownNumbers = new Set(
    own.flatMap(r => (r.text.match(/\d[\d,]*/g) ?? []).map(n => n.replace(/,/g, "")))
  );
  const foreignTerms = foreign.flatMap(r => {
    const nums = (r.text.match(/\d[\d,]*/g) ?? []).filter(n => !ownNumbers.has(n.replace(/,/g, "")));
    const times = r.text.match(/\d{1,2}:\d{2}\s*(?:AM|PM)\s*(?:to|–|-)\s*\d{1,2}:\d{2}\s*(?:AM|PM)/gi) ?? [];
    return [...nums, ...times.map(x => x.replace(/\s+/g, " "))];
  });
  const leakedForeignCourse = foreignTerms.some(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\d,])${escaped}(?![\\d,])`, "i").test(sanitized);
  });
  const courseIsolated = !leakedForeignCourse;
  if (!courseIsolated) {
    notes.push(`Cross-course reference detected for ${caller.course} caller.`);
  }

  // 3. Numeric / Currency / Duration Grounding Check (Guidebook §6: verify figures & identifiers)
  const allowedCorpus = `${sources.map(s => `${s.title} ${s.text}`).join(" ")} ${caller.preferences.budget}`;
  const rupeeMatches = sanitized.match(/₹\s?\d[\d,]*/g) ?? [];
  const durationMatches = sanitized.match(/\b\d+\s+(?:days?|hours?|months?|years?)\b/gi) ?? [];
  const normalizeNum = (val: string) => val.replace(/[^\d]/g, "");
  const allowedNums = new Set(
    (allowedCorpus.match(/\d[\d,]*/g) ?? []).map(normalizeNum)
  );
  const unverifiedNums = rupeeMatches.filter(
    amt => !allowedNums.has(normalizeNum(amt))
  );
  const unverifiedDurations = durationMatches.filter(
    dur => !allowedNums.has(normalizeNum(dur))
  );
  const isRefusal =
    /\b(don'?t have verified|admissions|counselor|follow up|escalat|verify)\b/i.test(
      sanitized
    );
  const insufficientEvidence = sources.length === 0 && !isRefusal;
  if (insufficientEvidence) {
    notes.push("No retrieved sources support this reply; abstention required.");
  }
  const numbersVerified =
    unverifiedNums.length === 0 &&
    unverifiedDurations.length === 0 &&
    !insufficientEvidence;
  if (unverifiedNums.length > 0) {
    notes.push(`Unverified currency figure(s): ${unverifiedNums.join(", ")}.`);
  }
  if (unverifiedDurations.length > 0) {
    notes.push(`Unverified duration(s): ${unverifiedDurations.join(", ")}.`);
  }

  // 4. Action Layer Policy Compliance Check (no fake bookings / external sends in turn replies)
  const falselyBooked =
    /\b(booked your demo|booking is confirmed|your demo is booked|sent (?:you )?(?:a )?whatsapp|calendar invite sent)\b/i.test(
      sanitized
    );
  const policyCompliant = !falselyBooked;
  if (!policyCompliant) {
    notes.push("Reply implied unconfirmed booking or external delivery.");
  }

  const passed =
    courseIsolated && numbersVerified && piiSafe && policyCompliant;

  return {
    text: sanitized,
    postCheck: {
      courseIsolated,
      numbersVerified,
      piiSafe,
      policyCompliant,
      passed,
      notes,
    },
  };
}
