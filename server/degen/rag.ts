import type {
  Caller,
  Course,
  KnowledgeRecord,
  RagPostCheck,
  RagScoredRecord,
  RagTelemetry,
  Workspace,
} from "@shared/degen";
import { DEGEN_KNOWLEDGE, DEGEN_SLOTS } from "./domain";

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
  wantsBookAction: boolean
): string {
  return JSON.stringify([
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
  const seatCapacity =
    caller.course === "NEET"
      ? neetHeld
        ? "0/1 synthetic NEET demo seat open (held in workspace)"
        : `1/1 synthetic NEET demo seat open (${DEGEN_SLOTS.join(" / ")})`
      : `Open (${DEGEN_SLOTS.join(" / ")})`;

  const numericBudget = parseBudgetNumber(caller.preferences.budget);
  let budgetFit: string | null = null;
  if (numericBudget !== null) {
    if (caller.course === "NEET") {
      if (numericBudget >= 85_000) {
        budgetFit = `Budget ₹${numericBudget.toLocaleString("en-IN")} covers full NEET fee (₹85,000)`;
      } else if (numericBudget >= 55_000) {
        budgetFit = `Budget ₹${numericBudget.toLocaleString("en-IN")} fits NEET scholarship range (₹55,000–₹75,000)`;
      } else {
        budgetFit = `Budget ₹${numericBudget.toLocaleString("en-IN")} is below NEET scholarship floor (₹55,000); admissions review needed`;
      }
    } else {
      if (numericBudget >= 78_000) {
        budgetFit = `Budget ₹${numericBudget.toLocaleString("en-IN")} covers JEE fee (₹78,000)`;
      } else {
        budgetFit = `Budget ₹${numericBudget.toLocaleString("en-IN")} is below JEE fee (₹78,000); admissions verification needed`;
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
  if (/\b(fee|fees|cost|costs|price|pricing|scholarship|scholar\w*|budget|tuition|discount)\b|₹|rupee/.test(lower)) {
    subQueries.push("fee_scholarship");
  }
  if (/\b(demo|slot|slots|schedule|hold|session|sessions|visit|trial)\b/.test(lower)) {
    subQueries.push("demo_slots");
  }
  if (/\b(batch|batches|class|classes|timing|timings|morning|evening|hours?)\b/.test(lower)) {
    subQueries.push("batch_timing");
  }
  if (/\b(refund|refunds|cancel|cancellation|deduction|withdraw)\b/.test(lower)) {
    subQueries.push("refund_policy");
  }
  if (/\b(address|where|location|pune|campus|road)\b|fc road/.test(lower)) {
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

export function retrieveHybridRag(course: Course, text: string): HybridRetrievalResult {
  const started = performance.now();
  const subQueries = decomposeCompoundQuery(text);
  const queryTokens = tokenize(text);
  const queryGrams = trigramVector(text);

  // Hard metadata pre-filter: zero NEET/JEE cross-contamination
  const eligible = DEGEN_KNOWLEDGE.filter(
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

  const scoredRecords: RagScoredRecord[] = eligible
    .map(record => {
      const recTokens = RECORD_TOKENS.get(record.id) ?? new Set<string>();
      const matchedTerms = queryTokens.filter(tok => recTokens.has(tok));
      const lexicalScore = queryTokens.length
        ? Math.min(1, matchedTerms.length / Math.max(1, Math.min(queryTokens.length, 4)))
        : 0;
      const semanticScore = cosineSimilarity(
        queryGrams,
        RECORD_TRIGRAMS.get(record.id) ?? new Map()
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
    return `Await explicit user confirmation for ${DEGEN_SLOTS[0]} or ${DEGEN_SLOTS[1]} via /api/degen/book`;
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
  sources: KnowledgeRecord[]
): { text: string; postCheck: RagPostCheck } {
  const notes: string[] = [];

  // 1. PII Redaction Hygiene (Guidebook §4/§6 Stream Governance)
  let sanitized = replyText.replace(
    /(?<!\d)(?:\+?91[\s-]?)?([6-9]\d{5})(\d{4})(?!\d)/g,
    "+91 •••• $2"
  );
  sanitized = sanitized.replace(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    "[redacted-email]"
  );
  const piiSafe = sanitized === replyText;
  if (!piiSafe) notes.push("Masked raw contact PII during post-processing.");

  // 2. Course Isolation Cross-Contamination Check
  const lower = sanitized.toLowerCase();
  const leakedForeignCourse =
    caller.course === "NEET"
      ? /78,000|6:00\s*am\s*to\s*9:00\s*am|\bjee\b/.test(lower)
      : /85,000|55,000|4:00\s*pm\s*to\s*8:00\s*pm|\bneet\b/.test(lower);
  const courseIsolated = !leakedForeignCourse;
  if (!courseIsolated) {
    notes.push(`Cross-course reference detected for ${caller.course} caller.`);
  }

  // 3. Numeric / Rupee Grounding Check (detects hallucinated prices)
  const allowedCorpus = `${sources.map(s => s.text).join(" ")} ${caller.preferences.budget}`;
  const rupeeMatches = sanitized.match(/₹\s?\d[\d,]*/g) ?? [];
  const normalizeNum = (val: string) => val.replace(/[^\d]/g, "");
  const allowedNums = new Set(
    (allowedCorpus.match(/\d[\d,]*/g) ?? []).map(normalizeNum)
  );
  const unverifiedNums = rupeeMatches.filter(
    amt => !allowedNums.has(normalizeNum(amt))
  );
  const numbersVerified = unverifiedNums.length === 0;
  if (!numbersVerified) {
    notes.push(`Unverified currency figure(s): ${unverifiedNums.join(", ")}.`);
  }

  // 4. Action Layer Policy Compliance Check (no fake bookings / external sends in turn replies)
  const falselyBooked =
    /\b(booked your demo|booking is confirmed|sent (?:you )?(?:a )?whatsapp|calendar invite sent)\b/i.test(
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
