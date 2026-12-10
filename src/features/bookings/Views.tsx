import { Button, DataTable, EmptyState, Select } from "@cadence/screen-ui";
import { useState } from "react";
import { formatMoneyMinor } from "../../domain/favcrm-mcp-adapter";
import type {
  AvailableSlot,
  BookingRecord,
  BookingStatus,
  ConfirmationQueueResult,
  OutletItem,
  ResourceItem,
  ServiceItem,
  ServicePackageItem,
  StaffMemberItem,
} from "../../domain/types";
import { useLocale } from "./locale";
import { BookingStatusPill, ListPager, PaymentStatusPill, StatusPill } from "./uiParts";

export function TodayView({
  bookings,
  queue,
  outlets,
  outletFilter,
  onOutletFilter,
  onSelectBooking,
  onNewBooking,
  canWrite,
}: {
  bookings: BookingRecord[];
  queue: ConfirmationQueueResult | null;
  outlets: OutletItem[];
  outletFilter: string;
  onOutletFilter: (v: string) => void;
  onSelectBooking: (booking: BookingRecord) => void;
  onNewBooking: () => void;
  canWrite: boolean;
}) {
  const { t } = useLocale();
  const [statusFilter, setStatusFilter] = useState<"all" | BookingStatus>("all");

  const visible = bookings.filter((b) => {
    if (outletFilter !== "all" && b.outletId !== outletFilter) return false;
    if (statusFilter !== "all" && b.status !== statusFilter) return false;
    return true;
  });

  const hasPaymentStates = bookings.some((b) => b.paymentState !== "unknown");
  const pendingCount = queue?.matchedCount ?? bookings.filter((b) => b.status === "pending").length;
  const unpaidCount = bookings.filter(
    (b) => (b.paymentState === "unpaid" || b.paymentState === "partial") && b.status !== "cancelled",
  ).length;
  const reviewCount = bookings.filter(
    (b) => b.paymentState === "review" || b.status === "reconciling",
  ).length;
  const confirmedCount = bookings.filter((b) => b.status === "confirmed").length;
  const completedCount = bookings.filter((b) => b.status === "completed").length;

  return (
    <div className="s-list-region">
      <div className="s-kpi-strip" role="region" aria-label={t("nav.today")}>
        <div className="s-kpi-cell">
          <span className="s-kpi-label">{t("kpi.pendingConfirmation")}</span>
          <span className="s-kpi-value num">{pendingCount}</span>
        </div>
        <div className="s-kpi-cell">
          <span className="s-kpi-label">{t("kpi.todayTotal")}</span>
          <span className="s-kpi-value num">{bookings.length}</span>
        </div>
        <div className="s-kpi-cell">
          <span className="s-kpi-label">{t(hasPaymentStates ? "kpi.unpaid" : "kpi.confirmed")}</span>
          <span className="s-kpi-value num">{hasPaymentStates ? unpaidCount : confirmedCount}</span>
        </div>
        <div className="s-kpi-cell">
          <span className="s-kpi-label">{t(hasPaymentStates ? "kpi.needsReview" : "kpi.completed")}</span>
          <span className="s-kpi-value num">{hasPaymentStates ? reviewCount : completedCount}</span>
        </div>
      </div>

      <div className="s-toolbar">
        <Select
          size="sm"
          aria-label={t("app.outletLabel")}
          value={outletFilter}
          onChange={onOutletFilter}
          options={[
            { value: "all", label: t("app.allOutlets") },
            ...outlets.map((o) => ({ value: o.id, label: o.name })),
          ]}
        />
        <div className="s-chips" role="group" aria-label={t("col.status")}>
          {(["all", "pending", "confirmed", "completed"] as const).map((st) => (
            <button
              key={st}
              type="button"
              className="s-chip"
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
            >
              {t(`status.${st}`)}
            </button>
          ))}
        </div>
        {canWrite && (
          <Button variant="primary" size="sm" onClick={onNewBooking}>
            {t("app.newBooking")}
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState title={t("today.emptyQueue")} name="today-queue" />
      ) : (
        <DataTable
          label={t("today.queueHeading")}
          rows={visible}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "time",
              header: t("col.time"),
              cellClassName: "num",
              cell: (r) => `${r.bookingDate} ${r.startTime}`,
            },
            {
              key: "customer",
              header: t("col.customer"),
              cell: (r) => (
                <button type="button" className="s-row-link" onClick={() => onSelectBooking(r)}>
                  {r.customerName || r.reference}
                </button>
              ),
            },
            { key: "service", header: t("col.service"), cell: (r) => r.serviceName || "—" },
            { key: "outlet", header: t("col.outlet"), cell: (r) => r.outletName || "—" },
            {
              key: "payment",
              header: t("col.payment"),
              cell: (r) => <PaymentStatusPill state={r.paymentState} />,
            },
            {
              key: "status",
              header: t("col.status"),
              cell: (r) => <BookingStatusPill status={r.status} />,
            },
          ]}
        />
      )}
    </div>
  );
}

