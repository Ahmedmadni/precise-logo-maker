import { PDFDocument, PDFName } from "pdf-lib";
import type { DocumentState } from "../store/studioStore";
import { resolveExportViewport, type ExportOptions } from "./export";
import { geometryToExportPathData } from "./render";
import {
  HARAKAT,
  ORNAMENTS,
  overlapGapStrokeWidth,
  safeColor,
  safePath,
  validOverlapGaps,
  type LetteringItem,
} from "../calligraphy/model";
import { outlineBandGeometries } from "../calligraphy/multipleOutlines";
import { buildRibbonPath } from "../calligraphy/ribbonJoin";
import { linearGradientEndpoints, normalizeFillGradient, type FillGradient } from "../core/gradient";
import { precisePathBounds } from "../calligraphy/morph";
import { geometryBounds } from "../core/geometry/math";

/**
 * Vector PDF export: the same artwork geometry that feeds the SVG export
 * (objects, outlined glyphs, harakat, ornaments, bridges, P09 outline
 * bands) is written as real PDF path-painting operators instead of a
 * high-resolution raster image. Live text items have no outline geometry,
 * so the caller falls back to the raster exporter for those documents and
 * says so in the UI; nothing is silently dropped.
 */

export interface PdfColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  pink: [255, 192, 203],
  brown: [165, 42, 42],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  silver: [192, 192, 192],
  gold: [255, 215, 0],
  navy: [0, 0, 128],
  teal: [0, 128, 128],
  maroon: [128, 0, 0],
  olive: [128, 128, 0],
  lime: [0, 255, 0],
  aqua: [0, 255, 255],
  cyan: [0, 255, 255],
  magenta: [255, 0, 255],
  fuchsia: [255, 0, 255],
  beige: [245, 245, 220],
  ivory: [255, 255, 240],
  coral: [255, 127, 80],
  salmon: [250, 128, 114],
  khaki: [240, 230, 140],
  lavender: [230, 230, 250],
  turquoise: [64, 224, 208],
  violet: [238, 130, 238],
  indigo: [75, 0, 130],
  crimson: [220, 20, 60],
  darkblue: [0, 0, 139],
  darkgreen: [0, 100, 0],
  lightblue: [173, 216, 230],
  lightgreen: [144, 238, 144],
  darkgray: [169, 169, 169],
  darkgrey: [169, 169, 169],
  lightgray: [211, 211, 211],
  lightgrey: [211, 211, 211],
};

/** Parse an SVG paint value to RGBA, or null for none/transparent/unknown. */
export function parsePdfColor(value: string | undefined): PdfColor | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === "none" || v === "transparent" || v === "currentcolor") return null;
  const hex = /^#([0-9a-f]{3,8})$/.exec(v);
  if (hex) {
    const h = hex[1]!;
    if (h.length === 3 || h.length === 4) {
      const [r, g, b, a] = [...h].map((c) => parseInt(c + c, 16));
      return { r: r! / 255, g: g! / 255, b: b! / 255, a: (a ?? 255) / 255 };
    }
    if (h.length === 6 || h.length === 8) {
      const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
      return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
    }
    return null;
  }
  const fn = /^rgba?\(([^)]+)\)$/.exec(v);
  if (fn) {
    const parts = fn[1]!
      .split(/[,\s/]+/)
      .filter(Boolean)
      .map((p) => (p.endsWith("%") ? parseFloat(p) / 100 : parseFloat(p)));
    if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
    const channel = (n: number) => Math.min(1, Math.max(0, n > 1 ? n / 255 : n));
    const alpha =
      parts.length > 3 && Number.isFinite(parts[3]) ? Math.min(1, Math.max(0, parts[3]!)) : 1;
    return { r: channel(parts[0]!), g: channel(parts[1]!), b: channel(parts[2]!), a: alpha };
  }
  const named = NAMED[v];
  return named ? { r: named[0] / 255, g: named[1] / 255, b: named[2] / 255, a: 1 } : null;
}

