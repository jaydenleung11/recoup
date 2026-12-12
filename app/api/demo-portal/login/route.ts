// Mock resident portal login (Lane 2, portal-fetch). DEMO ONLY: the fake credentials are on the page.
import { DEMO_BASE, DEMO_COOKIE, DEMO_EMAIL, DEMO_PASSWORD, html, redirect303 } from "@/lib/portal/demo-portal";

const form = (error = "") =>
  `<h1>Resident portal sign-in</h1>${error}
<p>Demo credentials: email <code>${DEMO_EMAIL}</code>, password <code>${DEMO_PASSWORD}</code></p>
<form method="post" action="${DEMO_BASE}/login">
<label>Email <input name="email" type="email" autocomplete="username"></label><br>
<label>Password <input name="password" type="password" autocomplete="current-password"></label><br>
<button type="submit">Sign in</button>
</form>`;

export async function GET(): Promise<Response> {
  return html(form());
}

export async function POST(req: Request): Promise<Response> {
  let email = "";
  let password = "";
  try {
    const fd = await req.formData();
    email = String(fd.get("email") ?? "");
    password = String(fd.get("password") ?? "");
  } catch {
    // fall through to the 401 page
  }
  if (email !== DEMO_EMAIL || password !== DEMO_PASSWORD) {
    return html(form('<p role="alert">Those aren\'t the demo credentials.</p>'), 401);
  }
  const res = redirect303(req, `${DEMO_BASE}/invoices`);
  res.headers.append("set-cookie", `${DEMO_COOKIE}=1; HttpOnly; Secure; Path=${DEMO_BASE}; SameSite=Lax; Max-Age=900`);
  return res;
}
