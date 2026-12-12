// lib/portal/demo-portal.ts (Lane 2, portal-fetch). Shared bits of the MOCK resident portal (app/api/demo-portal/*).
// Fake credentials, shown on the login page. The cookie is a demo flag, not a secret, and is never logged or stored.
export const DEMO_EMAIL = "demo@recoup.test";
export const DEMO_PASSWORD = "demo-password";
export const DEMO_COOKIE = "recoup_demo_portal";
export const DEMO_BASE = "/api/demo-portal";

export const isLoggedIn = (req: Request): boolean =>
  (req.headers.get("cookie") ?? "").split(";").some((c) => c.trim() === `${DEMO_COOKIE}=1`);

export const redirect303 = (req: Request, path: string): Response =>
  new Response(null, { status: 303, headers: { location: new URL(path, req.url).toString(), "cache-control": "no-store" } });

export const html = (body: string, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(
    `<!doctype html><html><head><meta charset="utf-8"><title>DEMO resident portal</title>` +
      `<meta name="robots" content="noindex"></head><body style="font-family:system-ui;max-width:32rem;margin:3rem auto">` +
      `<p style="background:#fde68a;padding:.5rem"><strong>DEMO</strong>: mock resident portal for Recoup. No real data.</p>` +
      `${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers } },
  );
