// lib/platform/snapshot.ts (Lane 2). The GetSnapshot seam. NO Next.js imports: Netlify functions (portal-fetch-background,
// portal-nudge) import this through plain Node ESM, where "next/navigation" (lib/http.ts) is ERR_MODULE_NOT_FOUND.
import type { HousingSnapshot, Invoice } from "../contracts";
import { HttpError, dataSource, isFixtureMode } from "../errors";
import { fixtureMode, fixturePrefix, loadFixture } from "../fixtures";
import { getStore } from "../store";
import { listDoneDocuments } from "./uploads";

/**
 * Build a snapshot from done extraction jobs only (DATA_SOURCE=upload): the lease with the latest startDate (renewal
 * documents never count), invoices de-duplicated by id and oldest period first, no payments. No lease -> 409.
 */
async function snapshotFromUploads(): Promise<HousingSnapshot> {
  const docs = await listDoneDocuments();
  const leases = docs.flatMap((d) => (d.kind === "lease" && d.lease ? [d.lease] : []));
  if (leases.length === 0) {
    throw new HttpError(409, "snapshot_incomplete", "Upload a lease to build your housing snapshot");
  }
  const lease = leases.reduce((a, b) => (b.startDate > a.startDate ? b : a));
  const byId = new Map<string, Invoice>();
  for (const d of docs) if (d.kind === "invoice" && d.invoice && !byId.has(d.invoice.id)) byId.set(d.invoice.id, d.invoice);
  const invoices = [...byId.values()].sort((a, b) => a.period.localeCompare(b.period));
  return { source: "upload", fetchedAt: new Date().toISOString(), lease, payments: [], invoices };
}

/** GetSnapshot seam (Lane 2): upload mode builds from uploads; live uses the stored ingest snapshot; fixture mode the fixtures. */
export async function getSnapshotFor(req: Request, userId = "demo"): Promise<HousingSnapshot> {
  if (dataSource() === "upload") return snapshotFromUploads();
  if (!isFixtureMode()) {
    const stored = await getStore().get<HousingSnapshot>(`snapshot/${userId}`);
    if (stored) return stored;
  }
  return loadFixture(`${fixturePrefix(fixtureMode(req))}.snapshot`);
}
