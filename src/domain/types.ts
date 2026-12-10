export type McpConnectionStatus =
  | "unconnected"
  | "pending_oauth"
  | "active"
  | "scope_missing"
  | "auth_expired"
  | "needs_review"
  | "refused";

export interface McpToolInfo {
  name: string;
  mode: "off" | "approval" | "read";
  drifted: boolean;
  read_only: boolean;
}

export interface McpConnectionSummary {
  id: string;
  name: string;
  endpoint_url: string;
  status: "pending_oauth" | "active" | "auth_expired" | "needs_review" | "revoked";
  auth_kind: string;
  visibility: "shared" | "personal";
  oauth_issuer: string | null;
  oauth_scopes: string[];
  revision: number;
  needs_review: boolean;
  instructions_drifted: boolean;
  last_check_outcome: string | null;
  tools: McpToolInfo[];
}

export interface ConnectionResolution {
  state: McpConnectionStatus;
  connection: McpConnectionSummary | null;
  message?: string;
}

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no_show"
  | "reconciling";

export type PaymentState = "unknown" | "unpaid" | "paid" | "partial" | "refunded" | "review";

export interface BookingRecord {
  id: string;
  reference: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  status: BookingStatus;
  paymentState: PaymentState;
  priceMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  refundedMinor: number;
  currency: string;
  customerId: string;
  customerName: string;
  serviceId: string;
  serviceName: string;
  outletId: string;
  outletName: string;
  staffId: string | null;
  staffName: string | null;
  resourceId: string | null;
  resourceName: string | null;
  notes: string | null;
  multiService?: boolean;
}

export interface BookingPaymentSummary {
  bookingId: string;
  status: PaymentState;
  totalMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  refundedMinor: number;
  currency: string;
  hasGatewayActivity: boolean;
}

export interface OutletItem {
  id: string;
  name: string;
  timezone: string;
  address?: string | null;
  active: boolean;
}

export interface ServiceItem {
  id: string;
  name: string;
  durationMinutes: number;
  bufferMinutes: number;
  priceMinor: number;
  currency: string;
  capacity: number;
  advanceNoticeMinutes: number;
  active: boolean;
  description?: string | null;
}

export interface ServicePackageItem {
  id: string;
  name: string;
  sessionCount: number;
  validityDays: number | null;
  priceMinor: number;
  currency: string;
  includedServices: string[];
  activeRedemptions: number;
  active: boolean;
}

export interface StaffMemberItem {
  id: string;
  userId?: string | null;
  name: string;
  outletName: string | null;
  active: boolean;
}

export interface ResourceItem {
  id: string;
  name: string;
  kind: string;
  outletName: string | null;
  capacity: number;
  active: boolean;
}

export interface AvailableSlot {
  scheduleId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  remainingCapacity: number;
  staffId?: string | null;
  staffName?: string | null;
  resourceId?: string | null;
  resourceName?: string | null;
}

export interface CustomerLookupItem {
  id: string;
  name: string;
  label?: string;
}

export interface CancellationPreview {
  bookingId: string;
  previewToken: string;
  customerName: string;
  serviceName: string;
  outletName: string;
  bookingDate: string;
  startTime: string;
  refundMinor: number;
  currency: string;
  paidBlocking: boolean;
  allowedMethods?: Array<"manual" | "account_credit">;
}

export interface ConfirmationQueueResult {
  outletId: string;
  localDate: string;
  matchedCount: number;
  nextCursor: string | null;
  items: Array<{
    id: string;
    status: BookingStatus;
    bookingDate: string;
    startTime: string;
  }>;
}

export interface BookingListResult {
  items: BookingRecord[];
  total: number | null;
  nextCursor: string | null;
}
