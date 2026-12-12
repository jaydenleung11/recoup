import Link from "next/link";
import audit from "@/fixtures/demo.audit.json";
import "./compute.css";

const demo = "/dashboard?fixture=issues";
const steps = [
  ["Read the lease", "Start with the rent, fees and payment dates in the sample lease."],
  [
    "Check each charge",
    "Compare the statement with the lease and payment history. Open a flagged line to see the evidence.",
  ],
  ["Ask your building", "Review the draft inquiry and edit it before you decide whether to send it."],
];

export default function Home() {
  return (
    <div className="recoup-home overflow-x-clip">
      <header>
        <Link href="/" aria-label="Recoup home">
          <span>Recoup</span>
        </Link>
        <nav aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <Link href={demo}>Open the app</Link>
        </nav>
      </header>
      <section>
        <div>
          <h1>Paying rent is automated. Checking it should be too.</h1>
          <p>
            Recoup compares your rent statement with your lease, flags charges worth a second look and drafts a question
            for your building.
          </p>
          <div>
            <Link href={demo}>Run the demo audit</Link>
            <Link href="/dashboard?fixture=clean">See a clean audit</Link>
          </div>
          <p>DEMO DATA · Fictional account. You decide what to send.</p>
        </div>
        <div>
          <h2 className="mb-6 text-3xl">December 2026</h2>
          {audit.findings.map((finding) => (
            <details key={finding.id} className="border-t border-white/20 py-5">
              <summary className="cursor-pointer text-lg">{finding.title}</summary>
              <ul className="my-4 space-y-2 text-sm text-zinc-300">
                {finding.evidence.map((item, index) => (
                  <li key={index}>
                    {item.label} · {item.note}
                  </li>
                ))}
              </ul>
              <Link className="text-pink-200 underline" href={`/findings/${finding.id}?fixture=issues`}>
                Review finding
              </Link>
            </details>
          ))}
        </div>
      </section>
      <section id="how" className="border-y px-[6vw] py-20">
        <h2 className="text-5xl">How it works</h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3">
          {steps.map(([title, copy], i) => (
            <li key={title}>
              <span className="font-mono text-pink-200">0{i + 1}</span>
              <h3 className="my-3 text-2xl">{title}</h3>
              <p className="max-w-sm text-zinc-300">{copy}</p>
            </li>
          ))}
        </ol>
        <details className="mt-12 border-t border-white/20 pt-6 text-zinc-300">
          <summary className="cursor-pointer">Bilt connection and document uploads</summary>
          <p className="mt-4">
            Bilt sign-in runs locally with <code>pnpm bilt:sync</code>. This demo uses sample documents. PDF uploads are
            unavailable here.
          </p>
        </details>
      </section>
      <section id="pricing" className="px-[6vw] py-20">
        <h2 className="mb-6 text-5xl">The audit is free.</h2>
        <p className="mb-8 text-zinc-300">Premium adds monthly monitoring and renewal comparisons for $4.99 a month.</p>
        <Link href="/upgrade" className="inline-block bg-pink-200 px-6 py-3 text-black">
          See Premium
        </Link>
      </section>
    </div>
  );
}
