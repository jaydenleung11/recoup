"use client";
// Data hook for the app screens (Lane 1). Keeps the stub's signature; adds reload() and the API error code.
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, type Fixture } from "@/lib/api";

export function useFixture(): Fixture {
  const v = useSearchParams().get("fixture");
  return v === "issues" || v === "clean" ? v : undefined;
}

/** "?fixture=clean" or "" so links and navigation keep the demo scenario. */
export function useFixtureQuery(): string {
  const fixture = useFixture();
  return fixture ? `?fixture=${fixture}` : "";
}

export type ApiState<T> =
  | { status: "loading" }
  | { status: "error"; error: string; code?: string; httpStatus?: number }
  | { status: "ok"; data: T };
export type ApiResult<T> = ApiState<T> & { reload: () => void };

export function useApi<T>(load: (f: Fixture) => Promise<T>, deps: unknown[] = []): ApiResult<T> {
  const fixture = useFixture();
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => {
    setState({ status: "loading" });
    setTick((t) => t + 1);
  }, []);
  useEffect(() => {
    let live = true;
    load(fixture).then(
      (data) => live && setState({ status: "ok", data }),
      (err: unknown) =>
        live &&
        setState({
          status: "error",
          error: err instanceof Error ? err.message : String(err),
          code: err instanceof ApiClientError ? err.code : undefined,
          httpStatus: err instanceof ApiClientError ? err.status : undefined,
        }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixture, tick, ...deps]);
  return { ...state, reload } as ApiResult<T>;
}
