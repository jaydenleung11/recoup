import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Landing stub: connect Bilt / upload lease+invoice / use demo data. Lane 1 owns the design.
export default function Home() {
  return (
    <>
      <section className="space-y-2">
        <h1 className="text-3xl font-semibold">Recoup</h1>
        <p className="text-muted-foreground">Paying rent is automated. Checking it should be too.</p>
      </section>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Connect Bilt</CardTitle>
            <CardDescription>
              Run <code>pnpm bilt:sync</code> on your laptop. Bilt sign-in is localhost-only.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Upload lease and invoices</CardTitle>
            <CardDescription>PDF upload goes to POST /api/documents/extract (stub).</CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Use demo data</CardTitle>
            <CardDescription>Fixture data, labeled DEMO DATA.</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Link className={buttonVariants()} href="/dashboard?fixture=issues">
              Issues
            </Link>
            <Link className={buttonVariants({ variant: "outline" })} href="/dashboard?fixture=clean">
              Clean
            </Link>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
