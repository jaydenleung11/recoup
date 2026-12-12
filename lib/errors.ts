// Shared runtime helpers: NotImplemented error and DATA_SOURCE mode.
import type { DataSource } from "./contracts";

export class NotImplemented extends Error {
  constructor(
    public readonly lane: 1 | 2 | 3,
    what: string,
  ) {
    super(`NotImplemented: ${what} (Lane ${lane} implements this; set DATA_SOURCE=fixture to use fixtures)`);
    this.name = "NotImplemented";
  }
}

export function dataSource(): DataSource {
  const v = process.env.DATA_SOURCE;
  return v === "live" || v === "upload" ? v : "fixture";
}

export function isFixtureMode(): boolean {
  return dataSource() === "fixture";
}