const num = (n: number): string => {
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(n * 10000) / 10000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

/** Convert an SVG path `d` (M/L/H/V/C/S/Q/T/A/Z, absolute and relative)
 * to PDF path-construction operators (m/l/c/h). Arcs become cubics. */
export function svgPathToPdfOps(d: string): string {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?\d*\.?\d+(?:[eE][-+]?\d+)?/g) ?? [];
  const ops: string[] = [];
  let i = 0;
  let cmd = "";
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0;
  let prevCubic: { x: number; y: number } | null = null;
  let prevQuad: { x: number; y: number } | null = null;
  const read = (): number => parseFloat(tokens[i++] ?? "0");
  const hasNumber = (): boolean => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!);
  const line = (nx: number, ny: number) => {
    ops.push(`${num(nx)} ${num(ny)} l`);
    x = nx;
    y = ny;
  };
  const cubic = (x1: number, y1: number, x2: number, y2: number, nx: number, ny: number) => {
    ops.push(`${num(x1)} ${num(y1)} ${num(x2)} ${num(y2)} ${num(nx)} ${num(ny)} c`);
    prevCubic = { x: x2, y: y2 };
    x = nx;
    y = ny;
  };
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i]!)) cmd = tokens[i++]!;
    else if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();
    if (upper === "Z") {
      ops.push("h");
      x = startX;
      y = startY;
      prevCubic = prevQuad = null;
      cmd = "";
      continue;
    }
    if (!hasNumber()) {
      cmd = "";
      continue;
    }
    let first = true;
    while (hasNumber()) {
      const ox = rel ? x : 0,
        oy = rel ? y : 0;
      switch (upper) {
        case "M": {
          const nx = read() + ox,
            ny = read() + oy;
          if (first) {
            ops.push(`${num(nx)} ${num(ny)} m`);
            x = startX = nx;
            y = startY = ny;
          } else line(nx, ny);
          prevCubic = prevQuad = null;
          break;
        }
        case "L":
          line(read() + ox, read() + oy);
          prevCubic = prevQuad = null;
          break;
        case "H":
          line(read() + ox, y);
          prevCubic = prevQuad = null;
          break;
        case "V":
          line(x, read() + oy);
          prevCubic = prevQuad = null;
          break;
        case "C": {
          const x1 = read() + ox,
            y1 = read() + oy,
            x2 = read() + ox,
            y2 = read() + oy;
          cubic(x1, y1, x2, y2, read() + ox, read() + oy);
          prevQuad = null;
          break;
        }
        case "S": {
          const pc = prevCubic as { x: number; y: number } | null;
          const x1 = pc ? 2 * x - pc.x : x;
          const y1 = pc ? 2 * y - pc.y : y;
          const x2 = read() + ox,
            y2 = read() + oy;
          cubic(x1, y1, x2, y2, read() + ox, read() + oy);
          prevQuad = null;
          break;
        }
        case "Q": {
          const qx = read() + ox,
            qy = read() + oy,
            nx = read() + ox,
            ny = read() + oy;
          cubic(
            x + (2 / 3) * (qx - x),
            y + (2 / 3) * (qy - y),
            nx + (2 / 3) * (qx - nx),
            ny + (2 / 3) * (qy - ny),
            nx,
            ny,
          );
          prevQuad = { x: qx, y: qy };
          prevCubic = null;
          break;
        }
        case "T": {
          const pq = prevQuad as { x: number; y: number } | null;
          const qx: number = pq ? 2 * x - pq.x : x;
          const qy: number = pq ? 2 * y - pq.y : y;
          const nx = read() + ox,
            ny = read() + oy;
          cubic(
            x + (2 / 3) * (qx - x),
            y + (2 / 3) * (qy - y),
            nx + (2 / 3) * (qx - nx),
            ny + (2 / 3) * (qy - ny),
            nx,
            ny,
          );
          prevQuad = { x: qx, y: qy };
          prevCubic = null;
          break;
        }
        case "A": {
          let rx = Math.abs(read()),
            ry = Math.abs(read());
          const phi = (read() * Math.PI) / 180;
          const largeArc = read() !== 0,
            sweep = read() !== 0;
          const nx = read() + ox,
            ny = read() + oy;
          prevCubic = prevQuad = null;
          if (rx === 0 || ry === 0 || (nx === x && ny === y)) {
            line(nx, ny);
            break;
          }
          // SVG endpoint-to-center arc conversion (spec F.6.5), then cubics.
          const cosP = Math.cos(phi),
            sinP = Math.sin(phi);
          const dx = (x - nx) / 2,
            dy = (y - ny) / 2;
          const x1p = cosP * dx + sinP * dy,
            y1p = -sinP * dx + cosP * dy;
          const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
          if (lambda > 1) {
            const s = Math.sqrt(lambda);
            rx *= s;
            ry *= s;
          }
          const sign = largeArc !== sweep ? 1 : -1;
          const numRoot = Math.max(
            0,
            (rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p) /
              (rx * rx * y1p * y1p + ry * ry * x1p * x1p),
          );
          const coef = sign * Math.sqrt(numRoot);
          const cxp = (coef * rx * y1p) / ry,
            cyp = (-coef * ry * x1p) / rx;
          const cx = cosP * cxp - sinP * cyp + (x + nx) / 2;
          const cy = sinP * cxp + cosP * cyp + (y + ny) / 2;
          const angle = (ux: number, uy: number, vx: number, vy: number) => {
            const dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
            const a = Math.acos(Math.min(1, Math.max(-1, dot)));
            return ux * vy - uy * vx < 0 ? -a : a;
          };
          const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
          let dTheta = angle(
            (x1p - cxp) / rx,
            (y1p - cyp) / ry,
            (-x1p - cxp) / rx,
            (-y1p - cyp) / ry,
          );
          if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
          if (sweep && dTheta < 0) dTheta += 2 * Math.PI;
          const segments = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
          const delta = dTheta / segments;
          const kappa = (4 / 3) * Math.tan(delta / 4);
          const point = (t: number) => ({
            x: cx + rx * Math.cos(t) * cosP - ry * Math.sin(t) * sinP,
            y: cy + rx * Math.cos(t) * sinP + ry * Math.sin(t) * cosP,
          });
          const deriv = (t: number) => ({
            x: -rx * Math.sin(t) * cosP - ry * Math.cos(t) * sinP,
            y: -rx * Math.sin(t) * sinP + ry * Math.cos(t) * cosP,
          });
          for (let sIdx = 0; sIdx < segments; sIdx++) {
            const t1 = theta1 + sIdx * delta,
              t2 = t1 + delta;
            const p1 = point(t1),
              p2 = point(t2),
              d1 = deriv(t1),
              d2 = deriv(t2);
            cubic(
              p1.x + kappa * d1.x,
              p1.y + kappa * d1.y,
              p2.x - kappa * d2.x,
              p2.y - kappa * d2.y,
              p2.x,
              p2.y,
            );
          }
          x = nx;
          y = ny;
          prevCubic = null;
          break;
        }
        default:
          i = tokens.length;
          break;
      }
      first = false;
      if (upper === "M") cmd = rel ? "l" : "L";
    }
  }
  return ops.join("\n");
}

