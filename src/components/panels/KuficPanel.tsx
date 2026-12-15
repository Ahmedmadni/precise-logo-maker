import { useState } from "react";
import { useStudio } from "../../store/studioStore";
import {
  alignKuficPatches,
  distributeKuficPatches,
  kuficUnitGeometry,
  mirrorKuficWord,
  repeatKuficWordCircular,
  repeatKuficWordGrid,
  sanitizeKuficSettings,
  squareKuficPatches,
  KUFIC_PRESETS,
  type KuficMode,
  type KuficUnitKind,
} from "../../calligraphy/kufic";

const btn =
  "min-h-11 rounded-lg border border-border bg-secondary px-2 text-xs text-foreground hover:bg-accent disabled:opacity-40";
const primaryBtn =
  "min-h-11 rounded-lg bg-primary px-2 text-xs font-semibold text-primary-foreground disabled:opacity-40";

const UNITS: { id: KuficUnitKind; label: string }[] = [
  { id: "bar-h", label: "قضيب أفقي" },
  { id: "bar-v", label: "قضيب رأسي" },
  { id: "corner", label: "زاوية قائمة" },
  { id: "tee", label: "وصلة T" },
  { id: "frame", label: "إطار بفراغ" },
  { id: "block", label: "كتلة مربعة" },
  { id: "diamond", label: "معيّن هندسي" },
];

/**
 * P12 — dedicated Kufic / logo workspace. Geometric construction over the
 * shared engine from a blank page; templates stay optional. No bundled
 * font is a verified professional Kufic font — import a licensed one from
 * «كتابة», convert text to editable outlines, then square it here.
 */
