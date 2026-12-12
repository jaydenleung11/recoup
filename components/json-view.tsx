"use client";
// Stub renderer: a Card with the raw JSON response, loading and error states. Lane 1 replaces per page.
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiState } from "./use-api";

export function JsonView<T>({
  title,
  description,
  state,
  children,
}: {
  title: string;
  description?: string;
  state: ApiState<T>;
  children?: (data: T) => ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {state.status === "loading" ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : state.status === "error" ? (
          <p role="alert" className="text-sm text-destructive">
            Could not load: {state.error}
          </p>
        ) : (
          <>
            {children?.(state.data)}
            <pre className="max-h-[32rem] overflow-auto rounded-md bg-muted p-3 text-xs">
              {JSON.stringify(state.data, null, 2)}
            </pre>
          </>
        )}
      </CardContent>
    </Card>
  );
}
