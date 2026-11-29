import { useMemo, useRef, useState } from "react";
import { BookmarkPlus, Download, FileUp, LibraryBig, Plus, Search, Trash2, Maximize2, X, Pencil } from "lucide-react";
import {
  canReplaceWithLibraryEntry, parseGlyphLibrary, serializeGlyphLibrary, searchGlyphLibrary, GLYPH_LIBRARY_LIMIT, organizeGlyphLibrary, type GlyphLibrarySort,
  type GlyphLibraryEntry,
} from "../../calligraphy/glyphLibrary";
import { alternatePreviewViewBox } from "../../calligraphy/alternatePreview";
import type { LetteringItem } from "../../calligraphy/model";
import { LetteringGlyph } from "../canvas/LetteringGlyph";
import { useStudio } from "../../store/studioStore";

const EMPTY_ENTRIES: GlyphLibraryEntry[] = [];
const button = "flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-accent disabled:opacity-40";
const field = "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm";

function GlyphThumbnail({ entry, large = false, contrast = false }: { entry: GlyphLibraryEntry; large?: boolean; contrast?: boolean }) {
  const item: LetteringItem = useMemo(() => ({
    id: entry.id, kind: "outline" as const, x: 0, y: 0,
    size: entry.savedSize, color: contrast ? "currentColor" : entry.appearance?.color ?? "#d1a95e",
    rotation: entry.appearance?.rotation ?? 0,
    scaleX: entry.appearance?.scaleX ?? 1,
    scaleY: entry.appearance?.scaleY ?? 1,
    skewX: entry.appearance?.skewX ?? 0,
    skewY: entry.appearance?.skewY ?? 0,
    weight: entry.appearance?.weight ?? 0,
    fillRule: entry.fillRule ?? "nonzero",
    pathData: entry.pathData, unitsPerEm: entry.unitsPerEm,
  }), [entry, contrast]);
  const viewBox = useMemo(() => alternatePreviewViewBox([item]), [item]);
  return (
    <svg role="img" aria-label={`معاينة فيكتور: ${entry.name}`}
      viewBox={viewBox} preserveAspectRatio="xMidYMid meet"
      className={`${large ? "h-48" : "h-20"} w-full rounded-lg bg-background/80 text-foreground`}>
      <LetteringGlyph item={item} selected={false} />
    </svg>
  );
}

/** Curated project-embedded presets, without remote assets or cloud database.
 * Export/import lets users transfer their own licensed glyph contours between
 * separate design documents and devices. */
