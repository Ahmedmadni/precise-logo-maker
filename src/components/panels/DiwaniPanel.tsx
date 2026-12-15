import { useState } from "react";
import { useStudio } from "../../store/studioStore";
import {
  applyDiwaniFlow,
  distributeDiwani,
  measureDiwaniSelection,
  sanitizeDiwaniSettings,
  DIWANI_PRESETS,
  type DiwaniDistribution,
  type DiwaniMode,
} from "../../calligraphy/diwani";

const btn =
  "min-h-11 rounded-lg border border-border bg-secondary px-2 text-xs text-foreground hover:bg-accent disabled:opacity-40";
const primaryBtn =
  "min-h-11 rounded-lg bg-primary px-2 text-xs font-semibold text-primary-foreground disabled:opacity-40";

const DISTRIBUTIONS: { id: DiwaniDistribution; label: string }[] = [
  { id: "arc", label: "توزيع على قوس" },
  { id: "circle", label: "تكوين دائري" },
  { id: "ellipse", label: "تكوين بيضاوي" },
];

/**
 * P11 — dedicated Diwani / Jali Diwani workspace. Flow/density/composition
 * environment over the shared geometry engine; it does not claim Diwani
 * font shaping (no bundled font is a Diwani font — import a licensed one
 * from «كتابة»). Diwani and Jali differ in behaviour, not just in name.
 */
