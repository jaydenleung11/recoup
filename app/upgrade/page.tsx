"use client";
// Stub (Lane 1 owns): Premium upgrade via Whop checkout (sandbox).
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { JsonView } from "@/components/json-view";
import { useApi, useFixture } from "@/components/use-api";
import { api } from "@/lib/api";

export default function UpgradePage() {
  const fixture = useFixture();
  const entitlement = useApi(api.entitlement);
  const [checkout, setCheckout] = useState<string>();
  return (
    <>
      <h1 className="flex items-center gap-2 text-2xl font-semibold">
        Recoup Premium <Badge variant="secondary">TEST MODE</Badge>
      </h1>
      <p className="text-sm text-muted-foreground">$4.99/month: monitoring, market intelligence, renewal comparison.</p>
      <JsonView title="Entitlement" description="GET /api/entitlement" state={entitlement} />
      <Button
        onClick={() =>
          api.checkout(fixture).then(
            (c) => setCheckout(c.purchaseUrl),
            (e: Error) => setCheckout(e.message),
          )
        }
      >
        Get checkout link (stub)
      </Button>
      {checkout ? <p className="break-all text-sm">Checkout URL (not opened by the stub): {checkout}</p> : null}
    </>
  );
}
