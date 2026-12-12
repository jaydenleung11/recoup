# Bilt Member MCP tools (Lane 3)

> Production MCP with real accounts. READ tools only. Never call make_reservation, cancel_dining_reservation, book_fitness_class, cancel_fitness_classes_booking, freeze_bilt_card, unfreeze_bilt_card (also denied in `.claude/settings.json`).

## Authenticating (each teammate, on their own machine)

`.mcp.json` registers the `bilt` HTTP server at `https://mcp.bilt.com/mcp` with no secrets. Sign-in uses:

- client id `hackathon-connector`
- PKCE S256
- callback `http://localhost:45454/callback` (port 45454 only; hosted sites cannot sign in)
- scope `member:account:manage`

Add it at **local** scope on your own machine (local scope overrides the project `.mcp.json` entry and keeps your OAuth settings out of git):

```sh
claude mcp add --transport http --client-id hackathon-connector --callback-port 45454 bilt https://mcp.bilt.com/mcp
```

These flags match `claude mcp add --help` as of 2026-12-11; run `claude mcp add --help` to confirm them if the command fails. Then run `/mcp` inside Claude Code to sign in. Tokens last 15 minutes. Limit: 60 calls/min/member.

## Tool inventory

TODO(lane3): enumerate every tool with full input/output schemas. Raw dumps go in `.local/` (gitignored).

| Tool | Read/Write | Returns | Used by Recoup? |
| ---- | ---------- | ------- | --------------- |
| TODO |            |         |                 |

## Mapping to HousingSnapshot

TODO(lane3): which tools give rent/lease/unit, autopay, payments, invoices.
