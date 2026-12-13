import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Stat tile: sentence-case label, sans semibold value (proportional figures), optional hint. */
export function Stat({
  label,
  value,
  hint,
  valueClassName,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  valueClassName?: string;
  className?: string;
}) {
  return (
    <div className={cn("border border-foreground/10 p-5 sm:p-6", className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("mt-2 text-3xl font-semibold tracking-tight", valueClassName)}>{value}</p>
      {hint ? <p className="mt-2 text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
