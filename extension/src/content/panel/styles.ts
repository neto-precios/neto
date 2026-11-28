// Estilos encapsulados en el Shadow DOM: no afectan a la página ni la página a ellos (FR-005).
export const PANEL_CSS = `
:host { all: initial; display: block; margin: 16px 0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
:host([data-neto-panel="floating"]) { position: fixed; right: 16px; bottom: 16px; width: 320px; z-index: 2147483000; }
.neto { box-sizing: border-box; border: 1px solid #e0e0e0; border-radius: 8px; padding: 12px; background: #fff; color: #1f1f1f; font-size: 13px; line-height: 1.4; }
.neto h2 { margin: 0 0 8px; font-size: 14px; font-weight: 600; }
.neto p { margin: 4px 0; }
.neto-muted { color: #666; }
.neto-ranges { display: flex; gap: 4px; margin: 8px 0; }
.neto-ranges button { font: inherit; border: 1px solid #ccc; background: #fafafa; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.neto-ranges button[aria-pressed="true"] { background: #3483fa; border-color: #3483fa; color: #fff; }
.neto-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin: 8px 0; }
.neto-stats dt { color: #666; font-size: 11px; }
.neto-stats dd { margin: 0; font-weight: 600; }
.neto svg { width: 100%; height: auto; display: block; }
.neto-line { fill: none; stroke: #3483fa; stroke-width: 2; }
.neto-point { stroke-width: 1.5; }
.neto-point--unconfirmed { fill: #fff; stroke: #999; }
.neto-point--corroborated { fill: #3483fa; stroke: #3483fa; }
.neto-point--verified { fill: #00a650; stroke: #006b33; stroke-width: 3; }
.neto-verdict { padding: 6px 8px; border-radius: 4px; background: #f5f5f5; }
.neto-verdict--real { background: #e6f7ee; color: #00653a; }
.neto-verdict--reference_not_observed { background: #fff4e5; color: #8a4b00; }
.neto-lowest { font-weight: 600; color: #00a650; }
.neto-legend { display: flex; gap: 10px; font-size: 11px; color: #666; }
.neto-legend span::before { content: "●"; margin-right: 3px; }
.neto-legend .unconfirmed::before { content: "○"; }
.neto-legend .corroborated::before { color: #3483fa; }
.neto-legend .verified::before { color: #00a650; }
.neto-actions { display: flex; gap: 8px; align-items: center; margin-top: 8px; flex-wrap: wrap; }
.neto-actions button { font: inherit; border: 0; border-radius: 4px; padding: 4px 10px; background: #3483fa; color: #fff; cursor: pointer; }
.neto-actions input[type="text"] { font: inherit; flex: 1 1 14em; min-width: 12em; }
`;
