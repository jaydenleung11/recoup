// lib/portal/session.ts (Lane 2, portal-fetch). Session options, time budget and the CDP connection.
// Budget: a Netlify background function lives 15 min, so the String session (13m) and our own deadline (12m) end first
// and the finally-block teardown always gets to run. The idle timer pauses while a handoff is open.

export const SESSION_OPTIONS = {
  takeover: true,
  record: false,
  recordWindow: false,
  solve: "off",
  timeout: "13m",
  idle: "8m",
} as const;

export const HANDOFF_TIMEOUT = "8m";
export const JOB_DEADLINE_MS = 12 * 60_000;
export const POLL_MS = 3000;

/** The Playwright subset we use. A remote browser: download.saveAs()/path() do not work, so files come from String's API. */
export interface PortalDownload {
  suggestedFilename(): string;
}
export interface PortalLocator {
  count(): Promise<number>;
  click(): Promise<void>;
}
export interface PortalPage {
  goto(url: string): Promise<unknown>;
  locator(sel: string): PortalLocator;
  waitForEvent(e: "download", o?: { timeout?: number }): Promise<PortalDownload>;
}
export interface PortalBrowser {
  contexts(): { pages(): PortalPage[]; newPage(): Promise<PortalPage> }[];
  close(): Promise<void>;
}

/** Connect over CDP with playwright-core (client only; never a bundled browser). */
export async function connectBrowser(cdpUrl: string): Promise<PortalBrowser> {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.connectOverCDP(cdpUrl);
  return browser as unknown as PortalBrowser;
}
