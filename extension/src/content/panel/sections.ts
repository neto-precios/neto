import {
  computeVerdict,
  type HistoryResponse,
  type HistoryStats,
  isConfirmed,
  isLowestIn90Days,
  type Money,
  parsePriceText,
  type Watch,
} from "@neto/shared";
import { h } from "./dom.ts";
import { formatDate, formatMoney, STRINGS } from "./strings.ts";
import type { FollowState, HistoryPanelState, OnAction } from "./types.ts";

// Bloques sin estado del panel. La vista (render.ts) solo decide cuáles mostrar.

/** Aviso de primer uso (FR-010): qué se aporta, interruptor y aceptación. */
export function noticeContent(
  doc: Document,
  contributionEnabled: boolean,
  onAction: OnAction,
): Node[] {
  const toggle = h(doc, "input", { type: "checkbox" }) as HTMLInputElement;
  toggle.checked = contributionEnabled;
  // "click" en lugar de "change": se dispara tras cambiar `checked` en todos los entornos.
  toggle.addEventListener("click", () =>
    onAction({ type: "contribution.set", enabled: toggle.checked }),
  );
  const accept = h(
    doc,
    "button",
    { type: "button", "data-action": "notice.accept" },
    STRINGS.noticeAccept,
  );
  accept.addEventListener("click", () => onAction({ type: "notice.accept" }));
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

/**
 * «Actual» es el precio que la persona ve en la página: el último punto del historial puede ir con
 * retraso (la observación de esta visita aún no está corroborada). Sin página, el último punto.
 */
export function statsList(doc: Document, stats: HistoryStats, pagePrice?: Money): HTMLElement {
  const current = pagePrice ?? stats.current?.price;
  const entries: Array<[string, string, string | undefined]> = [
    ["current", STRINGS.current, current && formatMoney(current)],
    ["min", STRINGS.min, stats.min && formatMoney(stats.min)],
    ["max", STRINGS.max, stats.max && formatMoney(stats.max)],
    ["usual", STRINGS.usual, stats.usual && formatMoney(stats.usual)],
  ];
  const items = entries
    .filter(([, , value]) => value !== undefined)
    .map(([name, label, value]) =>
      h(doc, "div", {}, h(doc, "dt", {}, label), h(doc, "dd", { "data-stat": name }, value ?? "")),
    );
  return h(doc, "dl", { class: "neto-stats" }, ...items);
}

export function firstObserved(doc: Document, at: number | undefined): HTMLElement | null {
  if (at === undefined) return null;
  return h(
    doc,
    "p",
    { class: "neto-muted" },
    `${STRINGS.firstObserved}: `,
    h(doc, "span", { "data-stat": "first" }, formatDate(at)),
  );
}

/** Respaldo del precio más reciente confirmado (FR-012i). */
export function supportLine(doc: Document, history: HistoryResponse): HTMLElement | null {
  const latest = history.points.filter(isConfirmed).sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0];
  if (!latest) return null;
  const text =
    latest.support === "verified"
      ? STRINGS.verified
      : STRINGS.confirmedBy(latest.independentInstallations);
  return h(doc, "p", { class: "neto-muted", "data-support": latest.support }, text);
}

export function legend(doc: Document): HTMLElement {
  const kinds = ["unconfirmed", "corroborated", "verified"] as const;
  return h(
    doc,
    "div",
    { class: "neto-legend" },
    ...kinds.map((s) => h(doc, "span", { class: s }, STRINGS.legend[s])),
  );
}

/** Veredicto del descuento anunciado e indicador de mínimo de 90 días (US3). */
export function discountContent(
  doc: Document,
  state: HistoryPanelState,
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

/** Botón Seguir / Dejar de seguir con precio objetivo opcional (FR-016). */
export function followSection(
  doc: Document,
  follow: FollowState | undefined,
  onAction: OnAction,
): HTMLElement[] {
  if (!follow) return [];
  const notice = follow.limitReached
    ? [h(doc, "p", { class: "neto-muted", role: "alert" }, STRINGS.watchLimitReached)]
    : [];
  const control = follow.watching
    ? watchingRow(doc, follow.watching, onAction)
    : followForm(doc, follow, onAction);
  return [...notice, control];
}

function watchingRow(doc: Document, watching: Watch, onAction: OnAction): HTMLElement {
  const target = watching.targetPriceMinor;
  const label =
    target === null
      ? STRINGS.watching
      : `${STRINGS.watching} · objetivo ${formatMoney({ minor: target, currency: watching.currency })}`;
  const remove = h(
    doc,
    "button",
    { type: "button", "data-action": "watch.remove" },
    STRINGS.unfollow,
  );
  remove.addEventListener("click", () => onAction({ type: "watch.remove" }));
  return h(doc, "div", { class: "neto-actions" }, h(doc, "span", {}, label), remove);
}

function followForm(doc: Document, follow: FollowState, onAction: OnAction): HTMLElement {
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
    onAction({ type: "watch.add", targetPriceMinor: target?.minor ?? null });
  });
  return h(doc, "div", { class: "neto-actions" }, input, add, error);
}
