import { Button, ErrorNotice, Loading } from "@cadence/screen-ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clientFor } from "../../bridge/services";
import { scopeError, useCanvasReadOnly, useScope } from "../../bridge/scope";
import {
  createFavcrmMcpAdapter,
  enrichBookingsWithCatalog,
  enrichSlotsWithCatalog,
} from "../../domain/favcrm-mcp-adapter";
import type {
  AvailableSlot,
  BookingRecord,
  ConfirmationQueueResult,
  ConnectionResolution,
  OutletItem,
  ResourceItem,
  ServiceItem,
  ServicePackageItem,
  StaffMemberItem,
} from "../../domain/types";
import { BookingDetailDrawer } from "./BookingDetailDrawer";
import { BookingsLocaleProvider, useLocale } from "./locale";
import { NewBookingDrawer } from "./NewBookingDrawer";
import { ConnectionBanner } from "./uiParts";
import {
  BookingsListView,
  PackagesView,
  ResourcesView,
  ScheduleView,
  ServicesView,
  TodayView,
} from "./Views";
import "./bookings.css";

const HOST_PUSH_TIMEOUT_MS = 15000;

function initialLocale(): "en" | "zh-TW" {
  return typeof navigator !== "undefined" && /^zh\b/i.test(navigator.language ?? "")
    ? "zh-TW"
    : "en";
}

export default function BookingsScreen() {
  const snapshot = useScope();
  const locale = useRef<"en" | "zh-TW">(initialLocale());
  if (snapshot) locale.current = snapshot.presentationLocale;
  return (
    <BookingsLocaleProvider locale={locale.current}>
      <Mounted />
    </BookingsLocaleProvider>
  );
}

