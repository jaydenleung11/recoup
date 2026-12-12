"use client";
// Stub (Lane 1 owns): thread timeline.
import { useParams } from "next/navigation";
import { JsonView } from "@/components/json-view";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";

export default function InquiryPage() {
  const { id } = useParams<{ id: string }>();
  const thread = useApi((f) => api.inquiry(id, f), [id]);
  return (
    <>
      <h1 className="text-2xl font-semibold">Inquiry</h1>
      <JsonView title="Thread" description={`GET /api/inquiries/${id}`} state={thread} />
    </>
  );
}
