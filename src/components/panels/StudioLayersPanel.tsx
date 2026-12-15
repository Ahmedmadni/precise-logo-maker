import { useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, Circle, Copy, Eye, EyeOff, Layers3, Lock, LockOpen, MousePointer2, PenLine, Pencil, Search, Sparkles, Type, X } from "lucide-react";
import { useStudio } from "../../store/studioStore";
import {
  letteringLayerLabel, layerCategoryForItem, matchesLayerCategory, matchesLayerSearch,
  type LayerCategory,
} from "./layerCatalog";

const row = "flex min-h-11 flex-wrap w-full items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-start text-xs text-foreground transition-colors hover:border-primary/50 hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary";
const filters: { id: LayerCategory; title: string }[] = [
  { id: "all", title: "الكل" },
  { id: "words", title: "الكلمات" },
  { id: "marks", title: "الحركات" },
  { id: "ornaments", title: "الزخارف" },
  { id: "shapes", title: "الأشكال" },
];

export function StudioLayersPanel() {
  const doc = useStudio((s) => s.doc);
  const glyphId = useStudio((s) => s.selectedLetteringId);
  const selection = useStudio((s) => s.selection);
  const selectGlyph = useStudio((s) => s.selectLettering);
  const selectShapes = useStudio((s) => s.setSelection);
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const setHidden = useStudio((s) => s.setLetteringHidden);
  const renameLettering = useStudio((s) => s.renameLettering);
  const setLocked = useStudio((s) => s.setLetteringLocked);
  const duplicateLettering = useStudio((s) => s.duplicateLettering);
  const reorderLettering = useStudio((s) => s.reorderLettering);
  const setGroupHidden = useStudio((s) => s.setLetteringGroupHidden);
  const setGroupLocked = useStudio((s) => s.setLetteringGroupLocked);
  const duplicateGroup = useStudio((s) => s.duplicateLetteringGroup);
  const setObjectVisible = useStudio((s) => s.setObjectVisible);
  const setObjectLocked = useStudio((s) => s.setObjectLocked);
  const duplicateObject = useStudio((s) => s.duplicateObject);
  const reorderObject = useStudio((s) => s.reorderObject);
  const renameObject = useStudio((s) => s.renameObject);
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null);
  const iconBtn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary";
  const renameRow = (id: string, current: string, apply: (name: string) => void) => editing?.id === id ? (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <input autoFocus value={editing.draft} maxLength={80} aria-label="اسم الطبقة الجديد"
        onChange={(e) => setEditing({ id, draft: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Enter") { apply(editing.draft); setEditing(null); } if (e.key === "Escape") setEditing(null); }}
        className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm" />
      <button type="button" aria-label="حفظ اسم الطبقة" className={iconBtn}
        onClick={() => { apply(editing.draft); setEditing(null); }}><Check className="h-4 w-4" /></button>
    </span>
  ) : null;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<LayerCategory>("all");
  const [opened, setOpened] = useState<Record<string, boolean>>({});

  const letters = doc.lettering ?? [];
  const byId = new Map(letters.map((item) => [item.id, item]));
  const groups = new Map<string, typeof letters>();
  const standalone = letters.filter((item) => !item.groupId);
  for (const glyph of letters) {
    if (!glyph.groupId) continue;
    const group = groups.get(glyph.groupId) ?? [];
    group.push(glyph);
    groups.set(glyph.groupId, group);
  }
  const linkedWord = (itemId?: string): string | undefined => {
    const owner = byId.get(itemId ?? "");
    return owner?.sourceText;
  };

  const visibleGroups = [...groups].filter(([, glyphs]) =>
    matchesLayerCategory(category, "words") &&
    glyphs.some((g) => matchesLayerSearch(query, g.sourceText, letteringLayerLabel(g))));
  const visibleStandalone = standalone.filter((item) =>
    matchesLayerCategory(category, layerCategoryForItem(item)) &&
    matchesLayerSearch(query, letteringLayerLabel(item), item.sourceText, linkedWord(item.attachedToGlyphId)));
  const visibleShapes = doc.objects.filter((item) =>
    matchesLayerCategory(category, "shapes") &&
    matchesLayerSearch(query, item.name, "شكل هندسي"));
  const visibleCount = visibleGroups.length + visibleStandalone.length + visibleShapes.length;
  const totalCount = groups.size + standalone.length + doc.objects.length;
  const isFiltering = query.trim().length > 0 || category !== "all";

  const selectLetter = (id: string) => {
    selectGlyph(id);
    setSection("edit");
  };
  const selectObject = (id: string) => {
    selectShapes([id]);
    setSection("edit");
  };

  return (
    <div className="space-y-4 pb-5" dir="rtl">
      <header className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">عناصر التصميم</h3>
        <p className="text-xs leading-5 text-muted-foreground">ابحث عن الكلمة أو الحركة أو الشكل، ثم اختر العنصر لتعديله.</p>
        <p className="text-[11px] text-muted-foreground">عدد العناصر والمجموعات: {totalCount}</p>
      </header>

      {totalCount > 0 && <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute inset-y-0 right-3 my-auto h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <input
            type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن كلمة أو حركة أو زخرفة..."
            aria-label="البحث في عناصر التصميم"
            className="min-h-12 w-full rounded-xl border border-border bg-background ps-10 pe-3 text-sm text-foreground outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
          />
        </div>
        <nav aria-label="تصفية عناصر التصميم" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
          {filters.map(({ id, title }) => (
            <button type="button" key={id} aria-pressed={category === id} onClick={() => setCategory(id)}
              className={`min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors ${category === id ? "border-primary bg-primary/15 text-primary" : "border-border bg-background text-muted-foreground hover:bg-accent"}`}>
              {title}
            </button>
          ))}
        </nav>
        <p aria-live="polite" className="text-xs text-muted-foreground">النتائج: {visibleCount}</p>
      </div>}

      {totalCount === 0 && <div className="rounded-xl border border-dashed border-primary/30 p-4 text-center">
        <Layers3 className="mx-auto mb-2 h-7 w-7 text-primary" />
        <p className="text-sm font-semibold">مساحة التصميم فارغة</p>
        <p className="mt-1 text-xs text-muted-foreground">ابدأ بإضافة كلمة أو ارسم شكلا هندسيا.</p>
        <div className="mt-3 flex gap-2">
          <button type="button" className={row + " justify-center"} onClick={() => setSection("text")}><Type className="h-4 w-4" />كتابة</button>
          <button type="button" className={row + " justify-center"} onClick={() => setSection("draw")}><PenLine className="h-4 w-4" />رسم</button>
        </div>
      </div>}

      {totalCount > 0 && visibleCount === 0 && <div className="rounded-xl border border-dashed border-border p-4 text-center">
        <Search className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="mt-2 text-sm font-semibold">لا توجد عناصر مطابقة</p>
        <p className="mt-1 text-xs text-muted-foreground">غيّر كلمة البحث أو اعرض جميع العناصر.</p>
        {isFiltering && <button type="button" onClick={() => { setQuery(""); setCategory("all"); }}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold">
          <X className="h-4 w-4" />إزالة الفلاتر
        </button>}
      </div>}

      {visibleGroups.length > 0 && <section className="space-y-2">
        <h4 className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span>الكلمات المركبة</span><span>{visibleGroups.length}</span>
        </h4>
        {visibleGroups.map(([groupId, glyphs]) => {
          const isSelected = glyphs.some((g) => g.id === glyphId);
          const expanded = opened[groupId] ?? (query.trim().length > 0 || isSelected);
          return <section key={groupId} className="rounded-xl border border-border bg-card">
            <button type="button" onClick={() => setOpened((s) => ({ ...s, [groupId]: !expanded }))}
              aria-expanded={expanded} aria-label={`عرض أجزاء كلمة ${glyphs[0]?.sourceText ?? "عربية"}`}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-start">
              <span className="flex min-w-0 items-center gap-2">
                <Type className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate text-sm font-semibold">{glyphs[0]?.sourceText ?? "كلمة عربية"}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                {glyphs.length} أشكال
                {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </span>
            </button>
            <div className="flex items-center gap-1 border-t border-border px-2 py-1" aria-label="إجراءات طبقة الكلمة">
              <button type="button" className={iconBtn} title={glyphs.every((g) => g.hidden) ? "إظهار الكلمة" : "إخفاء الكلمة"}
                aria-label={glyphs.every((g) => g.hidden) ? "إظهار طبقة الكلمة" : "إخفاء طبقة الكلمة"}
                onClick={() => setGroupHidden(groupId, !glyphs.every((g) => g.hidden))}>
                {glyphs.every((g) => g.hidden) ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              <button type="button" className={iconBtn} title={glyphs.every((g) => g.locked) ? "فتح قفل الكلمة" : "قفل الكلمة"}
                aria-label={glyphs.every((g) => g.locked) ? "فتح قفل طبقة الكلمة" : "قفل طبقة الكلمة"}
                onClick={() => setGroupLocked(groupId, !glyphs.every((g) => g.locked))}>
                {glyphs.every((g) => g.locked) ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}</button>
              <button type="button" className={iconBtn} title="نسخ الكلمة" aria-label="نسخ طبقة الكلمة"
                onClick={() => duplicateGroup(groupId)}><Copy className="h-4 w-4" /></button>
              <span className="text-[11px] text-muted-foreground">{glyphs.some((g) => g.locked) ? "مقفلة" : ""}</span>
            </div>
            {expanded && <div className="space-y-1 border-t border-border p-2">
              {glyphs.map((item, i) => (
                <div key={item.id} className={row + (glyphId === item.id ? " border-primary/70 bg-primary/10" : "")}>
                  <button type="button" aria-current={glyphId === item.id ? "true" : undefined}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start"
                    onClick={() => selectLetter(item.id)}>
                    <MousePointer2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className={`min-w-0 flex-1 truncate ${item.hidden ? "text-muted-foreground" : ""}`}>
                      {item.name || `شكل حرفي ${item.glyphIndex !== undefined ? item.glyphIndex + 1 : i + 1}`}
                      {item.hidden ? " (مخفي)" : ""}{item.locked ? " (مقفل)" : ""}
                    </span>
                  </button>
                  {renameRow(item.id, item.name ?? "", (name) => renameLettering(item.id, name))}
                  <button type="button" className={iconBtn} title="تسمية الطبقة" aria-label="تسمية طبقة الحرف"
                    onClick={() => setEditing({ id: item.id, draft: item.name ?? "" })}><Pencil className="h-4 w-4" /></button>
                  <button type="button" className={iconBtn} title={item.locked ? "فتح القفل" : "قفل الطبقة"}
                    aria-label={item.locked ? "فتح قفل طبقة الحرف" : "قفل طبقة الحرف"}
                    onClick={() => setLocked(item.id, !item.locked)}>
                    {item.locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}</button>
                  <button type="button" className={iconBtn} title="نسخ الطبقة" aria-label="نسخ طبقة الحرف"
                    onClick={() => duplicateLettering(item.id)}><Copy className="h-4 w-4" /></button>
                  <button type="button" className={iconBtn} title="تقديم الطبقة" aria-label="تقديم طبقة الحرف للأمام"
                    onClick={() => reorderLettering(item.id, 1)}><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" className={iconBtn} title="تأخير الطبقة" aria-label="تأخير طبقة الحرف للخلف"
                    onClick={() => reorderLettering(item.id, -1)}><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" onClick={() => setHidden(item.id, !item.hidden)}
                    aria-label={item.hidden ? "إظهار هذا الحرف" : "إخفاء هذا الحرف"}
                    title={item.hidden ? "إظهار" : "إخفاء"}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent">
                    {item.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              ))}
            </div>}
          </section>;
        })}
      </section>}

      {visibleStandalone.length > 0 && <section className="space-y-2">
        <h4 className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span>الحركات والزخارف والعناصر المستقلة</span><span>{visibleStandalone.length}</span>
        </h4>
        {visibleStandalone.map((item) => {
          const owner = linkedWord(item.attachedToGlyphId);
          return <div key={item.id}
            className={row + (glyphId === item.id ? " border-primary/70 bg-primary/10" : "")}>
            <button type="button" aria-current={glyphId === item.id ? "true" : undefined}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start"
              onClick={() => selectLetter(item.id)}>
              {item.kind === "ornament" || item.kind === "haraka" || item.kind === "bridge"
                ? <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                : <Type className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
              <span className={`min-w-0 flex-1 text-start ${item.hidden ? "text-muted-foreground" : ""}`}>
                <span className="block truncate">{letteringLayerLabel(item)}{item.hidden ? " (مخفي)" : ""}</span>
                {owner && <span className="block truncate text-[11px] text-muted-foreground">مرتبطة بكلمة {owner}</span>}
                {item.locked && <span className="block text-[11px] text-muted-foreground">مقفلة</span>}
              </span>
            </button>
            {renameRow(item.id, item.name ?? "", (name) => renameLettering(item.id, name))}
            <button type="button" className={iconBtn} title="تسمية الطبقة" aria-label="تسمية الطبقة"
              onClick={() => setEditing({ id: item.id, draft: item.name ?? "" })}><Pencil className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title={item.locked ? "فتح القفل" : "قفل الطبقة"}
              aria-label={item.locked ? "فتح قفل الطبقة" : "قفل الطبقة"}
              onClick={() => setLocked(item.id, !item.locked)}>
              {item.locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}</button>
            <button type="button" className={iconBtn} title="نسخ الطبقة" aria-label="نسخ الطبقة"
              onClick={() => duplicateLettering(item.id)}><Copy className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title="تقديم الطبقة" aria-label="تقديم الطبقة للأمام"
              onClick={() => reorderLettering(item.id, 1)}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title="تأخير الطبقة" aria-label="تأخير الطبقة للخلف"
              onClick={() => reorderLettering(item.id, -1)}><ArrowDown className="h-4 w-4" /></button>
            <button type="button" onClick={() => setHidden(item.id, !item.hidden)}
              aria-label={item.hidden ? "إظهار هذا العنصر" : "إخفاء هذا العنصر"}
              title={item.hidden ? "إظهار" : "إخفاء"}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent">
              {item.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>;
        })}
      </section>}

      {visibleShapes.length > 0 && <section className="space-y-2">
        <h4 className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span>الأشكال الهندسية</span><span>{visibleShapes.length}</span>
        </h4>
        {visibleShapes.map((item) => (
          <div key={item.id}
            className={row + (selection.includes(item.id) ? " border-primary/70 bg-primary/10" : "")}>
            <button type="button" aria-current={selection.includes(item.id) ? "true" : undefined}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-start"
              onClick={() => selectObject(item.id)}>
              <Circle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className={`min-w-0 flex-1 truncate ${item.visible ? "" : "text-muted-foreground"}`}>
                {item.name || "شكل هندسي"}{item.visible ? "" : " (مخفي)"}{item.locked ? " (مقفل)" : ""}
              </span>
            </button>
            {renameRow(item.id, item.name, (name) => renameObject(item.id, name || item.name))}
            <button type="button" className={iconBtn} title="تسمية الطبقة" aria-label="تسمية طبقة الشكل"
              onClick={() => setEditing({ id: item.id, draft: item.name })}><Pencil className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title={item.locked ? "فتح القفل" : "قفل الطبقة"}
              aria-label={item.locked ? "فتح قفل طبقة الشكل" : "قفل طبقة الشكل"}
              onClick={() => setObjectLocked(item.id, !item.locked)}>
              {item.locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}</button>
            <button type="button" className={iconBtn} title="نسخ الطبقة" aria-label="نسخ طبقة الشكل"
              onClick={() => duplicateObject(item.id)}><Copy className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title="تقديم الطبقة" aria-label="تقديم طبقة الشكل للأمام"
              onClick={() => reorderObject(item.id, 1)}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title="تأخير الطبقة" aria-label="تأخير طبقة الشكل للخلف"
              onClick={() => reorderObject(item.id, -1)}><ArrowDown className="h-4 w-4" /></button>
            <button type="button" className={iconBtn} title={item.visible ? "إخفاء" : "إظهار"}
              aria-label={item.visible ? "إخفاء طبقة الشكل" : "إظهار طبقة الشكل"}
              onClick={() => setObjectVisible(item.id, !item.visible)}>
              {item.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
          </div>
        ))}
      </section>}
    </div>
  );
}
