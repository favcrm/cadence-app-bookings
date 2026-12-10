---
name: cancellation-guard
description: Enforce two-step cancellation preview and protect paid or reconciling bookings from silent or unapproved refunds.
---

# Cancellation Guard

Use this skill whenever an operator or user asks to cancel a booking.

## Mandatory Two-Step Flow

1. **Inspect payment state first:** Call `get_booking_detail` and `get_booking_payment_summary` to confirm whether the booking has recorded payments, credits, or pending checkout attempts.
2. **Always preview before cancelling:**
   - For unpaid bookings: run `preview_booking_cancellation` first, display the customer, service, outlet, local date/time, and zero-refund summary, and wait for explicit confirmation before calling `cancel_booking` with the returned `previewToken` and a fresh `idempotencyKey`.
   - For paid bookings: run `preview_paid_booking_cancellation` and require explicit owner approval before `request_paid_booking_cancellation`. Never initiate or promise an automatic refund without showing the exact refundable amount, currency, and method.
3. **Never retry a changed `idempotencyKey` blindly:** On `reconciling` or uncertain outcomes, re-read `get_booking_detail` before taking any further action.
