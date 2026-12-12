// lib/bilt. Lane 3 owns. Bilt Member MCP access (local bridge only; see docs/ARCHITECTURE.md).
// READ tools only. The allowlist below is the single gate; Lane 3 fills it after enumerating tools.
import type { GetSnapshot } from "../seams";
import { loadFixture } from "../fixtures";
import { NotImplemented, isFixtureMode } from "../errors";

/** Tools Recoup may call. Anything else throws. TODO(lane3): fill from docs/bilt-tools.md after enumeration. */
export const BILT_READ_ALLOWLIST: readonly string[] = [];

/** Never callable, even if someone adds them to the allowlist by mistake. */
export const BILT_FORBIDDEN_TOOLS = [
  "make_reservation",
  "cancel_dining_reservation",
  "book_fitness_class",
  "cancel_fitness_classes_booking",
  "freeze_bilt_card",
  "unfreeze_bilt_card",
] as const;

export function assertReadOnlyTool(name: string): void {
  if ((BILT_FORBIDDEN_TOOLS as readonly string[]).includes(name) || !BILT_READ_ALLOWLIST.includes(name)) {
    throw new Error(`Bilt tool "${name}" is not on the read-only allowlist`);
  }
}

/** Pull a HousingSnapshot from Bilt. Only runs on a laptop via `pnpm bilt:sync`. */
export const getBiltSnapshot: GetSnapshot = async (_userId) => {
  if (isFixtureMode()) return loadFixture("demo.snapshot");
  throw new NotImplemented(3, "getBiltSnapshot (Bilt MCP bridge)");
};
