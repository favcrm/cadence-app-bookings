import type { HostCall } from "../bridge/services";
import type {
  AvailableSlot,
  BookingListResult,
  BookingPaymentSummary,
  BookingRecord,
  BookingStatus,
  CancellationPreview,
  ConfirmationQueueResult,
  ConnectionResolution,
  CustomerLookupItem,
  McpConnectionSummary,
  OutletItem,
  PaymentState,
  ResourceItem,
  ServiceItem,
  ServicePackageItem,
  StaffMemberItem,
} from "./types";

export const FAVCRM_PUBLIC_MCP_ENDPOINT = "https://api.favcrm.io/mcp/oauth";
export const FAVCRM_CONNECTION_NAME = "FavCRM";
export const FAVCRM_BOOKING_SCOPES = [
  "bookings:read",
  "bookings:write",
  "bookings:cancel",
  "booking_payments:read",
  "contacts:read",
  "contacts:write",
] as const;

let keySeq = 0;
export function nextIdempotencyKey(prefix = "bk"): string {
  keySeq += 1;
  const g = typeof globalThis !== "undefined" ? globalThis : undefined;
  const uuid =
    g && typeof g.crypto?.randomUUID === "function"
      ? g.crypto.randomUUID()
      : `${Date.now().toString(36)}-${keySeq}`;
  return `${prefix}-${uuid}`;
}

