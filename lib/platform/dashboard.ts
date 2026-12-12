// lib/platform/dashboard.ts (Lane 2, node N5, wave 2). DashboardSummary derived deterministically from audit + snapshot + threads.
import type { AuditResult, DashboardSummary, HousingSnapshot, InquiryThread } from "../contracts";
import { NotImplemented } from "../errors";

/** PURE. rentScore = clamp(100 - 7*high - 4*medium - 3*low, 0, 100); see docs/lane2-platform-notes.md for every field. */
export function deriveDashboard(
  _audit: AuditResult,
  _snapshot: HousingSnapshot,
  _threads: InquiryThread[],
): DashboardSummary {
  throw new NotImplemented(2, "deriveDashboard (node N5)");
}
