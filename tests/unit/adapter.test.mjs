import { describe, expect, test } from "bun:test";
import {
  createFavcrmMcpAdapter,
  enrichBookingsWithCatalog,
  FAVCRM_BOOKING_SCOPES,
  FAVCRM_PUBLIC_MCP_ENDPOINT,
  formatMoneyMinor,
  mergeBookingDetail,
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

  test("handles ID-only list_bookings projections honestly and enriches from catalog", async () => {
    const adapter = createFavcrmMcpAdapter(async (_verb, args) => {
      const toolName = args?.arguments?.toolName;
      if (toolName === "list_bookings") {
        return {
          ok: true,
          result: {
            structured_content: {
              items: [
                {
                  id: "bk_999111222",
                  outletId: "out_1",
                  serviceId: "svc_1",
                  staffId: "usr_1",
                  resourceId: "res_1",
                  status: "confirmed",
                  bookingDate: "2026-12-12",
                  startTime: "14:00",
                  endTime: "15:00",
                  totalDurationMinutes: 60,
                },
              ],
              hasMore: false,
            },
            is_error: false,
          },
        };
      }
      return { ok: true, result: { structured_content: {}, is_error: false } };
    });

    const page = await adapter.listBookings(SYNTHETIC_CONNECTION);
    expect(page.items).toHaveLength(1);
    const raw = page.items[0];
    expect(raw.paymentState).toBe("unknown");
    expect(raw.customerName).toBe("");
    expect(raw.serviceName).toBe("");
    expect(raw.outletName).toBe("");

    const [enriched] = enrichBookingsWithCatalog(page.items, {
      outlets: [{ id: "out_1", name: "Central Court", timezone: "Asia/Hong_Kong", active: true }],
      services: [
        {
          id: "svc_1",
          name: "Pickleball Court 1",
          durationMinutes: 60,
          bufferMinutes: 0,
          priceMinor: 36000,
          currency: "HKD",
          capacity: 4,
          advanceNoticeMinutes: 60,
          active: true,
        },
      ],
      staff: [{ id: "mem_1", userId: "usr_1", name: "Coach Alex", outletName: null, active: true }],
      resources: [
        { id: "res_1", name: "Court A", kind: "Court", outletName: null, capacity: 4, active: true },
      ],
    });
    expect(enriched.serviceName).toBe("Pickleball Court 1");
    expect(enriched.outletName).toBe("Central Court");
    expect(enriched.staffName).toBe("Coach Alex");
    expect(enriched.resourceName).toBe("Court A");

    const merged = mergeBookingDetail(enriched, {
      ...raw,
      status: "completed",
      startTime: "14:30",
    });
    expect(merged.status).toBe("completed");
    expect(merged.startTime).toBe("14:30");
    expect(merged.serviceName).toBe("Pickleball Court 1");
    expect(merged.outletName).toBe("Central Court");
    expect(merged.staffName).toBe("Coach Alex");
  });

  test("aligns strict-Zod payloads and response shapes for slots, services, create, and payment summary", async () => {
    const calls = [];
    const adapter = createFavcrmMcpAdapter(async (verb, args) => {
      calls.push({ verb, args });
      const toolName = args?.arguments?.toolName;
      if (toolName === "get_available_slots") {
        return {
          ok: true,
          result: {
            structured_content: {
              items: [
                {
                  scheduleId: "sch_42",
                  date: "2026-12-15",
                  startTime: "10:00",
                  endTime: "11:00",
                  staffId: "usr_1",
                  resourceId: null,
                  availableSpots: 3,
                },
              ],
            },
            is_error: false,
          },
        };
      }
      if (toolName === "list_services") {
        return {
          ok: true,
          result: {
            structured_content: {
              items: [
                { id: "svc_a", name: "Court Active", status: "active", price: 360 },
                { id: "svc_b", name: "Court Paused", status: "inactive", price: 200 },
              ],
            },
            is_error: false,
          },
        };
      }
      if (toolName === "get_booking_payment_summary") {
        return {
          ok: true,
          result: {
            structured_content: {
              status: "partial",
              paid: 180,
              outstanding: 180,
              refunded: 0,
              currency: "HKD",
            },
            is_error: false,
          },
        };
      }
      return {
        ok: true,
        result: { structured_content: { status: "executed", bookingId: "bk_new" }, is_error: false },
      };
    });

    const slots = await adapter.getAvailableSlots(SYNTHETIC_CONNECTION, {
      serviceId: "svc_1",
      bookingDate: "2026-12-15",
      outletId: "out_should_not_be_sent",
    });
    expect(calls[0].args.arguments.arguments).toEqual({
      serviceId: "svc_1",
      date: "2026-12-15",
    });
    expect(slots).toEqual([
      {
        scheduleId: "sch_42",
        bookingDate: "2026-12-15",
        startTime: "10:00",
        endTime: "11:00",
        remainingCapacity: 3,
        staffId: "usr_1",
        staffName: null,
        resourceId: null,
        resourceName: null,
      },
    ]);

    const services = await adapter.listServices(SYNTHETIC_CONNECTION);
    expect(services.map((s) => ({ id: s.id, active: s.active }))).toEqual([
      { id: "svc_a", active: true },
      { id: "svc_b", active: false },
    ]);

    await adapter.createBooking(SYNTHETIC_CONNECTION, {
      customerId: "acc_1",
      serviceId: "svc_a",
      outletId: "out_1",
      scheduleId: "sch_42",
      bookingDate: "2026-12-15",
      startTime: "10:00",
      endTime: "11:00",
      notes: "should not be sent",
    });
    expect(calls[2].args.arguments.arguments).toEqual({
      outletId: "out_1",
      serviceId: "svc_a",
      accountId: "acc_1",
      scheduleId: "sch_42",
      bookingDate: "2026-12-15",
      startTime: "10:00",
      endTime: "11:00",
    });

    const summary = await adapter.getBookingPaymentSummary(SYNTHETIC_CONNECTION, "bk_1");
    expect(summary).toEqual({
      bookingId: "bk_1",
      status: "partial",
      totalMinor: 36000,
      paidMinor: 18000,
      outstandingMinor: 18000,
      refundedMinor: 0,
      currency: "HKD",
      hasGatewayActivity: true,
    });
  });

  test("searchCustomers sends search parameter, filters non-individual accounts, and maps memberCode", async () => {
    const calls = [];
    const adapter = createFavcrmMcpAdapter(async (verb, args) => {
      calls.push({ verb, args });
      return {
        ok: true,
        result: {
          structured_content: {
            items: [
              { id: "acc_ind", type: "individual", name: "Amy Cheung", memberCode: "M001" },
              { id: "acc_co", type: "company", name: "Acme Corp", memberCode: "C001" },
            ],
          },
          is_error: false,
        },
      };
    });

    const filtered = await adapter.searchCustomers(SYNTHETIC_CONNECTION, " Amy ");
    expect(calls[0].args.arguments.arguments).toEqual({ search: "Amy", limit: 15 });
    expect(filtered).toEqual([{ id: "acc_ind", name: "Amy Cheung", label: "M001" }]);

    await adapter.searchCustomers(SYNTHETIC_CONNECTION, "   ");
    expect(calls[1].args.arguments.arguments).toEqual({ limit: 15 });
  });
});