export function formatMoneyMinor(minor: number, currency = "HKD"): string {
  const safeMinor = Number.isFinite(minor) ? minor : 0;
  const major = (safeMinor / 100).toFixed(2);
  const code = (currency || "HKD").toUpperCase();
  if (code === "HKD") return `HK$${major}`;
  if (code === "USD") return `$${major}`;
  return `${code} ${major}`;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asNullableString(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function asNumber(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function toMinorUnits(rawMinor: unknown, rawMajor?: unknown): number {
  if (typeof rawMinor === "number" && Number.isFinite(rawMinor)) return Math.round(rawMinor);
  if (typeof rawMajor === "number" && Number.isFinite(rawMajor)) return Math.round(rawMajor * 100);
  if (typeof rawMajor === "string" && rawMajor.trim() !== "") {
    const n = Number(rawMajor);
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return 0;
}

/** Extract JSON payload from an `mcp.call` / `mcp.write` response envelope. */
export function unwrapMcpToolResult(response: unknown): Record<string, unknown> {
  const root = asRecord(response);
  const result = asRecord(root?.result) ?? root;
  if (!result) throw new Error("Empty MCP response");
  if (result.is_error === true || root?.is_error === true) {
    const content = Array.isArray(result.content) ? result.content : [];
    const text = content
      .map((item) => asRecord(item)?.text)
      .filter((t): t is string => typeof t === "string")
      .join(" ");
    throw new Error(text || "External provider returned an error");
  }
  const structured = asRecord(result.structured_content);
  if (structured) return structured;
  const content = Array.isArray(result.content) ? result.content : [];
  for (const item of content) {
    const entry = asRecord(item);
    if (entry && typeof entry.text === "string") {
      try {
        const parsed = JSON.parse(entry.text) as unknown;
        const obj = asRecord(parsed);
        if (obj) return obj;
      } catch {
        // Ignore non-JSON text blocks and continue
      }
    }
  }
  return result;
}

function normalizeBookingStatus(raw: unknown): BookingStatus {
  const v = asString(raw).toLowerCase();
  if (v === "pending" || v === "confirmed" || v === "completed" || v === "cancelled" || v === "no_show" || v === "reconciling") {
    return v;
  }
  if (v === "canceled") return "cancelled";
  return "pending";
}

function normalizePaymentState(
  raw: unknown,
  paidMinor: number,
  outstandingMinor: number,
  hasPaymentData: boolean,
): PaymentState {
  const v = asString(raw).toLowerCase();
  if (v === "paid" || v === "unpaid" || v === "partial" || v === "refunded" || v === "review") {
    return v;
  }
  if (v === "partially_refunded") return "refunded";
  if (v === "needs_review") return "review";
  if (paidMinor > 0 && outstandingMinor > 0) return "partial";
  if (paidMinor > 0 && outstandingMinor === 0) return "paid";
  if (!hasPaymentData) return "unknown";
  return "unpaid";
}

function hasField(r: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.some((k) => r[k] !== undefined && r[k] !== null);
}

function mapBooking(raw: unknown): BookingRecord | null {
  const r = asRecord(raw);
  if (!r || typeof r.id !== "string") return null;
  const hasPaymentData = hasField(
    r,
    "paymentState",
    "payment_status",
    "paidMinor",
    "paid_minor",
    "paidAmount",
    "paid",
    "outstandingMinor",
    "outstanding_minor",
    "outstandingAmount",
    "outstanding",
  );
  const paidMinor = toMinorUnits(r.paidMinor ?? r.paid_minor, r.paidAmount ?? r.paid);
  const outstandingMinor = toMinorUnits(
    r.outstandingMinor ?? r.outstanding_minor,
    r.outstandingAmount ?? r.outstanding,
  );
  const priceMinor = toMinorUnits(
    r.priceMinor ?? r.price_minor ?? r.totalMinor ?? r.total_minor,
    r.totalAmount ?? r.price ?? r.amount,
  );
  const refundedMinor = toMinorUnits(r.refundedMinor ?? r.refunded_minor, r.refundedAmount ?? r.refunded);
  return {
    id: r.id,
    reference: asString(r.reference ?? r.bookingReference ?? r.code, r.id.slice(0, 8).toUpperCase()),
    bookingDate: asString(r.bookingDate ?? r.booking_date ?? r.date),
    startTime: asString(r.startTime ?? r.start_time),
    endTime: asString(r.endTime ?? r.end_time),
    timezone: asString(r.timezone, "Asia/Hong_Kong"),
    status: normalizeBookingStatus(r.status),
    paymentState: normalizePaymentState(
      r.paymentState ?? r.payment_status,
      paidMinor,
      outstandingMinor,
      hasPaymentData,
    ),
    priceMinor,
    paidMinor,
    outstandingMinor,
    refundedMinor,
    currency: asString(r.currency, "HKD"),
    customerId: asString(r.customerId ?? r.customer_id ?? r.accountId ?? r.account_id),
    customerName: asString(r.customerName ?? r.customer_name ?? r.accountName ?? r.account_name),
    serviceId: asString(r.serviceId ?? r.service_id),
    serviceName: asString(r.serviceName ?? r.service_name),
    outletId: asString(r.outletId ?? r.outlet_id),
    outletName: asString(r.outletName ?? r.outlet_name),
    staffId: asNullableString(r.staffId ?? r.staff_id),
    staffName: asNullableString(r.staffName ?? r.staff_name),
    resourceId: asNullableString(r.resourceId ?? r.resource_id),
    resourceName: asNullableString(r.resourceName ?? r.resource_name),
    notes: asNullableString(r.notes),
    multiService: r.multiService === true || r.multi_service === true,
  };
}

export function enrichBookingsWithCatalog(
  items: BookingRecord[],
  catalog: {
    outlets: OutletItem[];
    services: ServiceItem[];
    staff: StaffMemberItem[];
    resources: ResourceItem[];
  },
): BookingRecord[] {
  const outletMap = new Map(catalog.outlets.map((o) => [o.id, o.name]));
  const serviceMap = new Map(catalog.services.map((s) => [s.id, s.name]));
  const staffMap = new Map<string, string>();
  for (const s of catalog.staff) {
    staffMap.set(s.id, s.name);
    if (s.userId) staffMap.set(s.userId, s.name);
  }
  const resourceMap = new Map(catalog.resources.map((r) => [r.id, r.name]));

  return items.map((item) => ({
    ...item,
    serviceName: item.serviceName || serviceMap.get(item.serviceId) || "",
    outletName: item.outletName || outletMap.get(item.outletId) || "",
    staffName: item.staffName ?? (item.staffId ? staffMap.get(item.staffId) ?? null : null),
    resourceName:
      item.resourceName ?? (item.resourceId ? resourceMap.get(item.resourceId) ?? null : null),
  }));
}

export function enrichSlotsWithCatalog(
  slots: AvailableSlot[],
  catalog: {
    staff: StaffMemberItem[];
    resources: ResourceItem[];
  },
): AvailableSlot[] {
  const staffMap = new Map<string, string>();
  for (const s of catalog.staff) {
    staffMap.set(s.id, s.name);
    if (s.userId) staffMap.set(s.userId, s.name);
  }
  const resourceMap = new Map(catalog.resources.map((r) => [r.id, r.name]));

  return slots.map((slot) => ({
    ...slot,
    staffName: slot.staffName ?? (slot.staffId ? staffMap.get(slot.staffId) ?? null : null),
    resourceName:
      slot.resourceName ?? (slot.resourceId ? resourceMap.get(slot.resourceId) ?? null : null),
  }));
}

export function mergeBookingDetail(base: BookingRecord, fresh: BookingRecord): BookingRecord {
  return {
    ...base,
    ...fresh,
    customerId: fresh.customerId || base.customerId,
    customerName: fresh.customerName || base.customerName,
    serviceName: fresh.serviceName || base.serviceName,
    outletName: fresh.outletName || base.outletName,
    staffName: fresh.staffName ?? base.staffName,
    resourceName: fresh.resourceName ?? base.resourceName,
    paymentState: fresh.paymentState !== "unknown" ? fresh.paymentState : base.paymentState,
  };
}

export function resolveFavcrmConnection(listPayload: unknown): ConnectionResolution {
  const obj = asRecord(listPayload);
  const rows = Array.isArray(obj?.connections) ? (obj.connections as McpConnectionSummary[]) : [];
  const candidates = rows.filter((c) => c && c.status !== "revoked");
  if (candidates.length === 0) {
    return { state: "unconnected", connection: null };
  }
  const active = candidates.find((c) => c.status === "active" && !c.needs_review);
  if (active) {
    if (!Array.isArray(active.oauth_scopes) || !active.oauth_scopes.includes("bookings:read")) {
      return { state: "scope_missing", connection: active };
    }
    return { state: "active", connection: active };
  }
  const needsReview = candidates.find((c) => c.status === "needs_review" || c.needs_review);
  if (needsReview) {
    return { state: "needs_review", connection: needsReview };
  }
  const expired = candidates.find((c) => c.status === "auth_expired");
  if (expired) {
    return { state: "auth_expired", connection: expired };
  }
  const pending = candidates.find((c) => c.status === "pending_oauth");
  if (pending) {
    return { state: "pending_oauth", connection: pending };
  }
  return { state: "unconnected", connection: null };
}

export interface BookingsProviderAdapter {
  inspectConnection(): Promise<ConnectionResolution>;
  startConnect(section: "today" | "schedule" | "bookings" | "services" | "packages" | "resources", connectionId?: string | null): Promise<{ started: boolean; connected?: boolean; connection_id?: string | null }>;
  listOutlets(conn: McpConnectionSummary): Promise<OutletItem[]>;
  listBookings(conn: McpConnectionSummary, opts?: { status?: string; limit?: number; cursor?: string }): Promise<BookingListResult>;
  listConfirmationQueue(conn: McpConnectionSummary, outletId: string, localDate: string): Promise<ConfirmationQueueResult>;
  getBookingDetail(conn: McpConnectionSummary, bookingId: string): Promise<BookingRecord | null>;
  getBookingPaymentSummary(conn: McpConnectionSummary, bookingId: string): Promise<BookingPaymentSummary>;
  listServices(conn: McpConnectionSummary): Promise<ServiceItem[]>;
  listPackages(conn: McpConnectionSummary): Promise<ServicePackageItem[]>;
  listStaff(conn: McpConnectionSummary): Promise<StaffMemberItem[]>;
  listResources(conn: McpConnectionSummary): Promise<ResourceItem[]>;
  getAvailableSlots(conn: McpConnectionSummary, input: { serviceId: string; bookingDate: string; outletId?: string }): Promise<AvailableSlot[]>;
  searchCustomers(conn: McpConnectionSummary, query: string): Promise<CustomerLookupItem[]>;
  createBooking(conn: McpConnectionSummary, input: { customerId: string; serviceId: string; outletId: string; scheduleId: string; bookingDate: string; startTime: string; endTime: string; staffId?: string | null; resourceId?: string | null; notes?: string }): Promise<{ status: string; bookingId?: string }>;
  rescheduleBooking(conn: McpConnectionSummary, input: { bookingId: string; bookingDate: string; startTime: string; endTime: string; scheduleId: string }): Promise<{ status: string }>;
  previewCancellation(conn: McpConnectionSummary, bookingId: string, paid: boolean): Promise<CancellationPreview>;
  executeCancellation(conn: McpConnectionSummary, input: { bookingId: string; previewToken: string; paid: boolean; refundMethod?: "manual" | "account_credit"; refundAmountMinor?: number; currency?: string }): Promise<{ status: string }>;
}

export function createFavcrmMcpAdapter(callHost: HostCall): BookingsProviderAdapter {
  const runRead = async (
    conn: McpConnectionSummary,
    toolName: string,
    args: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> => {
    const raw = await callHost("mcp.call", {
      connection_id: conn.id,
      tool_name: "execute_tool",
      arguments: { toolName, arguments: args },
      expected_revision: conn.revision,
    });
    const unwrapped = unwrapMcpToolResult(raw);
    return asRecord(unwrapped.data) ?? unwrapped;
  };

  const runWrite = async (
    conn: McpConnectionSummary,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    const idempotencyKey = nextIdempotencyKey("bk");
    const raw = await callHost(
      "mcp.write",
      {
        connection_id: conn.id,
        tool_name: "request_action",
        arguments: { toolName, arguments: args, idempotencyKey },
        expected_revision: conn.revision,
        idempotency_key: idempotencyKey,
      },
      { keepAliveOnForbidden: true },
    );
    const unwrapped = unwrapMcpToolResult(raw);
    return asRecord(unwrapped.data) ?? unwrapped;
  };

  return {
    async inspectConnection() {
      const listed = await callHost("mcp.connections.list", {
        endpoint_url: FAVCRM_PUBLIC_MCP_ENDPOINT,
      });
      return resolveFavcrmConnection(listed);
    },

    async startConnect(section, _connectionId) {
      const payload = {
        endpoint_url: FAVCRM_PUBLIC_MCP_ENDPOINT,
        name: FAVCRM_CONNECTION_NAME,
        required_scopes: [...FAVCRM_BOOKING_SCOPES],
        section,
      };
      const res = await callHost("mcp.connect", payload, { keepAliveOnForbidden: true });
      const obj = asRecord(res);
      return {
        started: obj?.started === true,
        connected: obj?.connected === true,
        connection_id: asNullableString(obj?.connection_id),
      };
    },

    async listOutlets(conn) {
      const data = await runRead(conn, "list_outlets", {});
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.outlets) ? data.outlets : [];
      return items
        .map((row): OutletItem | null => {
          const r = asRecord(row);
          if (!r || typeof r.id !== "string") return null;
          return {
            id: r.id,
            name: asString(r.name, r.id),
            timezone: asString(r.timezone, "Asia/Hong_Kong"),
            address: asNullableString(r.address),
            active: r.active !== false,
          };
        })
        .filter((x): x is OutletItem => x !== null);
    },

    async listBookings(conn, opts = {}) {
      const data = await runRead(conn, "list_bookings", {
        limit: opts.limit ?? 30,
        ...(opts.status && opts.status !== "all" ? { status: opts.status } : {}),
        ...(opts.cursor ? { cursor: opts.cursor } : {}),
      });
      const rawItems = Array.isArray(data.items) ? data.items : Array.isArray(data.bookings) ? data.bookings : [];
      return {
        items: rawItems.map(mapBooking).filter((x): x is BookingRecord => x !== null),
        total: typeof data.total === "number" ? data.total : null,
        nextCursor: asNullableString(data.nextCursor ?? data.next_cursor),
      };
    },

    async listConfirmationQueue(conn, outletId, localDate) {
      const data = await runRead(conn, "list_outlet_bookings_needing_confirmation", {
        outlet: { id: outletId },
        localDate,
      });
      const rawItems = Array.isArray(data.items) ? data.items : [];
      return {
        outletId: asString(data.outletId, outletId),
        localDate: asString(data.localDate, localDate),
        matchedCount: asNumber(data.matchedCount, rawItems.length),
        nextCursor: asNullableString(data.nextCursor),
        items: rawItems
          .map((item) => {
            const r = asRecord(item);
            if (!r || typeof r.id !== "string") return null;
            return {
              id: r.id,
              status: normalizeBookingStatus(r.status),
              bookingDate: asString(r.bookingDate, localDate),
              startTime: asString(r.startTime),
            };
          })
          .filter((x): x is ConfirmationQueueResult["items"][number] => x !== null),
      };
    },

    async getBookingDetail(conn, bookingId) {
      const data = await runRead(conn, "get_booking_detail", { bookingId });
      return mapBooking(data.booking ?? data);
    },

    async getBookingPaymentSummary(conn, bookingId) {
      const data = await runRead(conn, "get_booking_payment_summary", { bookingId });
      const paidMinor = toMinorUnits(data.paidMinor, data.paidAmount ?? data.paid);
      const outstandingMinor = toMinorUnits(data.outstandingMinor, data.outstandingAmount ?? data.outstanding);
      const hasExplicitTotal = hasField(data, "totalMinor", "totalAmount", "total");
      const totalMinor = hasExplicitTotal
        ? toMinorUnits(data.totalMinor, data.totalAmount ?? data.total)
        : paidMinor + outstandingMinor;
      const refundedMinor = toMinorUnits(data.refundedMinor, data.refundedAmount ?? data.refunded);
      return {
        bookingId,
        status: normalizePaymentState(data.status, paidMinor, outstandingMinor, true),
        totalMinor,
        paidMinor,
        outstandingMinor,
        refundedMinor,
        currency: asString(data.currency, "HKD"),
        hasGatewayActivity: data.hasGatewayActivity === true || paidMinor > 0 || refundedMinor > 0,
      };
    },

    async listServices(conn) {
      const data = await runRead(conn, "list_services", {});
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.services) ? data.services : [];
      return items
        .map((row): ServiceItem | null => {
          const r = asRecord(row);
          if (!r || typeof r.id !== "string") return null;
          return {
            id: r.id,
            name: asString(r.name, r.id),
            durationMinutes: asNumber(r.durationMinutes ?? r.duration, 60),
            bufferMinutes: asNumber(r.bufferMinutes, 0),
            priceMinor: toMinorUnits(r.priceMinor, r.price),
            currency: asString(r.currency, "HKD"),
            capacity: asNumber(r.capacity, 1),
            advanceNoticeMinutes: asNumber(r.advanceNoticeMinutes, 60),
            active: typeof r.status === "string" ? r.status === "active" : r.active !== false,
            description: asNullableString(r.description),
          };
        })
        .filter((x): x is ServiceItem => x !== null);
    },

    async listPackages(conn) {
      try {
        const data = await runRead(conn, "list_service_packages", {});
        const items = Array.isArray(data.items) ? data.items : Array.isArray(data.packages) ? data.packages : [];
        return items
          .map((row): ServicePackageItem | null => {
            const r = asRecord(row);
            if (!r || typeof r.id !== "string") return null;
            return {
              id: r.id,
              name: asString(r.name, r.id),
              sessionCount: asNumber(r.sessionCount ?? r.sessions, 1),
              validityDays: typeof r.validityDays === "number" ? r.validityDays : null,
              priceMinor: toMinorUnits(r.priceMinor, r.price),
              currency: asString(r.currency, "HKD"),
              includedServices: Array.isArray(r.includedServices)
                ? r.includedServices.filter((s): s is string => typeof s === "string")
                : [],
              activeRedemptions: asNumber(r.activeRedemptions, 0),
              active: r.active !== false,
            };
          })
          .filter((x): x is ServicePackageItem => x !== null);
      } catch {
        return [];
      }
    },

    async listStaff(conn) {
      const data = await runRead(conn, "list_staff", {});
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.staff) ? data.staff : [];
      return items
        .map((row): StaffMemberItem | null => {
          const r = asRecord(row);
          if (!r || typeof r.id !== "string") return null;
          return {
            id: r.id,
            userId: asNullableString(r.userId),
            name: asString(r.name, r.id),
            outletName: asNullableString(r.outletName),
            active: r.active !== false,
          };
        })
        .filter((x): x is StaffMemberItem => x !== null);
    },

    async listResources(conn) {
      const data = await runRead(conn, "list_resources", {});
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.resources) ? data.resources : [];
      return items
        .map((row): ResourceItem | null => {
          const r = asRecord(row);
          if (!r || typeof r.id !== "string") return null;
          return {
            id: r.id,
            name: asString(r.name, r.id),
            kind: asString(r.kind, "Room"),
            outletName: asNullableString(r.outletName),
            capacity: asNumber(r.capacity, 1),
            active: r.active !== false,
          };
        })
        .filter((x): x is ResourceItem => x !== null);
    },

    async getAvailableSlots(conn, input) {
      const data = await runRead(conn, "get_available_slots", {
        serviceId: input.serviceId,
        date: input.bookingDate,
      });
      const items = Array.isArray(data.slots) ? data.slots : Array.isArray(data.items) ? data.items : [];
      return items
        .map((row): AvailableSlot | null => {
          const r = asRecord(row);
          if (!r || typeof r.startTime !== "string") return null;
          return {
            scheduleId: asString(r.scheduleId, "sch_default"),
            bookingDate: asString(r.date ?? r.bookingDate, input.bookingDate),
            startTime: r.startTime,
            endTime: asString(r.endTime),
            remainingCapacity: asNumber(r.availableSpots ?? r.remainingCapacity, 1),
            staffId: asNullableString(r.staffId),
            staffName: asNullableString(r.staffName),
            resourceId: asNullableString(r.resourceId),
            resourceName: asNullableString(r.resourceName),
          };
        })
        .filter((x): x is AvailableSlot => x !== null);
    },

    async searchCustomers(conn, query) {
      const trimmed = query.trim();
      const data = await runRead(conn, "search_members", {
        ...(trimmed ? { search: trimmed } : {}),
        limit: 15,
      });
      const items = Array.isArray(data.items) ? data.items : Array.isArray(data.members) ? data.members : [];
      return items
        .map((row): CustomerLookupItem | null => {
          const r = asRecord(row);
          if (!r || typeof r.id !== "string") return null;
          if (typeof r.type === "string" && r.type !== "individual") return null;
          return {
            id: r.id,
            name: asString(r.name ?? r.displayName, r.id),
            label:
              asNullableString(r.memberCode ?? r.memberNumber ?? r.phone ?? r.email ?? r.label) ??
              undefined,
          };
        })
        .filter((x): x is CustomerLookupItem => x !== null);
    },

    async createBooking(conn, input) {
      const data = await runWrite(conn, "create_booking", {
        outletId: input.outletId,
        serviceId: input.serviceId,
        accountId: input.customerId,
        scheduleId: input.scheduleId,
        bookingDate: input.bookingDate,
        startTime: input.startTime,
        endTime: input.endTime,
        ...(input.staffId ? { staffId: input.staffId } : {}),
        ...(input.resourceId ? { resourceId: input.resourceId } : {}),
      });
      return {
        status: asString(data.status, "executed"),
        bookingId: asNullableString(data.bookingId ?? data.id) ?? undefined,
      };
    },

    async rescheduleBooking(conn, input) {
      const data = await runWrite(conn, "reschedule_booking", {
        bookingId: input.bookingId,
        scheduleId: input.scheduleId,
        bookingDate: input.bookingDate,
        startTime: input.startTime,
        endTime: input.endTime,
      });
      return { status: asString(data.status, "executed") };
    },

    async previewCancellation(conn, bookingId, paid) {
      const op = paid ? "preview_paid_booking_cancellation" : "preview_booking_cancellation";
      const data = await runRead(conn, op, { bookingId });
      const token = asString(data.previewToken);
      if (!paid && !token) throw new Error("Provider did not return a cancellation preview token");
      const allowedMethods = Array.isArray(data.allowedMethods)
        ? data.allowedMethods.filter(
            (m): m is "manual" | "account_credit" => m === "manual" || m === "account_credit",
          )
        : undefined;
      return {
        bookingId,
        previewToken: token,
        customerName: asString(data.customerName),
        serviceName: asString(data.serviceName),
        outletName: asString(data.outletName),
        bookingDate: asString(data.bookingDate),
        startTime: asString(data.startTime),
        refundMinor: toMinorUnits(data.refundAmountMinor ?? data.refundMinor, data.refundAmount),
        currency: asString(data.currency, "HKD"),
        paidBlocking: paid && data.requiresDashboard === true,
        ...(allowedMethods && allowedMethods.length > 0 ? { allowedMethods } : {}),
      };
    },

    async executeCancellation(conn, input) {
      const op = input.paid ? "request_paid_booking_cancellation" : "cancel_booking";
      const args = input.paid
        ? {
            bookingId: input.bookingId,
            refundMethod: input.refundMethod ?? "manual",
            refundAmountMinor: input.refundAmountMinor ?? 0,
            currency: input.currency ?? "HKD",
          }
        : {
            bookingId: input.bookingId,
            previewToken: input.previewToken,
          };
      const data = await runWrite(conn, op, args);
      return { status: asString(data.status, "executed") };
    },
  };
}