function Mounted() {
  const { t } = useLocale();
  const snapshot = useScope();
  const canvas = useCanvasReadOnly();
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    if (snapshot) return;
    const timer = setTimeout(() => setUnreachable(true), HOST_PUSH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [snapshot]);

  const adapter = useMemo(
    () => (snapshot ? createFavcrmMcpAdapter(clientFor(snapshot.scope)) : null),
    [snapshot?.scope.installId, snapshot?.scope.digest],
  );

  const [connState, setConnState] = useState<ConnectionResolution | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);

  const [outlets, setOutlets] = useState<OutletItem[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [totalBookings, setTotalBookings] = useState<number | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [queue, setQueue] = useState<ConfirmationQueueResult | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [packages, setPackages] = useState<ServicePackageItem[]>([]);
  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);

  const [outletFilter, setOutletFilter] = useState("all");
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduleOutletId, setScheduleOutletId] = useState("");
  const [scheduleServiceId, setScheduleServiceId] = useState("");
  const [scheduleSlots, setScheduleSlots] = useState<AvailableSlot[]>([]);

  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(null);
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const [newPrefill, setNewPrefill] = useState<{
    date?: string;
    startTime?: string;
    outletId?: string;
    serviceId?: string;
  } | null>(null);

  const refreshAll = useCallback(
    async (cursor?: string) => {
      if (!adapter) return;
      setBusy(true);
      setLoadErr(null);
      try {
        const resolved = await adapter.inspectConnection();
        setConnState(resolved);
        if (resolved.state !== "active" || !resolved.connection) return;
        const conn = resolved.connection;
        const [outletsList, bookingPage, servicesList, packagesList, staffList, resourcesList] =
          await Promise.all([
            adapter.listOutlets(conn),
            adapter.listBookings(conn, { limit: 30, cursor }),
            adapter.listServices(conn),
            adapter.listPackages(conn),
            adapter.listStaff(conn).catch(() => []),
            adapter.listResources(conn).catch(() => []),
          ]);
        setOutlets(outletsList);
        setBookings(
          enrichBookingsWithCatalog(bookingPage.items, {
            outlets: outletsList,
            services: servicesList,
            staff: staffList,
            resources: resourcesList,
          }),
        );
        setTotalBookings(bookingPage.total);
        setNextCursor(bookingPage.nextCursor);
        setServices(servicesList);
        setPackages(packagesList);
        setStaff(staffList);
        setResources(resourcesList);

        const defaultOutletId =
          outletFilter !== "all" ? outletFilter : outletsList[0]?.id ?? "";
        if (outletsList[0]) {
          const firstOutletId = outletsList[0].id;
          setScheduleOutletId((prev) => prev || firstOutletId);
        }
        if (servicesList[0]) {
          const firstServiceId = servicesList[0].id;
          setScheduleServiceId((prev) => prev || firstServiceId);
        }
        if (defaultOutletId) {
          const q = await adapter
            .listConfirmationQueue(conn, defaultOutletId, new Date().toISOString().slice(0, 10))
            .catch(() => null);
          setQueue(q);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to load Bookings.";
        setLoadErr(message);
        setConnState((prev) =>
          prev && prev.state === "active"
            ? prev
            : { state: "refused", connection: null, message },
        );
      } finally {
        setBusy(false);
      }
    },
    [adapter, outletFilter],
  );

  useEffect(() => {
    if (adapter) void refreshAll();
  }, [adapter]);

  useEffect(() => {
    if (
      !adapter ||
      connState?.state !== "active" ||
      !connState.connection ||
      !scheduleServiceId ||
      !scheduleDate
    ) {
      return;
    }
    let active = true;
    adapter
      .getAvailableSlots(connState.connection, {
        serviceId: scheduleServiceId,
        bookingDate: scheduleDate,
        outletId: scheduleOutletId || undefined,
      })
      .then((list) => {
        if (active) setScheduleSlots(list);
      })
      .catch(() => {
        if (active) setScheduleSlots([]);
      });
    return () => {
      active = false;
    };
  }, [adapter, connState, scheduleDate, scheduleOutletId, scheduleServiceId]);

  const enrichedScheduleSlots = useMemo(
    () => enrichSlotsWithCatalog(scheduleSlots, { staff, resources }),
    [scheduleSlots, staff, resources],
  );

  if (!snapshot) {
    const lost = scopeError();
    if (lost !== null) return <ErrorNotice>{lost}</ErrorNotice>;
    return unreachable ? (
      <ErrorNotice>{t("app.unreachable")}</ErrorNotice>
    ) : (
      <Loading>{t("app.loading")}</Loading>
    );
  }

  const { route, actions } = snapshot;
  const canConnect = !canvas && actions.includes("mcp.connect");
  const canWrite = !canvas && actions.includes("mcp.write");

  async function handleConnect(reconnectId?: string | null) {
    if (!adapter) return;
    setConnectBusy(true);
    setLoadErr(null);
    try {
      const res = await adapter.startConnect(route.section, reconnectId);
      if (res.connected) {
        await refreshAll();
      }
    } catch (err) {
      setLoadErr(err instanceof Error ? err.message : "Connection failed.");
    } finally {
      setConnectBusy(false);
    }
  }

  const section = route.section;
  const activeConnection = connState?.state === "active" ? connState.connection : null;

  return (
    <div className="app-outlet bk-root">
      <div className="bk-row-between">
        <div className="bk-header-meta">
          <h2 className="bk-title">{t(`nav.${section}`)}</h2>
          <span className="bk-subtitle">{t("app.poweredBy")}</span>
        </div>
        <div className="bk-actions">
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void refreshAll()}>
            {t("app.refresh")}
          </Button>
        </div>
      </div>

      {loadErr && activeConnection && <ErrorNotice>{loadErr}</ErrorNotice>}

      {!connState && busy && <Loading>{t("app.loading")}</Loading>}

      {connState && !activeConnection && (
        <ConnectionBanner
          resolution={connState}
          canConnect={canConnect}
          busy={connectBusy || busy}
          error={loadErr}
          onConnect={(id) => void handleConnect(id)}
          onRetry={() => void refreshAll()}
        />
      )}

      {activeConnection && section === "today" && (
        <TodayView
          bookings={bookings}
          queue={queue}
          outlets={outlets}
          outletFilter={outletFilter}
          onOutletFilter={setOutletFilter}
          onSelectBooking={setSelectedBooking}
          onNewBooking={() => {
            setNewPrefill(null);
            setNewBookingOpen(true);
          }}
          canWrite={canWrite}
        />
      )}

      {activeConnection && section === "schedule" && (
        <ScheduleView
          bookings={bookings}
          slots={enrichedScheduleSlots}
          outlets={outlets}
          services={services}
          selectedDate={scheduleDate}
          selectedOutletId={scheduleOutletId || outlets[0]?.id || ""}
          selectedServiceId={scheduleServiceId || services[0]?.id || ""}
          onChangeDate={setScheduleDate}
          onChangeOutlet={setScheduleOutletId}
          onChangeService={setScheduleServiceId}
          onSelectBooking={setSelectedBooking}
          onBookSlot={(slot) => {
            setNewPrefill({
              date: slot.bookingDate,
              startTime: slot.startTime,
              outletId: scheduleOutletId || outlets[0]?.id,
              serviceId: scheduleServiceId || services[0]?.id,
            });
            setNewBookingOpen(true);
          }}
          canWrite={canWrite}
        />
      )}

      {activeConnection && section === "bookings" && (
        <BookingsListView
          bookings={bookings}
          total={totalBookings}
          hasPrev={cursorStack.length > 0}
          hasNext={nextCursor !== null}
          outlets={outlets}
          canWrite={canWrite}
          onPrev={() => {
            const prev = [...cursorStack];
            const cursor = prev.pop();
            setCursorStack(prev);
            void refreshAll(cursor);
          }}
          onNext={() => {
            if (!nextCursor) return;
            setCursorStack((s) => [...s, undefined]);
            void refreshAll(nextCursor);
          }}
          onSelectBooking={setSelectedBooking}
          onNewBooking={() => {
            setNewPrefill(null);
            setNewBookingOpen(true);
          }}
        />
      )}

      {activeConnection && section === "services" && <ServicesView services={services} />}
      {activeConnection && section === "packages" && <PackagesView packages={packages} />}
      {activeConnection && section === "resources" && (
        <ResourcesView staff={staff} resources={resources} outlets={outlets} />
      )}

      {activeConnection && adapter && selectedBooking && (
        <BookingDetailDrawer
          adapter={adapter}
          connection={activeConnection}
          booking={selectedBooking}
          canWrite={canWrite}
          onClose={() => setSelectedBooking(null)}
          onUpdated={() => refreshAll()}
        />
      )}

      {activeConnection && adapter && newBookingOpen && (
        <NewBookingDrawer
          adapter={adapter}
          connection={activeConnection}
          outlets={outlets}
          services={services}
          prefill={newPrefill}
          onClose={() => setNewBookingOpen(false)}
          onCreated={() => refreshAll()}
        />
      )}
    </div>
  );
}
