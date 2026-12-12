// runPortalNudge: in-app nudge record when an invoice is due within 3 days. Email is OFF by default and, even when on,
// goes only to DEMO_RECIPIENT through the existing mailer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStore } from "../../lib/store";

const mail = vi.hoisted(() => ({
  send: vi.fn(async () => ({ messageId: "m-1", threadId: "t-1" })),
  getMailer: vi.fn(),
}));
vi.mock("../../lib/platform/mailer", () => ({
  getMailer: mail.getMailer,
  mailerKind: () => "gmail",
  allowedRecipient: () => true,
  mailtoLink: () => "mailto:x@example.com",
}));

import { clearStore, loadNudge, stubPortalEnv } from "./helpers";

const DEMO = "renter-demo@example.com";
const at = (iso: string) => new Date(iso);

beforeEach(async () => {
  stubPortalEnv("fixture");
  vi.stubEnv("DEMO_RECIPIENT", DEMO);
  vi.stubEnv("GMAIL_CLIENT_ID", "id");
  vi.stubEnv("GMAIL_CLIENT_SECRET", "secret");
  vi.stubEnv("GMAIL_REFRESH_TOKEN", "refresh");
  mail.send.mockClear();
  mail.getMailer.mockReset();
  mail.getMailer.mockReturnValue({ send: mail.send, readThread: vi.fn(async () => []) });
  await clearStore();
});
afterEach(async () => {
  await clearStore();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runPortalNudge", () => {
  it("writes portal-nudge/<period> (in-app) when due within 3 days (PORTAL_NUDGE_DATE); never mails by default", async () => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-14");
    const { runPortalNudge } = await loadNudge();
    const res = await runPortalNudge(at("2026-12-12T12:00:00Z"));
    expect(res).toEqual({ nudged: true, period: "2026-12", emailed: false });
    const rec = await getStore().get<Record<string, unknown>>("portal-nudge/2026-12");
    expect(rec).toMatchObject({ period: "2026-12", dueDate: "2026-12-14", channel: "in-app" });
    expect(typeof rec?.createdAt).toBe("string");
    expect(mail.getMailer).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("nudges on the due day itself (0 days away)", async () => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-12");
    const { runPortalNudge } = await loadNudge();
    expect((await runPortalNudge(at("2026-12-12T12:00:00Z"))).nudged).toBe(true);
    expect(await getStore().get("portal-nudge/2026-12")).toBeDefined();
  });

  it("is idempotent: a second run keeps the first record and writes nothing new", async () => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-14");
    const { runPortalNudge } = await loadNudge();
    await runPortalNudge(at("2026-12-12T12:00:00Z"));
    const first = await getStore().get("portal-nudge/2026-12");
    await runPortalNudge(at("2026-12-13T12:00:00Z"));
    expect(await getStore().get("portal-nudge/2026-12")).toEqual(first);
    expect(await getStore().list("portal-nudge/")).toEqual(["portal-nudge/2026-12"]);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("not due (4+ days away) -> nothing written", async () => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-16");
    const { runPortalNudge } = await loadNudge();
    const res = await runPortalNudge(at("2026-12-12T12:00:00Z"));
    expect(res.nudged).toBe(false);
    expect(res.emailed).toBe(false);
    expect(await getStore().list("portal-nudge/")).toEqual([]);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("without the override, uses the latest invoice's due day (fixture: the 1st) -> next due 2027-01-01", async () => {
    const { runPortalNudge } = await loadNudge();
    const res = await runPortalNudge(at("2026-12-29T12:00:00Z"));
    expect(res).toMatchObject({ nudged: true, period: "2027-01", emailed: false });
    expect(await getStore().get("portal-nudge/2027-01")).toMatchObject({ period: "2027-01", dueDate: "2027-01-01", channel: "in-app" });
  });

  it("without the override, mid-month (due day 20 days away) -> nothing written", async () => {
    const { runPortalNudge } = await loadNudge();
    expect((await runPortalNudge(at("2026-12-12T12:00:00Z"))).nudged).toBe(false);
    expect(await getStore().list("portal-nudge/")).toEqual([]);
  });

  it("PORTAL_NUDGE_EMAIL=true + DEMO_RECIPIENT -> one email, to DEMO_RECIPIENT only (even with real recipients allowed)", async () => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-14");
    vi.stubEnv("PORTAL_NUDGE_EMAIL", "true");
    vi.stubEnv("ALLOW_REAL_RECIPIENTS", "true");
    const { runPortalNudge } = await loadNudge();
    const res = await runPortalNudge(at("2026-12-12T12:00:00Z"));
    expect(res).toEqual({ nudged: true, period: "2026-12", emailed: true });
    expect(mail.send).toHaveBeenCalledTimes(1);
    const sent = (mail.send.mock.calls[0] as unknown[])[0] as { to: string; subject: string; body: string };
    expect(sent.to).toBe(DEMO);
    expect(typeof sent.subject).toBe("string");
    expect(typeof sent.body).toBe("string");
    // idempotent: no second email
    await runPortalNudge(at("2026-12-13T12:00:00Z"));
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it("PORTAL_NUDGE_EMAIL=true without DEMO_RECIPIENT -> in-app only", async () => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-14");
    vi.stubEnv("PORTAL_NUDGE_EMAIL", "true");
    vi.stubEnv("DEMO_RECIPIENT", undefined);
    const { runPortalNudge } = await loadNudge();
    const res = await runPortalNudge(at("2026-12-12T12:00:00Z"));
    expect(res).toMatchObject({ nudged: true, emailed: false });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it.each(["1", "yes", "TRUE ", "false", ""])("PORTAL_NUDGE_EMAIL=%j is not 'true' -> no email", async (v) => {
    vi.stubEnv("PORTAL_NUDGE_DATE", "2026-12-14");
    vi.stubEnv("PORTAL_NUDGE_EMAIL", v);
    const { runPortalNudge } = await loadNudge();
    expect((await runPortalNudge(at("2026-12-12T12:00:00Z"))).emailed).toBe(false);
    expect(mail.send).not.toHaveBeenCalled();
  });
});