/** Real PDF axial/radial shading (sh operator) for a fill gradient.
 * Coordinates are in unit space; the content stream clips to the path,
 * then maps unit space onto the path bounds before painting. */
export interface ShadingSpec {
  name: string;
  type: "linear" | "radial";
  angle: number;
  /** RGB stops, or gray stops when `gray` (alpha mask). */
  stops: { offset: number; values: number[] }[];
  gray?: boolean;
}

interface ExtGStateSpec {
  name: string;
  fillAlpha?: number;
  strokeAlpha?: number;
  /** Soft-mask form content in artboard coordinates (luminosity); the
   * page transform in effect when gs is invoked maps it to the page. */
  maskContent?: string;
  maskBBox?: [number, number, number, number];
  /** Shadings referenced by the mask form content. */
  maskShadings?: ShadingSpec[];
}

export interface VectorPdfContent {
  content: string;
  extGStates: ExtGStateSpec[];
  shadings: ShadingSpec[];
  /** Live text items were present; caller must use the raster fallback. */
  hasLiveText: boolean;
}

const opacity01 = (value: number | undefined): number =>
  value === undefined || !Number.isFinite(value) ? 1 : Math.min(1, Math.max(0, value));

const cm = (a: number, b: number, c: number, d: number, e: number, f: number): string =>
  `${num(a)} ${num(b)} ${num(c)} ${num(d)} ${num(e)} ${num(f)} cm`;

