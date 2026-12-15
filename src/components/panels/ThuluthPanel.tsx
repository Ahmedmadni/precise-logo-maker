import { useState } from "react";
import { useStudio } from "../../store/studioStore";
import {
  applyThuluthRegionTool,
  measureThuluthSelection,
  sanitizeThuluthSettings,
  type ThuluthRegionTool,
} from "../../calligraphy/thuluth";
import { composeWordLayout, type KelkLayoutStyle } from "../../calligraphy/kelkComposition";
import { CalligraphyGuidesPanel } from "./CalligraphyGuidesPanel";

const btn =
  "min-h-11 rounded-lg border border-border bg-secondary px-2 text-xs text-foreground hover:bg-accent disabled:opacity-40";
const primaryBtn =
  "min-h-11 rounded-lg bg-primary px-2 text-xs font-semibold text-primary-foreground disabled:opacity-40";

const LAYOUTS: { id: KelkLayoutStyle; label: string }[] = [
  { id: "cascade", label: "تركيب متدرج" },
  { id: "arch", label: "تركيب مقوّس" },
  { id: "vertical", label: "تركيب رأسي" },
  { id: "circle", label: "تركيب دائري" },
  { id: "ellipse", label: "تركيب بيضاوي" },
  { id: "interlock", label: "تراكب متداخل" },
];

const REGION_TOOLS: { id: ThuluthRegionTool; label: string }[] = [
  { id: "ascender", label: "رفع الألفات واللامات" },
  { id: "descender", label: "إنزال الذيول" },
  { id: "head", label: "رفع الرأس" },
  { id: "tail", label: "إنزال الذيل" },
];

/**
 * P10 — dedicated Thuluth workspace. Composition/proportion environment over
 * the shared geometry engine; it does not claim Thuluth font shaping (no
 * bundled font is a Thuluth font — import a licensed one from «كتابة»).
 */
