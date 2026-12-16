import type { LetteringItem } from "../calligraphy/model";
import { preciseGlyphBounds } from "../calligraphy/morph";

/**
 * P17 — local composition assistant.
 *
 * Honest scope: these are deterministic geometric rules computed on this
 * device from the current glyph bounds. No external AI model is called, no
 * API key is used and no design data leaves the device. (The separate
 * "AI construction" dialog is the website-only server feature; this
 * assistant works offline, including in the Android build.)
 *
 * Every suggestion is only a proposal: nothing changes until the designer
 * accepts it, acceptance is one undo entry through the existing
 * `updateLetteringMany` action, and the result stays ordinary editable
 * vector glyphs. Locked or hidden glyphs are never patched.
 */

export type SuggestionKind =
  "balance" | "distribution" | "overlap" | "baseline" | "negative-space" | "elongation" | "color";

export interface CompositionSuggestion {
  id: string;
  kind: SuggestionKind;
  title: string;
  /** Measured reason, in Arabic, so the designer can judge the proposal. */
  reason: string;
  entries: { id: string; patch: Partial<LetteringItem> }[];
  /** Numeric patches can be softened with the strength slider before accepting. */
  adjustable: boolean;
}

type Bounds = { x: number; y: number; width: number; height: number };
type Measured = { item: LetteringItem; bounds: Bounds };

const round1 = (v: number) => Math.round(v * 10) / 10;

function measure(items: LetteringItem[]): Measured[] {
  return items
    .filter((item) => item.kind === "outline" && !item.hidden && !item.locked)
    .flatMap((item) => {
      const bounds = preciseGlyphBounds(item);
      return bounds && bounds.width > 0 && bounds.height > 0 ? [{ item, bounds }] : [];
    });
}

