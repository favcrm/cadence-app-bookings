import type {
  AvailableSlot,
  BookingListResult,
  BookingPaymentSummary,
  BookingRecord,
  CancellationPreview,
  ConfirmationQueueResult,
  ConnectionResolution,
  CustomerLookupItem,
  McpConnectionSummary,
  OutletItem,
  ResourceItem,
  ServiceItem,
  ServicePackageItem,
  StaffMemberItem,
} from "./types";
import type { BookingsProviderAdapter } from "./favcrm-mcp-adapter";

export const SYNTHETIC_CONNECTION: McpConnectionSummary = {
  id: "conn_mcp_demo_favcrm",
  name: "FavCRM (Synthetic Preview)",
  endpoint_url: "https://api.favcrm.io/mcp/oauth",
  status: "active",
  auth_kind: "oauth",
  visibility: "shared",
  oauth_issuer: "https://api.favcrm.io/oauth/workspace",
  oauth_scopes: [
    "bookings:read",
    "bookings:write",
    "bookings:cancel",
    "booking_payments:read",
    "contacts:read",
  ],
  revision: 1,
  needs_review: false,
  instructions_drifted: false,
  last_check_outcome: "ok",
  tools: [
    { name: "execute_tool", mode: "read", drifted: false, read_only: true },
    { name: "request_action", mode: "approval", drifted: false, read_only: false },
  ],
};

export const SYNTHETIC_OUTLETS: OutletItem[] = [
  { id: "out_central", name: "Central Studio", timezone: "Asia/Hong_Kong", address: "88 Queen's Road Central", active: true },
  { id: "out_kowloon", name: "Tsim Sha Tsui", timezone: "Asia/Hong_Kong", address: "18 Nathan Road", active: true },
];

export const SYNTHETIC_SERVICES: ServiceItem[] = [
  {
    id: "srv_consult",
    name: "1-on-1 Consultation",
    durationMinutes: 45,
    bufferMinutes: 15,
    priceMinor: 68000,
    currency: "HKD",
    capacity: 1,
    advanceNoticeMinutes: 120,
    active: true,
    description: "Initial assessment and tailored plan.",
  },
  {
    id: "srv_session",
    name: "Follow-up Session",
    durationMinutes: 60,
    bufferMinutes: 10,
    priceMinor: 92000,
    currency: "HKD",
    capacity: 1,
    advanceNoticeMinutes: 60,
    active: true,
    description: "Standard 60-minute practitioner session.",
  },
  {
    id: "srv_group",
    name: "Small Group Workshop",
    durationMinutes: 90,
    bufferMinutes: 15,
    priceMinor: 38000,
    currency: "HKD",
    capacity: 8,
    advanceNoticeMinutes: 240,
    active: true,
    description: "Guided group session capped at 8 seats.",
  },
];

export const SYNTHETIC_PACKAGES: ServicePackageItem[] = [
  {
    id: "pkg_5x",
    name: "5-Session Starter Pack",
    sessionCount: 5,
    validityDays: 180,
    priceMinor: 420000,
    currency: "HKD",
    includedServices: ["Follow-up Session"],
    activeRedemptions: 14,
    active: true,
  },
  {
    id: "pkg_10x",
    name: "10-Session Flex Pack",
    sessionCount: 10,
    validityDays: 365,
    priceMinor: 780000,
    currency: "HKD",
    includedServices: ["1-on-1 Consultation", "Follow-up Session"],
    activeRedemptions: 9,
    active: true,
  },
];

export const SYNTHETIC_STAFF: StaffMemberItem[] = [
  { id: "stf_mei", userId: "usr_mei", name: "Mei Lin", outletName: "Central Studio", active: true },
  { id: "stf_ken", userId: "usr_ken", name: "Kenji Sato", outletName: "Tsim Sha Tsui", active: true },
];

export const SYNTHETIC_RESOURCES: ResourceItem[] = [
  { id: "res_room_a", name: "Suite A", kind: "Room", outletName: "Central Studio", capacity: 1, active: true },
  { id: "res_studio_2", name: "Workshop Room 2", kind: "Studio", outletName: "Tsim Sha Tsui", capacity: 8, active: true },
];

