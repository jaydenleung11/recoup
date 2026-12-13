"use client";
import { LockIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AppLink } from "@/components/app-link";
import { buttonVariants, Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiResult } from "@/components/use-api";
import { cn } from "@/lib/utils";

export function LoadingBlock({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cn("h-24 w-full rounded-none", i === 0 && "h-32")} />
      ))}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border border-foreground/10 p-6 sm:p-8">
      <span className="inline-flex items-center gap-2 text-sm font-medium">
        <TriangleAlertIcon className="size-4 text-[#f18a59]" aria-hidden="true" />
        We couldn&apos;t load this
      </span>
      <p className="text-sm text-muted-foreground">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="rounded-full px-4" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyBlock({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col items-start gap-3 border border-dashed border-foreground/20 p-8 sm:p-10">
      <h2 className="font-display text-2xl tracking-tight">{title}</h2>
      {description ? <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">{description}</p> : null}
      {action ? (
        <AppLink
          href={action.href}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full px-4")}
        >
          {action.label}
        </AppLink>
      ) : null}
    </div>
  );
}

export function PaywallBlock({ feature }: { feature: string }) {
  return (
    <div className="flex flex-col items-start gap-4 border border-foreground p-8 sm:p-10">
      <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
        <LockIcon className="size-3.5" aria-hidden="true" />
        Premium
      </span>
      <h2 className="font-display text-3xl tracking-tight">{feature} is part of Premium</h2>
      <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
        Premium adds market comparison, renewal checks and inquiry follow-ups for $4.99 a month. Recoup never takes a
        percentage of what you recover.
      </p>
      <AppLink href="/upgrade" className={cn(buttonVariants(), "rounded-full px-5")}>
        See Premium
      </AppLink>
    </div>
  );
}

/** Renders loading / error / premium-required states for an ApiResult, and the children when data is ready. */
export function ApiBoundary<T>({
  state,
  premiumFeature,
  loading,
  children,
}: {
  state: ApiResult<T>;
  premiumFeature?: string;
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (state.status === "loading") return <>{loading ?? <LoadingBlock />}</>;
  if (state.status === "error") {
    if (state.code === "premium_required") return <PaywallBlock feature={premiumFeature ?? "This feature"} />;
    return <ErrorBlock message={state.error} onRetry={state.reload} />;
  }
  return <>{children(state.data)}</>;
}
