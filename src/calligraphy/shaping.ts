import type { FontPreset, LetteringItem } from "./model";
import type { Font } from "fontkit";
import { centerLetteringAt, letteringGroupBounds } from "./morph";
import { Buffer } from "buffer";
import {createFontCache} from "./fontCache";

/** Bundled OFL fonts — no remote CDN and no request to the Lovable backend. */
const FONT_URLS: Partial<Record<FontPreset, () => Promise<string>>> = {
  Amiri: () => import("@fontsource/amiri/files/amiri-arabic-400-normal.woff?url").then((m) => m.default),
  "Aref Ruqaa": () => import("@fontsource/aref-ruqaa/files/aref-ruqaa-arabic-400-normal.woff?url").then((m) => m.default),
  "Scheherazade New": () => import("@fontsource/scheherazade-new/files/scheherazade-new-arabic-400-normal.woff?url").then((m) => m.default),
  Gulzar: () => import("@fontsource/gulzar/files/gulzar-arabic-400-normal.woff?url").then((m) => m.default),
};

const rawFont=createFontCache<Uint8Array>(5);
const parsedFont=createFontCache<Font>(5);
async function fontSource(font:FontPreset,custom?:string):Promise<string>{
  const loader=FONT_URLS[font];
  const source=font==="Custom Thuluth"?custom:loader?await loader():undefined;
  if(!source)throw new Error("اختر أحد الخطوط المدمجة أو استورد خط ثلث مرخصا أولا.");
  return source;
}
function bytesFor(source:string):Promise<Uint8Array>{
  return rawFont.get(source,async()=>{
    const response=await fetch(source);
    if(!response.ok)throw new Error("تعذر تحميل ملف الخط.");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.byteLength<100||bytes.byteLength>3_000_000)throw new Error("حجم ملف الخط غير صالح.");
    return bytes;
  });
}
export async function loadFontBytes(font:FontPreset,custom?:string):Promise<Uint8Array>{
  return bytesFor(await fontSource(font,custom));
}
export async function loadParsedFont(font:FontPreset,custom?:string):Promise<Font>{
  const source=await fontSource(font,custom);
  return parsedFont.get(source,async()=>{
    const [bytes,kit]=await Promise.all([bytesFor(source),import("fontkit")]);
    const face=kit.create(Buffer.from(bytes));
    return face;
  });
}

export interface ComposeOptions {
  phrase: string;
  font: FontPreset;
  size: number;
  x: number;
  y: number;
  color: string;
  customFontData?: string | undefined;
  alternateFeature?: string | undefined;
  /** A composable set of OpenType features; retained legacy single-tag support. */
  alternateFeatures?: string[] | undefined;
  /** Multi-line: baseline distance as a multiple of font size (0.8–2.5). */
  lineSpacing?: number | undefined;
  /** Multi-line: alignment of shorter lines inside the block width. */
  alignment?: "right" | "center" | "left" | undefined;
}

/**
 * Shape the ENTIRE Arabic phrase first, then return editable vector glyphs.
 * Shaping at the Unicode-letter level destroys contextual joins and ligatures.
 * All per-glyph paths are saved in the document; subsequent dragging is cheap.
 */
export async function composeArabicOutlines(options: ComposeOptions): Promise<LetteringItem[]> {
  const phrase = options.phrase.normalize("NFC").trim();
  if (!phrase || phrase.length > 240) throw new Error("اكتب نصا من حرف واحد إلى 240 حرفا.");
  if (!Number.isFinite(options.size) || options.size < 10 || options.size > 600) {
    throw new Error("حجم الخط يجب أن يكون بين 10 و600.");
  }
  const font=await loadParsedFont(options.font,options.customFontData);
  return shapeArabicWithFont(font, { ...options, phrase });
}

/** 
 * Shape each connected WORD as a unit, never isolated Unicode letters. Whitespace
 * is a natural Arabic joining boundary; separate groups permit word-level moves.
 */
