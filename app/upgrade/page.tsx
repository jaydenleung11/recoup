"use client";
// Premium upgrade (Lane 1): Whop checkout. The server creates the checkout; the browser only follows its URL.
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { PageHeader, SectionLabel } from "@/components/app/page-header";
import { LoadingBlock } from "@/components/app/states";
import { StatusDot } from "@/components/app/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/ui";

const FREE = [
  "Review your housing charges",
  "See the evidence for every potential discrepancy",
  "Draft and approve inquiries",
];
const PREMIUM = ["Market comparison", "Renewal check", "Inquiry follow-ups"];

export default function UpgradePage() {
  const fixture = useFixture();
  const entitlement = useApi(api.entitlement);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sandbox, setSandbox] = useState(false);

  async function checkout() {
    setBusy(true);
    setError(undefined);
    try {
      const c = await api.checkout(fixture);
      setSandbox(c.environment === "sandbox");
      const url = new URL(c.purchaseUrl);
      if (url.protocol !== "https:") throw new Error("The checkout link wasn't a secure address.");
      window.location.assign(url.toString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't start checkout.");
      setBusy(false);
    }
  }

  const premium =
    entitlement.status === "ok" && entitlement.data.tier === "premium" && entitlement.data.status === "active";
  const pastDue =
    entitlement.status === "ok" && entitlement.data.tier === "premium" && entitlement.data.status === "past_due";

  return (
    <>
      <PageHeader
        eyebrow="Recoup Premium"
        title="More context for what comes next."
        description="Everything in the free audit stays free. Premium adds the tools for conversations about rent."
      />
      <div className="grid gap-3 lg:grid-cols-12">
        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
          <PlanCard name="Free" price="$0" features={FREE} />
          <PlanCard name="Premium" price="$4.99" cadence="/month" features={PREMIUM} highlight />
        </div>

        <aside className="border border-foreground p-6 sm:p-8 lg:col-span-4">
          <SectionLabel>Your plan</SectionLabel>
          {entitlement.status === "loading" ? (
            <div className="mt-4">
              <LoadingBlock rows={1} label="Loading your plan" />
            </div>
          ) : premium ? (
            <div className="mt-4 space-y-3">
              <StatusDot tone="good" label="Premium is active" />
              {entitlement.status === "ok" && entitlement.data.renewsAt ? (
                <p className="text-sm text-muted-foreground">Renews {formatDate(entitlement.data.renewsAt)}.</p>
              ) : null}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {pastDue ? (
                <p className="text-sm text-muted-foreground">
                  Your last payment didn&apos;t go through, so Premium is paused. Start a new checkout to restore it.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">You&apos;re on the free plan.</p>
              )}
              <Button size="lg" className="h-11 w-full rounded-full" disabled={busy} onClick={checkout}>
                {busy ? "Opening checkout…" : "Upgrade for $4.99/month"}
              </Button>
              {sandbox ? <Badge variant="secondary">Test mode</Badge> : null}
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <p className="text-xs leading-relaxed text-muted-foreground">
                Checkout opens on Whop. Recoup never takes a percentage of what you recover.
              </p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function PlanCard({
  name,
  price,
  cadence,
  features,
  highlight,
}: {
  name: string;
  price: string;
  cadence?: string;
  features: string[];
  highlight?: boolean;
}) {
  return (
    <article
      className={
        highlight
          ? "border border-foreground bg-foreground/[0.025] p-6 sm:p-8"
          : "border border-foreground/10 p-6 sm:p-8"
      }
    >
      <h2 className="font-display text-3xl tracking-tight">{name}</h2>
      <p className="mt-4 flex items-baseline gap-1">
        <span className="text-4xl font-semibold tracking-tight">{price}</span>
        {cadence ? <span className="text-sm text-muted-foreground">{cadence}</span> : null}
      </p>
      <ul className="mt-6 space-y-3">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-3 text-sm text-muted-foreground">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-[#eca8d6]" aria-hidden="true" />
            {f}
          </li>
        ))}
      </ul>
    </article>
  );
}
