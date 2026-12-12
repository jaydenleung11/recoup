"use client";
// New inquiry (Lane 1): /inquiries/new?findings=id1,id2 drafts one message for those findings.
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { InquiryComposer } from "@/components/app/inquiry-composer";

export default function NewInquiryPage() {
  const raw = useSearchParams().get("findings") ?? "";
  const ids = useMemo(
    () =>
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [raw],
  );
  return <InquiryComposer findingIds={ids} />;
}