function shapeLineWithFont(font: Font, options: ComposeOptions): { items: LetteringItem[]; widthPx: number } {
  const phrase = options.phrase.normalize("NFC").trim();
  // Preserve explicit whitespace between words. Collapsing it changes the
  // intended spacing of names, titles and manually balanced calligraphy.
  const tokens = phrase.split(/(\s+)/u).filter(Boolean);
  const words = tokens.filter((token) => !/^\s+$/u.test(token));
  if (!words.length || words.length > 30) throw new Error("اكتب عبارة من كلمة واحدة إلى 30 كلمة.");
  const units = font.unitsPerEm || 1000;
  const s = options.size / units;
  const features = options.alternateFeatures?.length
    ? options.alternateFeatures : options.alternateFeature ? [options.alternateFeature] : undefined;
  const runs = tokens.map((token) => {
    if (/^\s+$/u.test(token)) {
      // Tabs stay deliberate spacing inside one line; line breaks are split
      // by shapeArabicWithFont before a line ever reaches this function.
      const spaceWidth = font.layout(" ").positions.reduce((sum, p) => sum + p.xAdvance, 0) || units * 0.27;
      return { word: "", run: null, width: Array.from(token).reduce(
        (sum, char) => sum + (char === "\t" ? 4 : 1) * spaceWidth, 0),
      };
    }
    const run = font.layout(token, features, "arab", "ARA", "rtl");
    if (!run.glyphs?.length || run.glyphs.length !== run.positions?.length) {
      throw new Error("تعذر تشكيل الكلمة بهذا الخط: " + token);
    }
    // P14: .notdef (glyph 0) means the font has no glyph for a character;
    // fail visibly instead of silently drawing a placeholder box.
    if (run.glyphs.some((glyph) => glyph.id === 0)) {
      throw new Error("يحتوي النص على حرف لا يدعمه الخط المختار: " + token + " — غيّر الخط أو احذف الحرف غير المدعوم.");
    }
    return { word: token, run, width: run.positions.reduce((sum, p) => sum + p.xAdvance, 0) };
  });
  const totalWidth = runs.reduce((sum, entry) => sum + entry.width, 0);
  let rightEdge = totalWidth / 2;
  const output: LetteringItem[] = [];
  for (const { word, run, width } of runs) {
    if (!run) {
      rightEdge -= width;
      continue;
    }
    // Fontkit reverses the shaped RTL run into visual LTR order. Word 0 must
    // remain the rightmost Arabic word, but glyphs inside it advance LTR.
    let cursor = rightEdge - width;
    const groupId = `word-${crypto.randomUUID()}`;
    for (let index = 0; index < run.glyphs.length; index += 1) {
      const glyph = run.glyphs[index]!;
      const pos = run.positions[index]!;
      const d = glyph.path.toSVG();
      if (d) {
        output.push({
          id: `glyph-${crypto.randomUUID()}`, kind: "outline",
          x: options.x + (cursor + pos.xOffset) * s,
          y: options.y - pos.yOffset * s,
          size: options.size,
          rotation: 0,
          color: options.color,
          font: options.font,
          groupId, glyphIndex: index, sourceText: word,
          fontGlyphId: glyph.id, alternateFeature: features?.join("+"),
          pathData: d, unitsPerEm: units,
        });
      }
      cursor += pos.xAdvance;
    }
    rightEdge -= width;
  }
  if (!output.length) throw new Error("لا يحتوي الخط المختار على رسومات لهذه العبارة.");
  return { items: output, widthPx: totalWidth * s };
}

/**
 * Shape Arabic text, one baseline per line. Enter splits lines; every line is
 * shaped whole in its own context (joins never cross a line break), empty
 * lines keep their spacing, and each glyph stays an editable vector path in
 * its word group, tagged with the block id and line index for baseline
 * guides. Any unsupported character fails the whole insertion, naming its
 * line — nothing is inserted partially.
 */
export function shapeArabicWithFont(font: Font, options: ComposeOptions): LetteringItem[] {
  const phrase = options.phrase.normalize("NFC").trim();
  if (!/[\r\n]/.test(phrase)) return shapeLineWithFont(font, { ...options, phrase }).items;
  const lines = phrase.split(/\r\n|\r|\n/);
  if (lines.length > 12) throw new Error("النص متعدد الأسطر بحد أقصى 12 سطرا.");
  const wordCount = lines.reduce((sum, line) =>
    sum + line.split(/\s+/u).filter(Boolean).length, 0);
  if (wordCount > 30) throw new Error("اكتب نصا من كلمة واحدة إلى 30 كلمة في كل الأسطر.");
  const spacing = Math.min(2.5, Math.max(0.8,
    Number.isFinite(options.lineSpacing) ? options.lineSpacing! : 1.4));
  const lineStep = options.size * spacing;
  const shaped = lines.map((line, index) => {
    if (!line.trim()) return null;
    try {
      return shapeLineWithFont(font, { ...options, phrase: line, x: 0, y: 0 });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "تعذر تشكيل السطر.";
      throw new Error(`السطر ${index + 1}: ${message}`);
    }
  });
  const blockWidth = Math.max(0, ...shaped.map((entry) => entry?.widthPx ?? 0));
  const alignment = options.alignment ?? "right";
  const textBlockId = `block-${crypto.randomUUID()}`;
  const firstBaseline = options.y - ((lines.length - 1) * lineStep) / 2;
  const output: LetteringItem[] = [];
  shaped.forEach((entry, index) => {
    if (!entry) return;
    const centerX = alignment === "center" ? options.x
      : alignment === "left" ? options.x - blockWidth / 2 + entry.widthPx / 2
      : options.x + blockWidth / 2 - entry.widthPx / 2;
    const baselineY = firstBaseline + index * lineStep;
    for (const glyph of entry.items) {
      output.push({ ...glyph, x: glyph.x + centerX, y: glyph.y + baselineY,
        textBlockId, lineIndex: index });
    }
  });
  if (!output.length) throw new Error("اكتب نصا من حرف واحد على الأقل.");
  return output;
}

