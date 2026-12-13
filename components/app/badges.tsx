import { Badge } from "@/components/ui/badge";
import type { Confidence, InquiryStatus } from "@/lib/contracts";
import { CONFIDENCE_LABEL, INQUIRY_STATUS, TONE_COLOR, type Tone } from "@/lib/ui";
import { cn } from "@/lib/utils";

/** A colored dot plus a text label: status never relies on color alone. */
export function StatusDot({ tone, label, className }: { tone: Tone; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", className)}>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: TONE_COLOR[tone] }} aria-hidden="true" />
      {label}
    </span>
  );
}

export function InquiryStatusDot({ status, className }: { status: InquiryStatus; className?: string }) {
  const s = INQUIRY_STATUS[status];
  return <StatusDot tone={s.tone} label={s.label} className={className} />;
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return (
    <Badge variant="outline" className="rounded-full font-normal">
      {CONFIDENCE_LABEL[confidence]}
    </Badge>
  );
}
