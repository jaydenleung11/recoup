"use client";
// Minimal data hook for stub pages (Lane 1 will likely replace it).
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Fixture } from "@/lib/api";

export function useFixture(): Fixture {
  const v = useSearchParams().get("fixture");
  return v === "issues" || v === "clean" ? v : undefined;
}

export type ApiState<T> = { status: "loading" } | { status: "error"; error: string } | { status: "ok"; data: T };

export function useApi<T>(load: (f: Fixture) => Promise<T>, deps: unknown[] = []): ApiState<T> {
  const fixture = useFixture();
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });
  useEffect(() => {
    let live = true;
    load(fixture).then(
      (data) => live && setState({ status: "ok", data }),
      (err: unknown) => live && setState({ status: "error", error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixture, ...deps]);
  return state;
}
