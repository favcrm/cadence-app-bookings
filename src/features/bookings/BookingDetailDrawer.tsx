import {
  Button,
  ConfirmDialog,
  Detail,
  DrawerShell,
  ErrorNotice,
  Field,
  Loading,
  Notice,
  Select,
} from "@cadence/screen-ui";
import { useEffect, useState } from "react";
import { useUnsavedEdits } from "../../bridge/leave";
import {
  formatMoneyMinor,
  mergeBookingDetail,
  type BookingsProviderAdapter,
} from "../../domain/favcrm-mcp-adapter";
import type {
  AvailableSlot,
  BookingPaymentSummary,
  BookingRecord,
  CancellationPreview,
  McpConnectionSummary,
} from "../../domain/types";
import { useLocale } from "./locale";
import { BookingStatusPill, PaymentStatusPill } from "./uiParts";

export function BookingDetailDrawer({
  adapter,
  connection,
  booking,
  canWrite,
  onClose,
  onUpdated,
}: {
  adapter: BookingsProviderAdapter;
  connection: McpConnectionSummary;
  booking: BookingRecord;
  canWrite: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [tab, setTab] = useState("summary");
  const [detail, setDetail] = useState<BookingRecord>(booking);
  const [payment, setPayment] = useState<BookingPaymentSummary | null>(null);
  const [loadingSub, setLoadingSub] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const [rescheduling, setRescheduling] = useState(false);
  const [targetDate, setTargetDate] = useState(booking.bookingDate);
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlotKey, setSelectedSlotKey] = useState("");
  const [busyWrite, setBusyWrite] = useState(false);

  const [cancelPreview, setCancelPreview] = useState<CancellationPreview | null>(null);
  const [cancelPaid, setCancelPaid] = useState(false);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  useUnsavedEdits(
    { rescheduling: false, targetDate: booking.bookingDate, selectedSlotKey: "" },
    { rescheduling, targetDate, selectedSlotKey },
  );

  useEffect(() => {
    let active = true;
    setDetail(booking);
    setTargetDate(booking.bookingDate);
    setRescheduling(false);
    setSelectedSlotKey("");
    setActionErr(null);
    setLoadingSub(true);
    Promise.all([
      adapter.getBookingDetail(connection, booking.id).catch(() => null),
      adapter.getBookingPaymentSummary(connection, booking.id).catch(() => null),
    ])
      .then(([d, p]) => {
        if (!active) return;
        if (d) setDetail((prev) => mergeBookingDetail(prev, d));
        if (p) setPayment(p);
      })
      .finally(() => {
        if (active) setLoadingSub(false);
      });
    return () => {
      active = false;
    };
  }, [adapter, connection, booking]);

  const hasPaymentActivity =
    (payment ? payment.hasGatewayActivity || payment.paidMinor > 0 || payment.refundedMinor > 0 : detail.paidMinor > 0);
  const canReschedule =
    canWrite &&
    (detail.status === "pending" || detail.status === "confirmed") &&
    !hasPaymentActivity &&
    !detail.multiService;
  const canCancel = canWrite && detail.status !== "cancelled" && detail.status !== "completed";

  async function loadRescheduleSlots() {
    setActionErr(null);
    setLoadingSlots(true);
    try {
      const next = await adapter.getAvailableSlots(connection, {
        serviceId: detail.serviceId,
        bookingDate: targetDate,
        outletId: detail.outletId,
      });
      setSlots(next);
      setSelectedSlotKey(next[0] ? `${next[0].bookingDate}|${next[0].startTime}|${next[0].endTime}|${next[0].scheduleId}` : "");
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to load available slots.");
    } finally {
      setLoadingSlots(false);
    }
  }

  async function submitReschedule() {
    if (!selectedSlotKey) {
      setActionErr(t("form.errSlot"));
      return;
    }
    const [bookingDate, startTime, endTime, scheduleId] = selectedSlotKey.split("|");
    if (!bookingDate || !startTime || !endTime || !scheduleId) {
      setActionErr(t("form.errSlot"));
      return;
    }
    setBusyWrite(true);
    setActionErr(null);
    try {
      await adapter.rescheduleBooking(connection, {
        bookingId: detail.id,
        bookingDate,
        startTime,
        endTime,
        scheduleId,
      });
      setRescheduling(false);
      await onUpdated();
      onClose();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Reschedule failed.");
    } finally {
      setBusyWrite(false);
    }
  }

  async function startCancelPreview() {
    setActionErr(null);
    setCancelErr(null);
    setCancelPending(true);
    const paid = hasPaymentActivity;
    setCancelPaid(paid);
    try {
      const preview = await adapter.previewCancellation(connection, detail.id, paid);
      setCancelPreview(preview);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Cancellation preview unavailable.");
    } finally {
      setCancelPending(false);
    }
  }

  async function confirmCancellation() {
    if (!cancelPreview) return;
    setCancelPending(true);
    setCancelErr(null);
    try {
      await adapter.executeCancellation(connection, {
        bookingId: detail.id,
        previewToken: cancelPreview.previewToken,
        paid: cancelPaid,
        refundMethod: cancelPreview.allowedMethods?.[0] ?? "manual",
        refundAmountMinor: cancelPreview.refundMinor,
        currency: cancelPreview.currency,
      });
      setCancelPreview(null);
      await onUpdated();
      onClose();
    } catch (err) {
      setCancelErr(err instanceof Error ? err.message : "Cancellation failed.");
    } finally {
      setCancelPending(false);
    }
  }

  const slotOptions = slots.map((slot) => {
    const key = `${slot.bookingDate}|${slot.startTime}|${slot.endTime}|${slot.scheduleId}`;
    const who = slot.staffName ? ` · ${slot.staffName}` : "";
    return {
      value: key,
      label: `${slot.startTime}–${slot.endTime}${who} (${slot.remainingCapacity})`,
    };
  });

  return (
    <>
      <DrawerShell
        kind="booking"
        label={detail.reference}
        title={detail.customerName || detail.reference}
        subtitle={`${detail.serviceName || "—"} · ${detail.bookingDate} ${detail.startTime}`}
        pills={
          <div className="bk-actions">
            <BookingStatusPill status={detail.status} />
            <PaymentStatusPill state={payment?.status ?? detail.paymentState} />
          </div>
        }
        warning={actionErr}
        tab={rescheduling ? "reschedule" : tab}
        onTab={rescheduling ? undefined : setTab}
        tabs={
          rescheduling
            ? [
                {
                  id: "reschedule",
                  label: t("drawer.reschedule"),
                  panel: (
                    <form
                      id="bk-reschedule-form"
                      noValidate
                      className="s-form-stack"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submitReschedule();
                      }}
                    >
                      <div className="s-form-inline">
                        <Field label={t("drawer.rescheduleDate")} required>
                          {(props) => (
                            <input
                              {...props}
                              className="field num"
                              type="date"
                              value={targetDate}
                              onChange={(e) => setTargetDate(e.target.value)}
                            />
                          )}
                        </Field>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={loadingSlots}
                          onClick={() => void loadRescheduleSlots()}
                        >
                          {t("drawer.findSlots")}
                        </Button>
                      </div>
                      <Field label={t("form.slotSelect")} required error={actionErr}>
                        {(props) => (
                          <Select
                            id={props.id}
                            value={selectedSlotKey}
                            onChange={setSelectedSlotKey}
                            options={slotOptions}
                            placeholder={t("form.slotSelect")}
                            full
                          />
                        )}
                      </Field>
                      {actionErr && <ErrorNotice>{actionErr}</ErrorNotice>}
                    </form>
                  ),
                },
              ]
            : [
                {
                  id: "summary",
                  label: t("drawer.tabSummary"),
                  panel: (
                    <div className="s-form-stack">
                      {loadingSub && <Loading>{t("app.loading")}</Loading>}
                      <Detail
                        label={detail.reference}
                        items={[
                          { key: "ref", term: t("col.reference"), value: <span className="num">{detail.reference}</span> },
                          {
                            key: "time",
                            term: t("col.time"),
                            value: (
                              <span className="num">
                                {detail.bookingDate} {detail.startTime}–{detail.endTime} ({detail.timezone})
                              </span>
                            ),
                          },
                          { key: "service", term: t("col.service"), value: detail.serviceName || "—" },
                          { key: "outlet", term: t("col.outlet"), value: detail.outletName || "—" },
                          {
                            key: "assignee",
                            term: t("col.assignee"),
                            value:
                              [detail.staffName, detail.resourceName].filter(Boolean).join(" / ") || "—",
                          },
                        ]}
                      />
                      {hasPaymentActivity && detail.status !== "cancelled" && (
                        <Notice>{t("drawer.paidRescheduleNote")}</Notice>
                      )}
                    </div>
                  ),
                },
                {
                  id: "payment",
                  label: t("drawer.tabPayment"),
                  panel: (
                    <div className="s-form-stack">
                      <Detail
                        label={t("drawer.tabPayment")}
                        items={[
                          {
                            key: "total",
                            term: t("drawer.totalAmount"),
                            value: (
                              <span className="num">
                                {formatMoneyMinor(
                                  payment?.totalMinor ?? detail.priceMinor,
                                  payment?.currency ?? detail.currency,
                                )}
                              </span>
                            ),
                          },
                          {
                            key: "paid",
                            term: t("drawer.paidAmount"),
                            value: (
                              <span className="num">
                                {formatMoneyMinor(
                                  payment?.paidMinor ?? detail.paidMinor,
                                  payment?.currency ?? detail.currency,
                                )}
                              </span>
                            ),
                          },
                          {
                            key: "outstanding",
                            term: t("drawer.outstandingAmount"),
                            value: (
                              <span className="num">
                                {formatMoneyMinor(
                                  payment?.outstandingMinor ?? detail.outstandingMinor,
                                  payment?.currency ?? detail.currency,
                                )}
                              </span>
                            ),
                          },
                          {
                            key: "refunded",
                            term: t("drawer.refundedAmount"),
                            value: (
                              <span className="num">
                                {formatMoneyMinor(
                                  payment?.refundedMinor ?? detail.refundedMinor,
                                  payment?.currency ?? detail.currency,
                                )}
                              </span>
                            ),
                          },
                        ]}
                      />
                      <p className="s-note-muted">{t("drawer.paymentLedgerNote")}</p>
                    </div>
                  ),
                },
                {
                  id: "history",
                  label: t("drawer.tabHistory"),
                  panel: (
                    <Detail
                      label={t("drawer.tabHistory")}
                      items={[
                        { key: "notes", term: t("drawer.notes"), value: detail.notes ?? t("drawer.noNotes") },
                      ]}
                    />
                  ),
                },
              ]
        }
        menu={
          !rescheduling && canCancel
            ? [
                {
                  key: "cancel",
                  label: t("drawer.cancelBooking"),
                  destructive: true,
                  disabled: cancelPending,
                  onSelect: () => void startCancelPreview(),
                },
              ]
            : undefined
        }
        secondary={
          rescheduling ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busyWrite}
              onClick={() => {
                setRescheduling(false);
                setActionErr(null);
              }}
            >
              {t("form.cancel")}
            </Button>
          ) : canReschedule ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setRescheduling(true);
                void loadRescheduleSlots();
              }}
            >
              {t("drawer.reschedule")}
            </Button>
          ) : undefined
        }
        primary={
          rescheduling ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={busyWrite}
              onClick={() => void submitReschedule()}
            >
              {t("drawer.applyReschedule")}
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={onClose}>
              {t("drawer.close")}
            </Button>
          )
        }
        note={!canWrite ? t("drawer.ownerOnlyWrite") : undefined}
        onClose={onClose}
      />

      {cancelPreview && (
        <ConfirmDialog
          title={t("drawer.cancelConfirmTitle")}
          body={t(cancelPaid ? "drawer.cancelConfirmPaid" : "drawer.cancelConfirmZero", {
            service: cancelPreview.serviceName,
            customer: cancelPreview.customerName,
            date: cancelPreview.bookingDate || detail.bookingDate,
            time: cancelPreview.startTime || detail.startTime,
            outlet: cancelPreview.outletName || detail.outletName,
            refund: formatMoneyMinor(cancelPreview.refundMinor, cancelPreview.currency),
          })}
          confirmLabel={t("drawer.cancelConfirmButton")}
          pending={cancelPending}
          error={cancelErr}
          onConfirm={() => void confirmCancellation()}
          onCancel={() => {
            setCancelPreview(null);
            setCancelErr(null);
          }}
        />
      )}
    </>
  );
}
