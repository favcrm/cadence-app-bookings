import { describe, expect, test } from "bun:test";
import {
  createFavcrmMcpAdapter,
  FAVCRM_BOOKING_SCOPES,
  FAVCRM_PUBLIC_MCP_ENDPOINT,
  formatMoneyMinor,
  resolveFavcrmConnection,
} from "../../src/domain/favcrm-mcp-adapter";
import { SYNTHETIC_CONNECTION } from "../../src/domain/fixtures";

describe("FavCRM MCP bookings adapter", () => {
  test("resolves connection states honestly (unconnected, active, auth_expired, needs_review)", () => {
    expect(resolveFavcrmConnection({ connections: [] }).state).toBe("unconnected");
    expect(resolveFavcrmConnection({ connections: [SYNTHETIC_CONNECTION] }).state).toBe("active");
    expect(
      resolveFavcrmConnection({
        connections: [{ ...SYNTHETIC_CONNECTION, oauth_scopes: ["events:read"] }],
      }).state,
    ).toBe("scope_missing");
    expect(
      resolveFavcrmConnection({
        connections: [{ ...SYNTHETIC_CONNECTION, status: "auth_expired" }],
      }).state,
    ).toBe("auth_expired");
    expect(
      resolveFavcrmConnection({
        connections: [{ ...SYNTHETIC_CONNECTION, needs_review: true }],
      }).state,
    ).toBe("needs_review");
  });

  test("formats integer minor units accurately", () => {
    expect(formatMoneyMinor(68000, "HKD")).toBe("HK$680.00");
    expect(formatMoneyMinor(0, "USD")).toBe("$0.00");
    expect(formatMoneyMinor(12500, "SGD")).toBe("SGD 125.00");
  });

  test("sends mcp.connections.list, mcp.connect, mcp.call, and mcp.write with idempotency keys", async () => {
    const calls = [];
    const mockHost = async (verb, args) => {
      calls.push({ verb, args });
      if (verb === "mcp.connections.list") return { connections: [SYNTHETIC_CONNECTION] };
      if (verb === "mcp.connect") {
        return { started: true, connection_id: SYNTHETIC_CONNECTION.id };
      }
      if (verb === "mcp.call") {
        const inner = args?.arguments;
        if (inner?.toolName === "preview_booking_cancellation") {
          return {
            ok: true,
            result: {
              structured_content: {
                previewToken: "tok_prev_1",
                customerName: "Ada Example",
                serviceName: "1-on-1 Consultation",
                outletName: "Central Studio",
                bookingDate: "2026-12-10",
                startTime: "10:00",
                refundMinor: 0,
                currency: "HKD",
              },
              is_error: false,
            },
          };
        }
        return {
          ok: true,
          result: {
            structured_content: { items: [], total: 0, nextCursor: null },
            is_error: false,
          },
        };
      }
      return {
        ok: true,
        result: { structured_content: { status: "executed" }, is_error: false },
      };
    };

    const adapter = createFavcrmMcpAdapter(mockHost);
    const conn = await adapter.inspectConnection();
    expect(conn.state).toBe("active");
    expect(calls[0]).toEqual({
      verb: "mcp.connections.list",
      args: { endpoint_url: FAVCRM_PUBLIC_MCP_ENDPOINT },
    });

    await adapter.startConnect("today");
    expect(calls[1]).toEqual({
      verb: "mcp.connect",
      args: {
        endpoint_url: FAVCRM_PUBLIC_MCP_ENDPOINT,
        name: "FavCRM",
        required_scopes: [...FAVCRM_BOOKING_SCOPES],
        section: "today",
      },
    });

    const preview = await adapter.previewCancellation(SYNTHETIC_CONNECTION, "bk_1", false);
    expect(preview.previewToken).toBe("tok_prev_1");

    await adapter.executeCancellation(SYNTHETIC_CONNECTION, {
      bookingId: "bk_1",
      previewToken: preview.previewToken,
      paid: false,
    });
    const writeCall = calls.at(-1);
    expect(writeCall).toBeDefined();
    expect(writeCall.verb).toBe("mcp.write");
    expect(typeof writeCall.args.idempotency_key).toBe("string");
    expect(writeCall.args.idempotency_key.length).toBeGreaterThan(4);
    expect(writeCall.args.tool_name).toBe("request_action");
  });
});
