// lib/portal/errors.ts (Lane 2, portal-fetch). Coded errors whose message is the code only: no URL, detail or page text.

export const PORTAL_ERROR_CODES = [
  "portal_not_allowed",
  "portal_unavailable",
  "concurrency_limit",
  "rate_limited",
  "credits_exhausted",
  "session_ended",
  "handoff_open",
  "takeover_in_progress",
  "signin_expired",
  "signin_failed",
  "signin_canceled",
  "signin_not_verified",
  "timeout",
  "download_failed",
  "unsupported_file_type",
  "payload_too_large",
  "checksum_mismatch",
  "extraction_failed",
  "snapshot_incomplete",
  "portal_error",
] as const;

export type PortalErrorCode = (typeof PORTAL_ERROR_CODES)[number];

export class PortalError extends Error {
  readonly code: string;
  constructor(code: PortalErrorCode | string) {
    super(code);
    this.name = "PortalError";
    this.code = code;
  }
}

export const MANUAL_UPLOAD_MESSAGE = "We couldn't fetch your invoice from the portal. Please upload it manually.";
export const LEASE_FIRST_MESSAGE = "Upload your lease first, then try again, or upload your invoice manually.";

/** The renter-facing message for a failed job. Every one points to manual upload. */
export const failureMessage = (code: string): string =>
  code === "snapshot_incomplete" ? LEASE_FIRST_MESSAGE : MANUAL_UPLOAD_MESSAGE;
