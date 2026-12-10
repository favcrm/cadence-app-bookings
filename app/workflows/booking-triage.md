---
title: "Booking triage brief: {{date}}"
goal: "One plain-text daily booking triage brief from pasted queue notes"
label: Daily booking triage brief
inputs:
  date: { ask: "Service date (YYYY-MM-DD)", example: "2026-12-10" }
  notes: { ask: "Pasted queue summary or customer notes", example: "3 pending bookings, 1 unpaid deposit" }
  writer: { ask: "Registered writer in the owner PM group" }
---

One text-only triage brief for a person to review. No step reads or
mutates live bookings, cancels appointments, or triggers refunds.

## Draft booking triage brief: {{date}}
agent: {{writer}}
size: S
action: local.text.produce

Draft one plain-text booking triage brief using only the quoted queue notes:
DATE: {{date}}
NOTES: {{notes}}

Follow `skills/booking-triage/SKILL.md`: highlight unconfirmed arrivals,
unpaid balances, and recommended next checks in concise bullets. Do not
claim any booking was confirmed, rescheduled, or cancelled.

Return only the brief as one text/plain artifact through the authenticated
local run result envelope in the kickoff. At most 1,500 Unicode characters.
No fetching URLs, files or records, and no external provider calls.

### Acceptance
- [ ] one bounded plain-text triage brief
- [ ] exact date and queue notes preserved
- [ ] no unverified live booking mutation claim