export function GlyphLibraryPanel() {
  const currentEntries = useStudio((s) => s.doc.glyphLibrary);
  const entries = currentEntries ?? EMPTY_ENTRIES;
  const selectedId = useStudio((s) => s.selectedLetteringId);
  const selected = useStudio((s) => (s.doc.lettering ?? []).find((g) => g.id === s.selectedLetteringId));
  const add = useStudio((s) => s.saveGlyphVariant);
  const insert = useStudio((s) => s.insertGlyphVariant);
  const apply = useStudio((s) => s.applyGlyphVariant);
  const remove = useStudio((s) => s.removeGlyphVariant);
  const rename = useStudio((s) => s.renameGlyphVariant);
  const importVariants = useStudio((s) => s.importGlyphVariants);
  const importInput = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [importing, setImporting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const [previewId, setPreviewId] = useState<string|null>(null);
  const [previewContrast, setPreviewContrast] = useState(true);
  const [renaming, setRenaming] = useState<{entry: GlyphLibraryEntry; name: string}|null>(null);
  const previewEntry = entries.find(e => e.id === previewId);
  const activeRename = renaming && renaming.entry === previewEntry ? renaming : null;
  const [fontFilter, setFontFilter] = useState("all");
  const [sort, setSort] = useState<GlyphLibrarySort>("original");
  const fonts = useMemo(() => [...new Set(entries.flatMap(e => e.sourceFont ? [e.sourceFont] : []))].sort(), [entries]);

  const suggestion = selected?.kind === "outline"
    ? `${selected.sourceText ?? "شكل عربي"} — جزء ${(selected.glyphIndex ?? 0) + 1}`
    : "اسم الشكل المحفوظ";
  const effectiveFontFilter = fontFilter.startsWith("font:") && !fonts.includes(fontFilter.slice(5)) ? "all" : fontFilter;
  const filtered = useMemo(() => organizeGlyphLibrary(
    searchGlyphLibrary(entries, query, selected, compatibleOnly),
    effectiveFontFilter === "all" ? {kind:"all"} : effectiveFontFilter === "independent" ? {kind:"independent"} : {kind:"font",name:effectiveFontFilter.slice(5)},
    sort
  ), [entries, query, selected, compatibleOnly, effectiveFontFilter, sort]);
  const visible = expanded ? filtered : filtered.slice(0, 16);
  const saveCurrent = () => {
    if (!selectedId) return;
    const result = add(selectedId, name.trim() || suggestion);
    setMessage(result.ok ? "تمت إضافة شكل الحرف إلى مكتبة المشروع." :
      result.reason ?? "تعذر حفظ هذا الشكل.");
    if (result.ok) setName("");
  };
  const useEntry = (entryId: string, mode: "insert" | "replace") => {
    const result = mode === "insert" ? insert(entryId) :
      selectedId ? apply(entryId, selectedId) : { ok: false, reason: "حدد جزءًا أولاً." };
    setMessage(result.ok
      ? mode === "insert" ? "تمت إضافة الشكل كعنصر فيكتور مستقل." : "تم استبدال الجزء المحدد، ويمكن التراجع."
      : result.reason ?? "تعذرت العملية.");
  };
  const exportLibrary = () => {
    const payload = serializeGlyphLibrary(entries);
    if (!payload) { setMessage("المكتبة فارغة أو تحتوي على عناصر غير صالحة."); return; }
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "logo-studio-glyph-library.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setMessage("تم تجهيز ملف المكتبة. احتفظ به لاستعمال الأشكال في مشروع آخر.");
  };
  const readLibrary = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      if (file.size > 2_000_000) throw new Error("حجم الملف أكبر من الحد المسموح (2 MB).");
      const parsed = parseGlyphLibrary(await file.text());
      if (!parsed) throw new Error("هذا ليس ملف مكتبة Logo Studio صالحًا.");
      const result = importVariants(parsed);
      setMessage(result.ok ? "تم استيراد الأشكال بعد التحقق من سلامة المسارات." :
        result.reason ?? "تعذر الاستيراد.");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "تعذر فتح المكتبة.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <section dir="rtl" className="space-y-3 rounded-xl border border-primary/25 bg-background p-3" aria-label="مكتبة الأشكال الخطاطية">
      <header className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <LibraryBig className="h-4 w-4 text-primary" /> مكتبة مقاطع الفيكتور
        </h3>
        <span className="text-[11px] tabular-nums text-muted-foreground">{entries.length}/{GLYPH_LIBRARY_LIMIT}</span>
      </header>
      <p className="text-xs leading-5 text-muted-foreground">
        احفظ الحروف والمقاطع التي شكّلتها يدويًا لإعادة استخدامها. تحفظ المكتبة داخل ملف
        المشروع (.logo)، ويمكن نقلها بين المشاريع بتصدير ملف JSON واستيراده.
        ليست مكتبة خط ثلث أصلية جاهزة.
      </p>
      {selected?.kind === "outline" && !selected.hidden && (
        <div className="space-y-2 rounded-lg border border-border p-2">
          <label className="block space-y-1 text-xs">
            اسم الشكل المختار
            <input className={field} type="text" maxLength={80}
              value={name} placeholder={suggestion} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="button" onClick={saveCurrent}
            className={button + " w-full border-primary/40 bg-primary/10 text-primary"}>
            <BookmarkPlus className="h-4 w-4" /> حفظ الجزء الحالي في المكتبة
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={!entries.length} className={button} onClick={exportLibrary}>
          <Download className="h-4 w-4" /> تصدير المكتبة
        </button>
        <button type="button" disabled={importing} className={button}
          onClick={() => importInput.current?.click()}>
          <FileUp className="h-4 w-4" /> استيراد مكتبة
        </button>
        <input type="file" ref={importInput} accept=".json,application/json" className="hidden"
          onChange={(e) => {
            void readLibrary(e.target.files?.[0]);
            e.target.value = "";
          }} />
      </div>
      {entries.length > 0 && (
        <label className="relative block">
          <span className="sr-only">البحث داخل مكتبة الحروف</span>
          <Search className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setExpanded(false); }}
            className={field + " ps-9"} placeholder="ابحث باسم المقطع أو الكلمة..." />
        </label>
      )}
      {entries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-11 items-center gap-2 text-xs">
            <input type="checkbox" checked={compatibleOnly}
              className="h-5 w-5 accent-[var(--color-primary)]"
              onChange={(e) => { setCompatibleOnly(e.target.checked); setExpanded(false); }} />
            المقاطع المتوافقة فقط
          </label>
          <span role="status" className="text-[11px] tabular-nums text-muted-foreground">{filtered.length} من {entries.length}</span>
        </div>
      )}
      {entries.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1 text-xs">
            <span>الخط الأصلي</span>
            <select className={field + " px-1 text-xs"} value={effectiveFontFilter}
              onChange={e => { setFontFilter(e.target.value); setExpanded(false); }}>
              <option value="all">كل الخطوط</option>
              <option value="independent">بدون خط محدد</option>
              {fonts.map(font => <option key={font} value={"font:"+font}>{font}</option>)}
            </select>
          </label>
          <label className="min-w-0 space-y-1 text-xs">
            <span>الترتيب</span>
            <select className={field + " px-1 text-xs"} value={sort}
              onChange={e => { setSort(e.target.value as GlyphLibrarySort); setExpanded(false); }}>
              <option value="original">ترتيب الحفظ</option>
              <option value="newest">الأحدث أولاً</option>
              <option value="name">اسم الشكل</option>
            </select>
          </label>
        </div>
      )}
      {entries.length === 0 && (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          لا توجد أشكال محفوظة. حدد حرفًا فيكتور من اللوحة واحفظه، أو استورد مكتبة من ملف سابق.
        </p>
      )}
      {entries.length > 0 && filtered.length === 0 && <p className="text-xs text-muted-foreground">
        {compatibleOnly ? "لا توجد مقاطع متوافقة مع التحديد والبحث الحاليين." : "لا توجد أشكال مطابقة للبحث والتصفية."}
      </p>}
      {previewEntry && (
        <section className="space-y-2 rounded-xl border border-primary/40 bg-card p-2" aria-label="معاينة مكبرة للشكل">
          <header className="flex items-center justify-between gap-2">
            <h4 className="min-w-0 break-words text-xs font-semibold">{previewEntry.name}</h4>
            <button type="button" aria-label="إغلاق المعاينة" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border" onClick={() => {setPreviewId(null);setRenaming(null);}}><X className="h-4 w-4" aria-hidden /></button>
          </header>
          {activeRename ? (
            <form className="space-y-2" onSubmit={e => {
              e.preventDefault();
              if (!useStudio.getState().doc.glyphLibrary?.includes(activeRename.entry)) {
                setRenaming(null);
                setMessage("تغيرت المكتبة. افتح الشكل مجددًا.");
                return;
              }
              const result = rename(activeRename.entry.id, activeRename.name);
              setMessage(result.ok ? "تم حفظ الاسم. يمكنك التراجع عن التغيير." : result.reason ?? "تعذرت إعادة التسمية.");
              if (result.ok) setRenaming(null);
            }}>
              <label className="block space-y-1 text-xs">
                الاسم الجديد
                <input className={field} maxLength={80} value={activeRename.name}
                  onChange={e => setRenaming({...activeRename,name:e.target.value})} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button type="submit" disabled={!activeRename.name.trim()} className={button + " border-primary/40 text-primary"}>حفظ الاسم</button>
                <button type="button" className={button} onClick={() => setRenaming(null)}>إلغاء</button>
              </div>
            </form>
          ) : (
            <button type="button" className={button + " w-full"} onClick={() => setRenaming({entry:previewEntry,name:previewEntry.name})}>
              <Pencil className="h-4 w-4" aria-hidden /> إعادة التسمية
            </button>
          )}
          <GlyphThumbnail entry={previewEntry} large contrast={previewContrast} />
          <label className="flex min-h-11 items-center gap-2 text-xs">
            <input type="checkbox" checked={previewContrast} onChange={e => setPreviewContrast(e.target.checked)} className="h-5 w-5 accent-[var(--color-primary)]" />
            عرض بتباين واضح
          </label>
          <p className="break-words text-[11px] text-muted-foreground">{previewEntry.sourceFont ?? "بدون خط محدد"} · {previewEntry.savedSize} px</p>
        </section>
      )}
      {visible.length > 0 && <div className="grid grid-cols-2 gap-2">
        {visible.map((entry) => {
          const compatible = canReplaceWithLibraryEntry(selected, entry);
          return (
            <article key={entry.id} className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-2">
              <button type="button" aria-label={`تكبير معاينة ${entry.name}`} aria-pressed={previewId === entry.id} className="relative block w-full rounded-lg focus-visible:outline-2 focus-visible:outline-primary" onClick={() => {setRenaming(null);setPreviewId(previewId === entry.id ? null : entry.id);}}>
                <GlyphThumbnail entry={entry} />
                <Maximize2 className="absolute end-1 top-1 h-4 w-4 rounded bg-card p-0.5 text-foreground" aria-hidden />
              </button>
              <h4 className="truncate text-xs font-semibold" title={entry.name}>{entry.name}</h4>
              <p className="truncate text-[10px] text-muted-foreground" title={entry.sourceText}>
                {entry.sourceText ?? "عنصر مستقل"}{entry.glyphIndex === undefined ? "" : ` · مقطع ${entry.glyphIndex + 1}`}
              </p>
              <button type="button" className={button + " w-full"} onClick={() => useEntry(entry.id, "insert")}>
                <Plus className="h-3.5 w-3.5" /> إضافة مستقل
              </button>
              <button type="button" disabled={!compatible}
                title={compatible ? "استبدال موضع مطابق من الكلمة والخط نفسيهما" : "يتطلب تطابق الكلمة ورقم المقطع والخط"}
                className={button + " w-full border-primary/40 text-primary"}
                onClick={() => useEntry(entry.id, "replace")}>
                استبدال الجزء
              </button>
              <button type="button" className="flex min-h-10 w-full items-center justify-center gap-1 text-xs text-destructive"
                title="يمكن التراجع عن الحذف من سجل التعديلات"
                onClick={() => {
                  remove(entry.id);
                  if(previewId===entry.id){setPreviewId(null);setRenaming(null);}
                  setMessage("حُذف الشكل من المكتبة. يمكن التراجع عن التغيير.");
                }}>
                <Trash2 className="h-3.5 w-3.5" /> حذف
              </button>
            </article>
          );
        })}
      </div>}
      {!expanded && filtered.length > 16 && <button type="button"
        className={button + " w-full"} onClick={() => setExpanded(true)}>
        عرض باقي الأشكال ({filtered.length - 16})
      </button>}
      {expanded && filtered.length > 16 && <button type="button"
        className={button + " w-full"} onClick={() => setExpanded(false)}>
        عرض عدد أقل
      </button>}
      {message && <p role="status" className="rounded-lg border border-border bg-card p-2 text-xs leading-5">
        {message}
      </p>}
      <p className="text-[11px] leading-5 text-muted-foreground">
        استبدال المقطع متاح فقط لنفس الكلمة وموضعها والخط الأصلي، حفاظًا على ترتيب الأجزاء المتصلة.
        الأشكال المستوردة يجب أن تكون من تصميمك أو لديك حق استخدامها؛ المكتبة لا تتضمن خطوطًا أو صورًا مملوكة للغير.
      </p>
    </section>
  );
}