export const SYNTHETIC_CUSTOMERS: CustomerLookupItem[] = [
  { id: "cust_01", name: "Ada Example", label: "Member #1042" },
  { id: "cust_02", name: "Benny Chan", label: "Member #1088" },
  { id: "cust_03", name: "Chloe Wong", label: "Member #1103" },
];

export function createSyntheticBookingsAdapter(): BookingsProviderAdapter {
  let bookings: BookingRecord[] = [
    {
      id: "bk_1001",
      reference: "BK-1001",
      bookingDate: "2026-12-10",
      startTime: "10:00",
      endTime: "10:45",
      timezone: "Asia/Hong_Kong",
      status: "pending",
      paymentState: "unpaid",
      priceMinor: 68000,
      paidMinor: 0,
      outstandingMinor: 68000,
      refundedMinor: 0,
      currency: "HKD",
      customerId: "cust_01",
      customerName: "Ada Example",
      serviceId: "srv_consult",
      serviceName: "1-on-1 Consultation",
      outletId: "out_central",
      outletName: "Central Studio",
      staffId: "stf_mei",
      staffName: "Mei Lin",
      resourceId: "res_room_a",
      resourceName: "Suite A",
      notes: "Requested quiet room if available.",
    },
    {
      id: "bk_1002",
      reference: "BK-1002",
      bookingDate: "2026-12-10",
      startTime: "14:00",
      endTime: "15:00",
      timezone: "Asia/Hong_Kong",
      status: "confirmed",
      paymentState: "paid",
      priceMinor: 92000,
      paidMinor: 92000,
      outstandingMinor: 0,
      refundedMinor: 0,
      currency: "HKD",
      customerId: "cust_02",
      customerName: "Benny Chan",
      serviceId: "srv_session",
      serviceName: "Follow-up Session",
      outletId: "out_kowloon",
      outletName: "Tsim Sha Tsui",
      staffId: "stf_ken",
      staffName: "Kenji Sato",
      resourceId: null,
      resourceName: null,
      notes: null,
    },
    {
      id: "bk_1003",
      reference: "BK-1003",
      bookingDate: "2026-12-11",
      startTime: "16:30",
      endTime: "18:00",
      timezone: "Asia/Hong_Kong",
      status: "confirmed",
      paymentState: "review",
      priceMinor: 38000,
      paidMinor: 0,
      outstandingMinor: 38000,
      refundedMinor: 0,
      currency: "HKD",
      customerId: "cust_03",
      customerName: "Chloe Wong",
      serviceId: "srv_group",
      serviceName: "Small Group Workshop",
      outletId: "out_kowloon",
      outletName: "Tsim Sha Tsui",
      staffId: "stf_ken",
      staffName: "Kenji Sato",
      resourceId: "res_studio_2",
      resourceName: "Workshop Room 2",
      notes: "Pending late checkout reconciliation.",
    },
  ];

  return {
    async inspectConnection(): Promise<ConnectionResolution> {
      return { state: "active", connection: SYNTHETIC_CONNECTION };
    },
    async startConnect() {
      return { started: false, connected: true, connection_id: SYNTHETIC_CONNECTION.id };
    },
    async listOutlets() {
      return SYNTHETIC_OUTLETS;
    },
    async listBookings(_conn, opts = {}): Promise<BookingListResult> {
      const items =
        opts.status && opts.status !== "all"
          ? bookings.filter((b) => b.status === opts.status)
          : bookings;
      return { items, total: items.length, nextCursor: null };
    },
    async listConfirmationQueue(_conn, outletId, localDate): Promise<ConfirmationQueueResult> {
      const matched = bookings.filter((b) => b.status === "pending" && b.outletId === outletId);
      return {
        outletId,
        localDate,
        matchedCount: matched.length,
        nextCursor: null,
        items: matched.map((b) => ({
          id: b.id,
          status: b.status,
          bookingDate: b.bookingDate,
          startTime: b.startTime,
        })),
      };
    },
    async getBookingDetail(_conn, bookingId) {
      return bookings.find((b) => b.id === bookingId) ?? null;
    },
    async getBookingPaymentSummary(_conn, bookingId): Promise<BookingPaymentSummary> {
      const row = bookings.find((b) => b.id === bookingId);
      if (!row) throw new Error("Booking not found");
      return {
        bookingId: row.id,
        status: row.paymentState,
        totalMinor: row.priceMinor,
        paidMinor: row.paidMinor,
        outstandingMinor: row.outstandingMinor,
        refundedMinor: row.refundedMinor,
        currency: row.currency,
        hasGatewayActivity: row.paidMinor > 0 || row.paymentState === "review",
      };
    },
    async listServices() {
      return SYNTHETIC_SERVICES;
    },
    async listPackages() {
      return SYNTHETIC_PACKAGES;
    },
    async listStaff() {
      return SYNTHETIC_STAFF;
    },
    async listResources() {
      return SYNTHETIC_RESOURCES;
    },
    async getAvailableSlots(_conn, input): Promise<AvailableSlot[]> {
      return [
        {
          scheduleId: "sch_1",
          bookingDate: input.bookingDate,
          startTime: "11:00",
          endTime: "11:45",
          remainingCapacity: 1,
          staffId: "stf_mei",
          staffName: "Mei Lin",
          resourceId: "res_room_a",
          resourceName: "Suite A",
        },
        {
          scheduleId: "sch_1",
          bookingDate: input.bookingDate,
          startTime: "15:30",
          endTime: "16:15",
          remainingCapacity: 1,
          staffId: "stf_ken",
          staffName: "Kenji Sato",
          resourceId: null,
          resourceName: null,
        },
      ];
    },
    async searchCustomers(_conn, query) {
      const q = query.trim().toLowerCase();
      return q
        ? SYNTHETIC_CUSTOMERS.filter((c) => c.name.toLowerCase().includes(q))
        : SYNTHETIC_CUSTOMERS;
    },
    async createBooking(_conn, input) {
      const service = SYNTHETIC_SERVICES.find((s) => s.id === input.serviceId) ?? SYNTHETIC_SERVICES[0]!;
      const outlet = SYNTHETIC_OUTLETS.find((o) => o.id === input.outletId) ?? SYNTHETIC_OUTLETS[0]!;
      const customer = SYNTHETIC_CUSTOMERS.find((c) => c.id === input.customerId) ?? SYNTHETIC_CUSTOMERS[0]!;
      const id = `bk_${bookings.length + 1001}`;
      bookings = [
        {
          id,
          reference: `BK-${bookings.length + 1001}`,
          bookingDate: input.bookingDate,
          startTime: input.startTime,
          endTime: input.endTime,
          timezone: outlet.timezone,
          status: "pending",
          paymentState: "unpaid",
          priceMinor: service.priceMinor,
          paidMinor: 0,
          outstandingMinor: service.priceMinor,
          refundedMinor: 0,
          currency: service.currency,
          customerId: customer.id,
          customerName: customer.name,
          serviceId: service.id,
          serviceName: service.name,
          outletId: outlet.id,
          outletName: outlet.name,
          staffId: input.staffId ?? null,
          staffName: SYNTHETIC_STAFF.find((s) => s.id === input.staffId)?.name ?? null,
          resourceId: input.resourceId ?? null,
          resourceName: SYNTHETIC_RESOURCES.find((r) => r.id === input.resourceId)?.name ?? null,
          notes: input.notes ?? null,
        },
        ...bookings,
      ];
      return { status: "executed", bookingId: id };
    },
    async rescheduleBooking(_conn, input) {
      bookings = bookings.map((b) =>
        b.id === input.bookingId
          ? { ...b, bookingDate: input.bookingDate, startTime: input.startTime, endTime: input.endTime }
          : b,
      );
      return { status: "executed" };
    },
    async previewCancellation(_conn, bookingId, paid): Promise<CancellationPreview> {
      const row = bookings.find((b) => b.id === bookingId);
      if (!row) throw new Error("Booking not found");
      return {
        bookingId,
        previewToken: `prev_${bookingId}`,
        customerName: row.customerName,
        serviceName: row.serviceName,
        outletName: row.outletName,
        bookingDate: row.bookingDate,
        startTime: row.startTime,
        refundMinor: paid ? row.paidMinor : 0,
        currency: row.currency,
        paidBlocking: false,
      };
    },
    async executeCancellation(_conn, input) {
      bookings = bookings.map((b) =>
        b.id === input.bookingId ? { ...b, status: "cancelled" } : b,
      );
      return { status: "executed" };
    },
  };
}
