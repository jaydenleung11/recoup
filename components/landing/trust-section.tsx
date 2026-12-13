const trustItems = [
  "Nothing is sent without your approval",
  "Read-only access to your housing data",
  "Checks are plain code. AI only explains and drafts.",
];

export function TrustSection() {
  return (
    <section aria-label="How Recoup handles your information" className="border-y border-foreground/10">
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-0 px-6 md:grid-cols-3 lg:px-12">
        {trustItems.map((item, index) => (
          <div
            key={item}
            className={`flex min-h-24 items-center gap-4 py-6 text-sm leading-relaxed text-muted-foreground ${index > 0 ? "md:border-l md:border-foreground/10 md:pl-8" : ""} ${index < trustItems.length - 1 ? "md:pr-8" : ""}`}
          >
            <span className="size-1.5 shrink-0 rounded-full bg-foreground/50" aria-hidden="true" />
            <p>{item}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
