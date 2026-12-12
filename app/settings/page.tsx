"use client";
// Stub (Lane 1 owns): settings (data source, fixture mode, email opt-ins).
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFixture } from "@/components/use-api";

export default function SettingsPage() {
  const fixture = useFixture();
  return (
    <>
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Data</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          Fixture mode: {fixture ?? "issues (default)"}. Append ?fixture=clean to any page.
        </CardContent>
      </Card>
    </>
  );
}
