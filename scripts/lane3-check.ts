// npx tsx scripts/lane3-check.ts. End-to-end check of lane 3 (detect, explain, extract) without a server.
// Part 1 needs nothing and always runs. Part 2 calls Claude and runs only when ANTHROPIC_API_KEY is set.
// It never prints a key. Exit code 1 if any check fails.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { compareRenewal, confirmedSavingsFrom, runAudit } from "../lib/detect";
import { fmtMoney } from "../lib/detect/format";
import { explainTemplate } from "../lib/explain/template";
import { draftInquiry, explainFinding } from "../lib/explain";
import { checkGrounding, checkLanguage, factsFor } from "../lib/explain/grounding";
import { createExtractor } from "../lib/extract";
import { loadFixture } from "../lib/fixtures";

let failed = 0;
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
function check(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
}
const heading = (s: string) => console.log(`\n== ${s} ==`);

async function main(): Promise<void> {
  // ---------------------------------------------------------------- Part 1: no network, no key
  heading("1. Detection matches the golden fixtures");
  const demo = loadFixture("demo.snapshot");
  const saved = confirmedSavingsFrom(loadFixture("demo.inquiries"));
  const audit = runAudit(demo, { confirmedSavings: saved });
  check("demo audit equals fixtures/demo.audit.json", isDeepStrictEqual(plain(audit), loadFixture("demo.audit")));
  check(
    "clean audit equals golden (no findings)",
    isDeepStrictEqual(plain(runAudit(loadFixture("clean.snapshot"))), loadFixture("clean.audit")),
  );
  check(
    "concession audit equals golden",
    isDeepStrictEqual(plain(runAudit(loadFixture("concession.snapshot"))), loadFixture("concession.audit")),
  );
  const renewal = loadFixture("renewal.demo");
  check(
    "renewal comparison equals golden",
    isDeepStrictEqual(plain(compareRenewal(renewal.current, renewal.proposed)), renewal.expected),
  );

  console.log("\nDemo findings:");
  for (const f of audit.findings)
    console.log(
      `  ${f.period}  ${f.kind.padEnd(18)} ${fmtMoney(f.recoverable.cents).padStart(5)}  ${f.confidence.padEnd(6)} ${f.title}`,
    );
  const total = audit.findings.reduce((s, f) => s + f.recoverable.cents, 0);
  console.log(`  total in question ${fmtMoney(total)}   confirmed savings ${fmtMoney(audit.confirmedSavings.cents)}`);
  check("findings total $425", total === 42500);
  check("confirmed savings $180", audit.confirmedSavings.cents === 18000);

  heading("2. Explanations and drafts, no model (template fallback)");
  for (const f of audit.findings) {
    const text = explainTemplate(f);
    const facts = factsFor([f], demo);
    check(`explain ${f.kind}`, checkGrounding(text, facts).ok && checkLanguage(text).ok);
  }
  const tdraft = await draftInquiry(audit.findings, demo, { llm: null, renterName: "Alex Demo" });
  check("draft is grounded and calm", tdraft.groundedOk && tdraft.generatedBy === "template");
  console.log(`\nTo: ${tdraft.to}\nSubject: ${tdraft.subject}\n\n${tdraft.body}`);

  // ---------------------------------------------------------------- Part 2: live Claude (needs a key)
  heading("3. Live Claude (explain, draft, extract)");
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    console.log(
      "SKIPPED: set ANTHROPIC_API_KEY to run this part, e.g.\n  ANTHROPIC_API_KEY=<your key> npx tsx scripts/lane3-check.ts",
    );
  } else {
    const rent = audit.findings.find((f) => f.kind === "rent_mismatch")!;
    const text = await explainFinding(rent, demo);
    check("explain rent_mismatch used Claude, not the template", text !== explainTemplate(rent));
    console.log(`  ${text}`);

    const draft = await draftInquiry(audit.findings, demo, { renterName: "Alex Demo" });
    check(
      "draft written by Claude and grounded",
      draft.generatedBy === "claude" && draft.groundedOk,
      `generatedBy=${draft.generatedBy}`,
    );
    console.log(`\nSubject: ${draft.subject}\n\n${draft.body}\n`);

    const dir = join(__dirname, "..", "fixtures", "pdf");
    const extract = createExtractor();
    const read = (f: string) => new Uint8Array(readFileSync(join(dir, f)));
    const leaseDoc = await extract({
      fileName: "demo-lease.pdf",
      mimeType: "application/pdf",
      bytes: read("demo-lease.pdf"),
      kind: "lease",
    });
    const invDoc = await extract({
      fileName: "demo-invoice-2026-12.pdf",
      mimeType: "application/pdf",
      bytes: read("demo-invoice-2026-12.pdf"),
      kind: "invoice",
    });
    console.log(`  lease: confidence ${leaseDoc.confidence}, warnings ${JSON.stringify(leaseDoc.warnings)}`);
    console.log(`  invoice: confidence ${invDoc.confidence}, warnings ${JSON.stringify(invDoc.warnings)}`);
    const l = leaseDoc.lease;
    check("lease rent $2,500", l?.monthlyRent.cents === 250000);
    check(
      "lease fees amenity $50 + pet $25",
      l?.fees
        .map((f) => f.amount.cents)
        .sort((a, b) => a - b)
        .join() === "2500,5000",
    );
    check(
      "lease late fee $50, due day 1, grace 4",
      l?.lateFee?.amount.cents === 5000 && l.lateFee.dueDay === 1 && l.lateFee.graceDays === 4,
    );
    check("lease manager email", l?.managerEmail === "manager@demo-property.example");
    const inv = invDoc.invoice;
    check(
      "invoice total $3,100 with 7 lines, amenity twice",
      inv?.total.cents === 310000 &&
        inv.lines.length === 7 &&
        inv.lines.filter((x) => x.description === "Amenity fee").length === 2,
    );
    if (l && inv) {
      const snap = { ...demo, lease: l, invoices: [...demo.invoices.slice(0, -1), inv] };
      const got = runAudit(snap).findings;
      check(
        "audit on extracted data finds the same 5 issues, $425",
        got.map((f) => f.kind).join() === audit.findings.map((f) => f.kind).join() &&
          got.reduce((s, f) => s + f.recoverable.cents, 0) === 42500,
        got.map((f) => f.kind).join(", "),
      );
    }
  }

  console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed");
}

main().then(
  () => process.exit(failed ? 1 : 0),
  (err) => {
    let msg = err instanceof Error ? err.message : String(err);
    for (const k of [process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_AUTH_TOKEN])
      if (k) msg = msg.split(k).join("[redacted]");
    console.error(msg);
    process.exit(1);
  },
);