export function KuficPanel() {
  const doc = useStudio((s) => s.doc);
  const selectedId = useStudio((s) => s.selectedLetteringId);
  const updateMany = useStudio((s) => s.updateLetteringMany);
  const addBatch = useStudio((s) => s.addLetteringBatch);
  const addObject = useStudio((s) => s.addObject);
  const setKufic = useStudio((s) => s.setKuficSettings);
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const alignSelection = useStudio((s) => s.alignSelection);
  const distributeSelection = useStudio((s) => s.distributeSelection);
  const mirrorSelection = useStudio((s) => s.mirrorSelection);
  const radialRepeat = useStudio((s) => s.radialRepeat);
  const [notice, setNotice] = useState("");

  const settings = sanitizeKuficSettings(doc.kufic);
  const square = settings.mode === "square";
  const items = doc.lettering ?? [];
  const selected = items.find((item) => item.id === selectedId);
  const siblings = selected?.groupId
    ? items.filter((item) => item.groupId === selected.groupId && !item.hidden)
    : selected
      ? [selected]
      : [];
  const word = siblings.filter((item) => item.kind === "outline" || item.kind === "text");
  const centre = { x: doc.artboard.width / 2, y: doc.artboard.height / 2 };

  const switchMode = (mode: KuficMode) => {
    setKufic({ ...KUFIC_PRESETS[mode], showGrid: settings.showGrid });
    setNotice(
      mode === "square"
        ? "الكوفي المربع: وحدة مسار واحدة على شبكة خشنة وزوايا قائمة صارمة."
        : "الكوفي الهندسي: شبكة أدق ومسارات أسمك ومعيّنات هندسية للشعارات.",
    );
  };

  const needWord = () => {
    if (word.length) return false;
    setNotice("حدد كلمة أو حرفًا أولًا، أو ابنِ من الوحدات الهندسية بالأسفل من صفحة فارغة.");
    return true;
  };

  const addUnit = (kind: KuficUnitKind, label: string) => {
    addObject(kuficUnitGeometry(kind, centre, settings), `Kufic ${kind}`, {
      fill: "#1f2937",
      stroke: "#1f2937",
      strokeWidth: 1,
      join: "miter",
      cap: "square",
    });
    setNotice(`أُضيفت «${label}» في المنتصف ملتقطة للشبكة؛ حرّكها وكرّرها لبناء الحرف أو الشعار.`);
  };

  const applyPatches = (
    patches: ReturnType<typeof squareKuficPatches>,
    label: string,
    done: string,
  ) => {
    if (!patches.length) {
      setNotice("لا عناصر قابلة للتطبيق؛ حدد كلمة من حرفين على الأقل.");
      return;
    }
    updateMany(patches, label);
    setNotice(done);
  };

  return (
    <div className="space-y-4" dir="rtl">
      <section className="rounded-xl border border-primary/30 bg-primary/5 p-3">
        <h3 className="text-sm font-bold">محرر الكوفي والشعارات</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          بيئة بناء هندسي من صفحة فارغة: شبكة خلايا ووحدات مسار بزوايا قائمة وتناظر وتكرار، لشعارات
          عربية وإنجليزية. الخطوط المضمّنة ليست خطوط كوفي احترافية موثّقة؛ لتشكيل كوفي حقيقي استورد
          خطًا مرخّصًا من «كتابة» وحوّل النص إلى مسارات قابلة للتحرير ثم ربّعه هنا.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="نوع الكوفي">
          <button
            type="button"
            className={square ? primaryBtn : btn}
            aria-pressed={square}
            onClick={() => switchMode("square")}
          >
            كوفي مربع
          </button>
          <button
            type="button"
            className={!square ? primaryBtn : btn}
            aria-pressed={!square}
            onClick={() => switchMode("geometric")}
          >
            كوفي هندسي
          </button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" className={btn} onClick={() => setSection("text")}>
            كتابة عربية / إنجليزية
          </button>
          <button type="button" className={btn} onClick={() => setSection("edit")}>
            بووليان وفواصل وحدود
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">الشبكة ووحدة المسار والفراغ</h3>
        <label className="block text-xs">
          حجم الخلية: {settings.cellPx}px
          <input
            type="range"
            min={8}
            max={64}
            step={2}
            value={settings.cellPx}
            className="w-full"
            onChange={(e) => setKufic({ cellPx: Number(e.target.value) })}
          />
        </label>
        <label className="block text-xs">
          سماكة المسار: {settings.unitCells} خلية
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.5}
            value={settings.unitCells}
            className="w-full"
            onChange={(e) => setKufic({ unitCells: Number(e.target.value) })}
          />
        </label>
        <label className="block text-xs">
          عرض الفراغ: {settings.gapCells} خلية
          <input
            type="range"
            min={0.5}
            max={4}
            step={0.5}
            value={settings.gapCells}
            className="w-full"
            onChange={(e) => setKufic({ gapCells: Number(e.target.value) })}
          />
        </label>
        <label className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 text-xs">
          إظهار شبكة الخلايا ومحاور التناظر
          <input
            type="checkbox"
            checked={settings.showGrid}
            onChange={(e) => setKufic({ showGrid: e.target.checked })}
          />
        </label>
        <label className="flex min-h-11 items-center justify-between rounded-lg border border-border px-3 text-xs">
          الالتقاط إلى الشبكة عند التربيع والإضافة
          <input
            type="checkbox"
            checked={settings.snap}
            onChange={(e) => setKufic({ snap: e.target.checked })}
          />
        </label>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">بناء الحروف من وحدات هندسية</h3>
        <div className="grid grid-cols-2 gap-2">
          {UNITS.map((unit) => (
            <button
              key={unit.id}
              type="button"
              className={btn}
              onClick={() => addUnit(unit.id, unit.label)}
            >
              {unit.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-5 text-muted-foreground">
          الوحدات كائنات متجهة قابلة للتحرير والدمج والطرح؛ حدّدها على اللوحة لمحاذاتها وتناظرها
          وتكرارها.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btn} onClick={() => alignSelection("middleY")}>
            محاذاة الوحدات أفقيًا
          </button>
          <button type="button" className={btn} onClick={() => distributeSelection("x")}>
            توزيع الوحدات بالتساوي
          </button>
          <button type="button" className={btn} onClick={() => mirrorSelection("x")}>
            انعكاس الوحدات أفقيًا
          </button>
          <button type="button" className={btn} onClick={() => radialRepeat(8)}>
            تكرار دائري ×8
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">تربيع الكلمة ومحاذاتها وتوزيعها</h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={primaryBtn}
            onClick={() =>
              !needWord() &&
              applyPatches(
                squareKuficPatches(word, settings),
                "Square Kufic discipline",
                "رُبّعت الكلمة: التقاط للشبكة وزوايا قائمة وإلغاء الميل.",
              )
            }
          >
            تربيع على الشبكة 90°
          </button>
          <button
            type="button"
            className={btn}
            onClick={() =>
              applyPatches(
                alignKuficPatches(word, "baseline", settings),
                "Kufic baseline align",
                "حُوذيت الحروف على سطر أساس واحد ملتقط للشبكة.",
              )
            }
          >
            محاذاة سطر الأساس
          </button>
          <button
            type="button"
            className={btn}
            onClick={() =>
              applyPatches(
                alignKuficPatches(word, "column", settings),
                "Kufic column align",
                "حُوذيت الحروف على عمود واحد.",
              )
            }
          >
            محاذاة عمودية
          </button>
          <button
            type="button"
            className={btn}
            onClick={() =>
              applyPatches(
                distributeKuficPatches(word, settings),
                "Kufic distribute",
                "وُزّعت الحروف بفراغات خلايا متساوية.",
              )
            }
          >
            توزيع بفراغات متساوية
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold">التناظر والتكرار</h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => {
              if (needWord()) return;
              addBatch(mirrorKuficWord(word, "vertical", centre));
              setNotice("أُضيفت نسخة متناظرة حول المحور الرأسي للوحة.");
            }}
          >
            تناظر أفقي حول المنتصف
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              if (needWord()) return;
              addBatch(mirrorKuficWord(word, "horizontal", centre));
              setNotice("أُضيفت نسخة متناظرة حول المحور الأفقي للوحة.");
            }}
          >
            تناظر رأسي حول المنتصف
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              if (needWord()) return;
              addBatch(repeatKuficWordGrid(word, 2, 2, settings));
              setNotice("كُرّرت الكلمة شبكيًا 2×2 بفراغات الخلايا.");
            }}
          >
            تكرار شبكي 2×2
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              if (needWord()) return;
              addBatch(repeatKuficWordCircular(word, 4, centre));
              setNotice("كُرّرت الكلمة دائريًا أربع مرات حول منتصف اللوحة.");
            }}
          >
            تكرار دائري ×4
          </button>
        </div>
      </section>

      {notice && (
        <p className="rounded-lg bg-secondary px-3 py-2 text-xs leading-5" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
