import type { InquiryEvent } from "@/lib/contracts";
import { EVENT_LABEL, formatDateTime } from "@/lib/ui";

export function InquiryTimeline({ events }: { events: InquiryEvent[] }) {
  const ordered = [...events].sort((a, b) => a.at.localeCompare(b.at));
  if (ordered.length === 0) return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  return (
    <ol className="relative space-y-6 border-l border-foreground/15 pl-6">
      {ordered.map((e, i) => (
        <li key={`${e.at}-${i}`} className="relative">
          <span
            className={`absolute -left-[29px] top-1.5 size-2.5 rounded-full ring-4 ring-background ${
              e.type === "reply" ? "bg-[#0aac23]" : "bg-foreground/40"
            }`}
            aria-hidden="true"
          />
          <p className="text-sm font-medium">{EVENT_LABEL[e.type]}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{e.summary}</p>
          <time dateTime={e.at} className="mt-1 block text-xs text-muted-foreground">
            {formatDateTime(e.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}