export function ThuluthPanel() {
  const doc = useStudio((s) => s.doc);
  const selectedId = useStudio((s) => s.selectedLetteringId);
  const multiIds = useStudio((s) => s.glyphMultiIds);
  const updateMany = useStudio((s) => s.updateLetteringMany);
  const setThuluth = useStudio((s) => s.setThuluthSettings);
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const setLasso = useStudio((s) => s.setGlyphLassoActive);
  const composeTiers = useStudio((s) => s.composeGlyphMultiTiers);
  const [step, setStep] = useState(1);
  const [notice, setNotice] = useState("");

  const settings = sanitizeThuluthSettings(doc.thuluth);
  const items = doc.lettering ?? [];
  const selected = items.find((item) => item.id === selectedId);
  const siblings = selected?.groupId
    ? items.filter((item) => item.groupId === selected.groupId && !item.hidden)
    : selected
      ? [selected]
      : [];
  const wordGlyphs = siblings.filter((item) => item.kind === "outline" || item.kind === "text");
  const outlines = siblings.filter((item) => item.kind === "outline" && item.pathData);
  const report = measureThuluthSelection(outlines, settings);

  const applyRegion = (tool: ThuluthRegionTool, direction: 1 | -1) => {
    const patches = outlines.flatMap((item) => {
      const pathData = applyThuluthRegionTool(item, tool, step * direction, settings);
      return pathData && pathData !== item.pathData ? [{ id: item.id, patch: { pathData } }] : [];
    });
    if (!patches.length) {
      setNotice("حدد حرفًا محوّلًا إلى مسارات أولًا، أو قلّل مقدار النقاط.");
      return;
    }
    updateMany(patches, "Thuluth region adjustment");
    setNotice("تم التعديل. يمكنك التراجع عنه من سجل التعديلات.");
  };

  const applyLayout = (style: KelkLayoutStyle) => {
    const patches = composeWordLayout(wordGlyphs, style, 1, {
      aspect: 1.4,
      keepUpright: style === "circle" || style === "ellipse",
      equalArc: true,
    });
    if (!patches.length) {
      setNotice("التركيب يحتاج كلمة من حرفين على الأقل محددة.");
      return;
    }
    updateMany(patches, "Thuluth composition");
    setNotice("تم تطبيق التركيب على الكلمة المحددة.");
  };

  const stackTiers = () => {
    if (multiIds.length < 2) {
      setLasso(true);
      setNotice("فعّلت تحديد الحروف: ارسم حول الكلمات لتركيبها فوق بعضها، ثم عد واضغط الزر.");
      return;
    }
    const ok = composeTiers(items, multiIds, {
      rows: 2,
      style: "pyramid",
      horizontalGap: settings.nuqtaPx,
      verticalGap: -settings.nuqtaPx,
      stagger: 0,
    });
    setNotice(ok ? "تم تركيب الكلمات في مستويين." : "تعذر التركيب: حدد كلمات كاملة لا أجزاء منها.");
  };

  const stretch = (axis: "scaleX" | "scaleY", factor: number) => {
    const patches = wordGlyphs.map((item) => ({
      id: item.id,
      patch: { [axis]: Math.max(0.2, Math.min(4, (item[axis] ?? 1) * factor)) },
    }));
    if (!patches.length) {
      setNotice("حدد كلمة أولًا.");
      return;
    }
    updateMany(
      patches,
      axis === "scaleX" ? "Thuluth horizontal stretch" : "Thuluth vertical stretch",
    );
  };

  return (
    <div className="space-y-4" dir="rtl">
      <section className="rounded-xl border border-primary/30 bg-primary/5 p-3">
        <h3 className="text-sm font-bold">محرر خط الثلث</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          بيئة تركيب وقياس بالنقاط لبناء التكوين من صفحة فارغة أو من كلماتك الحالية. الخطوط المضمّنة
          ليست خطوط ثلث احترافية (الأميري نسخ مثلًا)؛ لتشكيل ثلثي حقيقي استورد خط ثلث مرخّصًا من قسم
          «كتابة» ثم حوّل الحروف إلى مسارات وعدّلها هنا.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className={btn} onClick={() => setSection("text")}>
            كتابة كلمة جديدة
          </button>
          <button type="button" className={btn} onClick={() => setSection("ornaments")}>
            التشكيل والنقاط
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">أدلة القياس بالنقاط</h3>
        <label className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 text-xs">
          إظهار أدلة النقاط على اللوحة
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={settings.showNuqta}
            onChange={(e) => setThuluth({ showNuqta: e.target.checked })}
          />
        </label>
        <label className="block text-xs">
          حجم النقطة: {settings.nuqtaPx} بكسل
          <input
            type="range"
            min={4}
            max={60}
            step={1}
            value={settings.nuqtaPx}
            className="w-full"
            onChange={(e) => setThuluth({ nuqtaPx: Number(e.target.value) })}
          />
        </label>
        <label className="block text-xs">
          ارتفاع الألف المرجعي: {settings.alifNuqta} نقاط
          <input
            type="range"
            min={3}
            max={14}
            step={0.5}
            value={settings.alifNuqta}
            className="w-full"
            onChange={(e) => setThuluth({ alifNuqta: Number(e.target.value) })}
          />
        </label>
        <p className="text-[11px] leading-5 text-muted-foreground">
          الأدلة للقياس فقط ولا تدخل في تصدير SVG أو PNG أو PDF، والنسب قابلة للضبط لأن مدارس الثلث
          تختلف في تناسبها.
        </p>
        <details className="rounded-lg border border-border p-2">
          <summary className="cursor-pointer py-1 text-xs font-semibold">
            سطور الأساس والارتفاعات
          </summary>
          <div className="mt-2">
            <CalligraphyGuidesPanel />
          </div>
        </details>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">تركيب الكلمات</h3>
        <div className="grid grid-cols-3 gap-2">
          {LAYOUTS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={btn}
              disabled={wordGlyphs.length < 2}
              onClick={() => applyLayout(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className={primaryBtn + " w-full"} onClick={stackTiers}>
          تركيب الكلمات فوق بعضها (مستويان)
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={btn}
            disabled={!wordGlyphs.length}
            onClick={() => stretch("scaleX", 1.1)}
          >
            استطالة أفقية +
          </button>
          <button
            type="button"
            className={btn}
            disabled={!wordGlyphs.length}
            onClick={() => stretch("scaleX", 0.9)}
          >
            استطالة أفقية −
          </button>
          <button
            type="button"
            className={btn}
            disabled={!wordGlyphs.length}
            onClick={() => stretch("scaleY", 1.1)}
          >
            استطالة رأسية +
          </button>
          <button
            type="button"
            className={btn}
            disabled={!wordGlyphs.length}
            onClick={() => stretch("scaleY", 0.9)}
          >
            استطالة رأسية −
          </button>
        </div>
        <p className="text-[11px] leading-5 text-muted-foreground">
          الانحناء والأقواس الدقيقة والفواصل الشفافة والحدود المتعددة متاحة في قسم «تعديل» عند تحديد
          الحرف، وتعمل على التكوين نفسه.
        </p>
        <button
          type="button"
          className={btn + " w-full"}
          disabled={!selected}
          onClick={() => setSection("edit")}
        >
          فتح أدوات الحرف المحدد (انحناء، فواصل، حدود)
        </button>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">الألفات واللامات والرؤوس والذيول</h3>
        <label className="block text-xs">
          مقدار التعديل: {step} {step === 1 ? "نقطة" : "نقاط"}
          <input
            type="range"
            min={0.5}
            max={4}
            step={0.5}
            value={step}
            className="w-full"
            onChange={(e) => setStep(Number(e.target.value))}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {REGION_TOOLS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={btn}
              disabled={!outlines.length}
              onClick={() => applyRegion(id, 1)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className={btn}
            disabled={!outlines.length}
            onClick={() => applyRegion("ascender", -1)}
          >
            خفض الألفات واللامات
          </button>
          <button
            type="button"
            className={btn}
            disabled={!outlines.length}
            onClick={() => applyRegion("descender", -1)}
          >
            رفع الذيول
          </button>
        </div>
        <p className="text-[11px] leading-5 text-muted-foreground">
          هذه أدوات هندسية على المنطقة العلوية/السفلية من الحرف، وتفضّل الكونتورات التي صنّفتها
          بنفسك رأسًا أو ذيلًا؛ ليست اكتشافًا دلاليًا تلقائيًا للألف أو اللام.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">القياس والتوازن البصري</h3>
        {report ? (
          <ul className="space-y-1 rounded-lg border border-border p-3 text-xs leading-6">
            <li>
              العرض: {report.widthNuqta} نقطة · الارتفاع: {report.heightNuqta} نقطة
            </li>
            <li>
              انحراف مركز الحبر عن المنتصف: {report.balanceOffsetNuqta} نقطة
              {Math.abs(report.balanceOffsetNuqta) <= 0.5
                ? " (متوازن تقريبًا)"
                : report.balanceOffsetNuqta > 0
                  ? " (الثقل يميل يمينًا)"
                  : " (الثقل يميل يسارًا)"}
            </li>
            <li>حروف مقاسة: {report.glyphs}</li>
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            حدد كلمة محوّلة إلى مسارات لقياسها بالنقاط وتقدير توازنها.
          </p>
        )}
      </section>

      {notice && (
        <p role="status" className="text-xs leading-5">
          {notice}
        </p>
      )}
    </div>
  );
}