/** SVG letteringTransform as PDF cm operators, same order and clamps. */
function letteringCm(item: LetteringItem): string[] {
  const x = Number.isFinite(item.x) ? item.x : 0;
  const y = Number.isFinite(item.y) ? item.y : 0;
  const angle = ((Number.isFinite(item.rotation) ? item.rotation : 0) * Math.PI) / 180;
  const sx = Number.isFinite(item.scaleX) ? Math.max(-20, Math.min(20, item.scaleX ?? 1)) : 1;
  const sy = Number.isFinite(item.scaleY) ? Math.max(-20, Math.min(20, item.scaleY ?? 1)) : 1;
  const skewX = Number.isFinite(item.skewX) ? Math.max(-60, Math.min(60, item.skewX ?? 0)) : 0;
  const skewY = Number.isFinite(item.skewY) ? Math.max(-60, Math.min(60, item.skewY ?? 0)) : 0;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  return [
    cm(1, 0, 0, 1, x, y),
    cm(cos, sin, -sin, cos, 0, 0),
    cm(1, 0, Math.tan((skewX * Math.PI) / 180), 1, 0, 0),
    cm(1, Math.tan((skewY * Math.PI) / 180), 0, 1, 0, 0),
    cm(sx, 0, 0, sy, 0, 0),
  ];
}

interface PaintSpec {
  fill?: PdfColor | null;
  stroke?: PdfColor | null;
  strokeWidth?: number | undefined;
  cap?: string | undefined;
  join?: string | undefined;
  dash?: number | undefined;
  fillRule?: "evenodd" | "nonzero";
  /** Extra group opacity multiplied into both alphas. */
  opacity?: number | undefined;
  /** Gradient fill painted as PDF shading clipped to the path; bounds
   * are in the same local space as the path operators. */
  gradient?: { gradient: FillGradient; bounds: { x: number; y: number; width: number; height: number } } | undefined;
  /** Extra alpha multiplied into gradient stop opacity. */
  gradientAlpha?: number | undefined;
}

/**
 * Build the vector content stream (artboard coordinates, y down; the
 * caller-supplied page transform flips it) plus the ExtGStates it uses.
 */