export function DiwaniPanel() {
  const doc = useStudio((s) => s.doc);
  const selectedId = useStudio((s) => s.selectedLetteringId);
  const multiIds = useStudio((s) => s.glyphMultiIds);
  const updateMany = useStudio((s) => s.updateLetteringMany);
  const setDiwani = useStudio((s) => s.setDiwaniSettings);
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const setLasso = useStudio((s) => s.setGlyphLassoActive);
  const composeTiers = useStudio((s) => s.composeGlyphMultiTiers);
  const [notice, setNotice] = useState("");

  const settings = sanitizeDiwaniSettings(doc.diwani);
  const jali = settings.mode === "jali";
  const items = doc.lettering ?? [];
  const selected = items.find((item) => item.id === selectedId);
  const siblings = selected?.groupId
    ? items.filter((item) => item.groupId === selected.groupId && !item.hidden)
    : selected
      ? [selected]
      : [];
  const wordGlyphs = siblings.filter((item) => item.kind === "outline" || item.kind === "text");
  const outlines = siblings.filter((item) => item.kind === "outline" && item.pathData);
  const report = measureDiwaniSelection(outlines);

  const switchMode = (mode: DiwaniMode) => {
    setDiwani({ ...DIWANI_PRESETS[mode], showGuides: settings.showGuides });
    setNotice(
      mode === "jali"
        ? "الديواني الجلي: كثافة وتراكب أعلى وتكوين مملوء، مع قياس المساحات السالبة لملئها بالتشكيل والزخارف."
        : "الديواني: انسياب والتفاف حر بميل واضح وتداخل متوسط في سطر واحد متموّج.",
    );
  };

  const applyFlow = () => {
    const patches = applyDiwaniFlow(wordGlyphs, settings);
    if (!patches.length) {
      setNotice("حدد كلمة من حرفين على الأقل أولًا.");
      return;
    }
    updateMany(patches, jali ? "Jali Diwani dense flow" : "Diwani flow");
    setNotice("تم تطبيق الانسياب والميل والكثافة. يمكنك التراجع من سجل التعديلات.");
  };

  const distribute = (shape: DiwaniDistribution) => {
    const patches = distributeDiwani(wordGlyphs, shape, settings);
    if (!patches.length) {
      setNotice("التوزيع يحتاج كلمة من حرفين على الأقل محددة.");
      return;
    }
    updateMany(patches, "Diwani distribution");
    setNotice("تم توزيع الكلمة على المسار المنحني.");
  };

  const stackLevels = () => {
    if (multiIds.length < 2) {
      setLasso(true);
      setNotice("فعّلت تحديد الحروف: ارسم حول الكلمات لتراكبها في مستويات، ثم عد واضغط الزر.");
      return;
    }
    const ok = composeTiers(items, multiIds, {
      rows: jali ? 3 : 2,
      style: "pyramid",
      horizontalGap: jali ? -12 : 4,
      verticalGap: jali ? -28 : -10,
      stagger: jali ? 0.5 : 0.25,
    });
    setNotice(
      ok
        ? jali
          ? "تم تراكب الكلمات في ثلاثة مستويات كثيفة."
          : "تم تركيب الكلمات في مستويين."
        : "تعذر التركيب: حدد كلمات كاملة لا أجزاء منها.",
    );
  };

  const stretch = () => {
    const patches = wordGlyphs.map((item) => ({
      id: item.id,
      patch: {
        scaleX: Math.max(0.2, Math.min(4, (item.scaleX ?? 1) * 1.12)),
        skewX: settings.slantDeg,
      },
    }));
    if (!patches.length) {
      setNotice("حدد كلمة أولًا.");
      return;
    }
    updateMany(patches, "Diwani flexible stretch");
  };

  return (
    <div className="space-y-4" dir="rtl">
      <section className="rounded-xl border border-primary/30 bg-primary/5 p-3">
        <h3 className="text-sm font-bold">محرر الديواني والديواني الجلي</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          بيئة انسياب وكثافة وتركيب لبناء التكوين من صفحة فارغة أو من كلماتك الحالية. الخطوط
          المضمّنة ليست خطوط ديواني احترافية؛ لتشكيل ديواني حقيقي استورد خط ديواني مرخّصًا من قسم
          «كتابة» ثم حوّل الحروف إلى مسارات وعدّلها هنا.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="نوع الخط">
          <button
            type="button"
            className={!jali ? primaryBtn : btn}
            aria-pressed={!jali}
            onClick={() => switchMode("diwani")}
          >
            ديواني
          </button>
          <button
            type="button"
            className={jali ? primaryBtn : btn}
            aria-pressed={jali}
            onClick={() => switchMode("jali")}
          >
            ديواني جلي
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
          {jali
            ? "الجلي: كثافة وتراكب مستويات وتكوين دائري/بيضاوي مملوء، وقياس المساحات السالبة لملئها بالتشكيل والزخارف، وفواصل شفافة عند التداخل."
            : "الديواني: التفاف وانحناء حر وميل حروف واستطالات مرنة وتوزيع على مسارات منحنية بتداخل متوسط."}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className={btn} onClick={() => setSection("text")}>
            كتابة كلمة جديدة
          </button>
          <button type="button" className={btn} onClick={() => setSection("ornaments")}>
            التشكيل والزخارف
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">الميل والالتفاف والكثافة</h3>
        <label className="block text-xs">
          ميل الحروف: {settings.slantDeg}°
          <input
            type="range"
            min={-30}
            max={10}
            step={1}
            value={settings.slantDeg}
            className="w-full"
            onChange={(e) => setDiwani({ slantDeg: Number(e.target.value) })}
          />
        </label>
        <label className="block text-xs">
          الانحناء والالتفاف: {settings.curl}%
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.curl}
            className="w-full"
            onChange={(e) => setDiwani({ curl: Number(e.target.value) })}
          />
        </label>
        <label className="block text-xs">
          الكثافة والتقارب: {settings.density}%
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.density}
            className="w-full"
            onChange={(e) => setDiwani({ density: Number(e.target.value) })}
          />
        </label>
        <label className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 text-xs">
          إظهار أدلة التركيب على اللوحة
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={settings.showGuides}
            onChange={(e) => setDiwani({ showGuides: e.target.checked })}
          />
        </label>
        <p className="text-[11px] leading-5 text-muted-foreground">
          الأدلة للتركيب فقط ولا تدخل في تصدير SVG أو PNG أو PDF، والإعدادات محفوظة في المشروع.
        </p>
        <button
          type="button"
          className={primaryBtn + " w-full"}
          disabled={wordGlyphs.length < 2}
          onClick={applyFlow}
        >
          {jali ? "تطبيق انسياب الجلي الكثيف" : "تطبيق الانسياب والميل"}
        </button>
        <button
          type="button"
          className={btn + " w-full"}
          disabled={!wordGlyphs.length}
          onClick={stretch}
        >
          استطالة مرنة مع الميل
        </button>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">التوزيع والتراكب</h3>
        <div className="grid grid-cols-3 gap-2">
          {DISTRIBUTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={btn}
              disabled={wordGlyphs.length < 2}
              onClick={() => distribute(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className={primaryBtn + " w-full"} onClick={stackLevels}>
          {jali ? "تراكب الكلمات في مستويات (٣)" : "تركيب الكلمات في مستويين"}
        </button>
        <p className="text-[11px] leading-5 text-muted-foreground">
          الانحناء الدقيق والتشويه الحر والمناطق والفواصل الشفافة عند التداخل والحدود المتعددة متاحة
          في قسم «تعديل» عند تحديد الحرف، وتعمل على التكوين نفسه.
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
        <h3 className="text-xs font-bold">المساحات السالبة والتوازن</h3>
        {report ? (
          <ul className="space-y-1 rounded-lg border border-border p-3 text-xs leading-6">
            <li>
              امتلاء التكوين تقريبًا: {report.fillPercent}% · مساحة سالبة: {report.negativePercent}%
            </li>
            <li>
              انحراف مركز الحبر عن المنتصف: {report.balanceOffsetPx} بكسل
              {Math.abs(report.balanceOffsetPx) <= 8
                ? " (متوازن تقريبًا)"
                : report.balanceOffsetPx > 0
                  ? " (الثقل يميل يمينًا)"
                  : " (الثقل يميل يسارًا)"}
            </li>
            <li>حروف مقاسة: {report.glyphs}</li>
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            حدد كلمة محوّلة إلى مسارات لتقدير امتلائها ومساحاتها السالبة.
          </p>
        )}
        <p className="text-[11px] leading-5 text-muted-foreground">
          مؤشر تقريبي من حدود الحبر لا قياس مساحة دقيق؛ في الجلي الكثيف يميل لتقدير الامتلاء بأعلى
          من الحقيقي عند تراكب الحدود. املأ الفراغات بالتشكيل والزخارف من «المكتبة».
        </p>
      </section>

      {notice && (
        <p role="status" className="text-xs leading-5">
          {notice}
        </p>
      )}
    </div>
  );
}
