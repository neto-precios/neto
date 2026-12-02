import { computeStats, type HistoryRange, isConfirmed, RANGE_DAYS } from "@neto/shared";
import { renderChart } from "./chart-svg.ts";
import { h } from "./dom.ts";
import {
  discountContent,
  firstObserved,
  followSection,
  legend,
  noticeContent,
  statsList,
  supportLine,
} from "./sections.ts";
import { STRINGS } from "./strings.ts";
import { PANEL_CSS } from "./styles.ts";
import type { HistoryPanelState, OnAction, PanelState } from "./types.ts";

export type { FollowState, PanelAction, PanelState } from "./types.ts";

export interface PanelViewOptions {
  now: () => number;
  onAction: OnAction;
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
        return noticeContent(doc, state.contributionEnabled, options.onAction);
      case "history":
        return [...historyBody(state), ...followSection(doc, state.follow, options.onAction)];
    }
  }

  function historyBody(state: HistoryPanelState): Node[] {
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
      const chart = renderChart(doc, points, CHART_SIZE);
      return [
        chart ?? h(doc, "span"),
        h(doc, "p", { class: "neto-muted" }, STRINGS.unconfirmedOnly),
        legend(doc),
      ];
    }
    const now = options.now();
    const selected = range;
    const visible =
      selected === "all"
        ? points
        : points.filter((p) => p.lastSeenAt >= now - RANGE_DAYS[selected] * DAY_MS);
    const stats = computeStats(points, selected, now);
    return [
      rangeSelector(),
      renderChart(doc, visible, CHART_SIZE),
      statsList(doc, stats, state.page?.price),
      ...discountContent(doc, state, now),
      supportLine(doc, state.history),
      firstObserved(doc, stats.firstObservedAt),
      legend(doc),
    ].filter((node): node is HTMLElement | SVGSVGElement => node !== null);
  }

  function rangeSelector(): HTMLElement {
    const buttons = RANGES.map((value) => {
      const attributes = {
        type: "button",
        "data-range": value,
        "aria-pressed": String(value === range),
      };
      const button = h(doc, "button", attributes, STRINGS.ranges[value]);
      button.addEventListener("click", () => {
        range = value;
        if (current) show(current);
      });
      return button;
    });
    return h(doc, "div", { class: "neto-ranges", role: "group" }, ...buttons);
  }

  return { show };
}
