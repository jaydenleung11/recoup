// lib/platform/mailer.ts (Lane 2, node N4). Mailer seam impls: GmailMailer (real send) and MailtoMailer (no-send fallback).
// Callers must already hold a renter approval whose hash matches exactly what is sent (lib/platform/inquiries.ts enforces it).
import { NotImplemented } from "../errors";
import type { Mailer } from "../seams";

/** GmailMailer when GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN are all set, else MailtoMailer. */
export function getMailer(): Mailer {
  throw new NotImplemented(2, "getMailer (node N4)");
}

export function mailerKind(): "gmail" | "mailto" {
  throw new NotImplemented(2, "mailerKind (node N4)");
}

/** Only DEMO_RECIPIENT (case-insensitive, trimmed) unless ALLOW_REAL_RECIPIENTS=true. */
export function allowedRecipient(_to: string): boolean {
  throw new NotImplemented(2, "allowedRecipient (node N4)");
}

/** mailto: link for the no-send path (the UI opens it; the renter sends from their own client). */
export function mailtoLink(_m: { to: string; subject: string; body: string }): string {
  throw new NotImplemented(2, "mailtoLink (node N4)");
}
