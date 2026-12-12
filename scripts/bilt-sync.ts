// pnpm bilt:sync. Lane 3 owns. Local bridge: Bilt MCP (localhost OAuth) -> HousingSnapshot -> signed POST.
// TODO(lane3): OAuth (PKCE S256, client hackathon-connector, redirect http://localhost:45454/callback),
// READ tools only via lib/bilt allowlist, write .local/snapshot.json, optionally POST to
// $NEXT_PUBLIC_SITE_URL/api/snapshot/ingest with an HMAC-SHA256 signature using INGEST_SECRET.
console.log("bilt:sync is a stub. Lane 3 implements this.");
