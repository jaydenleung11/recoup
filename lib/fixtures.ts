// lib/fixtures.ts. Typed fixture loader (Lane 2 owns). Every fixture is parsed through its zod schema.
// Static JSON imports so fixtures are bundled into Next routes and Netlify functions.
import { z } from "zod";
import {
  AuditResultSchema,
  DashboardSummarySchema,
  ExtractedDocumentSchema,
  HousingSnapshotSchema,
  InquiryDraftSchema,
  InquiryThreadSchema,
  LeaseTermsSchema,
  MarketReportSchema,
  RenewalComparisonSchema,
} from "./schemas";
import demoSnapshot from "../fixtures/demo.snapshot.json";
import demoAudit from "../fixtures/demo.audit.json";
import demoDashboard from "../fixtures/demo.dashboard.json";
import demoInquiries from "../fixtures/demo.inquiries.json";
import demoDraft from "../fixtures/demo.draft.json";
import demoMarket from "../fixtures/demo.market.json";
import explanationsDemo from "../fixtures/explanations.demo.json";
import cleanSnapshot from "../fixtures/clean.snapshot.json";
import cleanAudit from "../fixtures/clean.audit.json";
import cleanDashboard from "../fixtures/clean.dashboard.json";
import concessionSnapshot from "../fixtures/concession.snapshot.json";
import concessionAudit from "../fixtures/concession.audit.json";
import renewalDemo from "../fixtures/renewal.demo.json";
import extractLease from "../fixtures/extract.lease.json";
import extractInvoice from "../fixtures/extract.invoice.json";
import extractRenewal from "../fixtures/extract.renewal.json";

export const RenewalFixtureSchema = z.object({
  current: LeaseTermsSchema,
  proposed: LeaseTermsSchema,
  expected: RenewalComparisonSchema,
});

const registry = {
  "demo.snapshot": { schema: HousingSnapshotSchema, data: demoSnapshot },
  "demo.audit": { schema: AuditResultSchema, data: demoAudit },
  "demo.dashboard": { schema: DashboardSummarySchema, data: demoDashboard },
  "demo.inquiries": { schema: z.array(InquiryThreadSchema), data: demoInquiries },
  "demo.draft": { schema: InquiryDraftSchema, data: demoDraft },
  "demo.market": { schema: MarketReportSchema, data: demoMarket },
  "explanations.demo": { schema: z.record(z.string(), z.string()), data: explanationsDemo },
  "clean.snapshot": { schema: HousingSnapshotSchema, data: cleanSnapshot },
  "clean.audit": { schema: AuditResultSchema, data: cleanAudit },
  "clean.dashboard": { schema: DashboardSummarySchema, data: cleanDashboard },
  "concession.snapshot": { schema: HousingSnapshotSchema, data: concessionSnapshot },
  "concession.audit": { schema: AuditResultSchema, data: concessionAudit },
  "renewal.demo": { schema: RenewalFixtureSchema, data: renewalDemo },
  "extract.lease": { schema: ExtractedDocumentSchema, data: extractLease },
  "extract.invoice": { schema: ExtractedDocumentSchema, data: extractInvoice },
  "extract.renewal": { schema: ExtractedDocumentSchema, data: extractRenewal },
} as const;

export type FixtureName = keyof typeof registry;
export type FixtureData<N extends FixtureName> = z.infer<(typeof registry)[N]["schema"]>;
export const fixtureNames = Object.keys(registry) as FixtureName[];

/** Parse a fixture through its schema. Throws a ZodError if the fixture drifted from the contracts. */
export function loadFixture<N extends FixtureName>(name: N): FixtureData<N> {
  const entry = registry[name];
  // structuredClone so callers can mutate without corrupting the module-level JSON.
  return entry.schema.parse(structuredClone(entry.data)) as FixtureData<N>;
}

export type FixtureMode = "issues" | "clean";
export const FIXTURE_COOKIE = "recoup_fixture";

/** ?fixture=issues|clean, else cookie recoup_fixture, else "issues". */
export function fixtureMode(req: Request): FixtureMode {
  const param = new URL(req.url).searchParams.get("fixture");
  if (param === "issues" || param === "clean") return param;
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\s*)${FIXTURE_COOKIE}=(issues|clean)`));
  return (match?.[1] as FixtureMode | undefined) ?? "issues";
}

/** Fixture prefix for a mode: issues -> demo.*, clean -> clean.* */
export function fixturePrefix(mode: FixtureMode): "demo" | "clean" {
  return mode === "clean" ? "clean" : "demo";
}
