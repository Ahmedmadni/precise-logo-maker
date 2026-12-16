/**
 * Shared fill-gradient model for vector shapes and calligraphy lettering
 * (P13 deferred item). Absence of the field means the legacy solid fill,
 * so older projects render exactly as before.
 *
 * Geometry is objectBoundingBox-relative: a linear gradient runs across
 * the element's own bounding box at `angle` degrees (0 = left→right,
 * 90 = top→bottom in screen space), and a radial gradient is centred in
 * the box. The same definition feeds the canvas, SVG/PNG export and the
 * PDF shading, so what is previewed is what is exported.
 */
export interface GradientStop {
  /** 0–1 position along the gradient. */
  offset: number;
  /** #rrggbb colour. */
  color: string;
  /** 0–1 stop opacity. */
  opacity: number;
}

export interface FillGradient {
  type: "linear" | "radial";
  /** Degrees, linear only (ignored for radial). */
  angle: number;
  stops: GradientStop[];
}

export const MAX_GRADIENT_STOPS = 8;
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Strict shape check used by project import: malformed gradients reject
 * the file instead of reaching renderers. */
export function isValidFillGradient(value: unknown): value is FillGradient {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const g = value as FillGradient;
  if (g.type !== "linear" && g.type !== "radial") return false;
  if (!Number.isFinite(g.angle) || g.angle < -360 || g.angle > 360) return false;
  if (!Array.isArray(g.stops) || g.stops.length < 2 || g.stops.length > MAX_GRADIENT_STOPS)
    return false;
  return g.stops.every(
    (s) =>
      !!s &&
      typeof s === "object" &&
      Number.isFinite(s.offset) &&
      s.offset >= 0 &&
      s.offset <= 1 &&
      typeof s.color === "string" &&
      HEX6.test(s.color) &&
      Number.isFinite(s.opacity) &&
      s.opacity >= 0 &&
      s.opacity <= 1,
  );
}

/** Defensive normalization for rendering: returns null for anything that
 * is not a usable gradient (callers fall back to the solid colour). */
export function normalizeFillGradient(value: unknown): FillGradient | null {
  if (!isValidFillGradient(value)) return null;
  const stops = value.stops
    .map((s) => ({
      offset: clamp01(s.offset),
      color: s.color.toLowerCase(),
      opacity: clamp01(s.opacity),
    }))
    .sort((a, b) => a.offset - b.offset);
  return {
    type: value.type,
    angle: ((value.angle % 360) + 360) % 360,
    stops,
  };
}

export const defaultFillGradient = (start: string): FillGradient => ({
  type: "linear",
  angle: 90,
  stops: [
    { offset: 0, color: HEX6.test(start) ? start.toLowerCase() : "#d1a95e", opacity: 1 },
    { offset: 1, color: "#5b8cff", opacity: 1 },
  ],
});

export const cloneFillGradient = (g: FillGradient | undefined): FillGradient | undefined =>
  g ? { type: g.type, angle: g.angle, stops: g.stops.map((s) => ({ ...s })) } : undefined;

/** Stable, XML-safe paint-server id for an element id. */
export const gradientPaintId = (ownerId: string): string =>
  `fill-gradient-${ownerId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

/** Linear endpoints in objectBoundingBox units for an angle in degrees
 * (0 = left→right, 90 = top→bottom). The segment passes through the box
 * centre and spans the box projection so edge stops land on the box. */
export function linearGradientEndpoints(angleDeg: number): {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
} {
  const rad = (((angleDeg % 360) + 360) % 360) * (Math.PI / 180);
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const half = (Math.abs(dx) + Math.abs(dy)) / 2;
  return {
    x1: 0.5 - dx * half,
    y1: 0.5 - dy * half,
    x2: 0.5 + dx * half,
    y2: 0.5 + dy * half,
  };
}

const num = (n: number): string => String(Math.round(n * 10000) / 10000);

/** SVG <defs> paint server for a gradient (objectBoundingBox units). */
export function gradientSvgDef(id: string, gradient: FillGradient): string {
  const stops = gradient.stops
    .map(
      (s) =>
        `<stop offset="${num(clamp01(s.offset))}" stop-color="${s.color}" stop-opacity="${num(clamp01(s.opacity))}" />`,
    )
    .join("");
  if (gradient.type === "radial")
    return `<defs><radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5">${stops}</radialGradient></defs>`;
  const e = linearGradientEndpoints(gradient.angle);
  return `<defs><linearGradient id="${id}" x1="${num(e.x1)}" y1="${num(e.y1)}" x2="${num(e.x2)}" y2="${num(e.y2)}">${stops}</linearGradient></defs>`;
}

/** CSS background for the editor preview bar. */
export function gradientCss(gradient: FillGradient): string {
  const stops = gradient.stops
    .map((s) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16));
      return `rgba(${r},${g},${b},${clamp01(s.opacity)}) ${Math.round(clamp01(s.offset) * 100)}%`;
    })
    .join(", ");
  return gradient.type === "radial"
    ? `radial-gradient(circle, ${stops})`
    : `linear-gradient(${gradient.angle + 90}deg, ${stops})`;
}
