---
name: slot-finder
description: Find eligible booking slots across outlets, services, staff, and resources while honoring advance notice and reschedule eligibility.
---

# Slot Finder

Use this skill when searching open appointment times or preparing a new booking or reschedule.

## Rules

1. **Discover outlet and service before slots:** Call `list_outlets` and `list_services` to obtain authoritative IDs, duration, and active status.
2. **Use `get_available_slots` for truth:** Never compute slot availability from the booking list alone; server availability enforces minimum advance notice, capacity, and staff/resource conflicts.
3. **Reschedule constraints:** Only pending or confirmed single-service bookings without payment activity can be rescheduled via MCP (`reschedule_booking`). Multi-service or paid bookings must be handled in the provider dashboard if restricted.
4. **Confirm customer identity:** Search existing customers with `search_members` before creating a new record so duplicate profiles are not created.
