"use client";
// New inquiry (Lane 1): /inquiries/new?findings=id1,id2 drafts one message for those findings.
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { useFixture } from "@/components/use-api";
import { InquiryComposer } from "@/components/app/inquiry-composer";

export default function NewInquiryPage() {
  const fixture = useFixture();
  const raw = useSearchParams().get("findings") ?? "";
  const ids = useMemo(
    () =>
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [raw],
  );
  // A different case must never inherit another draft, its edits or an open approval dialog.
  return <InquiryComposer key={`${fixture}:${raw}`} findingIds={ids} />;
}
