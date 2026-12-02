import type { HistoryResponse, Money, Watch, WatchAddPayload } from "@neto/shared";

export type HistoryPanelState = {
  kind: "history";
  history: HistoryResponse;
  contributionEnabled: boolean;
  /** Precio y precio anterior que muestra la página, para el veredicto (FR-013, FR-014). */
  page?: { price: Money; advertisedPrevious: Money | null };
  /** Seguir esta variante (US4). */
  follow?: FollowState;
};

export type PanelState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "uncertain" }
  | { kind: "notice"; contributionEnabled: boolean }
  | HistoryPanelState;

export interface FollowState {
  watching: Watch | null;
  payload: Omit<WatchAddPayload, "targetPriceMinor">;
  limitReached?: boolean;
}

export type PanelAction = { type: string; [key: string]: unknown };
export type OnAction = (action: PanelAction) => void;
