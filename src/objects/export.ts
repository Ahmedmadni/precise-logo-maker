import type { Artboard, DocumentState } from "../store/studioStore";
import { geometryToExportPathData } from "./render";
import type { VectorObject } from "../core/geometry/types";
import { arcContainsAngle, pointOnCircle } from "../core/geometry/math";
import {
  HARAKAT, ORNAMENTS, letteringSvg, overlapGapMaskId, safePath, validOverlapGaps, xmlEscape,
  type LetteringItem,
} from "../calligraphy/model";
import { outlineBandGeometries, outlineBandsSvg } from "../calligraphy/multipleOutlines";
import { preciseGlyphBounds, precisePathBounds } from "../calligraphy/morph";
import { buildRibbonPath } from "../calligraphy/ribbonJoin";
import { gradientPaintId, gradientSvgDef, normalizeFillGradient } from "../core/gradient";

/** Protect SVG exports from malformed imported project style values. */
const safePaint = (value: string): string =>
  /^(?:none|transparent|currentColor|#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s]+\)|[a-zA-Z]{2,30})$/.test(value) ? value : "none";
const opacity01 = (value: number | undefined): number =>
  value === undefined || !Number.isFinite(value) ? 1 : Math.min(1, Math.max(0, value));

const safeCap=(value:unknown)=>value==="butt"||value==="square"?value:"round";
const safeJoin=(value:unknown)=>value==="miter"||value==="bevel"?value:"round";

const objectToSvg = (o: VectorObject): string => {
  const s = o.style;
  const gradient = normalizeFillGradient(s.fillGradient);
  const paintId = gradientPaintId(o.id);
  const extras = [
    opacity01(s.fillOpacity) !== 1 ? ` fill-opacity="${opacity01(s.fillOpacity)}"` : "",
    opacity01(s.opacity) !== 1 ? ` opacity="${opacity01(s.opacity)}"` : "",
    s.dash && Number.isFinite(s.dash) && s.dash > 0 ? ` stroke-dasharray="${s.dash} ${s.dash}"` : "",
  ].join("");
  return `  ${gradient ? gradientSvgDef(paintId, gradient) : ""}<path id="${xmlEscape(o.id)}" data-name="${xmlEscape(o.name)}" d="${geometryToExportPathData(
    o.geometry,
  )}"${o.geometry.kind==="path"&&o.geometry.holes?.length?' fill-rule="evenodd"':""} fill="${gradient ? `url(#${paintId})` : safePaint(s.fill)}" stroke="${safePaint(s.stroke)}" stroke-width="${Number.isFinite(s.strokeWidth) ? Math.max(0, s.strokeWidth) : 0}" stroke-linecap="${safeCap(s.cap)}" stroke-linejoin="${safeJoin(s.join)}"${extras} />`;
};

export interface ExportOptions {
  /** Include the artboard background rectangle. */
  background: boolean;
  /** P16: export only these objects/lettering items when present. */
  selection?: { objectIds: readonly string[]; letteringIds: readonly string[] };
  /** PDF only: vector paths by default; "raster" forces the legacy
   * high-resolution image PDF. Live text always uses the raster fallback. */
  pdfMode?: "vector" | "raster";
  /** Crop the export viewport to the visible artwork bounds (plus
   * `cropPadding`) instead of the whole artboard. Default off: the
   * artboard export is unchanged unless this is explicitly enabled. */
  cropToContent?: boolean | undefined;
  /** Padding in artboard px around the cropped content. Default 8. */
  cropPadding?: number | undefined;
}

export interface ContentBounds { x: number; y: number; width: number; height: number }
export const DEFAULT_CROP_PADDING = 8;
export const MAX_CROP_PADDING = 500;
export const clampCropPadding = (value: number | undefined): number =>
  value === undefined || !Number.isFinite(value)
    ? DEFAULT_CROP_PADDING
    : Math.min(MAX_CROP_PADDING, Math.max(0, value));

type Box = { minX: number; minY: number; maxX: number; maxY: number };
const unionBox = (box: Box | null, b: ContentBounds | null, expand = 0): Box | null => {
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return box;
  const next = {
    minX: b.x - expand, minY: b.y - expand,
    maxX: b.x + b.width + expand, maxY: b.y + b.height + expand,
  };
  return box
    ? {
        minX: Math.min(box.minX, next.minX), minY: Math.min(box.minY, next.minY),
        maxX: Math.max(box.maxX, next.maxX), maxY: Math.max(box.maxY, next.maxY),
      }
    : next;
};
const pointsBox = (points: { x: number; y: number }[]): ContentBounds | null => {
  const finite = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!finite.length) return null;
  const xs = finite.map((p) => p.x), ys = finite.map((p) => p.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
};

/** Conservative stroke expansion so thick strokes are never clipped:
 * half width normally, more for square caps and miter joins (SVG/PDF
 * default miter limit 4 allows a spike up to twice the stroke width). */
const strokeExpansion = (o: VectorObject): number => {
  const s = o.style;
  const width = Number.isFinite(s.strokeWidth) ? Math.max(0, s.strokeWidth) : 0;
  if (!width || safePaint(s.stroke) === "none" || safePaint(s.stroke) === "transparent") return 0;
  if (opacity01(s.opacity) === 0) return 0;
  if (s.join === "miter") return width * 2;
  if (s.cap === "square") return width * 0.75;
  return width / 2;
};

const objectBounds = (o: VectorObject): ContentBounds | null => {
  const g = o.geometry;
  let bounds: ContentBounds | null = null;
  if (g.kind === "line") bounds = pointsBox([g.a, g.b]);
  else if (g.kind === "circle") {
    const r = Math.abs(g.radius);
    bounds = { x: g.center.x - r, y: g.center.y - r, width: r * 2, height: r * 2 };
  } else if (g.kind === "arc") {
    const points = [pointOnCircle(g.center, g.radius, g.startAngle), pointOnCircle(g.center, g.radius, g.endAngle)];
    for (const angle of [0, 90, 180, 270])
      if (arcContainsAngle(g, angle)) points.push(pointOnCircle(g.center, g.radius, angle));
    bounds = pointsBox(points);
  } else {
    bounds = precisePathBounds(geometryToExportPathData(g), (x, y) => ({ x, y }));
  }
  if (!bounds) return null;
  const expand = strokeExpansion(o);
  return {
    x: bounds.x - expand, y: bounds.y - expand,
    width: bounds.width + expand * 2, height: bounds.height + expand * 2,
  };
};

/** Apply a lettering item's SVG transform (translate/rotate/skew/scale,
 * in SVG list order) to a pre-transform point. */
const letteringPoint = (item: LetteringItem, px: number, py: number) => {
  const bounded = (v: number | undefined, fallback: number, min: number, max: number) =>
    Number.isFinite(v) ? Math.max(min, Math.min(max, v!)) : fallback;
  const sx = bounded(item.scaleX, 1, -20, 20), sy = bounded(item.scaleY, 1, -20, 20);
  const skewX = Math.tan(bounded(item.skewX, 0, -60, 60) * Math.PI / 180);
  const skewY = Math.tan(bounded(item.skewY, 0, -60, 60) * Math.PI / 180);
  const angle = (Number.isFinite(item.rotation) ? item.rotation : 0) * Math.PI / 180;
  const x1 = px * sx, y1 = py * sy;
  const y2 = y1 + skewY * x1, x2 = x1 + skewX * y2;
  return {
    x: (Number.isFinite(item.x) ? item.x : 0) + x2 * Math.cos(angle) - y2 * Math.sin(angle),
    y: (Number.isFinite(item.y) ? item.y : 0) + x2 * Math.sin(angle) + y2 * Math.cos(angle),
  };
};

const letteringBounds = (item: LetteringItem, all: LetteringItem[]): ContentBounds | null => {
  if (item.hidden) return null;
  const size = Number.isFinite(item.size) ? Math.max(1, Math.min(1000, item.size)) : 48;
  if (item.kind === "bridge") {
    const path = safePath(buildRibbonPath(item, all) ?? undefined);
    return path ? precisePathBounds(path, (x, y) => ({ x, y })) : null;
  }
  if (item.kind === "outline") {
    let box: Box | null = null;
    // Optical weight is a round-join stroke around the ink.
    const weight = Number.isFinite(item.weight) ? Math.max(0, Math.min(20, item.weight ?? 0)) : 0;
    const scaleFactor = Math.max(
      Math.abs(Number.isFinite(item.scaleX) ? item.scaleX ?? 1 : 1),
      Math.abs(Number.isFinite(item.scaleY) ? item.scaleY ?? 1 : 1),
    );
    box = unionBox(box, preciseGlyphBounds(item), (weight / 2) * Math.max(1, scaleFactor));
    // P09 bands are real geometry in outline convention (y flipped).
    for (const { path } of outlineBandGeometries(item))
      box = unionBox(box, precisePathBounds(path, (x, y) => ({ x, y: -y })));
    return box
      ? { x: box.minX, y: box.minY, width: box.maxX - box.minX, height: box.maxY - box.minY }
      : null;
  }
  if (item.kind === "haraka" || item.kind === "ornament") {
    const shape = item.kind === "haraka"
      ? HARAKAT.find((m) => m.id === item.mark)
      : ORNAMENTS.find((m) => m.id === item.ornament);
    if (!shape) return null;
    const path = item.kind === "haraka" ? safePath(item.markPathData) || shape.path : shape.path;
    return precisePathBounds(path, (x, y) =>
      letteringPoint(item, ((x - 50) * size) / 100, ((y - 50) * size) / 100));
  }
  // Live text has no outline geometry: conservative estimate (0.75em per
  // non-combining character, 1.4em line height) so cropping does not cut
  // it; converting to outlines gives exact bounds.
  const text = typeof item.text === "string" ? item.text : "";
  if (!text.trim()) return null;
  const chars = [...text].filter((ch) => !/\p{M}/u.test(ch)).length;
  const halfWidth = Math.max(size * 0.4, (chars * size * 0.75) / 2);
  return pointsBox([
    letteringPoint(item, -halfWidth, -size * 0.9),
    letteringPoint(item, halfWidth, -size * 0.9),
    letteringPoint(item, -halfWidth, size * 0.5),
    letteringPoint(item, halfWidth, size * 0.5),
  ]);
};

/**
 * Tight bounds of the artwork an export would draw: visible objects and
 * lettering (glyphs, harakat, ornaments, bridges, outline bands, stroke
 * widths), honoring the selection filter. Guides, hidden items and the
 * artboard background never contribute. Null when nothing is visible.
 */
export const exportContentBounds = (
  doc: DocumentState,
  selection?: ExportOptions["selection"],
): ContentBounds | null => {
  let box: Box | null = null;
  for (const o of doc.objects) {
    if (!o.visible || o.guide || opacity01(o.style.opacity) === 0) continue;
    if (selection && !selection.objectIds.includes(o.id)) continue;
    // A shape with neither fill nor stroke paints nothing.
    if (safePaint(o.style.fill) === "none" && !normalizeFillGradient(o.style.fillGradient) && strokeExpansion(o) === 0) continue;
    box = unionBox(box, objectBounds(o));
  }
  const lettering = selection
    ? (doc.lettering ?? []).filter((item) => selection.letteringIds.includes(item.id))
    : doc.lettering ?? [];
  for (const item of lettering) box = unionBox(box, letteringBounds(item, lettering));
  if (!box) return null;
  return { x: box.minX, y: box.minY, width: box.maxX - box.minX, height: box.maxY - box.minY };
};

/**
 * The rectangle an export covers: the whole artboard by default, or the
 * content bounds plus padding when cropping. Cropping empty/hidden
 * artwork fails with a clear Arabic message instead of silently
 * exporting the full artboard. When the background is enabled it fills
 * this rectangle (the cropped area), not the original artboard.
 */
export const resolveExportViewport = (doc: DocumentState, options: ExportOptions): ContentBounds => {
  const a = doc.artboard;
  if (!options.cropToContent) return { x: 0, y: 0, width: a.width, height: a.height };
  const bounds = exportContentBounds(doc, options.selection);
  if (!bounds)
    throw new Error("لا يوجد محتوى مرئي لقصّ التصدير على حدوده؛ أظهر عنصرًا واحدًا على الأقل أو عطّل خيار القصّ");
  const padding = clampCropPadding(options.cropPadding);
  const width = Math.max(1, bounds.width + padding * 2);
  const height = Math.max(1, bounds.height + padding * 2);
  return {
    x: bounds.x + bounds.width / 2 - width / 2,
    y: bounds.y + bounds.height / 2 - height / 2,
    width, height,
  };
};

/** P16: export filename from the project name, keeping Arabic names. */
export const exportFilename = (doc: DocumentState, extension: string, fallback = "logo"): string => {
  const base = (doc.name ?? "")
    .replace(/\s+/g, " ").trim().slice(0, 80)
    .replace(/[\\/:*?"<>|]/g, "-")
    .split("").filter((ch) => ch.charCodeAt(0) >= 32).join("")
    .replace(/^\.+/, "").trim();
  return `${base || fallback}.${extension}`;
};

export const MAX_PNG_EDGE=4096;
export const MAX_PNG_PIXELS=4096*4096;
export function pngDimensions(artboard:Pick<Artboard,"width"|"height">,size:number):{width:number;height:number}|null{
  if(![artboard.width,artboard.height,size].every(Number.isFinite)||artboard.width<=0||artboard.height<=0||size<1)return null;
  const width=Math.round(size),height=Math.max(1,Math.round(width*artboard.height/artboard.width));
  if(width>MAX_PNG_EDGE||height>MAX_PNG_EDGE||width*height>MAX_PNG_PIXELS)return null;
  return {width,height};
}
export const hasExportLiveText=(doc:DocumentState):boolean=>(doc.lettering??[]).some(i=>!i.hidden&&i.kind==="text"&&typeof i.text==="string"&&!!i.text.trim());

/** Count visible export candidates; editor-only construction guides are excluded. */
export const hasExportArtwork=(doc:DocumentState,selection?:ExportOptions["selection"]):boolean=>{
  const objects=selection?doc.objects.filter(o=>selection.objectIds.includes(o.id)):doc.objects;
  const lettering=selection?(doc.lettering??[]).filter(i=>selection.letteringIds.includes(i.id)):(doc.lettering??[]);
  return objects.some(o=>o.visible&&!o.guide&&(o.style.opacity??1)>0)||lettering.some(i=>!i.hidden&&(i.kind!=="text"||typeof i.text==="string"&&!!i.text.trim()));
};

export const buildSvgDocument = (
  doc: DocumentState,
  options: ExportOptions = { background: true },
  rasterSize?:{width:number;height:number},
): string => {
  const a: Artboard = doc.artboard;
  if(![a.width,a.height].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>0))throw new Error("Invalid artboard dimensions");
  if(rasterSize&&(![rasterSize.width,rasterSize.height].every(n=>Number.isInteger(n)&&n>0&&n<=MAX_PNG_EDGE)||rasterSize.width*rasterSize.height>MAX_PNG_PIXELS))throw new Error("Invalid raster viewport");
  const body = doc.objects
    .filter((o) => o.visible && !o.guide && (!options.selection || options.selection.objectIds.includes(o.id)))
    .map(objectToSvg)
    .join("\n");
  const letteringItems = options.selection
    ? (doc.lettering ?? []).filter((item) => options.selection!.letteringIds.includes(item.id))
    : doc.lettering ?? [];
  // Place calligraphic joins behind glyph outlines so the joined endpoints
  // stay optically clean, independently of the layer insertion order.
  const orderedLettering = [
    ...letteringItems.filter((item) => item.kind === "bridge" && !item.hidden),
    ...letteringItems.filter((item) => item.kind !== "bridge" && !item.hidden),
  ];
  const lettering = orderedLettering.map((item) => {
    const bands = outlineBandsSvg(item);
    const maskedBands = bands && validOverlapGaps(item, letteringItems).length
      ? `<g mask="url(#${overlapGapMaskId(item)})">\n${bands}\n</g>` : bands;
    return [maskedBands, letteringSvg(item, letteringItems)].filter(Boolean).join("\n");
  }).filter(Boolean).join("\n");
  const hasLiveCustomText = letteringItems.some((item) => !item.hidden && item.kind === "text" && item.font === "Custom Thuluth");
  const embeddedFont = hasLiveCustomText && doc.customThuluthFont && /^data:(?:font\/(?:ttf|otf|woff|woff2|sfnt)|application\/(?:octet-stream|x-font-ttf|font-woff));base64,[A-Za-z0-9+/=]+$/.test(doc.customThuluthFont)
    ? `  <defs><style>@font-face { font-family: "Custom Thuluth"; src: url("${doc.customThuluthFont}"); }</style></defs>\n`
    : "";
  const viewport = resolveExportViewport(doc, options);
  const bg = options.background
    ? `  <rect ${viewport.x || viewport.y ? `x="${viewport.x}" y="${viewport.y}" ` : ""}width="${viewport.width}" height="${viewport.height}" fill="${safePaint(a.background)}" />\n`
    : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${rasterSize?.width??viewport.width}" height="${rasterSize?.height??viewport.height}" viewBox="${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}">`,
    (doc.name ? `  <title>${xmlEscape(doc.name)}</title>\n` : "") + embeddedFont + bg + [body, lettering].filter(Boolean).join("\n"),
    "</svg>",
    "",
  ].join("\n");
};

export const downloadSvg = (doc: DocumentState, filename = "logo.svg", options: ExportOptions = { background: true }): void => {
  const blob = new Blob([buildSvgDocument(doc, options)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
};

/** Rasterises the exported SVG to a PNG blob at the requested pixel width. */
export const renderPng = async (doc: DocumentState, size: number, options: ExportOptions = { background: true }): Promise<Blob> => {
  const dimensions=pngDimensions(resolveExportViewport(doc, options),size);
  if(!dimensions)throw new Error("PNG dimensions exceed supported limits (4096 px per edge). Choose a smaller width or export SVG.");
  const svg = buildSvgDocument(doc, options,dimensions);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  let canvas:HTMLCanvasElement|undefined;
  let image:HTMLImageElement|undefined;
  try {
    const rasterImage = new Image();
    image = rasterImage;
    rasterImage.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      const finish=(error?:Error)=>{
        clearTimeout(timeout);rasterImage.onload=null;rasterImage.onerror=null;
        if(error)reject(error);else resolve();
      };
      const timeout=setTimeout(()=>finish(new Error("SVG rasterisation timed out")),30000);
      rasterImage.onload = () => finish();
      rasterImage.onerror = () => finish(new Error("Failed to rasterise SVG"));
      try { rasterImage.src = url; }
      catch (error) {
        finish(error instanceof Error ? error : new Error("Failed to load SVG image"));
      }
    });
    canvas = document.createElement("canvas");
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(rasterImage, 0, 0, canvas.width, canvas.height);
    const raster=canvas;
    return await new Promise<Blob>((resolve, reject) => {
      const timeout=setTimeout(()=>reject(new Error("PNG encoding timed out")),30000);
      try{raster.toBlob(blob=>{
        clearTimeout(timeout);
        if(blob&&blob.size>0)resolve(blob);else reject(new Error("PNG encoding failed"));
      },"image/png");}catch(error){clearTimeout(timeout);reject(error);}
    });
  } finally {
    if(image){
      image.onload=null;
      image.onerror=null;
      // Drop the decoded SVG bitmap immediately; large exports can otherwise
      // retain a second full-size pixel buffer until the image is collected.
      try { image.src=""; } catch { /* cleanup must not mask the export result */ }
    }
    if(canvas){canvas.width=0;canvas.height=0;}
    URL.revokeObjectURL(url);
  }
};

export const downloadPng = async (
  doc: DocumentState,
  size = 1024,
  filename = `logo-${Math.round(size)}.png`,
  options: ExportOptions = { background: true },
): Promise<void> => {
  const blob = await renderPng(doc, size, options);
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
};
