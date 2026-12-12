// The mock resident portal (app/api/demo-portal/*): login gate, cookie, invoices page, fake invoice PDF (DEMO DATA).
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITE, loadDemoPdf, loadDownload, loadRoute, stubPortalEnv } from "./helpers";

type GetRoute = { GET(req: Request): Promise<Response> };
type LoginRoute = GetRoute & { POST(req: Request): Promise<Response> };

const COOKIE = "recoup_demo_portal=1";
const login = () => loadRoute<LoginRoute>("../../app/api/demo-portal/login/route");
const invoices = () => loadRoute<GetRoute>("../../app/api/demo-portal/invoices/route");
const invoice = () => loadRoute<GetRoute>("../../app/api/demo-portal/invoice/route");

const get = (path: string, cookie?: string) =>
  new NextRequest(`${SITE}${path}`, { headers: cookie ? { cookie } : {} });
const postLogin = (fields: Record<string, string>) =>
  new NextRequest(`${SITE}/api/demo-portal/login`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
const locationPath = (res: Response) => new URL(res.headers.get("location") ?? "", SITE).pathname;

beforeEach(() => {
  stubPortalEnv("fixture");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/demo-portal/login", () => {
  it("serves an HTML form labelled DEMO showing the fake credentials", async () => {
    const res = await (await login()).GET(get("/api/demo-portal/login"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type") ?? "").toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toMatch(/<form/i);
    expect(html).toContain("DEMO");
    expect(html).toContain("demo@recoup.test");
    expect(html).toContain("demo-password");
    expect(html).toMatch(/name="email"/);
    expect(html).toMatch(/name="password"/);
  });
});

describe("POST /api/demo-portal/login", () => {
  it("right credentials -> 303 to invoices with the HttpOnly demo cookie", async () => {
    const res = await (await login()).POST(postLogin({ email: "demo@recoup.test", password: "demo-password" }));
    expect(res.status).toBe(303);
    expect(locationPath(res)).toBe("/api/demo-portal/invoices");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(COOKIE);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Path=\/api\/demo-portal/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
  });

  it.each([
    { email: "demo@recoup.test", password: "wrong" },
    { email: "someone@else.test", password: "demo-password" },
    { email: "", password: "" },
    { email: "demo@recoup.test" },
  ] as Record<string, string>[])("wrong credentials %j -> 401 HTML, no cookie", async (fields) => {
    const res = await (await login()).POST(postLogin(fields));
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type") ?? "").toMatch(/text\/html/);
    expect(res.headers.get("set-cookie") ?? "").not.toContain(COOKIE);
  });
});

describe("GET /api/demo-portal/invoices", () => {
  it("without the cookie -> 303 to login", async () => {
    const res = await (await invoices()).GET(get("/api/demo-portal/invoices"));
    expect(res.status).toBe(303);
    expect(locationPath(res)).toBe("/api/demo-portal/login");
  });

  it("with a wrong cookie value -> 303 to login", async () => {
    const res = await (await invoices()).GET(get("/api/demo-portal/invoices", "recoup_demo_portal=0"));
    expect(res.status).toBe(303);
  });

  it("with the cookie -> 200 HTML with the logged-in marker and the download link", async () => {
    const res = await (await invoices()).GET(get("/api/demo-portal/invoices", `other=1; ${COOKIE}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type") ?? "").toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain('data-testid="portal-logged-in"');
    const link = html.match(/<a\b[^>]*data-testid="invoice-download"[^>]*>/)?.[0] ?? "";
    expect(link).toContain('href="/api/demo-portal/invoice"');
    expect(html).toContain("DEMO");
  });
});

describe("GET /api/demo-portal/invoice", () => {
  it("without the cookie -> 401", async () => {
    const res = await (await invoice()).GET(get("/api/demo-portal/invoice"));
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type") ?? "").not.toMatch(/application\/pdf/);
  });

  it("with the cookie -> a DEMO DATA PDF attachment named invoice-<period>.pdf (latest fixture invoice)", async () => {
    const res = await (await invoice()).GET(get("/api/demo-portal/invoice", COOKIE));
    expect(res.status).toBe(200);
    const contentType = res.headers.get("content-type") ?? "";
    expect(contentType).toMatch(/^application\/pdf/);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="invoice-2026-12.pdf"');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = Buffer.from(bytes).toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain("DEMO DATA");
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    // it passes the same validation the portal run applies
    const { validatePortalPdf } = await loadDownload();
    expect(() => validatePortalPdf({ bytes, contentType, fileName: "invoice-2026-12.pdf" })).not.toThrow();
  });

  it("buildDemoInvoicePdf() returns a DEMO DATA PDF as a Uint8Array", async () => {
    const { buildDemoInvoicePdf } = await loadDemoPdf();
    const bytes = buildDemoInvoicePdf();
    expect(bytes).toBeInstanceOf(Uint8Array);
    const text = Buffer.from(bytes).toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toContain("DEMO DATA");
  });
});
