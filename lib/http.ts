// lib/http.ts. Route helpers (Lane 2 owns): typed JSON responses, ApiError, and the GetSnapshot seam.
import { unstable_rethrow } from "next/navigation";
import { ZodError, type z } from "zod";
import type { ApiError, HousingSnapshot } from "./contracts";
import { fixtureMode, fixturePrefix, loadFixture } from "./fixtures";
import { getStore } from "./store";

export function ok<S extends z.ZodType>(schema: S, data: z.infer<S>, init?: ResponseInit): Response {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    // Our own output drifted from the contract: a server bug, not a bad request.
    console.error("response failed schema validation", parsed.error.issues);
    return apiError(500, "invalid_response", "Response failed contract validation");
  }
  return Response.json(parsed.data, init);
}

export function apiError(status: number, code: string, error: string): Response {
  const body: ApiError = { error, code };
  return Response.json(body, { status });
}

/** Wrap a handler so thrown errors become ApiError JSON instead of HTML 500s. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      unstable_rethrow(err); // let Next.js prerender/dynamic signals propagate
      if (err instanceof ZodError) return apiError(400, "invalid_request", err.issues.map((i) => i.message).join("; "));
      if (err instanceof Error && err.name === "NotImplemented") return apiError(501, "not_implemented", err.message);
      console.error(err);
      return apiError(500, "internal_error", "Unexpected server error");
    }
  };
}

/** GetSnapshot seam (Lane 2): stored snapshot (from bilt:sync / uploads) else the fixture for this request's mode. */
export async function getSnapshotFor(req: Request, userId = "demo"): Promise<HousingSnapshot> {
  const stored = await getStore().get<HousingSnapshot>(`snapshot/${userId}`);
  if (stored && process.env.DATA_SOURCE !== "fixture") return stored;
  return loadFixture(`${fixturePrefix(fixtureMode(req))}.snapshot`);
}