function unionBounds(measured: Measured[]): Bounds | null {
  if (!measured.length) return null;
  const minX = Math.min(...measured.map((m) => m.bounds.x));
  const minY = Math.min(...measured.map((m) => m.bounds.y));
  const maxX = Math.max(...measured.map((m) => m.bounds.x + m.bounds.width));
  const maxY = Math.max(...measured.map((m) => m.bounds.y + m.bounds.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

const shift = (measured: Measured[], dx: number, dy: number) =>
  measured.map(({ item }) => ({
    id: item.id,
    patch: { x: round1(item.x + dx), y: round1(item.y + dy) },
  }));

/** Rotate a hex colour's hue; returns null for non-hex colours. */
export function complementaryColor(color: string, degrees = 150): string | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const value = parseInt(match[1]!, 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  const nextHue = (hue + degrees) % 360;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * Math.max(saturation, 0.45);
  const x = chroma * (1 - Math.abs(((nextHue / 60) % 2) - 1));
  const m = lightness - chroma / 2;
  const [rr, gg, bb] =
    nextHue < 60
      ? [chroma, x, 0]
      : nextHue < 120
        ? [x, chroma, 0]
        : nextHue < 180
          ? [0, chroma, x]
          : nextHue < 240
            ? [0, x, chroma]
            : nextHue < 300
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const hex = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + m)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(rr)}${hex(gg)}${hex(bb)}`;
}

export function compositionSuggestions(
  items: LetteringItem[],
  artboard: { width: number; height: number },
): CompositionSuggestion[] {
  const measured = measure(items);
  const total = unionBounds(measured);
  if (!total || measured.length < 1) return [];
  const suggestions: CompositionSuggestion[] = [];
  const centre = { x: total.x + total.width / 2, y: total.y + total.height / 2 };

  // 1) Balance: ink centre vs artboard centre.
  const dx = artboard.width / 2 - centre.x;
  const dy = artboard.height / 2 - centre.y;
  if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
    suggestions.push({
      id: "balance",
      kind: "balance",
      title: "موازنة التركيب في منتصف اللوحة",
      reason: `مركز الحبر يبعد عن منتصف اللوحة بمقدار ${Math.round(Math.abs(dx))} أفقيًا و${Math.round(Math.abs(dy))} رأسيًا.`,
      entries: shift(measured, dx, dy),
      adjustable: true,
    });
  }

  if (measured.length >= 3) {
    // 2) Distribution: equalise horizontal gaps, keeping the total span.
    const ordered = [...measured].sort(
      (a, b) => a.bounds.x + a.bounds.width / 2 - (b.bounds.x + b.bounds.width / 2),
    );
    const gaps = ordered
      .slice(1)
      .map((m, i) => m.bounds.x - (ordered[i]!.bounds.x + ordered[i]!.bounds.width));
    const meanGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    const spread = Math.max(...gaps) - Math.min(...gaps);
    if (spread > 14) {
      let cursor = ordered[0]!.bounds.x;
      const entries = ordered.map((m) => {
        const entry = { id: m.item.id, patch: { x: round1(m.item.x + (cursor - m.bounds.x)) } };
        cursor += m.bounds.width + meanGap;
        return entry;
      });
      suggestions.push({
        id: "distribution",
        kind: "distribution",
        title: "توزيع الحروف بفراغات متساوية",
        reason: `الفراغات الأفقية بين الحروف تتراوح بين ${Math.round(Math.min(...gaps))} و${Math.round(Math.max(...gaps))}؛ الاقتراح يجعلها كلها نحو ${Math.round(meanGap)} مع بقاء العرض الكلي.`,
        entries,
        adjustable: true,
      });
    }

    // 3) Baseline: align glyph origins to the median when they wander.
    const ys = measured.map((m) => m.item.y).sort((a, b) => a - b);
    const medianY = ys[Math.floor(ys.length / 2)]!;
    if (ys[ys.length - 1]! - ys[0]! > 18) {
      suggestions.push({
        id: "baseline",
        kind: "baseline",
        title: "محاذاة الحروف على خط أساس واحد",
        reason: `مواضع الحروف الرأسية تنتشر على مدى ${Math.round(ys[ys.length - 1]! - ys[0]!)}؛ الاقتراح يصفّها على القيمة الوسطى ${Math.round(medianY)}.`,
        entries: measured.map(({ item }) => ({ id: item.id, patch: { y: round1(medianY) } })),
        adjustable: true,
      });
    }
  }

  // 4) Overlap relief: spread glyphs apart around the ink centre.
  let worstOverlap = 0;
  for (let i = 0; i < measured.length; i++) {
    for (let j = i + 1; j < measured.length; j++) {
      const a = measured[i]!.bounds;
      const b = measured[j]!.bounds;
      const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (overlapX > 0 && overlapY > 0) {
        worstOverlap = Math.max(worstOverlap, Math.min(overlapX, overlapY));
      }
    }
  }
  if (measured.length >= 2 && worstOverlap > 10) {
    const factor = Math.min(1.3, 1 + worstOverlap / Math.max(total.width, 1));
    suggestions.push({
      id: "overlap",
      kind: "overlap",
      title: "تخفيف تداخل الحروف",
      reason: `أعمق تداخل بين حدود الحروف نحو ${Math.round(worstOverlap)}؛ الاقتراح يباعد الحروف حول مركز التركيب بنسبة ${Math.round((factor - 1) * 100)}٪ دون تغيير أشكالها، ويمكن بعده استخدام الفواصل الشفافة من «تعديل».`,
      entries: measured.map(({ item, bounds }) => ({
        id: item.id,
        patch: {
          x: round1(item.x + (bounds.x + bounds.width / 2 - centre.x) * (factor - 1)),
          y: round1(item.y + (bounds.y + bounds.height / 2 - centre.y) * (factor - 1)),
        },
      })),
      adjustable: true,
    });
  }

  // 5) Negative space: composition lost in a large artboard.
  const fillRatio = (total.width * total.height) / Math.max(artboard.width * artboard.height, 1);
  if (fillRatio < 0.12 && total.width < artboard.width * 0.8) {
    const factor = Math.min(1.25, (artboard.width * 0.72) / Math.max(total.width, 1));
    if (factor > 1.05) {
      suggestions.push({
        id: "negative-space",
        kind: "negative-space",
        title: "تكبير التركيب لملء الفراغ",
        reason: `التركيب يشغل نحو ${Math.round(fillRatio * 100)}٪ فقط من مساحة اللوحة؛ الاقتراح يكبّر الحروف بنسبة ${Math.round((factor - 1) * 100)}٪ حول المركز مع بقائها مسارات قابلة للتحرير.`,
        entries: measured.map(({ item }) => ({
          id: item.id,
          patch: {
            size: round1(item.size * factor),
            x: round1(centre.x + (item.x - centre.x) * factor),
            y: round1(centre.y + (item.y - centre.y) * factor),
          },
        })),
        adjustable: true,
      });
    }
  }

  // 6) Elongation (kashida feel) for a narrow, tall composition.
  if (total.height > 0 && total.width / total.height < 1.1 && measured.length >= 2) {
    suggestions.push({
      id: "elongation",
      kind: "elongation",
      title: "استطالة أفقية (إحساس الكشيدة)",
      reason: `نسبة عرض التركيب إلى ارتفاعه ${round1(total.width / total.height)}؛ الاقتراح يمدّ الحروف أفقيًا بنسبة 15٪ دون تغيير ارتفاعها.`,
      entries: measured.map(({ item }) => ({
        id: item.id,
        patch: { scaleX: round1(Math.min(2.5, (item.scaleX ?? 1) * 1.15) * 100) / 100 },
      })),
      adjustable: true,
    });
  }

  // 7) Colour: complementary accent for marks/ornaments (or the last glyph).
  const accents = items.filter(
    (item) => !item.hidden && !item.locked && (item.kind === "haraka" || item.kind === "ornament"),
  );
  const dominant = measured[0]?.item.color;
  const accent = dominant ? complementaryColor(dominant) : null;
  if (accent && accents.length) {
    suggestions.push({
      id: "color",
      kind: "color",
      title: "لون مكمّل للحركات والزخارف",
      reason: `لون الحروف الأساسي ${dominant}؛ الاقتراح يلوّن الحركات والزخارف بلون مكمّل ${accent} لإبرازها دون لمس الحروف.`,
      entries: accents.map((item) => ({ id: item.id, patch: { color: accent } })),
      adjustable: false,
    });
  }

  return suggestions;
}

/**
 * Soften a numeric suggestion before accepting: interpolate every numeric
 * patch field between the glyph's current value and the proposed value.
 * `strength` is clamped to 0..1; colour patches pass through unchanged.
 */
export function softenSuggestion(
  suggestion: CompositionSuggestion,
  items: LetteringItem[],
  strength: number,
): { id: string; patch: Partial<LetteringItem> }[] {
  const t = Math.min(1, Math.max(0, strength));
  const byId = new Map(items.map((item) => [item.id, item]));
  return suggestion.entries.map(({ id, patch }) => {
    const current = byId.get(id);
    if (!current || t === 1) return { id, patch };
    const next: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      const from = (current as unknown as Record<string, unknown>)[key];
      next[key] =
        typeof value === "number" && typeof from === "number"
          ? round1(from + (value - from) * t)
          : value;
    }
    return { id, patch: next as Partial<LetteringItem> };
  });
}
