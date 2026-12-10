---
name: booking-triage
description: Triage pending appointment confirmations, inspect payment summaries honestly, and spot same-day operational risks.
---

# Booking Triage

Use this skill when reviewing today's queue or checking which appointments need operator attention.

## Rules

1. **Always check location timezone first:** Derive `localDate` in the outlet's local timezone, never UTC.
2. **Respect queue paging:** `list_outlet_bookings_needing_confirmation` returns `matchedCount` alongside a bounded `items` page. Never report a partial page as the full count.
3. **Read-only payment truth:** `get_booking_payment_summary` reflects FavCRM's recorded ledger state (`paid`, `outstanding`, `refunded`), not a fresh gateway poll. Never infer that an unpaid booking is paid or that a hold is confirmed without checking `status`.
4. **No silent state changes:** Summarize pending confirmations, unpaid arrivals, and payment-review items clearly so the owner can confirm or follow up explicitly.