/** Only real glyph substitutions returned by the active font appear as variants. */
export interface OpenTypeAlternate {
  tag: string;
  label: string;
  glyphs: LetteringItem[];
  featureTags: string[];
  kind: "default" | "single" | "combination";
}
const TAG_LABELS: Record<string, string> = {
  default: "الشكل الأصلي",
  aalt: "بدائل الخط",
  salt: "البديل الأسلوبي",
  swsh: "الامتدادات الزخرفية",
  cswh: "الامتدادات السياقية",
  rlig: "التراكيب الإلزامية",
};
const alternateLabel = (tag: string) =>
  TAG_LABELS[tag] ?? (tag.startsWith("ss") ? `المجموعة الأسلوبية ${tag.slice(2)}` :
    tag.startsWith("cv") ? `بدائل الحروف ${tag.slice(2)}` : tag);

export interface FeatureChoice {
  tag: string;
  label: string;
  featureTags: string[];
  kind: "default" | "single" | "combination";
}

/** Deliberately bounded for mobile: at most 18 individual OpenType
 * alternatives and 6 pairs. A pair is offered only when the font really
 * exposes both tags; visual deduplication removes no-op combinations. */
export function buildOpenTypeFeatureChoices(tags: string[]): FeatureChoice[] {
  const supported = [...new Set(tags)].filter((tag) =>
    /^(?:aalt|salt|swsh|cswh|ss\d\d|cv\d\d)$/.test(tag)).slice(0, 18);
  const choices: FeatureChoice[] = [{
    tag: "default", label: "الشكل الافتراضي للخط", featureTags: [], kind: "default",
  }];
  for (const tag of supported) choices.push({
    tag, label: alternateLabel(tag), featureTags: [tag], kind: "single",
  });
  const pairable = supported.filter((tag) => tag !== "aalt");
  let pairs = 0;
  for (let i = 0; i < pairable.length && pairs < 6; i++) {
    for (let j = i + 1; j < pairable.length && pairs < 6; j++) {
      const a = pairable[i]!, b = pairable[j]!;
      // Two stylistic sets or two character variants may be conflicting.
      if (/^ss/.test(a) && /^ss/.test(b)) continue;
      if (/^cv/.test(a) && /^cv/.test(b)) continue;
      choices.push({
        tag: a + "+" + b,
        label: alternateLabel(a) + " + " + alternateLabel(b),
        featureTags: [a, b], kind: "combination",
      });
      pairs++;
    }
  }
  return choices;
}

const visualSignature = (items: LetteringItem[]) =>
  items.map((g) => `${g.fontGlyphId}|${g.pathData}|${Math.round(g.x * 100)}|${Math.round(g.y * 100)}`).join(";");

/**
 * Enumerate supported OpenType features without manufacturing fictitious letters.
 * A feature may exist in the font but have no effect for this word; omit it.
 * Whole-word shaping preserves contextual connections and ligatures.
 */
export async function listWordAlternates(
  source: LetteringItem,
  currentWord: LetteringItem[],
  customFontData?: string,
): Promise<OpenTypeAlternate[]> {
  if (!source.sourceText || !source.font || source.kind !== "outline" || !currentWord.length) return [];
  const font=await loadParsedFont(source.font,customFontData);
  const tags = font.availableFeatures ?? [];
  const currentBounds = letteringGroupBounds(currentWord);
  if (!currentBounds) return [];
  const center = { x: currentBounds.x + currentBounds.width / 2, y: currentBounds.y + currentBounds.height / 2 };
  const options: ComposeOptions = {
    phrase: source.sourceText, font: source.font, size: source.size,
    x: center.x, y: center.y, color: source.color,
  };
  const choices = buildOpenTypeFeatureChoices(tags);
  const variants: OpenTypeAlternate[] = [];
  const seen = new Set<string>();
  for (const option of choices) {
    try {
      const itemOptions: ComposeOptions = { ...options, alternateFeatures: option.featureTags };
      const glyphs = centerLetteringAt(shapeArabicWithFont(font, itemOptions), center);
      const signature = visualSignature(glyphs);
      if (seen.has(signature)) continue;
      seen.add(signature);
      variants.push({ tag: option.tag, label: option.label, glyphs,
        featureTags: option.featureTags, kind: option.kind });
    } catch {
      // Some font features have unsupported inputs or fail to shape this word.
    }
  }
  return variants;
}
