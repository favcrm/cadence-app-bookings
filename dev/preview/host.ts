import { createSyntheticBookingsAdapter, SYNTHETIC_CONNECTION } from "../../src/domain/fixtures";

type SectionId = "today" | "schedule" | "bookings" | "services" | "packages" | "resources";

const SECTIONS: { id: SectionId; en: string; zh: string }[] = [
  { id: "today", en: "Today", zh: "今日" },
  { id: "schedule", en: "Schedule", zh: "排程" },
  { id: "bookings", en: "Bookings", zh: "預約" },
  { id: "services", en: "Services", zh: "服務項目" },
  { id: "packages", en: "Packages", zh: "服務套票" },
  { id: "resources", en: "Resources", zh: "人員與資源" },
];

function randomNonce(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const DIGEST = `sha256:${"a".repeat(64)}`;
const synthetic = createSyntheticBookingsAdapter();

type PreviewScenario =
  | "connected_owner"
  | "connected_member"
  | "unconnected_owner"
  | "auth_expired"
  | "needs_review";

const state = {
  nonce: randomNonce(),
  generation: 1,
  section: "today" as SectionId,
  canvas: false,
  scenario: "connected_owner" as PreviewScenario,
  theme: "dark" as "dark" | "light",
  locale: "en" as "en" | "zh-TW",
  port: null as MessagePort | null,
  ready: false,
};

const frame = document.getElementById("bookings-frame") as HTMLIFrameElement;
const frameWrap = document.getElementById("pv-frame-wrap")!;
const tabsEl = document.getElementById("pv-tabs")!;
const statusEl = document.getElementById("pv-status")!;
const selScenario = document.getElementById("sel-scenario") as HTMLSelectElement;
const btnSurface = document.getElementById("btn-surface") as HTMLButtonElement;
const btnTheme = document.getElementById("btn-theme") as HTMLButtonElement;
const btnLocale = document.getElementById("btn-locale") as HTMLButtonElement;

function activeActions(): string[] {
  return state.scenario === "connected_member"
    ? ["mcp.connections.list", "mcp.call", "screen.route.patch"]
    : ["mcp.connections.list", "mcp.connect", "mcp.call", "mcp.write", "screen.route.patch"];
}

function scenarioConnections() {
  if (state.scenario === "unconnected_owner") return [];
  if (state.scenario === "auth_expired") {
    return [{ ...SYNTHETIC_CONNECTION, status: "auth_expired" }];
  }
  if (state.scenario === "needs_review") {
    return [{ ...SYNTHETIC_CONNECTION, status: "needs_review", needs_review: true }];
  }
  return [SYNTHETIC_CONNECTION];
}

function renderChrome(): void {
  document.documentElement.setAttribute("data-theme", state.theme);
  frameWrap.classList.toggle("is-canvas", state.canvas);
  selScenario.value = state.scenario;
  btnSurface.textContent = state.canvas ? "Surface: Chat Canvas" : "Surface: Full App";
  btnSurface.setAttribute("aria-pressed", String(state.canvas));
  btnTheme.textContent = state.theme === "light" ? "Theme: Light" : "Theme: Dark";
  btnTheme.setAttribute("aria-pressed", String(state.theme === "light"));
  btnLocale.textContent = state.locale === "zh-TW" ? "Locale: zh-TW" : "Locale: EN";
  btnLocale.setAttribute("aria-pressed", String(state.locale === "zh-TW"));
  statusEl.textContent = `${state.ready ? "ready" : "connecting"} · ${state.scenario}`;

  tabsEl.innerHTML = "";
  for (const sec of SECTIONS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pv-tab";
    btn.textContent = state.locale === "zh-TW" ? sec.zh : sec.en;
    btn.setAttribute("aria-selected", String(state.section === sec.id));
    btn.addEventListener("click", () => {
      state.section = sec.id;
      pushScreen();
      renderChrome();
    });
    tabsEl.appendChild(btn);
  }
}

function pushScreen(): void {
  if (!state.port) return;
  state.port.postMessage({
    v: 2,
    op: "screen",
    tag: "bookings",
    install_id: "install_bookings_preview",
    context_id: "default",
    digest: DIGEST,
    installation: {
      install_id: "install_bookings_preview",
      name: "bookings",
      title: "Bookings",
      version: "0.1.0",
      digest: DIGEST,
      summary: "Synthetic Bookings host preview.",
    },
    contexts: SECTIONS.map((s) => ({ id: s.id, label: state.locale === "zh-TW" ? s.zh : s.en })),
    actions: activeActions(),
    presentation_locale: state.locale,
    route: {
      section: state.section,
      view: "list",
      record_id: null,
      segment_id: null,
      params: {},
    },
  });
}

function pushSurface(): void {
  if (!state.port) return;
  state.port.postMessage(
    state.canvas
      ? { v: 1, op: "surface", role: "canvas", modal: false, readOnly: true }
      : { v: 1, op: "surface", role: "primary", modal: false },
  );
}

function okReply(id: string, data: unknown): void {
  state.port?.postMessage({ v: 2, op: "reply", id, ok: true, data });
}

function failReply(id: string, code: string, text: string): void {
  state.port?.postMessage({ v: 2, op: "reply", id, ok: false, refusal: { code, text } });
}

async function handleCall(id: string, verb: string, args: Record<string, unknown>): Promise<void> {
  if (verb === "screen.route.patch") {
    if (typeof args.section === "string" && SECTIONS.some((s) => s.id === args.section)) {
      state.section = args.section as SectionId;
    }
    okReply(id, {});
    pushScreen();
    renderChrome();
    return;
  }

  if (verb === "mcp.connections.list") {
    okReply(id, { connections: scenarioConnections() });
    return;
  }

  if (verb === "mcp.connect") {
    if (state.scenario === "connected_member") {
      failReply(id, "forbidden", "Only workspace owners can connect FavCRM.");
      return;
    }
    state.scenario = "connected_owner";
    okReply(id, { started: false, connected: true, connection_id: SYNTHETIC_CONNECTION.id });
    renderChrome();
    return;
  }

  if (verb === "mcp.call" || verb === "mcp.write") {
    const inner = (args.arguments ?? {}) as Record<string, unknown>;
    const toolName = String(inner.toolName ?? "");
    const toolArgs = (inner.arguments ?? {}) as Record<string, unknown>;
    try {
      let data: unknown = {};
      if (toolName === "list_outlets") data = { items: await synthetic.listOutlets(SYNTHETIC_CONNECTION) };
      else if (toolName === "list_bookings") data = await synthetic.listBookings(SYNTHETIC_CONNECTION, toolArgs);
      else if (toolName === "list_outlet_bookings_needing_confirmation") {
        const outlet = (toolArgs.outlet ?? {}) as Record<string, unknown>;
        data = await synthetic.listConfirmationQueue(SYNTHETIC_CONNECTION, String(outlet.id ?? "out_central"), String(toolArgs.localDate ?? "2026-12-10"));
      } else if (toolName === "get_booking_detail") data = await synthetic.getBookingDetail(SYNTHETIC_CONNECTION, String(toolArgs.bookingId));
      else if (toolName === "get_booking_payment_summary") data = await synthetic.getBookingPaymentSummary(SYNTHETIC_CONNECTION, String(toolArgs.bookingId));
      else if (toolName === "list_services") data = { items: await synthetic.listServices(SYNTHETIC_CONNECTION) };
      else if (toolName === "list_service_packages") data = { items: await synthetic.listPackages(SYNTHETIC_CONNECTION) };
      else if (toolName === "list_staff") data = { items: await synthetic.listStaff(SYNTHETIC_CONNECTION) };
      else if (toolName === "list_resources") data = { items: await synthetic.listResources(SYNTHETIC_CONNECTION) };
      else if (toolName === "get_available_slots") data = { slots: await synthetic.getAvailableSlots(SYNTHETIC_CONNECTION, { serviceId: String(toolArgs.serviceId), bookingDate: String(toolArgs.date), outletId: toolArgs.outletId ? String(toolArgs.outletId) : undefined }) };
      else if (toolName === "search_members") data = { items: await synthetic.searchCustomers(SYNTHETIC_CONNECTION, String(toolArgs.query ?? "")) };
      else if (toolName === "create_booking") data = await synthetic.createBooking(SYNTHETIC_CONNECTION, toolArgs as never);
      else if (toolName === "reschedule_booking") data = await synthetic.rescheduleBooking(SYNTHETIC_CONNECTION, toolArgs as never);
      else if (toolName === "preview_booking_cancellation" || toolName === "preview_paid_booking_cancellation") {
        data = await synthetic.previewCancellation(SYNTHETIC_CONNECTION, String(toolArgs.bookingId), toolName === "preview_paid_booking_cancellation");
      } else if (toolName === "cancel_booking" || toolName === "request_paid_booking_cancellation") {
        data = await synthetic.executeCancellation(SYNTHETIC_CONNECTION, { bookingId: String(toolArgs.bookingId), previewToken: String(toolArgs.previewToken), paid: toolName === "request_paid_booking_cancellation" });
      }
      okReply(id, { ok: true, result: { structured_content: data, is_error: false } });
    } catch (err) {
      failReply(id, "failed", err instanceof Error ? err.message : "Preview call failed");
    }
    return;
  }

  failReply(id, "forbidden", `Operation ${verb} is unavailable`);
}

window.addEventListener("message", (ev) => {
  if (ev.origin !== window.location.origin || ev.source !== frame.contentWindow) return;
  const msg = ev.data;
  if (!msg || typeof msg !== "object" || msg.v !== 1 || msg.op !== "init" || msg.tag !== "bookings" || msg.bridge_nonce !== state.nonce || msg.generation !== state.generation) {
    return;
  }
  const port = ev.ports[0];
  if (!port) return;
  state.port?.close();
  state.port = port;
  state.ready = false;

  port.onmessage = (portEv) => {
    const packet = portEv.data;
    if (!packet || typeof packet !== "object") return;
    if (packet.op === "ready") {
      state.ready = true;
      pushScreen();
      pushSurface();
      renderChrome();
      return;
    }
    if (packet.v === 2 && packet.op === "call" && typeof packet.id === "string") {
      void handleCall(packet.id, String(packet.verb ?? ""), (packet.args ?? {}) as Record<string, unknown>);
    }
  };
  port.start();
});

function mountFrame(): void {
  state.nonce = randomNonce();
  state.generation += 1;
  state.ready = false;
  const qs = new URLSearchParams({
    nonce: state.nonce,
    gen: String(state.generation),
    origin: window.location.origin,
    theme: state.theme,
  });
  frame.src = `/dev/preview/frame.html?${qs.toString()}`;
  renderChrome();
}

selScenario.addEventListener("change", () => {
  state.scenario = selScenario.value as PreviewScenario;
  mountFrame();
});
btnSurface.addEventListener("click", () => {
  state.canvas = !state.canvas;
  pushSurface();
  renderChrome();
});
btnTheme.addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  frame.contentWindow?.postMessage({ type: "preview-theme", theme: state.theme }, window.location.origin);
  renderChrome();
});
btnLocale.addEventListener("click", () => {
  state.locale = state.locale === "en" ? "zh-TW" : "en";
  pushScreen();
  renderChrome();
});

renderChrome();
mountFrame();
