import {
  computeStats,
  computeVerdict,
  isLowestIn90Days,
  type Money,
  parsePriceText,
  type Watch,
  type WatchAddPayload,
  type HistoryRange,
  type HistoryResponse,
  type HistoryStats,
  isConfirmed,
  RANGE_DAYS,
} from "@neto/shared";
import { renderChart } from "./chart-svg.ts";
import { h } from "./dom.ts";
import { formatDate, formatMoney, STRINGS } from "./strings.ts";
import { PANEL_CSS } from "./styles.ts";

export type PanelState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "uncertain" }
  | { kind: "notice"; contributionEnabled: boolean }
  | {
      kind: "history";
      history: HistoryResponse;
      contributionEnabled: boolean;
      /** Precio y precio anterior que muestra la página, para el veredicto (FR-013, FR-014). */
      page?: { price: Money; advertisedPrevious: Money | null };
      /** Seguir esta variante (US4). */
      follow?: FollowState;
    };

export interface FollowState {
  watching: Watch | null;
  payload: Omit<WatchAddPayload, "targetPriceMinor">;
  limitReached?: boolean;
}

export type PanelAction = { type: string; [key: string]: unknown };

export interface PanelViewOptions {
  now: () => number;
  onAction: (action: PanelAction) => void;
}

export interface PanelView {
  show(state: PanelState): void;
}

const CHART_SIZE = { width: 300, height: 90, padding: 6 };
const RANGES: HistoryRange[] = ["30d", "90d", "all"];
const DAY_MS = 86_400_000;

