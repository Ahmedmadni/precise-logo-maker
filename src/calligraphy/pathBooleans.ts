import polygonClipping, { type Geom } from "polygon-clipping";
import type { LetteringItem } from "./model";
import { filledGlyphGeometry, geometryArea, geometryToOutlinePath } from "./bakeUnion";

const { union, difference, intersection, xor } = polygonClipping;

/**
 * P07 — boolean path operations on selected glyph outlines.
 *
 * Reuses the existing bakeUnion flattening (Bézier curves approximated to
 * 0.25 artboard px, holes/even-odd preserved) and polygon-clipping, so
 * results are real editable vector outlines, never a visual mask.
 * Order matters and follows the caller's id order (document order in the
 * UI): subtract keeps the first shape minus the rest; trim keeps the last
 * (front) shape whole and cuts overlaps out of the ones behind it.
 */
export type PathBooleanOp =
  "union" | "subtract" | "intersect" | "exclude" | "divide" | "trim" | "compound";

export const PATH_BOOLEAN_LABELS: Record<PathBooleanOp, string> = {
  union: "دمج",
  subtract: "طرح",
  intersect: "تقاطع",
  exclude: "استبعاد",
  divide: "تقسيم",
  trim: "تشذيب",
  compound: "مسار مركب",
};

export type PathBooleanResult =
  { ok: true; outlines: LetteringItem[]; sourceIds: string[] } | { ok: false; reason: string };

const MIN_AREA = 0.05;
const MAX_PATH_LENGTH = 500_000;
const MAX_SOURCES = 12;

const usable = (geom: Geom): boolean => geom.length > 0 && geometryArea(geom) > MIN_AREA;

function divideFaces(geoms: Geom[]): Geom[] {
  // Arrangement faces: split every existing face by each new shape, then
  // add the part of the new shape not covered by any previous shape.
  let faces: Geom[] = [geoms[0]!];
  const covered: Geom[] = [geoms[0]!];
  for (const geom of geoms.slice(1)) {
    const next: Geom[] = [];
    for (const face of faces) {
      const outside = difference(face, geom);
      if (usable(outside)) next.push(outside);
      const inside = intersection(face, geom);
      if (usable(inside)) next.push(inside);
    }
    const previous = covered.length > 1 ? union(covered[0]!, ...covered.slice(1)) : covered[0]!;
    const remainder = difference(geom, previous);
    if (usable(remainder)) next.push(remainder);
    faces = next;
    covered.push(geom);
    if (faces.length > 64) break;
  }
  return faces;
}

function trimShapes(geoms: Geom[]): Geom[] {
  // Front shape (last) stays whole; each shape behind loses whatever the
  // shapes in front of it cover.
  return geoms
    .map((geom, index) => {
      const front = geoms.slice(index + 1);
      if (!front.length) return geom;
      const cover = front.length > 1 ? union(front[0]!, ...front.slice(1)) : front[0]!;
      return difference(geom, cover);
    })
    .filter(usable);
}

export function booleanGlyphOperation(
  items: LetteringItem[],
  ids: readonly string[],
  op: PathBooleanOp,
): PathBooleanResult {
  const sources = ids
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is LetteringItem => !!item);
  if (sources.length < 2)
    return { ok: false, reason: "حدد حرفين متجهيين على الأقل لتنفيذ العملية" };
  if (sources.length > MAX_SOURCES)
    return { ok: false, reason: `الحد الآمن ${MAX_SOURCES} حرفًا في العملية الواحدة` };
  if (sources.some((item) => item.kind !== "outline" || !item.pathData))
    return { ok: false, reason: "العمليات المنطقية تعمل على الحروف المحوّلة إلى مسارات فقط" };
  if (sources.some((item) => item.hidden))
    return { ok: false, reason: "أظهر جميع الحروف المحددة أولاً" };
  if (sources.some((item) => (item.weight ?? 0) !== 0))
    return { ok: false, reason: "أزل السُمك الإضافي Stroke من الحروف المحددة قبل العملية" };

  const geoms: Geom[] = [];
  for (const item of sources) {
    const geom = filledGlyphGeometry(item);
    if (!geom)
      return {
        ok: false,
        reason: "تعذر تحويل أحد الحروف إلى حدود متجهة سليمة (مسار مفتوح أو غير صالح)",
      };
    geoms.push(geom);
  }

  try {
    let results: Geom[];
    switch (op) {
      case "union":
        results = [union(geoms[0]!, ...geoms.slice(1))];
        break;
      case "subtract":
        results = [difference(geoms[0]!, ...geoms.slice(1))];
        break;
      case "intersect":
        results = [intersection(geoms[0]!, ...geoms.slice(1))];
        break;
      case "exclude":
        results = [xor(geoms[0]!, ...geoms.slice(1))];
        break;
      case "divide":
        results = divideFaces(geoms);
        break;
      case "trim":
        results = trimShapes(geoms);
        break;
      case "compound":
        // One compound path: every contour kept as-is under even-odd, so
        // overlaps become holes exactly like Illustrator's compound path.
        results = [geoms.flatMap((geom) => geom as number[][][][]) as Geom];
        break;
    }
    results = results.filter(usable);
    if (!results.length)
      return { ok: false, reason: "النتيجة فارغة؛ تحقق من تداخل الحروف المحددة" };

    const sourceIds = sources.map((item) => item.id);
    const outlines: LetteringItem[] = [];
    for (const geom of results) {
      const path = geometryToOutlinePath(geom);
      if (!path || path.length > MAX_PATH_LENGTH)
        return { ok: false, reason: "المسار الناتج كبير جدًا؛ قسّم الحروف إلى مجموعات أصغر" };
      outlines.push({
        id: `bool-${crypto.randomUUID()}`,
        kind: "outline",
        x: 0,
        y: 0,
        size: 1000,
        unitsPerEm: 1000,
        rotation: 0,
        color: sources[0]!.color,
        fillRule: "evenodd",
        pathData: path,
        sourceText: `${PATH_BOOLEAN_LABELS[op]} - ${sources[0]!.sourceText ?? "خط عربي"}`,
        bakedSourceIds: sourceIds,
      });
    }
    return { ok: true, outlines, sourceIds };
  } catch {
    return { ok: false, reason: "فشلت العملية هندسيًا؛ لم يتغير المشروع" };
  }
}
