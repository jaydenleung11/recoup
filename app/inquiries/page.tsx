"use client";
// Stub (Lane 1 owns): inquiry threads list.
import Link from "next/link";
import { JsonView } from "@/components/json-view";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";

export default function InquiriesPage() {
  const fixture = useFixture();
  const q = fixture ? `?fixture=${fixture}` : "";
  const threads = useApi(api.inquiries);
  return (
    <>
      <h1 className="text-2xl font-semibold">Inquiries</h1>
      <JsonView title="Threads" description="GET /api/inquiries" state={threads}>
        {(ts) =>
          ts.length === 0 ? (
            <p className="text-sm">No inquiries yet.</p>
          ) : (
            <ul className="list-disc pl-5 text-sm">
              {ts.map((t) => (
                <li key={t.id}>
                  <Link className="underline" href={`/inquiries/${t.id}${q}`}>
                    {t.subject}
                  </Link>{" "}
                  ({t.status})
                </li>
              ))}
            </ul>
          )
        }
      </JsonView>
    </>
  );
}
