// lib/portal/job.ts (Lane 2, portal-fetch). Portal job records: portal-job/<uuid>.
// Never holds a link (cdp, watch, handoff), cookie, password or storage state: only ids, states and results.
import { randomUUID } from "node:crypto";
import { getStore } from "../store";

export type PortalJobStatus =
  | "queued"
  | "starting"
  | "awaiting_signin"
  | "verifying"
  | "downloading"
  | "extracting"
  | "auditing"
  | "done"
  | "failed";

export interface PortalJob {
  id: string;
  origin: "portal-demo";
  status: PortalJobStatus;
  createdAt: string;
  updatedAt: string;
  sessionId?: string;
  handoffId?: string;
  uploadId?: string;
  fileName?: string;
  sha256?: string;
  draftId?: string;
  findingIds?: string[];
  outcome?: "drafted" | "nothing_found";
  extractionSource?: "pdf" | "fixture";
  errorCode?: string;
  message?: string;
}

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const key = (id: string) => `portal-job/${id}`;
const ACTIVE_MS = 15 * 60_000;
export const isTerminal = (s: PortalJobStatus) => s === "done" || s === "failed";

export async function createJob(): Promise<PortalJob> {
  const now = new Date().toISOString();
  const job: PortalJob = { id: randomUUID(), origin: "portal-demo", status: "queued", createdAt: now, updatedAt: now };
  await getStore().set(key(job.id), job);
  return job;
}

export async function getJob(id: string): Promise<PortalJob | undefined> {
  if (typeof id !== "string" || !ID_RE.test(id)) return undefined;
  return getStore().get<PortalJob>(key(id));
}

export async function updateJob(id: string, patch: Partial<PortalJob>): Promise<PortalJob | undefined> {
  const job = await getJob(id);
  if (!job) return undefined;
  const next: PortalJob = { ...job, ...patch, id: job.id, origin: "portal-demo", updatedAt: new Date().toISOString() };
  await getStore().set(key(id), next);
  return next;
}

/** A non-terminal job younger than 15 min (the longest a run can last). */
export async function activeJob(): Promise<PortalJob | undefined> {
  const store = getStore();
  for (const k of await store.list("portal-job/")) {
    const job = await store.get<PortalJob>(k);
    if (job && !isTerminal(job.status) && Date.now() - Date.parse(job.createdAt) < ACTIVE_MS) return job;
  }
  return undefined;
}

/** queued -> starting. False if the job is missing or not queued: a job runs once. */
export async function claimJob(id: string): Promise<boolean> {
  const job = await getJob(id);
  if (!job || job.status !== "queued") return false;
  await updateJob(id, { status: "starting" });
  return true;
}