export function buildVectorPdfContent(
  doc: DocumentState,
  options: ExportOptions,
  page: { width: number; height: number },
): VectorPdfContent {
  const a = doc.artboard;
  const viewport = resolveExportViewport(doc, options);
  const scale = page.width / viewport.width;
  const out: string[] = [
    "q",
    cm(scale, 0, 0, -scale, -viewport.x * scale, page.height + viewport.y * scale),
  ];
  const extGStates: ExtGStateSpec[] = [];
  const shadings: ShadingSpec[] = [];
  let gsCounter = 0;
  let shadingCounter = 0;
  const registerShading = (spec: Omit<ShadingSpec, "name">, into?: ShadingSpec[]): string => {
    const name = `Sh${shadingCounter++}`;
    (into ?? shadings).push({ name, ...spec });
    return name;
  };
  const registerGs = (spec: Omit<ExtGStateSpec, "name">): string => {
    const name = `GS${gsCounter++}`;
    extGStates.push({ name, ...spec });
    return name;
  };

  const paint = (pathOps: string, spec: PaintSpec) => {
    if (!pathOps) return;
    if (spec.gradient && spec.gradient.bounds.width > 0 && spec.gradient.bounds.height > 0) {
      const { gradient, bounds } = spec.gradient;
      const group = opacity01(spec.opacity) * opacity01(spec.gradientAlpha);
      const rgb = (hex: string): number[] => {
        const c = parsePdfColor(hex);
        return c ? [c.r, c.g, c.b] : [0, 0, 0];
      };
      const shadingName = registerShading({
        type: gradient.type,
        angle: gradient.angle,
        stops: gradient.stops.map((st) => ({ offset: st.offset, values: rgb(st.color) })),
      });
      out.push("q");
      // Stop opacity below 1 becomes a luminosity soft mask painted with
      // a gray shading of the same geometry, so alpha is not flattened.
      if (gradient.stops.some((st) => st.opacity * group < 1)) {
        const maskShadings: ShadingSpec[] = [];
        const grayName = registerShading({
          type: gradient.type,
          angle: gradient.angle,
          gray: true,
          stops: gradient.stops.map((st) => ({
            offset: st.offset,
            values: [Math.min(1, Math.max(0, st.opacity * group))],
          })),
        }, maskShadings);
        const maskContent = [
          "q", pathOps, spec.fillRule === "evenodd" ? "W* n" : "W n",
          cm(bounds.width, 0, 0, bounds.height, bounds.x, bounds.y),
          `/${grayName} sh`, "Q",
        ].join("\n");
        const gsName = registerGs({
          maskContent,
          maskBBox: [bounds.x, bounds.y, bounds.x + bounds.width, bounds.y + bounds.height],
          maskShadings,
        });
        out.push(`/${gsName} gs`);
      }
      out.push(pathOps, spec.fillRule === "evenodd" ? "W* n" : "W n");
      out.push(cm(bounds.width, 0, 0, bounds.height, bounds.x, bounds.y));
      out.push(`/${shadingName} sh`, "Q");
      // Stroke (e.g. glyph optical weight) stays solid, painted after.
      if (spec.stroke && (spec.strokeWidth ?? 0) > 0) paint(pathOps, { ...spec, gradient: undefined, fill: null });
      return;
    }
    const fill = spec.fill ?? null;
    const stroke = spec.stroke && (spec.strokeWidth ?? 0) > 0 ? spec.stroke : null;
    if (!fill && !stroke) return;
    const group = opacity01(spec.opacity);
    const fillAlpha = fill ? fill.a * group : 1;
    const strokeAlpha = stroke ? stroke.a * group : 1;
    out.push("q");
    if (fillAlpha < 1 || strokeAlpha < 1) {
      const name = registerGs({
        ...(fillAlpha < 1 ? { fillAlpha } : {}),
        ...(strokeAlpha < 1 ? { strokeAlpha } : {}),
      });
      out.push(`/${name} gs`);
    }
    if (fill) out.push(`${num(fill.r)} ${num(fill.g)} ${num(fill.b)} rg`);
    if (stroke) {
      out.push(`${num(stroke.r)} ${num(stroke.g)} ${num(stroke.b)} RG`);
      out.push(`${num(spec.strokeWidth ?? 0)} w`);
      out.push(`${spec.cap === "butt" ? 0 : spec.cap === "square" ? 2 : 1} J`);
      out.push(`${spec.join === "miter" ? 0 : spec.join === "bevel" ? 2 : 1} j`);
      if (spec.dash && Number.isFinite(spec.dash) && spec.dash > 0) {
        out.push(`[${num(spec.dash)} ${num(spec.dash)}] 0 d`);
      }
    }
    out.push(pathOps);
    const evenOdd = spec.fillRule === "evenodd";
    out.push(fill && stroke ? (evenOdd ? "B*" : "B") : fill ? (evenOdd ? "f*" : "f") : "S");
    out.push("Q");
  };

  if (options.background) {
    const bg = parsePdfColor(a.background);
    if (bg) paint(`${num(viewport.x)} ${num(viewport.y)} ${num(viewport.width)} ${num(viewport.height)} re`, { fill: bg });
  }

  for (const o of doc.objects) {
    if (!o.visible || o.guide) continue;
    if (options.selection && !options.selection.objectIds.includes(o.id)) continue;
    const s = o.style;
    const fill = parsePdfColor(s.fill);
    if (fill) fill.a *= opacity01(s.fillOpacity);
    const objectGradient = normalizeFillGradient(s.fillGradient);
    const objectPath = geometryToExportPathData(o.geometry);
    // Geometry bounds (not path bounds): circle/arc export paths use arc
    // commands the outline parser does not measure.
    const gb = objectGradient ? geometryBounds(o.geometry) : null;
    const objectBounds = gb
      ? { x: gb.minX, y: gb.minY, width: gb.maxX - gb.minX, height: gb.maxY - gb.minY }
      : null;
    paint(svgPathToPdfOps(objectPath), {
      fill,
      ...(objectGradient && objectBounds
        ? { gradient: { gradient: objectGradient, bounds: objectBounds }, gradientAlpha: s.fillOpacity }
        : {}),
      stroke: parsePdfColor(s.stroke),
      strokeWidth: Number.isFinite(s.strokeWidth) ? Math.max(0, s.strokeWidth) : 0,
      cap: s.cap,
      join: s.join,
      dash: s.dash,
      fillRule: o.geometry.kind === "path" && o.geometry.holes?.length ? "evenodd" : "nonzero",
      opacity: s.opacity,
    });
  }

  const letteringItems = options.selection
    ? (doc.lettering ?? []).filter((item) => options.selection!.letteringIds.includes(item.id))
    : (doc.lettering ?? []);
  const ordered = [
    ...letteringItems.filter((item) => item.kind === "bridge" && !item.hidden),
    ...letteringItems.filter((item) => item.kind !== "bridge" && !item.hidden),
  ];
  const hasLiveText = ordered.some(
    (item) => item.kind === "text" && typeof item.text === "string" && !!item.text.trim(),
  );

  /** Soft mask cutting P08 gaps out of `item`, mirroring the SVG mask:
   * white page, black expanded front glyphs. Content is in artboard
   * coordinates; the gs is invoked under the page transform only. */
  const gapMaskName = (item: LetteringItem): string | undefined => {
    const gaps = validOverlapGaps(item, letteringItems);
    if (!gaps.length) return undefined;
    const parts: string[] = ["q", "1 g", `${num(viewport.x)} ${num(viewport.y)} ${num(viewport.width)} ${num(viewport.height)} re`, "f"];
    for (const { gap, front } of gaps) {
      const units =
        Number.isFinite(front.unitsPerEm) && (front.unitsPerEm ?? 0) > 0 ? front.unitsPerEm! : 1000;
      const size = Number.isFinite(front.size) ? Math.max(1, Math.min(1000, front.size)) : 48;
      const s = size / units;
      parts.push("q", ...letteringCm(front), cm(s, 0, 0, -s, 0, 0));
      parts.push("0 g", "0 G", `${num(overlapGapStrokeWidth(front, gap.width))} w`, "1 j");
      parts.push(svgPathToPdfOps(safePath(front.pathData)));
      parts.push(front.fillRule === "evenodd" ? "B*" : "B", "Q");
    }
    parts.push("Q");
    return registerGs({
      maskContent: parts.join("\n"),
      maskBBox: [viewport.x, viewport.y, viewport.x + viewport.width, viewport.y + viewport.height],
    });
  };

  for (const item of ordered) {
    const color = parsePdfColor(safeColor(item.color));
    const size = Number.isFinite(item.size) ? Math.max(1, Math.min(1000, item.size)) : 48;
    if (item.kind === "bridge") {
      const path = safePath(buildRibbonPath(item, letteringItems) ?? undefined);
      if (path) {
        const g = normalizeFillGradient(item.fillGradient);
        const b = g ? precisePathBounds(path, (x, y) => ({ x, y })) : null;
        paint(svgPathToPdfOps(path), {
          fill: color,
          ...(g && b ? { gradient: { gradient: g, bounds: b } } : {}),
        });
      }
      continue;
    }
    if (item.kind === "text") continue; // caller falls back to raster
    const maskName = item.kind === "outline" ? gapMaskName(item) : undefined;
    if (item.kind === "outline") {
      for (const { band, path } of outlineBandGeometries(item)) {
        // SMask alignment follows the CTM when gs is invoked, so apply it
        // at page level before any item transform.
        out.push("q", ...(maskName ? [`/${maskName} gs`] : []), cm(1, 0, 0, -1, 0, 0));
        paint(svgPathToPdfOps(path), {
          fill: parsePdfColor(safeColor(band.color)),
          fillRule: "evenodd",
        });
        out.push("Q");
      }
      const d = safePath(item.pathData);
      if (!d) continue;
      const units =
        Number.isFinite(item.unitsPerEm) && (item.unitsPerEm ?? 0) > 0 ? item.unitsPerEm! : 1000;
      const s = size / units;
      const weight = Number.isFinite(item.weight) ? Math.max(0, Math.min(20, item.weight ?? 0)) : 0;
      out.push(
        "q",
        ...(maskName ? [`/${maskName} gs`] : []),
        ...letteringCm(item),
        cm(s, 0, 0, -s, 0, 0),
      );
      const glyphGradient = normalizeFillGradient(item.fillGradient);
      const glyphBounds = glyphGradient ? precisePathBounds(d, (x, y) => ({ x, y })) : null;
      paint(svgPathToPdfOps(d), {
        fill: color,
        ...(glyphGradient && glyphBounds
          ? { gradient: { gradient: glyphGradient, bounds: glyphBounds } }
          : {}),
        stroke: color,
        strokeWidth: weight ? weight / s : 0,
        join: "round",
        fillRule: item.fillRule === "evenodd" ? "evenodd" : "nonzero",
      });
      out.push("Q");
      continue;
    }
    const shape =
      item.kind === "haraka"
        ? HARAKAT.find((m) => m.id === item.mark)
        : ORNAMENTS.find((m) => m.id === item.ornament);
    if (!shape) continue;
    const path = item.kind === "haraka" ? safePath(item.markPathData) || shape.path : shape.path;
    out.push(
      "q",
      ...letteringCm(item),
      cm(1, 0, 0, 1, -size / 2, -size / 2),
      cm(size / 100, 0, 0, size / 100, 0, 0),
    );
    const markGradient = normalizeFillGradient(item.fillGradient);
    const markBounds = markGradient ? precisePathBounds(path, (x, y) => ({ x, y })) : null;
    paint(svgPathToPdfOps(path), {
      fill: color,
      fillRule: "evenodd",
      ...(markGradient && markBounds ? { gradient: { gradient: markGradient, bounds: markBounds } } : {}),
    });
    out.push("Q");
  }

  out.push("Q");
  return { content: out.join("\n"), extGStates, shadings, hasLiveText };
}

