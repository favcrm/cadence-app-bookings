---
app: bookings
title: Bookings
version: '0.1.0'
summary: Manage appointments, staff schedules, service catalogs, and session packages through your connected FavCRM account.
needs:
  connections: []
  requires:
    contracts: {app-screens: [1], screen-records: [1], screen-startup: [1]}
listing:
  tagline: Manage appointments, schedules, and packages — Powered by FavCRM
  category: operations
  tags: [bookings, scheduling, appointments, favcrm]
  icon: assets/bookings.svg
  publisher:
    name: FavCRM
  about: Bookings gives your workspace a clean, unified console for appointment queues, staff and resource schedules, service definitions, and prepaid packages — Powered by FavCRM. When a workspace owner connects FavCRM over public OAuth 2.1 MCP, Cadence displays live outlet availability, reservations, and payment summaries while keeping your booking ledger, public self-booking links, and customer payment methods in FavCRM. Revoking access in Cadence or FavCRM disconnects immediately; no credentials are stored inside this app.
  can:
    - Triage today's confirmation queue and upcoming appointments across locations
    - View staff and resource schedules with real-time slot availability
    - Create and reschedule bookings using verified customer and slot lookups
    - Run mandatory cancellation previews showing exact refund impact before cancelling
  screenshots: []
  setup: []
  data:
    stores:
      - Booking records, schedules, services, and customer references stay in your connected FavCRM account
      - OAuth tokens are held by the Cadence host connector; this app stores no local credentials or databases
    personal: true
  i18n:
    zh-TW:
      title: 預約管理
      tagline: 集中管理預約排程、服務項目與套票 — Powered by FavCRM
      summary: 透過已連結的 FavCRM 帳戶，統一管理預約確認清單、人員排班、服務項目與套票使用情況。
---

# Bookings — Powered by FavCRM

A generic appointment and service-scheduling console for Cadence workspaces,
backed by FavCRM's public OAuth 2.1 + Streamable HTTP MCP endpoint
(`https://api.favcrm.io/mcp/oauth`).

## Architecture & Trust Boundary

- **External OAuth custody:** The Cadence host manages OAuth 2.1 PKCE tokens
  and tool schema pinning through `mcp.connections.list`, `mcp.connect`,
  `mcp.call`, and `mcp.write`. Neither the browser iframe nor this app bundle
  ever handles bearer tokens or FavCRM secrets.
- **Honest states:** Unconnected, auth-expired, drift-review, and reconciling
  states render explicitly with clear owner actions rather than simulating empty
  schedules.
- **Two-step cancellation:** Cancelling an unpaid booking always runs a
  preview first (`preview_booking_cancellation`) before asking the operator to
  confirm (`cancel_booking`). Paid bookings with recorded payments require explicit
  owner confirmation and never execute silent refunds.
