import { Button, DrawerShell, ErrorNotice, Field, Notice, Select } from "@cadence/screen-ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useUnsavedEdits } from "../../bridge/leave";
import type { BookingsProviderAdapter } from "../../domain/favcrm-mcp-adapter";
import type {
  AvailableSlot,
  CustomerLookupItem,
  McpConnectionSummary,
  OutletItem,
  ServiceItem,
} from "../../domain/types";
import { useLocale } from "./locale";

export function NewBookingDrawer({
  adapter,
  connection,
  outlets,
  services,
  prefill,
  onClose,
  onCreated,
}: {
  adapter: BookingsProviderAdapter;
  connection: McpConnectionSummary;
  outlets: OutletItem[];
  services: ServiceItem[];
  prefill?: { date?: string; startTime?: string; outletId?: string; serviceId?: string } | null;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const { t } = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerLookupItem[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [outletId, setOutletId] = useState(prefill?.outletId ?? outlets[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(prefill?.serviceId ?? services[0]?.id ?? "");
  const [date, setDate] = useState(prefill?.date ?? todayStr);
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [slotKey, setSlotKey] = useState("");
  const [notes, setNotes] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [busySubmit, setBusySubmit] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  useUnsavedEdits(
    { customerId: "", outletId: outlets[0]?.id ?? "", serviceId: services[0]?.id ?? "", slotKey: "", notes: "" },
    { customerId, outletId, serviceId, slotKey, notes },
  );

  useEffect(() => {
    let active = true;
    adapter
      .searchCustomers(connection, "")
      .then((list) => {
        if (!active) return;
        setCustomers(list);
        if (list[0] && !customerId) setCustomerId(list[0].id);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [adapter, connection]);

  async function runCustomerSearch() {
    try {
      const list = await adapter.searchCustomers(connection, customerQuery);
      setCustomers(list);
      if (list[0]) setCustomerId(list[0].id);
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Failed to search customers.");
    }
  }

  async function refreshSlots(nextServiceId: string, nextDate: string, nextOutletId: string) {
    if (!nextServiceId || !nextDate) return;
    setLoadingSlots(true);
    try {
      const list = await adapter.getAvailableSlots(connection, {
        serviceId: nextServiceId,
        bookingDate: nextDate,
        outletId: nextOutletId || undefined,
      });
      setSlots(list);
      const preferred =
        (prefill?.startTime ? list.find((s) => s.startTime === prefill.startTime) : undefined) ?? list[0];
      setSlotKey(
        preferred
          ? `${preferred.bookingDate}|${preferred.startTime}|${preferred.endTime}|${preferred.scheduleId}|${preferred.staffId ?? ""}|${preferred.resourceId ?? ""}`
          : "",
      );
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Failed to load available slots.");
    } finally {
      setLoadingSlots(false);
    }
  }

  useEffect(() => {
    if (serviceId && date) void refreshSlots(serviceId, date, outletId);
  }, [serviceId, date, outletId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!customerId) errs.customer = t("form.errCustomer");
    if (!outletId) errs.outlet = t("form.errOutlet");
    if (!serviceId) errs.service = t("form.errService");
    if (!slotKey) errs.slot = t("form.errSlot");
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const [bookingDate, startTime, endTime, scheduleId, staffId, resourceId] = slotKey.split("|");
    if (!bookingDate || !startTime || !endTime || !scheduleId) {
      setFieldErrors({ slot: t("form.errSlot") });
      return;
    }

    setBusySubmit(true);
    setSubmitErr(null);
    try {
      await adapter.createBooking(connection, {
        customerId,
        serviceId,
        outletId,
        scheduleId,
        bookingDate,
        startTime,
        endTime,
        ...(staffId ? { staffId } : {}),
        ...(resourceId ? { resourceId } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      await onCreated();
      onClose();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Failed to create booking.");
    } finally {
      setBusySubmit(false);
    }
  }

  return (
    <DrawerShell
      kind="new-booking"
      label={t("form.newTitle")}
      title={t("form.newTitle")}
      tabs={[
        {
          id: "create",
          label: t("form.newTitle"),
          panel: (
            <form ref={formRef} id="bk-create-form" noValidate className="s-form-stack" onSubmit={handleSubmit}>
              <div className="s-form-inline">
                <Field label={t("form.customerSearch")}>
                  {(props) => (
                    <input
                      {...props}
                      className="field"
                      type="text"
                      value={customerQuery}
                      placeholder={t("form.customerPlaceholder")}
                      onChange={(e) => setCustomerQuery(e.target.value)}
                    />
                  )}
                </Field>
                <Button type="button" variant="secondary" size="sm" onClick={() => void runCustomerSearch()}>
                  {t("form.search")}
                </Button>
              </div>

              <Field label={t("form.customerSelect")} required error={fieldErrors.customer}>
                {(props) => (
                  <Select
                    id={props.id}
                    value={customerId}
                    onChange={setCustomerId}
                    options={customers.map((c) => ({
                      value: c.id,
                      label: c.label ? `${c.name} (${c.label})` : c.name,
                    }))}
                    searchable
                    full
                  />
                )}
              </Field>

              <div className="s-form-inline">
                <Field label={t("form.outletSelect")} required error={fieldErrors.outlet}>
                  {(props) => (
                    <Select
                      id={props.id}
                      value={outletId}
                      onChange={setOutletId}
                      options={outlets.map((o) => ({ value: o.id, label: o.name }))}
                      full
                    />
                  )}
                </Field>
                <Field label={t("form.serviceSelect")} required error={fieldErrors.service}>
                  {(props) => (
                    <Select
                      id={props.id}
                      value={serviceId}
                      onChange={setServiceId}
                      options={services.map((s) => ({
                        value: s.id,
                        label: `${s.name} (${s.durationMinutes}m)`,
                      }))}
                      full
                    />
                  )}
                </Field>
              </div>

              <div className="s-form-inline">
                <Field label={t("form.date")} required>
                  {(props) => (
                    <input
                      {...props}
                      className="field num"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  )}
                </Field>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loadingSlots}
                  onClick={() => void refreshSlots(serviceId, date, outletId)}
                >
                  {t("drawer.findSlots")}
                </Button>
              </div>

              <Field label={t("form.slotSelect")} required error={fieldErrors.slot}>
                {(props) => (
                  <Select
                    id={props.id}
                    value={slotKey}
                    onChange={setSlotKey}
                    options={slots.map((slot) => ({
                      value: `${slot.bookingDate}|${slot.startTime}|${slot.endTime}|${slot.scheduleId}|${slot.staffId ?? ""}|${slot.resourceId ?? ""}`,
                      label: `${slot.startTime}–${slot.endTime}${slot.staffName ? ` · ${slot.staffName}` : ""}`,
                    }))}
                    full
                  />
                )}
              </Field>

              <Field label={t("form.notes")}>
                {(props) => (
                  <textarea
                    {...props}
                    className="field"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                )}
              </Field>

              <Notice>{t("form.noPaymentNote")}</Notice>
              {submitErr && <ErrorNotice>{submitErr}</ErrorNotice>}
            </form>
          ),
        },
      ]}
      secondary={
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t("form.cancel")}
        </Button>
      }
      primary={
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={busySubmit}
          onClick={() => formRef.current?.requestSubmit()}
        >
          {t("form.submitCreate")}
        </Button>
      }
      onClose={onClose}
    />
  );
}
