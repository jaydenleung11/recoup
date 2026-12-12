Read CLAUDE.md. Run in plan mode on branch `lane1/peri-demo`. Plan first.

# Peri evidence + demo checklist (human checklist, no code)

This file is for people. Claude's only job here is to help draft outreach messages, the consult notes and the Devpost text in `docs/pitch.md`.

## Tonight (Friday): line up the consult

- [ ] Shortlist 5 to contact tonight: leasing offices near campus, small landlords, a property manager someone knows, a tenant union, a student-housing office.
  1. ______ 2. ______ 3. ______ 4. ______ 5. ______
- [ ] Send a short ask: 15 minutes Saturday morning, in person or video, about how billing questions from renters reach them.
- [ ] Have a backup in case the first one falls through.

## Saturday morning: the consult

Script:

1. What billing disputes or questions do you see most (rent changes, duplicate fees, late fees, utilities)?
2. How do renters usually raise them, and what makes one easy or hard to resolve?
3. How would you want a billing inquiry formatted? (Use the answer for the email template.)
4. Can you share a redacted real invoice and your dispute process?
5. Would you want tenants to use something like this? What would make you trust it?

Capture (with permission):

- [ ] Business name: ______
- [ ] Person and role: ______
- [ ] One piece of evidence: quote / photo / screenshot / short video: ______
- [ ] Permission to show it in the video and on Devpost

## Devpost fields

- [ ] Name, tagline ("Paying rent is automated. Checking it should be too."), description
- [ ] Tracks entered: Grand, Bilt, Peri, Netlify, Whop, String, Vert
- [ ] Peri: business name, person + role, evidence
- [ ] Whop: who is it for / what does it do / how does it make money on Whop (see `docs/TRACKS.md`)
- [ ] Bilt: "what's missing from the MCP" (from `docs/mcp-gaps.md`)
- [ ] Repo link, deployed link, 3-minute video link
- [ ] Submit by **07:00 Sunday** (deadline 08:00)

## 3-minute video shot list

| Time      | Shot                                                                        |
| --------- | --------------------------------------------------------------------------- |
| 0:00-0:20 | Problem + the Peri quote/evidence                                           |
| 0:20-0:40 | `pnpm bilt:sync` pulls rent/lease/autopay (data blurred); upload an invoice |
| 0:40-1:00 | Extract + reconcile: expected vs actual                                     |
| 1:00-1:30 | Dashboard reveals $425 across five findings                                 |
| 1:30-1:55 | One finding: lease Section 3.1 vs invoice line, confidence badge            |
| 1:55-2:15 | Draft, edit, approve, send; the thread appears                              |
| 2:15-2:30 | String comps: 14.9% over median, $4,200/yr (separate from billing)          |
| 2:30-2:45 | Whop sandbox checkout; webhook flips to Premium                             |
| 2:45-3:00 | Streak + share card + "missing from the MCP" + close                        |

## Demo-day account hygiene

- [ ] One teammate's real Bilt account only; everyone else uses fixtures
- [ ] Blur names, addresses, account numbers and amounts from the real account in the video
- [ ] Cancel nothing, book nothing, freeze nothing: no Bilt write tools
- [ ] Demo email goes to `DEMO_RECIPIENT` only
- [ ] Whop stays in sandbox; the TEST MODE badge is visible
- [ ] Fixture screens show DEMO DATA; if the real account is clean, show the clean state
