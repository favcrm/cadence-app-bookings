import { Button, ErrorNotice, Notice } from "@cadence/screen-ui";
import type { BookingStatus, ConnectionResolution, PaymentState } from "../../domain/types";
import { useLocale } from "./locale";

export type PillTone = "neutral" | "ok" | "warn" | "fail" | "info" | "accent";

export function StatusPill({ tone = "neutral", label }: { tone?: PillTone; label: string }) {
  return (
    <span className="s-pill" data-tone={tone}>
      {label}
    </span>
  );
}

export function BookingStatusPill({ status }: { status: BookingStatus }) {
  const { t } = useLocale();
  const tone: PillTone =
    status === "confirmed"
      ? "info"
      : status === "completed"
        ? "ok"
        : status === "pending" || status === "reconciling"
          ? "warn"
          : status === "no_show" || status === "cancelled"
            ? "neutral"
            : "neutral";
  return <StatusPill tone={tone} label={t(`status.${status}`)} />;
}

export function PaymentStatusPill({ state }: { state: PaymentState }) {
  const { t } = useLocale();
  if (state === "unknown") {
    return <span className="s-note-muted">{t("payment.unknown")}</span>;
  }
  const tone: PillTone =
    state === "paid"
      ? "ok"
      : state === "partial" || state === "review"
        ? "warn"
        : state === "refunded"
          ? "neutral"
          : "neutral";
  return <StatusPill tone={tone} label={t(`payment.${state}`)} />;
}

export function ListPager({
  count,
  total,
  hasPrev,
  hasNext,
  busy,
  onPrev,
  onNext,
}: {
  count: number;
  total: number | null;
  hasPrev: boolean;
  hasNext: boolean;
  busy?: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="s-pager">
      <span className="s-pager-meta num">
        {total !== null
          ? t("app.showingRange", { count, total })
          : t("app.showingCount", { count })}
      </span>
      {(hasPrev || hasNext) && (
        <div className="s-pager-controls">
          <Button variant="secondary" size="sm" disabled={!hasPrev || busy} onClick={onPrev}>
            {t("app.previous")}
          </Button>
          <Button variant="secondary" size="sm" disabled={!hasNext || busy} onClick={onNext}>
            {t("app.next")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function ConnectionBanner({
  resolution,
  canConnect,
  busy,
  error,
  onConnect,
  onRetry,
}: {
  resolution: ConnectionResolution;
  canConnect: boolean;
  busy: boolean;
  error: string | null;
  onConnect: (reconnectId?: string | null) => void;
  onRetry: () => void;
}) {
  const { t } = useLocale();

  if (resolution.state === "refused") {
    return (
      <div className="s-connect-card" role="region" aria-label={t("conn.refused.title")}>
        <h3>{t("conn.refused.title")}</h3>
        <ErrorNotice>{error ?? resolution.message ?? t("conn.refused.title")}</ErrorNotice>
        <Button variant="secondary" size="sm" disabled={busy} onClick={onRetry}>
          {t("conn.refused.retry")}
        </Button>
      </div>
    );
  }

  if (resolution.state === "needs_review") {
    return (
      <div className="s-connect-card" role="region" aria-label={t("conn.review.title")}>
        <h3>{t("conn.review.title")}</h3>
        <Notice>{t("conn.review.body")}</Notice>
        <Button variant="secondary" size="sm" disabled={busy} onClick={onRetry}>
          {t("app.refresh")}
        </Button>
      </div>
    );
  }

  if (resolution.state === "auth_expired" || resolution.state === "pending_oauth") {
    const isExpired = resolution.state === "auth_expired";
    return (
      <div
        className="s-connect-card"
        role="region"
        aria-label={t(isExpired ? "conn.expired.title" : "conn.pending.title")}
      >
        <h3>{t(isExpired ? "conn.expired.title" : "conn.pending.title")}</h3>
        <p>{t(isExpired ? "conn.expired.body" : "conn.pending.body")}</p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {canConnect ? (
          <div className="bk-actions">
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => onConnect(resolution.connection?.id ?? null)}
            >
              {t("conn.expired.action")}
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={onRetry}>
              {t("app.refresh")}
            </Button>
          </div>
        ) : (
          <p className="s-note-muted">{t("conn.unconnected.memberHint")}</p>
        )}
      </div>
    );
  }

  if (resolution.state === "scope_missing") {
    return (
      <div className="s-connect-card" role="region" aria-label={t("conn.scopeMissing.title")}>
        <h3>{t("conn.scopeMissing.title")}</h3>
        <p>{t("conn.scopeMissing.body")}</p>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {canConnect ? (
          <Button variant="primary" size="sm" disabled={busy} onClick={() => onConnect(null)}>
            {t("conn.scopeMissing.action")}
          </Button>
        ) : (
          <p className="s-note-muted">{t("conn.unconnected.memberHint")}</p>
        )}
      </div>
    );
  }

  return (
    <div className="s-connect-card" role="region" aria-label={t("conn.unconnected.title")}>
      <h3>{t("conn.unconnected.title")}</h3>
      <p>{t("conn.unconnected.body")}</p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {canConnect ? (
        <Button variant="primary" size="sm" disabled={busy} onClick={() => onConnect(null)}>
          {t("conn.unconnected.ownerAction")}
        </Button>
      ) : (
        <p className="s-note-muted">{t("conn.unconnected.memberHint")}</p>
      )}
    </div>
  );
}