/** PDF function dict interpolating shading stops (stitching when the
 * stops do not span the full domain with a single segment). */
function shadingFunction(stops: ShadingSpec["stops"]): Record<string, unknown> {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  const points = [
    ...(sorted[0]!.offset > 0 ? [{ offset: 0, values: sorted[0]!.values }] : []),
    ...sorted,
    ...(sorted[sorted.length - 1]!.offset < 1
      ? [{ offset: 1, values: sorted[sorted.length - 1]!.values }]
      : []),
  ];
  const segment = (a: number[], b: number[]) => ({
    FunctionType: 2, Domain: [0, 1], C0: a, C1: b, N: 1,
  });
  if (points.length === 2) return segment(points[0]!.values, points[1]!.values);
  return {
    FunctionType: 3,
    Domain: [0, 1],
    Functions: points.slice(1).map((point, i) => segment(points[i]!.values, point.values)),
    Bounds: points.slice(1, -1).map((point) => point.offset),
    Encode: points.slice(1).flatMap(() => [0, 1]),
  };
}

function shadingDict(spec: ShadingSpec): Record<string, unknown> {
  const coords =
    spec.type === "radial"
      ? [0.5, 0.5, 0, 0.5, 0.5, 0.5]
      : (() => {
          const e = linearGradientEndpoints(spec.angle);
          return [e.x1, e.y1, e.x2, e.y2];
        })();
  return {
    ShadingType: spec.type === "radial" ? 3 : 2,
    ColorSpace: PDFName.of(spec.gray ? "DeviceGray" : "DeviceRGB"),
    Coords: coords,
    Function: shadingFunction(spec.stops),
    Extend: [true, true],
  };
}

