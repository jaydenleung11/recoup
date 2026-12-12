"use server";
// Demo sign-in / sign-out as Server Actions (kept out of app/api, which Lane 2 owns). See lib/demo-auth.ts.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  checkCredentials,
  configuredCredentials,
  createSession,
  safeNext,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from "@/lib/demo-auth";

export type SignInState = { error: string; email: string } | undefined;

export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(String(formData.get("next") ?? "")) ?? "/dashboard";

  if (!configuredCredentials()) {
    return { email, error: "Sign-in isn't set up on this deployment yet. Set DEMO_EMAIL and DEMO_PASSWORD." };
  }
  if (!checkCredentials(email, password)) {
    return { email, error: "That email and password don't match. Check them and try again." };
  }
  const token = createSession(email);
  if (!token) return { email, error: "Sign-in isn't set up on this deployment yet. Set SESSION_SECRET." };

  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect(next);
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/");
}
