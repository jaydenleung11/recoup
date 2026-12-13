import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-5 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow ? (
          <span className="mb-3 inline-flex items-center gap-3 font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
            <span className="h-px w-8 bg-foreground/30" aria-hidden="true" />
            {eyebrow}
          </span>
        ) : null}
        <h1 className="text-balance font-display text-4xl leading-[1.05] tracking-tight sm:text-5xl">{title}</h1>
        {description ? <p className="mt-3 text-base leading-relaxed text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Small mono label used above sections inside a page. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">{children}</h2>;
}