/** Vista del panel. El rango elegido se aplica localmente, sin pedir datos otra vez (FR-003). */
export function createPanelView(
  root: ShadowRoot | HTMLElement,
  options: PanelViewOptions,
): PanelView {
  const doc = root.ownerDocument ?? document;
  let range: HistoryRange = "90d";
  let current: PanelState | null = null;

  function show(state: PanelState): void {
    current = state;
    const body = h(
      doc,
      "section",
      { class: "neto", "aria-label": STRINGS.title },
      h(doc, "h2", {}, STRINGS.title),
    );
    body.append(...contentFor(state));
    root.replaceChildren(h(doc, "style", {}, PANEL_CSS), body);
  }

  function contentFor(state: PanelState): Node[] {
    switch (state.kind) {
      case "loading":
        return [h(doc, "p", { "aria-busy": "true", class: "neto-muted" }, STRINGS.loading)];
      case "unavailable":
        return [h(doc, "p", { class: "neto-muted" }, STRINGS.unavailable)];
      case "uncertain":
        return [h(doc, "p", { class: "neto-muted" }, STRINGS.uncertain)];
      case "notice":
        return noticeContent(state.contributionEnabled);
      case "history":
        return historyContent(state);
    }
  }

  function historyContent(state: Extract<PanelState, { kind: "history" }>): Node[] {
    return [...historyBody(state), ...followSection(state.follow)];
  }

  function historyBody(state: Extract<PanelState, { kind: "history" }>): Node[] {
    const { points } = state.history;
    if (points.length === 0) {
      return [
        h(
          doc,
          "p",
          {},
          state.contributionEnabled ? STRINGS.empty : STRINGS.emptyContributionDisabled,
        ),
      ];
    }
    if (!points.some(isConfirmed)) {
      return [
        renderChart(doc, points, CHART_SIZE) ?? h(doc, "span"),
        h(doc, "p", { class: "neto-muted" }, STRINGS.unconfirmedOnly),
        legend(),
      ];
    }
    const now = options.now();
    const selected = range;
    const visible =
      selected === "all"
        ? points
        : points.filter((p) => p.lastSeenAt >= now - RANGE_DAYS[selected] * DAY_MS);
    const stats = computeStats(points, range, now);
    return [
      rangeSelector(),
      renderChart(doc, visible, CHART_SIZE) ?? h(doc, "span"),
      statsList(stats),
      ...discountContent(state, now),
      supportLine(state.history),
      stats.firstObservedAt === undefined
        ? null
        : h(
            doc,
            "p",
            { class: "neto-muted" },
            `${STRINGS.firstObserved}: `,
            h(doc, "span", { "data-stat": "first" }, formatDate(stats.firstObservedAt)),
          ),
      legend(),
    ].filter((node): node is HTMLElement => node !== null);
  }

  /** Aviso de primer uso (FR-010): qué se aporta, interruptor y aceptación. */
  function noticeContent(contributionEnabled: boolean): Node[] {
    const toggle = h(doc, "input", { type: "checkbox" }) as HTMLInputElement;
    toggle.checked = contributionEnabled;
    // "click" en lugar de "change": se dispara tras cambiar `checked` en todos los entornos.
    toggle.addEventListener("click", () =>
      options.onAction({ type: "contribution.set", enabled: toggle.checked }),
    );
    const accept = h(
      doc,
      "button",
      { type: "button", "data-action": "notice.accept" },
      STRINGS.noticeAccept,
    );
    accept.addEventListener("click", () => options.onAction({ type: "notice.accept" }));
    return [
      h(doc, "p", {}, STRINGS.noticeBody),
      h(
        doc,
        "div",
        { class: "neto-actions" },
        h(doc, "label", {}, toggle, ` ${STRINGS.contributionToggle}`),
        accept,
      ),
    ];
  }

  function rangeSelector(): HTMLElement {
    const buttons = RANGES.map((value) => {
      const button = h(
        doc,
        "button",
        { type: "button", "data-range": value, "aria-pressed": String(value === range) },
        STRINGS.ranges[value],
      );
      button.addEventListener("click", () => {
        range = value;
        if (current) show(current);
      });
      return button;
    });
    return h(doc, "div", { class: "neto-ranges", role: "group" }, ...buttons);
  }

  function statsList(stats: HistoryStats): HTMLElement {
    const entries: Array<[string, string, string | undefined]> = [
      ["current", STRINGS.current, stats.current && formatMoney(stats.current.price)],
      ["min", STRINGS.min, stats.min && formatMoney(stats.min)],
      ["max", STRINGS.max, stats.max && formatMoney(stats.max)],
      ["usual", STRINGS.usual, stats.usual && formatMoney(stats.usual)],
    ];
    const items = entries
      .filter(([, , value]) => value !== undefined)
      .map(([name, label, value]) =>
        h(
          doc,
          "div",
          {},
          h(doc, "dt", {}, label),
          h(doc, "dd", { "data-stat": name }, value ?? ""),
        ),
      );
    return h(doc, "dl", { class: "neto-stats" }, ...items);
  }

  /** Botón Seguir / Dejar de seguir con precio objetivo opcional (FR-016). */
  function followSection(follow: FollowState | undefined): HTMLElement[] {
    if (!follow) return [];
    const nodes: HTMLElement[] = [];
    if (follow.limitReached)
      nodes.push(h(doc, "p", { class: "neto-muted", role: "alert" }, STRINGS.watchLimitReached));
    if (follow.watching) {
      const target = follow.watching.targetPriceMinor;
      const label =
        target === null
          ? STRINGS.watching
          : `${STRINGS.watching} · objetivo ${formatMoney({ minor: target, currency: follow.watching.currency })}`;
      const remove = h(
        doc,
        "button",
        { type: "button", "data-action": "watch.remove" },
        STRINGS.unfollow,
      );
      remove.addEventListener("click", () => options.onAction({ type: "watch.remove" }));
      nodes.push(h(doc, "div", { class: "neto-actions" }, h(doc, "span", {}, label), remove));
      return nodes;
    }
    const input = h(doc, "input", {
      type: "text",
      name: "target",
      inputmode: "decimal",
      placeholder: STRINGS.targetPlaceholder,
      "aria-label": STRINGS.targetLabel,
    }) as HTMLInputElement;
    const error = h(doc, "span", { class: "neto-muted", role: "alert" });
    const add = h(doc, "button", { type: "button", "data-action": "watch.add" }, STRINGS.follow);
    add.addEventListener("click", () => {
      const text = input.value.trim();
      const target = text ? parsePriceText(text, follow.payload.currency) : null;
      if (text && !target) {
        error.textContent = STRINGS.invalidTarget;
        return;
      }
      options.onAction({ type: "watch.add", targetPriceMinor: target?.minor ?? null });
    });
    nodes.push(h(doc, "div", { class: "neto-actions" }, input, add, error));
    return nodes;
  }

  /** Veredicto del descuento anunciado e indicador de mínimo de 90 días (US3). */
  function discountContent(
    state: Extract<PanelState, { kind: "history" }>,
    now: number,
  ): HTMLElement[] {
    const page = state.page;
    if (!page) return [];
    const { points, levels90d } = state.history;
    const nodes: HTMLElement[] = [];
    if (isLowestIn90Days(page.price, points, now)) {
      nodes.push(h(doc, "p", { class: "neto-lowest", "data-lowest-90d": "" }, STRINGS.lowest90d));
    }
    if (page.advertisedPrevious) {
      const verdict = computeVerdict({
        advertisedPrevious: page.advertisedPrevious,
        points,
        levels90d,
        now,
      });
      const text =
        verdict.kind === "reference_not_observed" && verdict.usualPrice
          ? `${STRINGS.verdict.reference_not_observed} ${STRINGS.usualPrice(formatMoney(verdict.usualPrice))}`
          : STRINGS.verdict[verdict.kind];
      nodes.push(
        h(
          doc,
          "p",
          { class: `neto-verdict neto-verdict--${verdict.kind}`, "data-verdict": verdict.kind },
          text,
        ),
      );
    }
    return nodes;
  }

  /** Respaldo del precio más reciente confirmado (FR-012i). */
  function supportLine(history: HistoryResponse): HTMLElement | null {
    const latest = history.points
      .filter(isConfirmed)
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0];
    if (!latest) return null;
    const text =
      latest.support === "verified"
        ? STRINGS.verified
        : STRINGS.confirmedBy(latest.independentInstallations);
    return h(doc, "p", { class: "neto-muted", "data-support": latest.support }, text);
  }

  function legend(): HTMLElement {
    return h(
      doc,
      "div",
      { class: "neto-legend" },
      ...(["unconfirmed", "corroborated", "verified"] as const).map((s) =>
        h(doc, "span", { class: s }, STRINGS.legend[s]),
      ),
    );
  }

  return { show };
}
