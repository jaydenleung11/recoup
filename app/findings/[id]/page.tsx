"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Evidence } from "@/components/evidence";
import { InquiryPending } from "@/components/inquiry-kit";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";

export default function FindingPage() {
  const { id } = useParams<{ id: string }>();
  const f = useFixture();
  const state = useApi(api.audit);
  const found = state.status === "ok" && state.data.findings.find((item) => item.id === id);
  return (
    <div className="stack max-w-3xl mx-auto">
      <div className="page-head">
        <h1 className="page-title">Evidence</h1>
        <Link className="btn secondary" href={"/dashboard" + (f ? "?fixture=" + f : "")}>
          View audit
        </Link>
      </div>
      {found ? (
        <div className="panel">
          <Evidence finding={found} />
        </div>
      ) : state.status === "ok" ? (
        <p>This finding isn’t in the selected audit.</p>
      ) : (
        <InquiryPending error={state.status === "error" ? state.error : undefined} />
      )}
    </div>
  );
}
