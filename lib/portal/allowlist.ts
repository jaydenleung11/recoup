// lib/portal/allowlist.ts (Lane 2, portal-fetch). MOCK PORTAL ONLY: the deployment's own host, /api/demo-portal/ paths.
// String's terms restrict use on sources that need a login, so no other portal is reachable, enforced here before any
// String session exists.
import { PortalError } from "./errors";

const hostOf = (raw: string | undefined): string | undefined => {
  if (!raw) return undefined;
  try {
    return new URL(raw).host || undefined;
  } catch {
    return undefined;
  }
};

const isLocal = (host: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);

/**
 * PORTAL_ALLOWED_HOST, else the host this request reached (a Netlify request only arrives on one of the site's own
 * domains; on a deploy preview process.env.URL is the PRODUCTION url), else the host of URL, else DEPLOY_PRIME_URL's.
 */
export function allowedPortalHost(requestHost?: string): string | undefined {
  const explicit = process.env.PORTAL_ALLOWED_HOST?.trim();
  if (explicit) return explicit.toLowerCase();
  const req = requestHost?.trim();
  if (req) return req.toLowerCase();
  return hostOf(process.env.URL) ?? hostOf(process.env.DEPLOY_PRIME_URL);
}

const DEMO_PREFIX = "/api/demo-portal/";

/** The parsed URL if it is the demo portal on this deployment; otherwise PortalError portal_not_allowed (URL never echoed). */
export function assertAllowedPortalUrl(raw: string, allowed: string | undefined = allowedPortalHost()): URL {
  const refuse = () => new PortalError("portal_not_allowed");
  if (!allowed || typeof raw !== "string") throw refuse();
  // The raw path must already be in the demo portal: "/api/demo-portal/../x" normalizes out of it.
  if (/(^|\/)\.\.?(\/|$)|%2e/i.test(raw.replace(/^[a-z]+:\/\/[^/]*/i, ""))) throw refuse();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw refuse();
  }
  const okProtocol = url.protocol === "https:" || (url.protocol === "http:" && isLocal(url.host));
  if (!okProtocol || url.username || url.password) throw refuse();
  if (url.host.toLowerCase() !== allowed) throw refuse();
  if (!url.pathname.startsWith(DEMO_PREFIX)) throw refuse();
  return url;
}

/** https://<allowed host>/api/demo-portal/login (http for localhost). */
export function defaultPortalUrl(host: string | undefined = allowedPortalHost()): string {
  if (!host) throw new PortalError("portal_not_allowed");
  return `${isLocal(host) ? "http" : "https"}://${host}${DEMO_PREFIX}login`;
}

/** The demo portal's invoices page on the same origin as `portal`. */
export const invoicesUrlFor = (portal: URL): string => `${portal.origin}${DEMO_PREFIX}invoices`;