export function ScheduleView({
  bookings,
  slots,
  outlets,
  services,
  selectedDate,
  selectedOutletId,
  selectedServiceId,
  onChangeDate,
  onChangeOutlet,
  onChangeService,
  onSelectBooking,
  onBookSlot,
  canWrite,
}: {
  bookings: BookingRecord[];
  slots: AvailableSlot[];
  outlets: OutletItem[];
  services: ServiceItem[];
  selectedDate: string;
  selectedOutletId: string;
  selectedServiceId: string;
  onChangeDate: (d: string) => void;
  onChangeOutlet: (id: string) => void;
  onChangeService: (id: string) => void;
  onSelectBooking: (b: BookingRecord) => void;
  onBookSlot: (slot: AvailableSlot) => void;
  canWrite: boolean;
}) {
  const { t } = useLocale();
  const outlet = outlets.find((o) => o.id === selectedOutletId) ?? outlets[0];
  const tz = outlet?.timezone ?? "Asia/Hong_Kong";

  const dayBookings = bookings.filter(
    (b) => b.bookingDate === selectedDate && (!selectedOutletId || b.outletId === selectedOutletId),
  );

  const grouped = new Map<string, BookingRecord[]>();
  for (const row of dayBookings) {
    const label = row.staffName ?? row.resourceName ?? (row.outletName || t("app.allOutlets"));
    const list = grouped.get(label) ?? [];
    list.push(row);
    grouped.set(label, list);
  }

  return (
    <div className="s-list-region">
      <div className="s-toolbar">
        <input
          aria-label={t("schedule.dateLabel")}
          className="field num"
          style={{ height: 28, width: 155 }}
          type="date"
          value={selectedDate}
          onChange={(e) => onChangeDate(e.target.value)}
        />
        <Select
          size="sm"
          aria-label={t("app.outletLabel")}
          value={selectedOutletId}
          onChange={onChangeOutlet}
          options={outlets.map((o) => ({ value: o.id, label: o.name }))}
        />
        <Select
          size="sm"
          aria-label={t("form.serviceSelect")}
          value={selectedServiceId}
          onChange={onChangeService}
          options={services.map((s) => ({ value: s.id, label: s.name }))}
        />
        <span className="bk-subtitle">{t("schedule.timezoneNote", { tz })}</span>
      </div>

      {grouped.size === 0 && slots.length === 0 ? (
        <EmptyState title={t("schedule.empty")} name="schedule" />
      ) : (
        <div className="s-schedule-grid">
          {[...grouped.entries()].map(([groupName, rows]) => (
            <section key={groupName} className="s-schedule-col">
              <header className="s-schedule-col-head">
                <span>{groupName}</span>
                <span className="num">{rows.length}</span>
              </header>
              <div className="s-schedule-items">
                {rows.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className="s-slot-row"
                    onClick={() => onSelectBooking(row)}
                  >
                    <div>
                      <div className="num">
                        {row.startTime}–{row.endTime}
                      </div>
                      <div>
                        {row.customerName || row.reference} · {row.serviceName || "—"}
                      </div>
                    </div>
                    <BookingStatusPill status={row.status} />
                  </button>
                ))}
              </div>
            </section>
          ))}

          {slots.length > 0 && (
            <section className="s-schedule-col">
              <header className="s-schedule-col-head">
                <span>{t("schedule.openSlots")}</span>
                <span className="num">{slots.length}</span>
              </header>
              <div className="s-schedule-items">
                {slots.map((slot) => (
                  <button
                    key={`${slot.scheduleId}-${slot.startTime}-${slot.staffId ?? "any"}`}
                    type="button"
                    className="s-slot-row"
                    disabled={!canWrite}
                    onClick={() => canWrite && onBookSlot(slot)}
                  >
                    <div>
                      <div className="num">
                        {slot.startTime}–{slot.endTime}
                      </div>
                      <div>{slot.staffName ?? slot.resourceName ?? t("schedule.bookSlot")}</div>
                    </div>
                    <StatusPill tone="accent" label={t("unit.seats", { n: slot.remainingCapacity })} />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function BookingsListView({
  bookings,
  total,
  hasPrev,
  hasNext,
  outlets,
  canWrite,
  onPrev,
  onNext,
  onSelectBooking,
  onNewBooking,
}: {
  bookings: BookingRecord[];
  total: number | null;
  hasPrev: boolean;
  hasNext: boolean;
  outlets: OutletItem[];
  canWrite: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSelectBooking: (b: BookingRecord) => void;
  onNewBooking: () => void;
}) {
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const [outletId, setOutletId] = useState("all");
  const [status, setStatus] = useState<"all" | BookingStatus>("all");

  const q = search.trim().toLowerCase();
  const filtered = bookings.filter((b) => {
    if (outletId !== "all" && b.outletId !== outletId) return false;
    if (status !== "all" && b.status !== status) return false;
    if (
      q &&
      !b.customerName.toLowerCase().includes(q) &&
      !b.reference.toLowerCase().includes(q) &&
      !b.serviceName.toLowerCase().includes(q) &&
      !b.outletName.toLowerCase().includes(q) &&
      !(b.staffName ?? "").toLowerCase().includes(q) &&
      !(b.resourceName ?? "").toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="s-list-region">
      <div className="s-toolbar">
        <div className="s-toolbar-search">
          <input
            aria-label={t("app.searchLabel")}
            className="field"
            type="search"
            value={search}
            placeholder={t("app.searchPlaceholder")}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          size="sm"
          aria-label={t("app.outletLabel")}
          value={outletId}
          onChange={setOutletId}
          options={[
            { value: "all", label: t("app.allOutlets") },
            ...outlets.map((o) => ({ value: o.id, label: o.name })),
          ]}
        />
        <div className="s-chips">
          {(["all", "pending", "confirmed", "completed", "cancelled", "no_show"] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                className="s-chip"
                aria-pressed={status === st}
                onClick={() => setStatus(st)}
              >
                {t(`status.${st}`)}
              </button>
            ),
          )}
        </div>
        {canWrite && (
          <Button variant="primary" size="sm" onClick={onNewBooking}>
            {t("app.newBooking")}
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={t("bookings.empty")} name="bookings">
          {(search || outletId !== "all" || status !== "all") && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch("");
                setOutletId("all");
                setStatus("all");
              }}
            >
              {t("app.clearFilters")}
            </Button>
          )}
        </EmptyState>
      ) : (
        <DataTable
          label={t("nav.bookings")}
          rows={filtered}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "ref",
              header: t("col.reference"),
              cellClassName: "num",
              cell: (r) => (
                <button type="button" className="s-row-link" onClick={() => onSelectBooking(r)}>
                  {r.reference}
                </button>
              ),
            },
            {
              key: "time",
              header: t("col.time"),
              cellClassName: "num",
              cell: (r) => `${r.bookingDate} ${r.startTime}`,
            },
            {
              key: "customer",
              header: t("col.customer"),
              cell: (r) =>
                r.customerName ? (
                  <button type="button" className="s-row-link" onClick={() => onSelectBooking(r)}>
                    {r.customerName}
                  </button>
                ) : (
                  <span className="s-note-muted">—</span>
                ),
            },
            { key: "service", header: t("col.service"), cell: (r) => r.serviceName || "—" },
            {
              key: "assignee",
              header: t("col.assignee"),
              cell: (r) => [r.staffName, r.resourceName].filter(Boolean).join(" / ") || "—",
            },
            {
              key: "payment",
              header: t("col.payment"),
              cell: (r) => <PaymentStatusPill state={r.paymentState} />,
            },
            {
              key: "status",
              header: t("col.status"),
              cell: (r) => <BookingStatusPill status={r.status} />,
            },
          ]}
        />
      )}

      <ListPager
        count={filtered.length}
        total={total}
        hasPrev={hasPrev}
        hasNext={hasNext}
        onPrev={onPrev}
        onNext={onNext}
      />
    </div>
  );
}

export function ServicesView({ services }: { services: ServiceItem[] }) {
  const { t } = useLocale();
  const [onlyActive, setOnlyActive] = useState(false);
  const rows = onlyActive ? services.filter((s) => s.active) : services;

  return (
    <div className="s-list-region">
      <div className="s-toolbar">
        <div className="s-chips">
          <button
            type="button"
            className="s-chip"
            aria-pressed={!onlyActive}
            onClick={() => setOnlyActive(false)}
          >
            {t("status.all")}
          </button>
          <button
            type="button"
            className="s-chip"
            aria-pressed={onlyActive}
            onClick={() => setOnlyActive(true)}
          >
            {t("status.active")}
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={t("services.empty")} name="services" />
      ) : (
        <DataTable
          label={t("nav.services")}
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            { key: "name", header: t("col.service"), cell: (r) => r.name },
            {
              key: "duration",
              header: t("col.duration"),
              cellClassName: "num",
              cell: (r) => t("unit.minutes", { n: r.durationMinutes }),
            },
            {
              key: "price",
              header: t("col.price"),
              cellClassName: "num",
              cell: (r) => formatMoneyMinor(r.priceMinor, r.currency),
            },
            { key: "capacity", header: t("col.capacity"), cellClassName: "num", cell: (r) => r.capacity },
            {
              key: "notice",
              header: t("col.advanceNotice"),
              cellClassName: "num",
              cell: (r) => t("unit.minutes", { n: r.advanceNoticeMinutes }),
            },
            {
              key: "status",
              header: t("col.status"),
              cell: (r) => (
                <StatusPill tone={r.active ? "ok" : "neutral"} label={t(r.active ? "status.active" : "status.inactive")} />
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

export function PackagesView({ packages }: { packages: ServicePackageItem[] }) {
  const { t } = useLocale();
  return packages.length === 0 ? (
    <EmptyState title={t("packages.empty")} name="packages" />
  ) : (
    <DataTable
      label={t("nav.packages")}
      rows={packages}
      rowKey={(r) => r.id}
      columns={[
        { key: "name", header: t("nav.packages"), cell: (r) => r.name },
        { key: "sessions", header: t("col.sessions"), cellClassName: "num", cell: (r) => r.sessionCount },
        {
          key: "validity",
          header: t("col.validity"),
          cellClassName: "num",
          cell: (r) => (r.validityDays ? t("unit.days", { n: r.validityDays }) : t("unit.noExpiry")),
        },
        {
          key: "price",
          header: t("col.price"),
          cellClassName: "num",
          cell: (r) => formatMoneyMinor(r.priceMinor, r.currency),
        },
        {
          key: "redemptions",
          header: t("col.redemptions"),
          cellClassName: "num",
          cell: (r) => r.activeRedemptions,
        },
        {
          key: "status",
          header: t("col.status"),
          cell: (r) => (
            <StatusPill tone={r.active ? "ok" : "neutral"} label={t(r.active ? "status.active" : "status.inactive")} />
          ),
        },
      ]}
    />
  );
}

export function ResourcesView({
  staff,
  resources,
  outlets,
}: {
  staff: StaffMemberItem[];
  resources: ResourceItem[];
  outlets: OutletItem[];
}) {
  const { t } = useLocale();
  const [kind, setKind] = useState<"staff" | "resources" | "outlets">("staff");

  return (
    <div className="s-list-region">
      <div className="s-toolbar">
        <div className="s-chips">
          <button type="button" className="s-chip" aria-pressed={kind === "staff"} onClick={() => setKind("staff")}>
            {t("resources.tabStaff")}
          </button>
          <button
            type="button"
            className="s-chip"
            aria-pressed={kind === "resources"}
            onClick={() => setKind("resources")}
          >
            {t("resources.tabResources")}
          </button>
          <button type="button" className="s-chip" aria-pressed={kind === "outlets"} onClick={() => setKind("outlets")}>
            {t("resources.tabOutlets")}
          </button>
        </div>
      </div>

      {kind === "staff" &&
        (staff.length === 0 ? (
          <EmptyState title={t("resources.empty")} name="staff" />
        ) : (
          <DataTable
            label={t("resources.tabStaff")}
            rows={staff}
            rowKey={(r) => r.id}
            columns={[
              { key: "name", header: t("resources.tabStaff"), cell: (r) => r.name },
              { key: "outlet", header: t("col.outlet"), cell: (r) => r.outletName ?? "—" },
              {
                key: "status",
                header: t("col.status"),
                cell: (r) => (
                  <StatusPill tone={r.active ? "ok" : "neutral"} label={t(r.active ? "status.active" : "status.inactive")} />
                ),
              },
            ]}
          />
        ))}

      {kind === "resources" &&
        (resources.length === 0 ? (
          <EmptyState title={t("resources.empty")} name="resources" />
        ) : (
          <DataTable
            label={t("resources.tabResources")}
            rows={resources}
            rowKey={(r) => r.id}
            columns={[
              { key: "name", header: t("resources.tabResources"), cell: (r) => r.name },
              { key: "kind", header: t("col.kind"), cell: (r) => r.kind },
              { key: "outlet", header: t("col.outlet"), cell: (r) => r.outletName ?? "—" },
              { key: "capacity", header: t("col.capacity"), cellClassName: "num", cell: (r) => r.capacity },
              {
                key: "status",
                header: t("col.status"),
                cell: (r) => (
                  <StatusPill tone={r.active ? "ok" : "neutral"} label={t(r.active ? "status.active" : "status.inactive")} />
                ),
              },
            ]}
          />
        ))}

      {kind === "outlets" &&
        (outlets.length === 0 ? (
          <EmptyState title={t("resources.empty")} name="outlets" />
        ) : (
          <DataTable
            label={t("resources.tabOutlets")}
            rows={outlets}
            rowKey={(r) => r.id}
            columns={[
              { key: "name", header: t("col.outlet"), cell: (r) => r.name },
              { key: "tz", header: t("col.timezone"), cellClassName: "num", cell: (r) => r.timezone },
              {
                key: "status",
                header: t("col.status"),
                cell: (r) => (
                  <StatusPill tone={r.active ? "ok" : "neutral"} label={t(r.active ? "status.active" : "status.inactive")} />
                ),
              },
            ]}
          />
        ))}
    </div>
  );
}
