# Bookings — Powered by FavCRM

A generic appointment and service-scheduling app for Cadence workspaces (`app-screens/v2`), backed by FavCRM's public OAuth 2.1 + Streamable HTTP MCP endpoint (`https://api.favcrm.io/mcp/oauth`).

## Architecture & Trust Boundary

- **External OAuth custody:** Cadence's host connector manages OAuth 2.1 PKCE tokens and tool schema pinning via `mcp.connections.list`, `mcp.connect`, `mcp.call`, and `mcp.write`. Neither the browser iframe nor this package handles bearer tokens or internal secrets.
- **Generic UX:** Screen views (`Today`, `Schedule`, `Bookings`, `Services`, `Packages`, `Resources`) keep scheduling terminology clean and provider-agnostic, while [app.md](app/app.md) discloses **Powered by FavCRM** at install time.
- **Two-step cancellation:** Cancelling an appointment runs `preview_booking_cancellation` first and requires explicit confirmation via `ConfirmDialog` / `StagedApprovalBanner` (paid bookings never issue silent refunds).

## Development

```bash
bun install
bun run typecheck
bun run build
bun run verify
bun test
```

### Local Detached Preview

```bash
bun run dev
# or through Cadence CLI:
cadence app dev --package .
```

### Deterministic Packaging

```bash
bun run package -- --json
```

### Detached Live-Sandbox Watch Sync

```bash
cadence app dev --package . --org demo-company
# or single-pass dry-run:
cadence app dev --package . --org demo-company --once --dry-run
```
