---
app: bookings
title: Bookings
version: '0.1.4'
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
  screenshots:
    - file: assets/screenshot-today.svg
      caption: Daily booking queue with confirmation and payment badges
    - file: assets/screenshot-schedule.svg
      caption: Live slot availability across locations, staff, and services
  changes:
    - version: '0.1.4'
      notes:
        - Add Hong Kong Traditional Chinese (zh-HK) marketplace listing copy
    - version: '0.1.3'
      notes:
        - Invoke create and reschedule handlers directly so drawer actions work reliably in sandboxed iframes
    - version: '0.1.2'
      notes:
        - Align search_members MCP request parameter (search) and filter individual accounts for new bookings
    - version: '0.1.1'
      notes:
        - Stabilize refreshAll hook dependencies using functional state updates
        - Add marketplace preview screenshots and Traditional Chinese listing copy
    - version: '0.1.0'
      notes:
        - Initial Powered by FavCRM release with live schedules, booking, reschedule, and cancel preview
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
      about: 預約管理為您的工作區提供跨門市預約佇列、人員與場地排班、服務項目與預付套票的統一控制台 — Powered by FavCRM。透過公開 OAuth 2.1 MCP 連結 FavCRM 後，Cadence 即時顯示可預約時段、預約明細與付款狀態，所有預約帳本、公開預約連結與客戶付款方式仍安全保留於 FavCRM。
      can:
        - 即時整理跨門市的每日待確認預約清單與近期行程
        - 查看人員與場地排班，掌握即時可預約時段
        - 透過已驗證的客戶與時段查詢建立或改期預約
        - 取消預約前強制預覽影響摘要與退款說明，避免誤操作
    zh-HK:
      title: 預約管理
      tagline: 集中管理預約清單、員工更表及預付套票 — Powered by FavCRM
      summary: 透過已連結的 FavCRM 帳戶，跨分店統一管理每日預約清單、員工更表、服務項目及預付套票，支援即時查詢空檔時段、建立或更改預約，並於取消前預覽退款影響。
      about: 預約管理為您的工作區提供跨分店預約清單、員工更表、場地排期、服務目錄及預付套票的統一控制台 — Powered by FavCRM。透過公開 OAuth 2.1 MCP 連結 FavCRM 後，Cadence 會即時顯示各分店可預約時段、預約詳情及付款摘要，同時將所有預約記錄、公開自助預約連結及客戶付款方式安全保留於 FavCRM。於 Cadence 或 FavCRM 撤銷授權即可中斷連線，本應用程式不會儲存任何憑證。
      can:
        - 即時整理跨分店的今日待確認預約清單與即將到來的預約行程
        - 查閱員工更表與場地資源排期，掌握各時段即時空檔
        - 透過已驗證的客戶資料與空檔查詢快速建立或更改預約
        - 取消預約前必須先預覽實際退款影響與明細，防止誤刪操作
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
