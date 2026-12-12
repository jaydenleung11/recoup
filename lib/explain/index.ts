// lib/explain. Lane 3 owns. Claude explains findings and drafts inquiries; it never decides anomalies or amounts.
// Pipeline per call: LLM -> JSON/text validation -> grounding check (every $ and date is in the evidence) -> language
// check (no legal claims or threats, no Recoup) -> retry once with the reasons -> deterministic template.
// With no credentials, or on any LLM error, the template is returned immediately. Nothing here sends anything.
import { z } from "zod";
import type { Finding, HousingSnapshot, InquiryDraft } from "../contracts";
import { BadRequest } from "../errors";
import { checkGrounding, checkLanguage, factsFor, type Check } from "./grounding";
import { defaultClient, type LlmClient, type LlmMessage } from "./llm";
import { DRAFT_SYSTEM, EXPLAIN_SYSTEM, draftUser, explainUser, retryFeedback } from "./prompts";
import { draftTemplate, explainTemplate } from "./template";

const MAX_SUBJECT_CHARS = 120;
const MINIMAL_EXPLANATION = "This charge may be worth asking your property manager to clarify.";

/** Single line, no control characters (blocks header injection), capped. */
export function sanitizeSubject(s: string): string {
  return s
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SUBJECT_CHARS)
    .trim();
}

export interface ExplainDeps {
  /** Inject a client (tests) or pass null to force the template. Omitted -> default client from the environment. */
  llm?: LlmClient | null;
}
export interface DraftOptions extends ExplainDeps {
  /** Renter's name for the sign-off. Unknown -> "[Your name]", which the renter must replace before approving. */
  renterName?: string;
}

const MAX_EXPLAIN_CHARS = 900;
const MAX_BODY_CHARS = 2500;

type Validation<T> = { ok: true; value: T } | { ok: false; problems: string[] };

async function generate<T>(
  llm: LlmClient,
  system: string,
  user: string,
  maxTokens: number,
  validate: (text: string) => Validation<T>,
): Promise<T | undefined> {
  const messages: LlmMessage[] = [{ role: "user", content: user }];
  for (let attempt = 0; attempt < 2; attempt++) {
    let text: string;
    try {
      text = await llm.complete({ system, messages: [...messages], maxTokens });
    } catch {
      return undefined; // gateway unavailable, rate limit, etc.: use the template
    }
    const result = validate(text);
    if (result.ok) return result.value;
    messages.push({ role: "assistant", content: text }, { role: "user", content: retryFeedback(result.problems) });
  }
  return undefined;
}

const merge = (...checks: Check[]): Check => {
  const problems = checks.flatMap((c) => c.problems);
  return { ok: problems.length === 0, problems };
};

const resolveClient = (deps: ExplainDeps | undefined): LlmClient | null =>
  deps?.llm !== undefined ? deps.llm : defaultClient();

/** The template explanation if it passes both checks, else a fixed sentence with no numbers. */
function safeExplain(finding: Finding, facts: ReturnType<typeof factsFor>): string {
  const t = explainTemplate(finding);
  return checkGrounding(t, facts).ok && checkLanguage(t).ok ? t : MINIMAL_EXPLANATION;
}

/** 2-3 plain sentences about one finding. Always grounded: LLM text only if it passes the checks, else a template. */
export async function explainFinding(finding: Finding, snapshot: HousingSnapshot, deps?: ExplainDeps): Promise<string> {
  const facts = factsFor([finding], snapshot);
  const fallback = safeExplain(finding, facts);
  const llm = resolveClient(deps);
  if (!llm) return fallback;
  const text = await generate<string>(llm, EXPLAIN_SYSTEM, explainUser(finding), 400, (raw) => {
    const t = raw.trim().replace(/^"+|"+$/g, "");
    const problems: string[] = [];
    if (!t) problems.push("The reply was empty.");
    if (t.length > MAX_EXPLAIN_CHARS) problems.push(`The reply is too long (limit ${MAX_EXPLAIN_CHARS} characters).`);
    const c = merge({ ok: problems.length === 0, problems }, checkGrounding(t, facts), checkLanguage(t));
    return c.ok ? { ok: true, value: t } : { ok: false, problems: c.problems };
  });
  return text ?? fallback;
}

const DraftJson = z.object({
  subject: z.string().min(1).max(150),
  body: z.string().min(40).max(MAX_BODY_CHARS),
  explanation: z.string().min(1).max(MAX_EXPLAIN_CHARS),
});

function parseDraftJson(
  raw: string,
): { ok: true; value: z.infer<typeof DraftJson> } | { ok: false; problems: string[] } {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, problems: ["The reply was not a JSON object."] };
  let json: unknown;
  try {
    json = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { ok: false, problems: ["The reply was not valid JSON."] };
  }
  const parsed = DraftJson.safeParse(json);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, problems: parsed.error.issues.map((i) => `Field "${i.path.join(".")}": ${i.message}.`) };
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).padStart(6, "0").slice(0, 6);
}

/** Stable id: one finding -> derived from its id; several -> hash of the sorted ids. */
function draftId(findings: readonly Finding[]): string {
  const first = findings[0]!;
  if (findings.length === 1) return `draft-${first.id.replace(/^f-/, "")}`;
  const ids = findings.map((f) => f.id).sort();
  const period = findings.map((f) => f.period).sort()[0]!;
  return `draft-${period}-multi-${hash(ids.join("|"))}`;
}

/** A polite inquiry to the property manager. Never sent from here; the renter reviews, edits and approves. */
export async function draftInquiry(
  findings: readonly Finding[],
  snapshot: HousingSnapshot,
  options?: DraftOptions,
): Promise<InquiryDraft> {
  if (findings.length === 0) throw new BadRequest("no_findings", "Select at least one finding to draft an inquiry.");
  const base = { id: draftId(findings), findingIds: findings.map((f) => f.id), to: snapshot.lease.managerEmail ?? "" };
  const facts = factsFor(findings, snapshot);

  const llm = resolveClient(options);
  if (llm) {
    const out = await generate(llm, DRAFT_SYSTEM, draftUser(findings, options?.renterName), 900, (raw) => {
      const parsed = parseDraftJson(raw);
      if (!parsed.ok) return parsed;
      const { body, explanation } = parsed.value;
      const subject = sanitizeSubject(parsed.value.subject);
      const problems: string[] = [];
      if (!subject) problems.push("The subject was empty.");
      if (/\{\{|\bTODO\b/.test(body + subject)) problems.push("The text contains an unfilled placeholder.");
      const all = `${subject}\n${body}\n${explanation}`;
      const c = merge({ ok: problems.length === 0, problems }, checkGrounding(all, facts), checkLanguage(all));
      return c.ok ? { ok: true, value: { ...parsed.value, subject } } : { ok: false, problems: c.problems };
    });
    if (out) return { ...base, ...out, groundedOk: true, generatedBy: "claude" };
  }

  const raw = draftTemplate(findings, snapshot, options?.renterName);
  const t = {
    ...raw,
    subject: sanitizeSubject(raw.subject),
    explanation: findings.map((f) => safeExplain(f, factsFor([f], snapshot))).join(" "),
  };
  const all = `${t.subject}\n${t.body}\n${t.explanation}`;
  return { ...base, ...t, groundedOk: checkGrounding(all, facts).ok && checkLanguage(all).ok, generatedBy: "template" };
}
