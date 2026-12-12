// Optimistic demo gate (Next 16 "proxy", formerly middleware). Only reads the signed cookie; see lib/demo-auth.ts.
// Public: "/" (landing), "/login", /api/* (lane 2 owns its own auth: HMAC ingest, Whop webhooks), static assets.
import { NextResponse, type NextRequest } from "next/server";
import { loginRequired, safeNext, SESSION_COOKIE, verifySession } from "@/lib/demo-auth";

export function proxy(request: NextRequest) {
  if (!loginRequired()) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname === "/") return NextResponse.next();

  const session = verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    if (!session) return NextResponse.next();
    const target = request.nextUrl.clone();
    const next = safeNext(request.nextUrl.searchParams.get("next")) ?? "/dashboard";
    const [path, query = ""] = next.split("?");
    target.pathname = path;
    target.search = query ? `?${query}` : "";
    return NextResponse.redirect(target);
  }

  if (session) return NextResponse.next();

  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Skip API routes, Next internals and anything that looks like a file (images, favicon, fonts).
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
};
