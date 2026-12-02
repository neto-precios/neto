import { type HistoryPoint, isConfirmed, type Support } from "@neto/shared";
import { STRINGS } from "./strings.ts";

// Gráfica escalonada en SVG generado a mano, sin librería (R3): el precio se mantiene hasta el
// siguiente punto observado.

export interface ChartSize {
  width: number;
  height: number;
  padding: number;
}

export interface ChartGeometry {
  path: string;
  markers: Array<{ x: number; y: number; support: Support }>;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function chartGeometry(
  points: readonly HistoryPoint[],
  size: ChartSize,
): ChartGeometry | null {
  if (points.length === 0) return null;
  const sorted = [...points].sort((a, b) => a.lastSeenAt - b.lastSeenAt);
  const times = sorted.map((p) => p.lastSeenAt);
  const prices = sorted.map((p) => p.price.minor);
  const x = linearScale(
    Math.min(...times),
    Math.max(...times),
    size.padding,
    size.width - size.padding,
  );
  const y = linearScale(
    Math.min(...prices),
    Math.max(...prices),
    size.height - size.padding,
    size.padding,
  );
  const markers = sorted.map((p) => ({
    x: x(p.lastSeenAt),
    y: y(p.price.minor),
    support: p.support,
  }));
  return { path: steppedPath(markers.filter((m) => m.support !== "unconfirmed")), markers };
}

/** Escala lineal; con dominio degenerado (un solo valor) devuelve el centro del rango. */
function linearScale(d0: number, d1: number, r0: number, r1: number): (value: number) => number {
  if (d0 === d1) return () => Math.round((r0 + r1) / 2);
  return (value) => Math.round(r0 + ((value - d0) / (d1 - d0)) * (r1 - r0));
}

function steppedPath(markers: ReadonlyArray<{ x: number; y: number }>): string {
  const [first, ...rest] = markers;
  if (!first) return "";
  return [`M${first.x} ${first.y}`, ...rest.map((m) => `H${m.x} V${m.y}`)].join(" ");
}

export function renderChart(
  doc: Document,
  points: readonly HistoryPoint[],
  size: ChartSize,
): SVGSVGElement | null {
  const geometry = chartGeometry(points, size);
  if (!geometry) return null;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", STRINGS.chartLabel);
  if (points.some(isConfirmed)) {
    const line = doc.createElementNS(SVG_NS, "path");
    line.setAttribute("class", "neto-line");
    line.setAttribute("d", geometry.path);
    svg.append(line);
  }
  for (const marker of geometry.markers) {
    const circle = doc.createElementNS(SVG_NS, "circle");
    circle.setAttribute("class", `neto-point neto-point--${marker.support}`);
    circle.setAttribute("cx", String(marker.x));
    circle.setAttribute("cy", String(marker.y));
    circle.setAttribute("r", "3");
    svg.append(circle);
  }
  return svg;
}