/** Render the vector PDF blob. Page size follows the artboard proportions. */
export async function renderVectorPdf(
  doc: DocumentState,
  options: ExportOptions,
  page: { width: number; height: number },
): Promise<Blob> {
  const { content, extGStates, shadings } = buildVectorPdfContent(doc, options, page);
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.name ? `${doc.name} — Logo Studio` : "Logo Studio — Logo");
  pdf.setCreator("Logo Grid Studio");
  const pdfPage = pdf.addPage([page.width, page.height]);
  const context = pdf.context;
  for (const spec of extGStates) {
    const dict: Record<string, unknown> = { Type: "ExtGState" };
    if (spec.fillAlpha !== undefined) dict["ca"] = spec.fillAlpha;
    if (spec.strokeAlpha !== undefined) dict["CA"] = spec.strokeAlpha;
    if (spec.maskContent) {
      const maskShadingRefs: Record<string, unknown> = {};
      for (const shading of spec.maskShadings ?? [])
        maskShadingRefs[shading.name] = context.register(context.obj(shadingDict(shading) as never));
      const form = context.flateStream(spec.maskContent, {
        Type: "XObject",
        Subtype: "Form",
        BBox: spec.maskBBox ?? [0, 0, page.width, page.height],
        Group: { S: "Transparency", CS: "DeviceGray" },
        ...(spec.maskShadings?.length ? { Resources: { Shading: maskShadingRefs } } : {}),
      } as never);
      dict["SMask"] = { S: "Luminosity", G: context.register(form) };
    }
    pdfPage.node.setExtGState(PDFName.of(spec.name), context.register(context.obj(dict as never)));
  }
  if (shadings.length) {
    const refs: Record<string, unknown> = {};
    for (const shading of shadings)
      refs[shading.name] = context.register(context.obj(shadingDict(shading) as never));
    const resources = pdfPage.node.Resources();
    if (resources) resources.set(PDFName.of("Shading"), context.obj(refs as never));
  }
  const stream = context.flateStream(content);
  pdfPage.node.addContentStream(context.register(stream));
  const bytes = await pdf.save({ useObjectStreams: false });
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}
