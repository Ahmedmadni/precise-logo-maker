import { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Eraser,
  FlipHorizontal,
  FlipVertical,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  LockOpen,
  Magnet,
  PaintBucket,
  PenTool,
  RotateCw,
  Sparkles,
  Trash2,
  Type,
  Waves,
  Layers3,
  LayoutGrid,
  SlidersHorizontal,
  Settings2,
  X,
} from "lucide-react";
import type { AlignMode } from "../../objects/align";
import { GradientEditor } from "./GradientEditor";

import type { Unit } from "../../core/coordinates/units";
import { fromPx, toPx } from "../../core/coordinates/units";
import type { Geometry, PathGeometry } from "../../core/geometry/types";
import { booleanGeometryChecked, BOOLEAN_TOLERANCE, type BooleanOp } from "../../objects/boolean";
import { geometryToPathData } from "../../objects/render";
import { geometryBounds, unionBounds } from "../../core/geometry/math";
import { angleOf, dist, normalizeAngle, pointOnCircle } from "../../core/geometry/math";
import { handleCenter } from "../../editor/handles";
import { scaleGeometry, translateGeometry } from "../../objects/transform";
import { SNAP_LABEL, type SnapType } from "../../core/snapping/snap";
import { ANGLE_STEPS, RATIOS } from "../../core/precision/constraints";
import { describeGeometry, formatAngle, formatLength } from "../../core/precision/measure";
import type { Grid, GuideShapeKind } from "../../grids";
import { gridSupportsCells } from "../../grids/cells";
import { fitToArtboard, readReferenceImage } from "../../objects/reference";
import { nativeDocumentsAvailable, openAndroidReferenceImage } from "../../mobile/nativeDocuments";
import { cn } from "../../lib/utils";
import { useStudio } from "../../store/studioStore";
import { useT } from "../../i18n";
import { PathNodesSection } from "./PathNodesSection";
import { CompoundRingsPanel } from "./CompoundRingsPanel";
import { SplitShapePanel } from "./SplitShapePanel";
import { JoinPathsPanel } from "./JoinPathsPanel";
// P18: workspace panels are code-split so the Android bundle's initial
// chunk no longer parses every script workspace up front; each panel loads
// on first opening its section (local files on Android, cached on web).
const LetteringPanel = lazy(() =>
  import("./LetteringPanel").then((m) => ({ default: m.LetteringPanel })),
);
const ThuluthPanel = lazy(() =>
  import("./ThuluthPanel").then((m) => ({ default: m.ThuluthPanel })),
);
const DiwaniPanel = lazy(() =>
  import("./DiwaniPanel").then((m) => ({ default: m.DiwaniPanel })),
);
const KuficPanel = lazy(() =>
  import("./KuficPanel").then((m) => ({ default: m.KuficPanel })),
);
const CompositionAssistantPanel = lazy(() =>
  import("./CompositionAssistantPanel").then((m) => ({
    default: m.CompositionAssistantPanel,
  })),
);
const GlyphTransformPanel = lazy(() =>
  import("./GlyphTransformPanel").then((m) => ({ default: m.GlyphTransformPanel })),
);
const RibbonJoinInspector = lazy(() =>
  import("./RibbonJoinInspector").then((m) => ({ default: m.RibbonJoinInspector })),
);
const StudioLayersPanel = lazy(() =>
  import("./StudioLayersPanel").then((m) => ({ default: m.StudioLayersPanel })),
);
const StudioDrawingPanel = lazy(() =>
  import("./StudioDrawingPanel").then((m) => ({ default: m.StudioDrawingPanel })),
);

function PanelLoading() {
  return (
    <p className="px-2 py-6 text-center text-xs text-muted-foreground" role="status">
      جارٍ تحميل اللوحة…
    </p>
  );
}

const TABS = ["Properties", "Calligraphy", "Cells", "Objects", "Grids", "Snap", "Precision", "History"] as const;
type Tab = (typeof TABS)[number];

const fieldCls =
  "w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const labelCls = "text-[11px] uppercase tracking-wide text-muted-foreground";

function NumberField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className={labelCls}>{label}</span>
      <input
        type="number"
        className={fieldCls}
        value={Number.isFinite(value) ? Number(value.toFixed(4)) : 0}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </label>
  );
}

function ArtboardSection() {
  const t = useT();
  const artboard = useStudio((s) => s.doc.artboard);
  const setArtboard = useStudio((s) => s.setArtboard);
  const unit = artboard.unit;

  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">{t("Artboard")}</h2>
      <div className="flex flex-wrap gap-1.5">
        {[512, 1024, 2048].map((s) => (
          <button
            key={s}
            type="button"
            className="rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            onClick={() => setArtboard({ width: s, height: s })}
          >
            {s}²
          </button>
        ))}
        <button
          type="button"
          className="rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={() => setArtboard({ width: artboard.height, height: artboard.width })}
        >
          {t("Swap orientation")}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={`${t("Width")} (${unit})`}
          value={fromPx(artboard.width, unit)}
          onChange={(v) => setArtboard({ width: toPx(v, unit) })}
        />
        <NumberField
          label={`${t("Height")} (${unit})`}
          value={fromPx(artboard.height, unit)}
          onChange={(v) => setArtboard({ height: toPx(v, unit) })}
        />
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Unit")}</span>
          <select
            className={fieldCls}
            value={unit}
            onChange={(e) => setArtboard({ unit: e.target.value as Unit })}
          >
            {(["px", "mm", "cm", "in"] as Unit[]).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Background")}</span>
          <input
            type="color"
            className="h-[26px] w-full rounded-md border border-border bg-background"
            value={artboard.background}
            onChange={(e) => setArtboard({ background: e.target.value })}
          />
        </label>
      </div>
    </section>
  );
}

const SWATCHES = [
  "#e8eaf0",
  "#0f1115",
  "#5b8cff",
  "#f4b942",
  "#ef5f6b",
  "#3ec9a7",
  "#a97bff",
  "#8c93a5",
];

/** Colour and paint controls applied to every selected object. */
function PathfinderSection() {
  const t=useT();
  const selection=useStudio(s=>s.selection);
  const objects=useStudio(s=>s.doc.objects);
  const booleanSelection=useStudio(s=>s.booleanSelection);
  const [notice,setNotice]=useState("");
  const [proposal,setProposal]=useState<{objects:typeof objects;ids:string;op:BooleanOp;parts:PathGeometry[]}|null>(null);
  const sources=objects.filter(o=>selection.includes(o.id));
  const ids=JSON.stringify(sources.map(o=>o.id));
  const protectedSelection=sources.some(o=>o.locked||!o.visible||o.guide||o.cellKey!==undefined);
  const openSelection=sources.some(o=>o.geometry.kind==="line"||(o.geometry.kind==="path"&&!o.geometry.closed));
  const enabled=sources.length>=2&&!protectedSelection&&!openSelection;
  const current=proposal&&proposal.objects===objects&&proposal.ids===ids&&enabled?proposal:null;
  const ops=[{op:"union",label:t("Merge")},{op:"subtract",label:t("Subtract")},{op:"intersect",label:t("Intersect")},{op:"exclude",label:t("Exclude")}] as const;
  const messages={selection:"حدد شكلين على الأقل.",invalid:"هناك مسار مفتوح أو هندسة غير صالحة.",holes:"تعذر تمثيل الحلقات الداخلية.",empty:"لا توجد مساحة ناتجة؛ بقيت الأشكال الأصلية.",complexity:"تعذر حساب النتيجة بأمان؛ بقيت الأشكال الأصلية.",protected:"تتضمن المجموعة عناصر محمية."};
  const preview=(op:BooleanOp)=>{
    setProposal(null);
    const result=booleanGeometryChecked(sources.map(o=>o.geometry),op);
    if(!result.ok){setNotice(messages[result.reason]);return;}
    setNotice("");setProposal({objects,ids,op,parts:result.parts});
  };
  const apply=()=>{
    if(!current)return;
    const latest=useStudio.getState();
    if(latest.doc.objects!==current.objects||JSON.stringify(latest.doc.objects.filter(o=>latest.selection.includes(o.id)).map(o=>o.id))!==current.ids){setProposal(null);setNotice("تغير التحديد؛ أعد المعاينة.");return;}
    const result=booleanSelection(current.op);
    setProposal(null);
    setNotice(result.ok?`تم إنشاء ${result.count} مسار. يمكنك التراجع عن العملية.`:messages[result.reason]);
  };
  const bounds=current?unionBounds([...sources.map(o=>geometryBounds(o.geometry)),...current.parts.map(geometryBounds)]):null;
  const pad=bounds?Math.max(2,(bounds.maxX-bounds.minX)*.05,(bounds.maxY-bounds.minY)*.05):2;
  const viewBox=bounds?[bounds.minX-pad,bounds.minY-pad,bounds.maxX-bounds.minX+pad*2,bounds.maxY-bounds.minY+pad*2].join(" "):"0 0 100 100";
  return (
    <div className="space-y-2">
      <span className={labelCls}>{t("Pathfinder")}</span>
      {sources.length===1&&sources[0]&&<SplitShapePanel key={sources[0].id} object={sources[0]}/>}
      {sources.length===2&&sources[0]&&sources[1]&&<JoinPathsPanel key={ids} a={sources[0]} b={sources[1]}/>}
      <div className="grid grid-cols-2 gap-1.5">
        {ops.map(({op,label})=><button key={op} type="button" disabled={!enabled} aria-pressed={current?.op===op} className={cn("min-h-11 rounded-lg border border-border px-1 text-xs hover:bg-accent disabled:opacity-40",current?.op===op&&"border-primary bg-primary/10 font-semibold")} onClick={()=>preview(op)}>{label}</button>)}
      </div>
      <p className="text-[11px] text-muted-foreground">{protectedSelection?"أزل العناصر المحمية أولاً.":openSelection?"أغلق المسارات المفتوحة أولاً.":`الطرح من أول شكل حسب ترتيب الطبقات. تقريب المنحنيات بحد ${BOOLEAN_TOLERANCE} px لكل مقطع.`}</p>
      {enabled&&<p className="text-[11px] text-muted-foreground">الشكل الأساسي: {sources[0]?.name}</p>}
      {current&&<div className="space-y-2 rounded-lg border border-border p-2">
        <div className="grid grid-cols-2 gap-2">
          <div><p className="text-xs text-center">قبل</p><svg viewBox={viewBox} className="h-28 w-full rounded bg-muted" aria-label="الأشكال الأصلية">{sources.map(o=><path key={o.id} d={geometryToPathData(o.geometry)} fill="currentColor" fillRule={o.geometry.kind==="path"&&o.geometry.holes?.length?"evenodd":"nonzero"} fillOpacity=".35" stroke="currentColor" vectorEffect="non-scaling-stroke"/>)}</svg></div>
          <div><p className="text-xs text-center">بعد</p><svg viewBox={viewBox} className="h-28 w-full rounded bg-muted" aria-label="النتيجة المقترحة">{current.parts.map((g,i)=><path key={i} d={geometryToPathData(g)} fill="currentColor" fillRule="evenodd"/>)}</svg></div>
        </div>
        <p className="text-xs">{current.parts.length} مسار · {current.parts.reduce((sum,g)=>sum+(g.holes?.length??0),0)} فراغ داخلي</p>
        <div className="grid grid-cols-2 gap-1"><button type="button" className="min-h-11 rounded bg-primary text-xs text-primary-foreground" onClick={apply}>اعتماد</button><button type="button" className="min-h-11 rounded border border-border text-xs" onClick={()=>setProposal(null)}>إلغاء</button></div>
      </div>}
      {proposal&&!current&&<p className="text-xs text-muted-foreground">تغير التصميم أو التحديد؛ أعد المعاينة.</p>}
      {notice&&<p role="status" className="rounded-lg border border-border p-2 text-xs">{notice}</p>}
    </div>
  );
}

function PaintSection() {
  const t = useT();
  const selection = useStudio((s) => s.selection);
  const objects = useStudio((s) => s.doc.objects);
  const setSelectionStyle = useStudio((s) => s.setSelectionStyle);
  const favoriteColors = useStudio((s) => s.doc.favoriteColors ?? []);
  const toggleFavorite = useStudio((s) => s.toggleFavoriteColor);
  const appearanceClipboard = useStudio((s) => s.appearanceClipboard);
  const copyAppearance = useStudio((s) => s.copySelectionAppearance);
  const pasteAppearance = useStudio((s) => s.pasteAppearanceToSelection);
  const [appearanceNotice, setAppearanceNotice] = useState("");
  const first = objects.find((o) => selection.includes(o.id));

  if (!first) {
    return (
      <section className="space-y-2">
        <h2 className="text-xs font-semibold text-foreground">{t("Paint")}</h2>
        <p className="text-xs text-muted-foreground">{t("Select objects to paint them.")}</p>
      </section>
    );
  }

  const style = first.style;
  const filled = style.fill !== "none";

  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">{t("Paint")}</h2>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Stroke")}</span>
          <input
            type="color"
            className="h-[26px] w-full rounded-md border border-border bg-background"
            value={style.stroke}
            onChange={(e) => setSelectionStyle({ stroke: e.target.value }, "Change stroke color")}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Fill")}</span>
          <input
            type="color"
            className="h-[26px] w-full rounded-md border border-border bg-background"
            value={filled ? style.fill : "#5b8cff"}
            onChange={(e) => setSelectionStyle({ fill: e.target.value }, "Change fill color")}
          />
        </label>
        <NumberField
          label={t("Stroke width")}
          value={style.strokeWidth}
          step={0.5}
          onChange={(v) =>
            setSelectionStyle({ strokeWidth: Math.max(0.1, v) }, "Change stroke width")
          }
        />
        <NumberField
          label={t("Dash")}
          value={style.dash ?? 0}
          step={1}
          onChange={(v) => setSelectionStyle({ dash: Math.max(0, v) }, "Change dash")}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <span className={labelCls}>{t("Stroke cap")}</span>
          <div className="flex gap-1">
            {(["butt", "round", "square"] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={cn(
                  "flex-1 rounded-md border border-border px-1 py-1 text-[10px] capitalize",
                  (style.cap ?? "round") === c
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent",
                )}
                onClick={() => setSelectionStyle({ cap: c }, "Change stroke cap")}
              >
                {t(c === "butt" ? "Flat" : c === "round" ? "Round" : "Square")}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <span className={labelCls}>{t("Stroke join")}</span>
          <div className="flex gap-1">
            {(["miter", "round", "bevel"] as const).map((j) => (
              <button
                key={j}
                type="button"
                className={cn(
                  "flex-1 rounded-md border border-border px-1 py-1 text-[10px] capitalize",
                  (style.join ?? "round") === j
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent",
                )}
                onClick={() => setSelectionStyle({ join: j }, "Change stroke join")}
              >
                {t(j === "miter" ? "Sharp" : j === "round" ? "Round" : "Bevel")}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div dir="rtl">
        <GradientEditor
          key={first.id}
          value={style.fillGradient}
          solidColor={filled ? style.fill : "#5b8cff"}
          onChange={(fillGradient) =>
            setSelectionStyle(
              fillGradient
                ? { fillGradient, fill: filled ? style.fill : fillGradient.stops[0]!.color }
                : { fillGradient: undefined },
              "Change fill gradient",
            )
          }
        />
      </div>

      <PathfinderSection />


      <button
        type="button"
        className={cn(
          "rounded-md border border-border px-2 py-1 text-[11px]",
          filled ? "text-muted-foreground hover:bg-accent" : "bg-accent text-accent-foreground",
        )}
        onClick={() => setSelectionStyle(filled ? { fill: "none", fillGradient: undefined } : { fill: "#5b8cff" }, "Toggle fill")}
      >
        {t("No fill")}
      </button>

      <div className="space-y-1">
        <span className={labelCls}>{t("Swatches")}</span>
        <div className="flex flex-wrap gap-1.5">
          {SWATCHES.map((c) => (
            <div key={c} className="flex flex-col gap-1">
              <button
                type="button"
                aria-label={`Stroke ${c}`}
                className="h-5 w-5 rounded-full border border-border"
                style={{ background: c }}
                onClick={() => setSelectionStyle({ stroke: c }, "Change stroke color")}
              />
              <button
                type="button"
                aria-label={`Fill ${c}`}
                className="h-2.5 w-5 rounded-sm border border-border"
                style={{ background: c }}
                onClick={() => setSelectionStyle({ fill: c }, "Change fill color")}
              />
            </div>
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Fill opacity")} — {Math.round((style.fillOpacity ?? 1) * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={style.fillOpacity ?? 1}
          onChange={(e) =>
            setSelectionStyle({ fillOpacity: Number(e.target.value) }, "Change fill opacity")
          }
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Opacity")} — {Math.round((style.opacity ?? 1) * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={style.opacity ?? 1}
          onChange={(e) => setSelectionStyle({ opacity: Number(e.target.value) }, "Change opacity")}
        />
      </label>

      <div className="space-y-2" dir="rtl">
        <span className={labelCls}>المظهر والألوان المفضلة</span>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className="min-h-11 rounded-lg border border-border px-2 text-xs font-semibold hover:bg-accent"
            onClick={() => setAppearanceNotice(copyAppearance() ? "تم نسخ مظهر الشكل المحدد." : "حدّد شكلًا أولًا.")}>
            نسخ المظهر
          </button>
          <button type="button" disabled={!appearanceClipboard}
            className="min-h-11 rounded-lg border border-border px-2 text-xs font-semibold hover:bg-accent disabled:opacity-40"
            onClick={() => setAppearanceNotice(pasteAppearance() ? "تم لصق المظهر على التحديد." : "تعذر اللصق: التحديد مقفل أو فارغ.")}>
            لصق المظهر
          </button>
        </div>
        {appearanceNotice && <p role="status" className="text-[11px] text-muted-foreground">{appearanceNotice}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="min-h-11 rounded-lg border border-border px-2 text-xs hover:bg-accent"
            onClick={() => toggleFavorite(filled ? style.fill : style.stroke)}>
            {favoriteColors.includes((filled ? style.fill : style.stroke).toLowerCase()) ? "إزالة اللون الحالي من المفضلة" : "حفظ اللون الحالي في المفضلة"}
          </button>
          {favoriteColors.map((color) => (
            <span key={color} className="flex flex-col gap-1">
              <button type="button" aria-label={`تطبيق اللون المفضل ${color} على الحد`}
                className="h-6 w-6 rounded-full border border-border" style={{ background: color }}
                onClick={() => setSelectionStyle({ stroke: color }, "Apply favourite stroke colour")} />
              <button type="button" aria-label={`تطبيق اللون المفضل ${color} على التعبئة`}
                className="h-3 w-6 rounded-sm border border-border" style={{ background: color }}
                onClick={() => setSelectionStyle({ fill: color }, "Apply favourite fill colour")} />
            </span>
          ))}
        </div>
        {favoriteColors.length === 0 && <p className="text-[11px] text-muted-foreground">لا ألوان مفضلة محفوظة في هذا المشروع بعد.</p>}
      </div>

      <p className="text-[11px] text-muted-foreground">{t("Applies to every selected object.")}</p>
      <p className="text-[11px] text-muted-foreground">
        {t(
          "Pen (P) draws freehand. Paint cells (B) fills grid cells. Cell shape (N) links grid intersections into one outline — double-click or right-click to finish.",
        )}
      </p>
    </section>
  );
}

function ObjectSection() {
  const t = useT();
  const selection = useStudio((s) => s.selection);
  const objects = useStudio((s) => s.doc.objects);
  const updateObject = useStudio((s) => s.updateObject);
  const deleteSelection = useStudio((s) => s.deleteSelection);
  const guideLayer = useStudio((s) => s.guideLayer);
  const selected = objects.find((o) => o.id === selection[0]);

  if (!selected) {
    return (
      <p className="text-xs text-muted-foreground">
        {t("Select an object to edit its geometry numerically.")}
      </p>
    );
  }

  const g = selected.geometry;
  const patchGeometry = (next: Geometry) =>
    updateObject(selected.id, { geometry: next }, `Edit ${selected.name}`);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold text-foreground">{selected.name}</h2>
        <button
          type="button"
          onClick={deleteSelection}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-destructive hover:text-destructive-foreground"
        >
          <Trash2 className="h-3 w-3" aria-hidden /> {t("Delete")}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {g.kind === "line" && (
          <>
            <NumberField
              label={t("X1")}
              value={g.a.x}
              onChange={(v) => patchGeometry({ ...g, a: { ...g.a, x: v } })}
            />
            <NumberField
              label={t("Y1")}
              value={g.a.y}
              onChange={(v) => patchGeometry({ ...g, a: { ...g.a, y: v } })}
            />
            <NumberField
              label={t("X2")}
              value={g.b.x}
              onChange={(v) => patchGeometry({ ...g, b: { ...g.b, x: v } })}
            />
            <NumberField
              label={t("Y2")}
              value={g.b.y}
              onChange={(v) => patchGeometry({ ...g, b: { ...g.b, y: v } })}
            />
          </>
        )}
        {g.kind === "circle" && (
          <>
            <NumberField
              label={t("Center X")}
              value={g.center.x}
              onChange={(v) => patchGeometry({ ...g, center: { ...g.center, x: v } })}
            />
            <NumberField
              label={t("Center Y")}
              value={g.center.y}
              onChange={(v) => patchGeometry({ ...g, center: { ...g.center, y: v } })}
            />
            <NumberField
              label={t("Radius")}
              value={g.radius}
              onChange={(v) => patchGeometry({ ...g, radius: Math.max(0, v) })}
            />
            <NumberField
              label={t("Diameter")}
              value={g.radius * 2}
              onChange={(v) => patchGeometry({ ...g, radius: Math.max(0, v / 2) })}
            />
          </>
        )}
        {g.kind === "arc" && (
          <>
            <NumberField
              label={t("Center X")}
              value={g.center.x}
              onChange={(v) => patchGeometry({ ...g, center: { ...g.center, x: v } })}
            />
            <NumberField
              label={t("Center Y")}
              value={g.center.y}
              onChange={(v) => patchGeometry({ ...g, center: { ...g.center, y: v } })}
            />
            <NumberField
              label={t("Radius")}
              value={g.radius}
              onChange={(v) => patchGeometry({ ...g, radius: Math.max(0, v) })}
            />
            <NumberField
              label={t("Start °")}
              value={g.startAngle}
              onChange={(v) => patchGeometry({ ...g, startAngle: v })}
            />
            <NumberField
              label={t("End °")}
              value={g.endAngle}
              onChange={(v) => patchGeometry({ ...g, endAngle: v })}
            />
          </>
        )}
      </div>

      {g.kind === "path" && selection.length === 1 && (
        g.holes?.length ? <CompoundRingsPanel key={selected.id} path={g} onChange={patchGeometry} disabled={selected.locked || !selected.visible || !!(selected.guide && (guideLayer.locked || guideLayer.hidden || !guideLayer.edit))} /> : <PathNodesSection key={selected.id} objectId={selected.id} path={g} onChange={patchGeometry} disabled={selected.locked || !selected.visible || !!(selected.guide && (guideLayer.locked || guideLayer.hidden || !guideLayer.edit))} />
      )}

      {/* Derived dimensions — type a value to reshape the object instantly. */}
      <div className="grid grid-cols-2 gap-2">
        {g.kind === "line" && (
          <>
            <NumberField
              label={t("Length")}
              value={dist(g.a, g.b)}
              onChange={(v) =>
                patchGeometry({
                  ...g,
                  b: pointOnCircle(g.a, Math.max(v, 1e-6), angleOf(g.a, g.b)),
                })
              }
            />
            <NumberField
              label={t("Angle °")}
              value={normalizeAngle(angleOf(g.a, g.b))}
              onChange={(v) => patchGeometry({ ...g, b: pointOnCircle(g.a, dist(g.a, g.b), v) })}
            />
          </>
        )}
        {g.kind === "arc" && (
          <>
            <NumberField
              label={t("Diameter")}
              value={g.radius * 2}
              onChange={(v) => patchGeometry({ ...g, radius: Math.max(0, v / 2) })}
            />
            <NumberField
              label={t("Sweep °")}
              value={normalizeAngle(g.endAngle - g.startAngle)}
              onChange={(v) =>
                patchGeometry({ ...g, endAngle: normalizeAngle(g.startAngle + v) })
              }
            />
          </>
        )}
        {g.kind === "path" && (
          <>
            <NumberField
              label={t("Center X")}
              value={handleCenter(g).x}
              onChange={(v) =>
                patchGeometry(translateGeometry(g, v - handleCenter(g).x, 0))
              }
            />
            <NumberField
              label={t("Center Y")}
              value={handleCenter(g).y}
              onChange={(v) =>
                patchGeometry(translateGeometry(g, 0, v - handleCenter(g).y))
              }
            />
            <NumberField
              label={t("Scale %")}
              value={100}
              step={5}
              onChange={(v) =>
                v > 0 && patchGeometry(scaleGeometry(g, v / 100, handleCenter(g)))
              }
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={t("Stroke width")}
          value={selected.style.strokeWidth}
          step={0.5}
          onChange={(v) =>
            updateObject(
              selected.id,
              { style: { ...selected.style, strokeWidth: Math.max(0.1, v) } },
              "Change stroke width",
            )
          }
        />
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Stroke")}</span>
          <input
            type="color"
            className="h-[26px] w-full rounded-md border border-border bg-background"
            value={selected.style.stroke}
            onChange={(e) =>
              updateObject(
                selected.id,
                { style: { ...selected.style, stroke: e.target.value } },
                "Change stroke color",
              )
            }
          />
        </label>
      </div>
    </section>
  );
}

function GuideLayerSection() {
  const t = useT();
  const guideLayer = useStudio((s) => s.guideLayer);
  const setGuideLayer = useStudio((s) => s.setGuideLayer);
  const selectAllGuides = useStudio((s) => s.selectAllGuides);
  const count = useStudio((s) => s.doc.objects.filter((o) => o.guide).length);
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40";
  const active = "bg-accent text-accent-foreground";

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold text-foreground">{t("Guide layer")}</h2>
        <span className="text-[11px] text-muted-foreground">{count}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={guideLayer.edit}
          className={cn(btn, guideLayer.edit && active)}
          onClick={() => setGuideLayer({ edit: !guideLayer.edit })}
        >
          <Compass className="h-3 w-3" aria-hidden /> {t("Edit guides")}
        </button>
        <button
          type="button"
          aria-pressed={guideLayer.locked}
          className={cn(btn, guideLayer.locked && active)}
          onClick={() => setGuideLayer({ locked: !guideLayer.locked, edit: false })}
        >
          {guideLayer.locked ? (
            <Lock className="h-3 w-3" aria-hidden />
          ) : (
            <LockOpen className="h-3 w-3" aria-hidden />
          )}{" "}
          {t("Lock guides")}
        </button>
        <button
          type="button"
          aria-pressed={guideLayer.hidden}
          className={cn(btn, guideLayer.hidden && active)}
          onClick={() => setGuideLayer({ hidden: !guideLayer.hidden, edit: false })}
        >
          {guideLayer.hidden ? (
            <EyeOff className="h-3 w-3" aria-hidden />
          ) : (
            <Eye className="h-3 w-3" aria-hidden />
          )}{" "}
          {t("Hide guides")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={count === 0 || guideLayer.locked || guideLayer.hidden}
          onClick={selectAllGuides}
        >
          {t("Select all guides")}
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {t(
          "Edit mode keeps guides visible and makes them the only thing the Select tool can grab \u2014 drag their handles to change radius, angles and lengths. Lock keeps them fixed while you draw; Hide takes them off the canvas.",
        )}
      </p>
    </section>
  );
}

function TransformSection() {
  const t = useT();
  const selection = useStudio((s) => s.selection);
  const rotateSelection = useStudio((s) => s.rotateSelection);
  const mirrorSelection = useStudio((s) => s.mirrorSelection);
  const duplicateSelection = useStudio((s) => s.duplicateSelection);
  const radialRepeat = useStudio((s) => s.radialRepeat);
  const translateSelection = useStudio((s) => s.translateSelection);
  const toggleSelectionGuide = useStudio((s) => s.toggleSelectionGuide);
  const allGuides = useStudio(
    (s) =>
      s.selection.length > 0 &&
      s.doc.objects.filter((o) => s.selection.includes(o.id)).every((o) => o.guide),
  );
  const [angle, setAngle] = useState(15);
  const [count, setCount] = useState(6);
  const disabled = selection.length === 0;
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold text-foreground">{t("Transform")}</h2>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={btn} disabled={disabled} onClick={duplicateSelection}>
          <Copy className="h-3 w-3" aria-hidden /> {t("Duplicate")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={disabled}
          onClick={() => mirrorSelection("x")}
        >
          <FlipHorizontal className="h-3 w-3" aria-hidden /> {t("Mirror H")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={disabled}
          onClick={() => mirrorSelection("y")}
        >
          <FlipVertical className="h-3 w-3" aria-hidden /> {t("Mirror V")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={disabled}
          onClick={() => toggleSelectionGuide()}
        >
          <Compass className="h-3 w-3" aria-hidden />{" "}
          {allGuides ? t("Convert to artwork") : t("Convert to guide")}
        </button>
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <NumberField label={t("Rotate °")} value={angle} onChange={setAngle} />
        </div>
        <button
          type="button"
          className={btn}
          disabled={disabled}
          onClick={() => rotateSelection(angle)}
        >
          <RotateCw className="h-3 w-3" aria-hidden /> {t("Apply")}
        </button>
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <NumberField
            label={t("Radial repeat")}
            value={count}
            onChange={(v) => setCount(Math.max(2, Math.round(v)))}
          />
        </div>
        <button
          type="button"
          className={btn}
          disabled={disabled}
          onClick={() => radialRepeat(count)}
        >
          Repeat
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["← 10", -10, 0],
            ["→ 10", 10, 0],
            ["↑ 10", 0, -10],
            ["↓ 10", 0, 10],
          ] as const
        ).map(([label, dx, dy]) => (
          <button
            key={label}
            type="button"
            className={btn}
            disabled={disabled}
            onClick={() => translateSelection(dx, dy)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {t(
          "Arrow keys nudge by 1 (Shift = 10). Ctrl/Cmd+D duplicates. Drag with the Select tool to move.",
        )}
      </p>
    </section>
  );
}

function AlignSection() {
  const t = useT();
  const selection = useStudio((s) => s.selection);
  const alignSelection = useStudio((s) => s.alignSelection);
  const distributeSelection = useStudio((s) => s.distributeSelection);
  const disabled = selection.length === 0;
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

  const modes: Array<[string, AlignMode, typeof AlignLeft]> = [
    ["Left", "left", AlignLeft],
    ["Center H", "centerX", AlignCenterHorizontal],
    ["Right", "right", AlignRight],
    ["Top", "top", AlignStartVertical],
    ["Center V", "middleY", AlignCenterVertical],
    ["Bottom", "bottom", AlignEndVertical],
  ];

  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold text-foreground">{t("Align & distribute")}</h2>
      <div className="flex flex-wrap gap-1.5">
        {modes.map(([label, mode, Icon]) => (
          <button
            key={mode}
            type="button"
            className={btn}
            disabled={disabled}
            title={`Align ${label.toLowerCase()}`}
            onClick={() => alignSelection(mode)}
          >
            <Icon className="h-3 w-3" aria-hidden /> {t(label)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={btn}
          disabled={selection.length < 3}
          onClick={() => distributeSelection("x")}
        >
          {t("Distribute H")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={selection.length < 3}
          onClick={() => distributeSelection("y")}
        >
          {t("Distribute V")}
        </button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {t(
          "One object aligns to the artboard; several align to their shared bounds. Distribute needs 3+.",
        )}
      </p>
    </section>
  );
}

/** Cell brush: pick a colour, pick the grid, then drag across the canvas. */
function CellPaintSection() {
  const t = useT();
  const paint = useStudio((s) => s.paint);
  const setPaint = useStudio((s) => s.setPaint);
  const setTool = useStudio((s) => s.setTool);
  const tool = useStudio((s) => s.tool);
  const grids = useStudio((s) => s.doc.grids);
  const showGrids = useStudio((s) => s.showGrids);
  const setShowGrids = useStudio((s) => s.setShowGrids);
  const clearPaintedCells = useStudio((s) => s.clearPaintedCells);
  const cellCount = useStudio((s) => s.doc.objects.filter((o) => o.cellKey).length);
  const paintable = grids.filter((g) => gridSupportsCells(g.kind) && !g.locked);
  const active = paint.gridId
    ? paintable.find((g) => g.id === paint.gridId)
    : (paintable.find((g) => g.visible) ?? paintable[0]);
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">{t("Cell painting")}</h2>
      <p className="text-[11px] text-muted-foreground">
        {t(
          "Pick the Paint cells tool (B), then click or drag over the squares the grid lines make. Each cell becomes a real vector shape, so the logo stays after the grid is hidden.",
        )}
      </p>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={cn(btn, tool === "cell" && "bg-accent text-accent-foreground")}
          onClick={() => setTool("cell")}
        >
          <PaintBucket className="h-3 w-3" aria-hidden /> {t("Paint cells")}
        </button>
        <button
          type="button"
          aria-pressed={paint.eraser}
          className={cn(btn, paint.eraser && "bg-accent text-accent-foreground")}
          onClick={() => setPaint({ eraser: !paint.eraser })}
          title={t("Eraser (X, or hold Alt)")}
        >
          <Eraser className="h-3 w-3" aria-hidden /> {t("Eraser")}
        </button>
        <button
          type="button"
          className={cn(btn, !showGrids && "bg-accent text-accent-foreground")}
          onClick={() => setShowGrids(!showGrids)}
        >
          {showGrids ? t("Hide grids") : t("Show grids")}
        </button>
      </div>

      <label className="flex items-start gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={paint.combine}
          onChange={(e) => setPaint({ combine: e.target.checked })}
        />
        <span>
          {t("Cut pieces with all grids")}
          <span className="block text-[11px] text-muted-foreground">
            {t("Paints the piece formed where every visible grid overlaps, not one grid's cell.")}
          </span>
        </span>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Cell color")}</span>
          <input
            type="color"
            className="h-[26px] w-full rounded-md border border-border bg-background"
            value={paint.color}
            onChange={(e) => setPaint({ color: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Grid to paint")}</span>
          <select
            className={fieldCls}
            disabled={paint.combine}
            value={active?.id ?? ""}
            onChange={(e) => setPaint({ gridId: e.target.value || null })}
          >
            {paintable.length === 0 && <option value="">{t("No paintable grid")}</option>}
            {paintable.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="space-y-1">
        <span className={labelCls}>{t("Swatches")}</span>
        <div className="flex flex-wrap gap-1.5">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`${t("Cell color")} ${c}`}
              className={cn(
                "h-6 w-6 rounded-md border",
                paint.color.toLowerCase() === c.toLowerCase() ? "border-primary" : "border-border",
              )}
              style={{ background: c }}
              onClick={() => setPaint({ color: c })}
            />
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Cell opacity")} — {Math.round(paint.opacity * 100)}%
        </span>
        <input
          type="range"
          min={0.05}
          max={1}
          step={0.05}
          value={paint.opacity}
          onChange={(e) => setPaint({ opacity: Number(e.target.value) })}
        />
      </label>

      {active?.kind === "concentric" && (
        <NumberField
          label={t("Polar sectors")}
          value={paint.sectors}
          onChange={(v) => setPaint({ sectors: Math.min(180, Math.max(1, Math.round(v))) })}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {t("Painted cells")}: {cellCount}
        </span>
        <button
          type="button"
          className={btn}
          disabled={cellCount === 0}
          onClick={clearPaintedCells}
        >
          <Trash2 className="h-3 w-3" aria-hidden /> {t("Clear cells")}
        </button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {t("Square, isometric, triangular, hexagonal and concentric grids have paintable cells.")}
      </p>
    </section>
  );
}

/** Raster picture pinned under the grids as a tracing guide (never exported). */
function ReferenceImageSection() {
  const t = useT();
  const reference = useStudio((s) => s.doc.reference);
  const artboard = useStudio((s) => s.doc.artboard);
  const setReference = useStudio((s) => s.setReference);
  const updateReference = useStudio((s) => s.updateReference);
  const input = useRef<HTMLInputElement>(null);
  const [loadingReference, setLoadingReference] = useState(false);
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const next = await readReferenceImage(file, artboard);
      if (next) setReference(next);
      else window.alert("اختر صورة PNG أو JPG أو WebP بحجم لا يتجاوز 12 MB");
    } catch {
      window.alert(t("Could not load that image."));
    }
  };

  const pickFromDevice = async () => {
    if (!nativeDocumentsAvailable()) { input.current?.click(); return; }
    setLoadingReference(true);
    try {
      const imageFile = await openAndroidReferenceImage();
      if (imageFile) await pick(imageFile);
    } catch (cause) {
      window.alert(cause instanceof Error ? cause.message : t("Could not load that image."));
    } finally {
      setLoadingReference(false);
    }
  };

  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">{t("Reference image")}</h2>
      <p className="text-[11px] text-muted-foreground">
        {t("Sits under the grids so you can draw on top of it. It is never part of the export.")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={btn} disabled={loadingReference} onClick={() => void pickFromDevice()}>
          <ImagePlus className="h-3 w-3" aria-hidden />{" "}
          {reference ? t("Replace image") : t("Insert image")}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          aria-label={t("Reference image")}
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {reference && (
          <button type="button" className={btn} onClick={() => setReference(null)}>
            <Trash2 className="h-3 w-3" aria-hidden /> {t("Remove")}
          </button>
        )}
      </div>

      {reference && (
        <>
          <div className="flex flex-wrap gap-1.5">
            <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={reference.visible}
                onChange={(e) => updateReference({ visible: e.target.checked })}
              />
              {t("Visible")}
            </label>
            <button
              type="button"
              className={btn}
              onClick={() =>
                updateReference(
                  fitToArtboard(
                    artboard,
                    reference.width || artboard.width,
                    reference.height || artboard.height,
                  ),
                )
              }
            >
              {t("Fit to artboard")}
            </button>
            <button
              type="button"
              className={btn}
              onClick={() =>
                updateReference({
                  x: 0,
                  y: 0,
                  width: artboard.width,
                  height: artboard.height,
                })
              }
            >
              {t("Stretch to artboard")}
            </button>
          </div>
          <label className="flex flex-col gap-1">
            <span className={labelCls}>
              {t("Image opacity")} — {Math.round(reference.opacity * 100)}%
            </span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={reference.opacity}
              onChange={(e) => updateReference({ opacity: Number(e.target.value) })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="X"
              value={reference.x}
              onChange={(v) => updateReference({ x: v })}
            />
            <NumberField
              label="Y"
              value={reference.y}
              onChange={(v) => updateReference({ y: v })}
            />
            <NumberField
              label={t("Width")}
              value={reference.width}
              onChange={(v) => updateReference({ width: Math.max(1, v) })}
            />
            <NumberField
              label={t("Height")}
              value={reference.height}
              onChange={(v) => updateReference({ height: Math.max(1, v) })}
            />
          </div>
        </>
      )}
    </section>
  );
}

/** Freehand assistance: de-wobble strokes and stick them to the picture's lines. */
function TraceAssistSection() {
  const t = useT();
  const trace = useStudio((s) => s.trace);
  const setTrace = useStudio((s) => s.setTrace);
  const setTool = useStudio((s) => s.setTool);
  const tool = useStudio((s) => s.tool);
  const smoothSelection = useStudio((s) => s.smoothSelection);
  const reference = useStudio((s) => s.doc.reference);
  const selection = useStudio((s) => s.selection);
  const objects = useStudio((s) => s.doc.objects);
  const smoothable = objects.filter(
    (o) => selection.includes(o.id) && o.geometry.kind === "path" && !o.locked && !o.geometry.holes?.length && !o.geometry.cubicSegments?.some(Boolean),
  ).length;
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40";

  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold text-foreground">{t("Trace assist")}</h2>
      <p className="text-[11px] text-muted-foreground">
        {t(
          "Draw with the Pen (P): the wobble is averaged out, and a stroke that is really a straight line or an arc becomes one.",
        )}
      </p>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={cn(btn, tool === "pen" && "bg-accent text-accent-foreground")}
          onClick={() => setTool("pen")}
        >
          <PenTool className="h-3 w-3" aria-hidden /> {t("Pen")}
        </button>
        <button
          type="button"
          className={btn}
          disabled={smoothable === 0}
          onClick={smoothSelection}
          title={t("Re-clean the selected freehand paths")}
        >
          <Sparkles className="h-3 w-3" aria-hidden /> {t("Smooth selection")}
        </button>
      </div>

      <label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={trace.smoothing}
          onChange={(e) => setTrace({ smoothing: e.target.checked })}
        />
        {t("Smooth freehand strokes")}
      </label>
      <label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={trace.fitShapes}
          onChange={(e) => setTrace({ fitShapes: e.target.checked })}
        />
        {t("Recognise straight lines and arcs")}
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Smoothing strength")} — {trace.tolerance.toFixed(1)}
        </span>
        <input
          type="range"
          min={0.5}
          max={20}
          step={0.5}
          value={trace.tolerance}
          onChange={(e) => setTrace({ tolerance: Number(e.target.value) })}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Smoothing passes")} — {trace.passes}
        </span>
        <input
          type="range"
          min={0}
          max={8}
          step={1}
          value={trace.passes}
          onChange={(e) => setTrace({ passes: Number(e.target.value) })}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Keep corners sharper than")} — {Math.round(trace.cornerAngle)}°
        </span>
        <input
          type="range"
          min={0}
          max={120}
          step={5}
          value={trace.cornerAngle}
          onChange={(e) => setTrace({ cornerAngle: Number(e.target.value) })}
        />
      </label>

      <hr className="border-border" />

      <label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={trace.magnetic}
          onChange={(e) => setTrace({ magnetic: e.target.checked })}
        />
        <Magnet className="h-3 w-3" aria-hidden /> {t("Snap strokes to the picture's lines")}
      </label>
      <p className="text-[11px] text-muted-foreground">
        {reference?.visible
          ? t("Strokes are pulled onto the edges detected in the reference image.")
          : t("Insert a reference image to enable this.")}
      </p>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Magnet radius")} — {Math.round(trace.magnetRadius)}
        </span>
        <input
          type="range"
          min={2}
          max={60}
          step={1}
          value={trace.magnetRadius}
          onChange={(e) => setTrace({ magnetRadius: Number(e.target.value) })}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>
          {t("Edge sensitivity")} — {Math.round((1 - trace.edgeThreshold) * 100)}%
        </span>
        <input
          type="range"
          min={0.02}
          max={0.6}
          step={0.02}
          value={trace.edgeThreshold}
          onChange={(e) => setTrace({ edgeThreshold: Number(e.target.value) })}
        />
      </label>
    </section>
  );
}

function CellsTab() {
  return (
    <div className="space-y-4">
      <CellPaintSection />
      <hr className="border-border" />
      <ReferenceImageSection />
      <hr className="border-border" />
      <TraceAssistSection />
    </div>
  );
}

function ObjectsTab() {
  const t = useT();
  const objects = useStudio((s) => s.doc.objects);
  const selection = useStudio((s) => s.selection);
  const setSelection = useStudio((s) => s.setSelection);
  const updateObject = useStudio((s) => s.updateObject);
  const renameObject = useStudio((s) => s.renameObject);
  const reorderObject = useStudio((s) => s.reorderObject);

  return (
    <div className="space-y-3">
      <TransformSection />
      <AlignSection />

      <hr className="border-border" />
      <section className="space-y-1">
        <h2 className="text-xs font-semibold text-foreground">
          {t("Objects")} ({objects.length})
        </h2>
        {objects.length === 0 && (
          <p className="text-[11px] text-muted-foreground">
            {t("Draw something to populate this list.")}
          </p>
        )}
        {[...objects].reverse().map((o) => (
          <div
            key={o.id}
            className={cn(
              "flex items-center gap-1.5 rounded-md border border-transparent px-1.5 py-1",
              selection.includes(o.id) && "border-border bg-accent",
            )}
          >
            <input
              type="checkbox"
              checked={o.visible}
              aria-label={`Toggle ${o.name} visibility`}
              onChange={(e) =>
                updateObject(o.id, { visible: e.target.checked }, "Toggle visibility")
              }
            />
            <input
              className="min-w-0 flex-1 bg-transparent text-xs text-foreground focus-visible:outline-none"
              value={o.name}
              onFocus={() => setSelection([o.id])}
              onChange={(e) => renameObject(o.id, e.target.value)}
            />
            <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <input
                type="checkbox"
                checked={o.locked}
                onChange={(e) => updateObject(o.id, { locked: e.target.checked }, "Toggle lock")}
              />
              {t("Lock")}
            </label>
            <button
              type="button"
              aria-label={`Move ${o.name} up`}
              className="text-muted-foreground hover:text-foreground"
              onClick={() => reorderObject(o.id, 1)}
            >
              <ArrowUp className="h-3 w-3" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`Move ${o.name} down`}
              className="text-muted-foreground hover:text-foreground"
              onClick={() => reorderObject(o.id, -1)}
            >
              <ArrowDown className="h-3 w-3" aria-hidden />
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}

function GridRow({ grid }: { grid: Grid }) {
  const t = useT();
  const updateGrid = useStudio((s) => s.updateGrid);
  const removeGrid = useStudio((s) => s.removeGrid);

  return (
    <div className="space-y-2 rounded-md border border-border p-2">
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={grid.visible}
          onChange={(e) => updateGrid(grid.id, { visible: e.target.checked })}
          aria-label={`Toggle ${grid.name} visibility`}
        />
        <span className="flex-1 text-xs text-foreground">{grid.name}</span>
        <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <input
            type="checkbox"
            checked={grid.locked}
            onChange={(e) => updateGrid(grid.id, { locked: e.target.checked })}
          />
          {t("Lock")}
        </label>
        <button
          type="button"
          aria-label={`Remove ${grid.name}`}
          className="text-muted-foreground hover:text-destructive"
          onClick={() => removeGrid(grid.id)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={t("Rotation °")}
          value={grid.rotation}
          onChange={(v) => updateGrid(grid.id, { rotation: v })}
        />
        <NumberField
          label={t("Scale")}
          value={grid.scale}
          step={0.1}
          onChange={(v) => updateGrid(grid.id, { scale: Math.max(0.01, v) })}
        />
        <NumberField
          label={t("Origin X")}
          value={grid.origin.x}
          onChange={(v) => updateGrid(grid.id, { origin: { ...grid.origin, x: v } })}
        />
        <NumberField
          label={t("Origin Y")}
          value={grid.origin.y}
          onChange={(v) => updateGrid(grid.id, { origin: { ...grid.origin, y: v } })}
        />
        <NumberField
          label={t("Opacity")}
          value={grid.opacity}
          step={0.05}
          onChange={(v) => updateGrid(grid.id, { opacity: Math.min(1, Math.max(0, v)) })}
        />
        <NumberField
          label={t("Stroke")}
          value={grid.strokeWidth}
          step={0.25}
          onChange={(v) => updateGrid(grid.id, { strokeWidth: Math.max(0.1, v) })}
        />
        {grid.kind === "square" && (
          <>
            <NumberField
              label={t("Spacing")}
              value={grid.spacing}
              onChange={(v) => updateGrid(grid.id, { spacing: Math.max(1, v) })}
            />
            <NumberField
              label={t("Subdivisions")}
              value={grid.subdivisions}
              onChange={(v) => updateGrid(grid.id, { subdivisions: Math.max(1, Math.round(v)) })}
            />
            <NumberField
              label={t("Extent")}
              value={grid.extent}
              onChange={(v) => updateGrid(grid.id, { extent: Math.max(10, v) })}
            />
          </>
        )}
        {grid.kind === "concentric" && (
          <>
            <NumberField
              label={t("Start radius")}
              value={grid.startRadius}
              onChange={(v) => updateGrid(grid.id, { startRadius: Math.max(0, v) })}
            />
            <NumberField
              label={t("Radius step")}
              value={grid.radiusStep}
              onChange={(v) => updateGrid(grid.id, { radiusStep: Math.max(1, v) })}
            />
            <NumberField
              label={t("Count")}
              value={grid.count}
              onChange={(v) => updateGrid(grid.id, { count: Math.max(1, Math.round(v)) })}
            />
          </>
        )}
        {grid.kind === "radial" && (
          <>
            <NumberField
              label={t("Rays")}
              value={grid.rays}
              onChange={(v) => updateGrid(grid.id, { rays: Math.max(1, Math.round(v)) })}
            />
            <NumberField
              label={t("Angle offset °")}
              value={grid.angleOffset}
              onChange={(v) => updateGrid(grid.id, { angleOffset: v })}
            />
            <NumberField
              label={t("Length")}
              value={grid.length}
              onChange={(v) => updateGrid(grid.id, { length: Math.max(1, v) })}
            />
          </>
        )}
        {grid.kind === "isometric" && (
          <>
            <NumberField
              label={t("Spacing")}
              value={grid.spacing}
              onChange={(v) => updateGrid(grid.id, { spacing: Math.max(1, v) })}
            />
            <NumberField
              label={t("Extent")}
              value={grid.extent}
              onChange={(v) => updateGrid(grid.id, { extent: Math.max(10, v) })}
            />
            <NumberField
              label={t("Axis angle °")}
              value={grid.axisAngle}
              onChange={(v) => updateGrid(grid.id, { axisAngle: Math.min(89, Math.max(1, v)) })}
            />
          </>
        )}
        {grid.kind === "triangular" && (
          <>
            <NumberField
              label={t("Spacing")}
              value={grid.spacing}
              onChange={(v) => updateGrid(grid.id, { spacing: Math.max(1, v) })}
            />
            <NumberField
              label={t("Extent")}
              value={grid.extent}
              onChange={(v) => updateGrid(grid.id, { extent: Math.max(10, v) })}
            />
          </>
        )}
        {grid.kind === "hexagonal" && (
          <>
            <NumberField
              label={t("Hex size")}
              value={grid.size}
              onChange={(v) => updateGrid(grid.id, { size: Math.max(2, v) })}
            />
            <NumberField
              label={t("Rings")}
              value={grid.rings}
              onChange={(v) =>
                updateGrid(grid.id, { rings: Math.min(20, Math.max(0, Math.round(v))) })
              }
            />
            <label className="col-span-2 flex items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={grid.pointyTop}
                onChange={(e) => updateGrid(grid.id, { pointyTop: e.target.checked })}
              />
              {t("Pointy-top orientation")}
            </label>
          </>
        )}
        {grid.kind === "golden" && (
          <>
            <NumberField
              label={t("Width")}
              value={grid.width}
              onChange={(v) => updateGrid(grid.id, { width: Math.max(10, v) })}
            />
            <NumberField
              label={t("Height")}
              value={grid.height}
              onChange={(v) => updateGrid(grid.id, { height: Math.max(10, v) })}
            />
            <NumberField
              label={t("Steps")}
              value={grid.steps}
              onChange={(v) =>
                updateGrid(grid.id, { steps: Math.min(16, Math.max(1, Math.round(v))) })
              }
            />
            <label className="col-span-2 flex items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={grid.spiral}
                onChange={(e) => updateGrid(grid.id, { spiral: e.target.checked })}
              />
              {t("Golden spiral arcs")}
            </label>
          </>
        )}
        {grid.kind === "shape" && (
          <>
            <label className="col-span-2 flex flex-col gap-1">
              <span className={labelCls}>{t("Guide shape")}</span>
              <select
                className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                value={grid.shape}
                onChange={(e) =>
                  updateGrid(grid.id, { shape: e.target.value as GuideShapeKind })
                }
              >
                {(
                  ["circle", "ellipse", "square", "rectangle", "diamond", "polygon"] as const
                ).map((s) => (
                  <option key={s} value={s}>
                    {t(s)}
                  </option>
                ))}
              </select>
            </label>
            <NumberField
              label={t("Width")}
              value={grid.width}
              onChange={(v) => updateGrid(grid.id, { width: Math.max(4, v) })}
            />
            <NumberField
              label={t("Height")}
              value={grid.height}
              onChange={(v) => updateGrid(grid.id, { height: Math.max(4, v) })}
            />
            {grid.shape === "polygon" && (
              <NumberField
                label={t("Sides")}
                value={grid.sides}
                onChange={(v) =>
                  updateGrid(grid.id, { sides: Math.min(24, Math.max(3, Math.round(v))) })
                }
              />
            )}
            <NumberField
              label={t("Copies")}
              value={grid.count}
              onChange={(v) =>
                updateGrid(grid.id, { count: Math.min(24, Math.max(1, Math.round(v))) })
              }
            />
            <NumberField
              label={t("Step ratio")}
              value={grid.stepRatio}
              step={0.05}
              onChange={(v) =>
                updateGrid(grid.id, { stepRatio: Math.min(0.99, Math.max(0.05, v)) })
              }
            />
            <label className="col-span-2 flex items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={grid.guides}
                onChange={(e) => updateGrid(grid.id, { guides: e.target.checked })}
              />
              {t("Center axes & diagonals")}
            </label>
          </>
        )}
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("Color")}</span>
          <input
            type="color"
            className="h-[26px] w-full rounded-md border border-border bg-background"
            value={grid.color}
            onChange={(e) => updateGrid(grid.id, { color: e.target.value })}
          />
        </label>
      </div>
    </div>
  );
}

function GridsTab() {
  const t = useT();
  const grids = useStudio((s) => s.doc.grids);
  const addGrid = useStudio((s) => s.addGrid);
  const showGrids = useStudio((s) => s.showGrids);
  const setShowGrids = useStudio((s) => s.setShowGrids);
  const snapEnabled = useStudio((s) => s.snap.enabled);
  const setSnapEnabled = useStudio((s) => s.setSnapEnabled);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="flex min-h-11 flex-1 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold">
          <input type="checkbox" checked={showGrids} onChange={(e) => setShowGrids(e.target.checked)} />
          إظهار الشبكة
        </label>
        <label className="flex min-h-11 flex-1 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold">
          <input type="checkbox" checked={snapEnabled} onChange={(e) => setSnapEnabled(e.target.checked)} />
          الالتقاط للشبكة
        </label>
      </div>
      <p className="text-[11px] leading-5 text-muted-foreground">أضف شبكة من الأنواع التالية، وعدّل حجم الخلية من «Spacing» داخل كل شبكة.</p>
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            "square",
            "concentric",
            "radial",
            "isometric",
            "triangular",
            "hexagonal",
            "golden",
            "shape",
          ] as const
        ).map((k) => (
          <button
            key={k}
            type="button"
            className="rounded-md border border-border px-2 py-1 text-[11px] capitalize text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            onClick={() => addGrid(k)}
          >
            + {t(k)}
          </button>
        ))}
      </div>
      {grids.map((g) => (
        <GridRow key={g.id} grid={g} />
      ))}
      {grids.length === 0 && <p className="text-xs text-muted-foreground">{t("No grids yet.")}</p>}
    </div>
  );
}

function SnapTab() {
  const t = useT();
  const snap = useStudio((s) => s.snap);
  const setSnapEnabled = useStudio((s) => s.setSnapEnabled);
  const toggleSnapType = useStudio((s) => s.toggleSnapType);

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={snap.enabled}
          onChange={(e) => setSnapEnabled(e.target.checked)}
        />
        {t("Smart snapping enabled")}
      </label>
      <div className="space-y-1.5">
        <p className={labelCls}>{t("Types (priority order)")}</p>
        {snap.priority.map((type: SnapType, i) => (
          <label key={type} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-4 text-end text-[10px]">{i + 1}</span>
            <input
              type="checkbox"
              checked={snap.types[type]}
              onChange={() => toggleSnapType(type)}
            />
            {t(SNAP_LABEL[type])}
          </label>
        ))}
      </div>
    </div>
  );
}

function PrecisionTab() {
  const t = useT();
  const precision = useStudio((s) => s.precision);
  const setPrecision = useStudio((s) => s.setPrecision);
  const measurement = useStudio((s) => s.measurement);
  const scaleSelection = useStudio((s) => s.scaleSelection);
  const selection = useStudio((s) => s.selection);
  const objects = useStudio((s) => s.doc.objects);
  const unit = useStudio((s) => s.doc.artboard.unit);
  const selected = objects.filter((o) => selection.includes(o.id));

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h2 className="text-xs font-semibold text-foreground">{t("Constraints")}</h2>
        <label className="flex items-center gap-2 text-xs text-foreground">
          <input
            type="checkbox"
            checked={precision.angleLock}
            onChange={(e) => setPrecision({ angleLock: e.target.checked })}
          />
          {t("Angle lock (hold Shift for temporary lock)")}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {ANGLE_STEPS.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setPrecision({ angleStep: a })}
              className={cn(
                "rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                precision.angleStep === a && "bg-accent text-accent-foreground",
              )}
            >
              {a}°
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={t("Length step")}
            value={precision.lengthStep}
            step={1}
            onChange={(v) => setPrecision({ lengthStep: Math.max(0, v) })}
          />
          <label className="flex items-center gap-2 pt-5 text-xs text-foreground">
            <input
              type="checkbox"
              checked={precision.showReadout}
              onChange={(e) => setPrecision({ showReadout: e.target.checked })}
            />
            {t("Live readout")}
          </label>
        </div>
      </section>

      <hr className="border-border" />

      <section className="space-y-2">
        <h2 className="text-xs font-semibold text-foreground">{t("Ratio scaling")}</h2>
        <p className="text-[11px] text-muted-foreground">
          {t("Scales the selection around its own centre.")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {RATIOS.map((r) => (
            <span
              key={r.id}
              className="inline-flex overflow-hidden rounded-md border border-border"
            >
              <button
                type="button"
                disabled={selection.length === 0}
                onClick={() => scaleSelection(r.value)}
                className="px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40"
              >
                ×{r.label}
              </button>
              <button
                type="button"
                disabled={selection.length === 0}
                onClick={() => scaleSelection(1 / r.value)}
                className="border-l border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:opacity-40"
              >
                ÷
              </button>
            </span>
          ))}
        </div>
      </section>

      <hr className="border-border" />

      <section className="space-y-2">
        <h2 className="text-xs font-semibold text-foreground">{t("Measurements")}</h2>
        {measurement ? (
          <dl className="grid grid-cols-2 gap-1 font-mono text-[11px] text-muted-foreground">
            <dt>{t("Length")}</dt>
            <dd className="text-foreground">{formatLength(measurement.length, unit)}</dd>
            <dt>{t("Angle")}</dt>
            <dd className="text-foreground">{formatAngle(measurement.angle)}</dd>
            <dt>dx</dt>
            <dd className="text-foreground">{formatLength(measurement.dx, unit)}</dd>
            <dt>dy</dt>
            <dd className="text-foreground">{formatLength(measurement.dy, unit)}</dd>
          </dl>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            {t("Pick the Measure tool (M) and click two points.")}
          </p>
        )}
        {selected.length > 0 && (
          <ul className="space-y-1 font-mono text-[11px] text-muted-foreground">
            {selected.map((o) => (
              <li key={o.id}>
                <span className="text-foreground">{o.name}</span> —{" "}
                {describeGeometry(o.geometry, unit)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function HistoryTab() {
  const t = useT();
  const past = useStudio((s) => s.past);
  const future = useStudio((s) => s.future);
  const jumpTo = useStudio((s) => s.jumpTo);

  return (
    <ol className="space-y-1 text-xs">
      {past.map((entry, i) => (
        <li key={`${entry.label}-${i}`}>
          <button
            type="button"
            onClick={() => jumpTo(i)}
            className="w-full rounded px-2 py-1 text-left text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            {i + 1}. {entry.label}
          </button>
        </li>
      ))}
      <li className="rounded bg-accent px-2 py-1 text-accent-foreground">{t("Current state")}</li>
      {future.map((entry, i) => (
        <li key={`f-${entry.label}-${i}`} className="px-2 py-1 text-muted-foreground/50">
          {entry.label} ({t("redo")})
        </li>
      ))}
    </ol>
  );
}

const MAIN_SECTIONS = [
  { id: "text", label: "كتابة", icon: Type },
  { id: "thuluth", label: "الثلث", icon: Compass },
  { id: "diwani", label: "الديواني", icon: Waves },
  { id: "kufic", label: "الكوفي", icon: LayoutGrid },
  { id: "ornaments", label: "المكتبة", icon: Sparkles },
  { id: "edit", label: "تعديل", icon: SlidersHorizontal },
  { id: "layers", label: "العناصر", icon: Layers3 },
  { id: "draw", label: "رسم", icon: PenTool },
  { id: "assist", label: "المساعد", icon: Sparkles },
] as const;

const ADVANCED_LABELS: Record<Tab, string> = {
  Properties: "خصائص اللوحة",
  Calligraphy: "محرر الخط القديم",
  Cells: "الخلايا والشبكات",
  Objects: "الأشكال والطبقات",
  Grids: "الشبكات",
  Snap: "الالتقاط",
  Precision: "الدقة والقياسات",
  History: "سجل التعديلات",
};

export function RightPanel({
  onClose,
  layout = "docked",
  open,
  onOpenChange,
  advancedTab,
  onAdvancedTabChange,
}: {
  onClose?: () => void;
  layout?: "docked" | "top";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  advancedTab?: Tab;
  onAdvancedTabChange?: (tab: Tab) => void;
} = {}) {
  const section = useStudio((s) => s.workspaceSection);
  const setSection = useStudio((s) => s.setWorkspaceSection);
  const doc = useStudio((s) => s.doc);
  const selectedGlyphId = useStudio((s) => s.selectedLetteringId);
  const selectedGeometry = useStudio((s) => s.selection);
  const selected = (doc.lettering ?? []).find((item) => item.id === selectedGlyphId);
  const siblings = selected?.groupId
    ? (doc.lettering ?? []).filter((item) => item.groupId === selected.groupId)
    : selected ? [selected] : [];
  const [internalTab, setInternalTab] = useState<Tab>("Properties");
  const tab = advancedTab ?? internalTab;
  const setTab = (next: Tab) => { setInternalTab(next); onAdvancedTabChange?.(next); };
  const [internalOpen, setInternalOpen] = useState(true);
  const top = layout === "top";
  const expanded = open ?? internalOpen;
  const setExpanded = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const chooseSection = (next: typeof section) => {
    setSection(next);
    if (top) setExpanded(true);
  };
  const title: Record<typeof section, string> = {
    text: "إضافة كتابة", thuluth: "محرر خط الثلث", diwani: "محرر الديواني والجلي", kufic: "محرر الكوفي والشعارات", ornaments: "مكتبة التشكيل العربي",
    edit: "تعديل العنصر", layers: "عناصر التصميم",
    draw: "أدوات الرسم", assist: "مساعد التركيب", advanced: "الإعدادات المتقدمة",
  };
  const sectionNavigation = (
    <nav
      aria-label="الأقسام الرئيسية"
      className={cn(
        top
          ? "flex min-w-0 flex-1 items-center justify-center gap-1"
          : "grid shrink-0 grid-cols-5 border-b border-border p-1 sm:grid-cols-9",
      )}
    >
      {MAIN_SECTIONS.map(({ id, label, icon: Icon }) => (
        <button type="button" key={id} aria-current={section === id ? "page" : undefined}
          aria-label={label}
          onClick={() => chooseSection(id)}
          className={cn(
            "flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-[11px] text-muted-foreground transition-colors",
            top ? "min-h-12 max-w-24 flex-1" : "min-h-12 gap-0.5",
            section === id && "bg-primary/10 font-semibold text-primary ring-1 ring-inset ring-primary/20",
          )}>
          <Icon className="h-5 w-5" aria-hidden />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
  return (
    <aside
      className={cn(
        "flex w-full flex-col overflow-hidden bg-card text-foreground",
        top
          ? "relative z-20 shrink-0 border-b border-border"
          : "h-full min-w-0 lg:w-full lg:border-s lg:border-border",
      )}
      dir="rtl"
      aria-label="لوحة أدوات التصميم"
    >
      <header className={cn(
        "flex shrink-0 items-center gap-3 border-border",
        top ? "min-h-16 px-3 py-2" : "min-h-14 justify-between gap-2 border-b px-2.5 py-1.5",
      )}>
        <div className={cn(top ? "w-[10.5rem] shrink-0" : "min-w-0 flex-1")}>
          <h2 title={title[section]} className={cn("font-bold", top ? "text-xs" : "text-sm leading-tight")}>{title[section]}</h2>
          <p className={cn("mt-0.5 text-[11px] text-muted-foreground", top ? "hidden xl:block" : "line-clamp-2 leading-tight [@media(max-height:560px)]:hidden")}>
            {section === "edit" ? selected
              ? selected.kind === "haraka" ? "موضع الحركة وربطها بالحرف واللون والحجم" :
                selected.kind === "ornament" ? "التحريك والتدوير وتنسيق الزخرفة" :
                selected.kind === "outline" ? "تحرير الحرف: الأساسيات، المسارات، الوصلات والبدائل" :
                selected.kind === "bridge" ? "وصلة فيكتور مرتبطة بالحروف: الانحناء والسُمك واللون" :
                "غيّر النص والموضع والحجم"
              : selectedGeometry.length > 0 ? "تعديل الشكل الهندسي المحدد" : "اختر عنصرا من مساحة التصميم" :
             section === "text" ? "اكتب الكلمة، اختر الخط، ثم أضفها" :
             section === "thuluth" ? "تركيب وقياس بالنقاط وأدوات الألفات والذيول" :
             section === "diwani" ? "انسياب وميل وكثافة وتراكب ومساحات سالبة" :
             section === "kufic" ? "شبكة خلايا ووحدات هندسية وتناظر وتكرار للشعارات" :
             section === "ornaments" ? "حركات ونقاط وكشائد ومقاطع خطاطية أصلية قابلة لتحرير مساراتها" :
             section === "layers" ? "رتب عملك وحدد العنصر الذي تريد تعديله" :
             section === "draw" ? "اختر الأداة ثم استخدم مساحة الرسم" :
             section === "assist" ? "اقتراحات محلية للتوازن والتوزيع تقبلها أو ترفضها" :
             "خيارات متخصصة للرسم الهندسي"}
          </p>
        </div>
        {top && sectionNavigation}
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label="الإعدادات المتقدمة" title="الإعدادات المتقدمة"
            onClick={() => chooseSection(section === "advanced" ? "draw" : "advanced")}
            className={cn("flex shrink-0 items-center justify-center rounded-lg border text-muted-foreground",
              top ? "h-10 w-10" : "h-11 w-11",
              section === "advanced" ? "border-primary bg-primary/10 text-primary" : "border-border")}>
            <Settings2 className="h-5 w-5" aria-hidden />
          </button>
          {top && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-label={expanded ? "طي الخصائص" : "إظهار الخصائص"}
              aria-expanded={expanded}
              aria-controls="studio-top-properties"
              title={expanded ? "طي الخصائص" : "إظهار الخصائص"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border text-foreground hover:bg-accent"
            >
              {expanded ? <ChevronUp className="h-5 w-5" aria-hidden /> : <ChevronDown className="h-5 w-5" aria-hidden />}
            </button>
          )}
          {onClose && <button type="button" onClick={onClose} aria-label="إغلاق اللوحة"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-foreground">
            <X className="h-5 w-5" aria-hidden />
          </button>}
        </div>
      </header>
      {!top && sectionNavigation}
      {(!top || expanded) && <div
        id={top ? "studio-top-properties" : undefined}
        key={section}
        className={cn(
          "min-h-0 space-y-3 overflow-y-auto overscroll-contain [scrollbar-width:thin]",
          top ? "h-[min(34dvh,19rem)] shrink-0 border-t border-border px-4 py-3" : "flex-1 px-2.5 py-2.5",
        )}
      >
        <Suspense fallback={<PanelLoading />}>
        {section === "text" && <LetteringPanel section="words" onCreated={onClose} />}
        {section === "thuluth" && <ThuluthPanel />}
        {section === "diwani" && <DiwaniPanel />}
        {section === "kufic" && <KuficPanel />}
        {section === "ornaments" && <LetteringPanel section="marks" onCreated={onClose} />}
        {section === "layers" && <StudioLayersPanel />}
        {section === "draw" && <StudioDrawingPanel onChoose={onClose} />}
        {section === "assist" && <CompositionAssistantPanel />}
        {section === "edit" && (selected
          ? selected.kind === "bridge"
            ? <RibbonJoinInspector key={selected.id} item={selected} />
            : <GlyphTransformPanel key={selected.id} selected={selected} siblings={siblings} />
          : selectedGeometry.length > 0
            ? <div className="space-y-4">
                <ObjectSection />
                <details className="rounded-xl border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold">الألوان وحدود الشكل</summary>
                  <div className="mt-3"><PaintSection /></div>
                </details>
              </div>
            : <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 px-4 py-6 text-center">
                <SlidersHorizontal className="mx-auto h-8 w-8 text-primary" />
                <h3 className="mt-2 text-sm font-semibold">اختر حرفا أو شكلا لتعديله</h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">اضغط على أي عنصر في الرسم أو اختره من قائمة «العناصر».</p>
                <button type="button" onClick={() => chooseSection("layers")}
                  className="mt-4 min-h-11 rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground">
                  فتح العناصر
                </button>
              </div>)}
        {section === "advanced" && (
          <div className="space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              هذه الخيارات مخصصة للرسم الهندسي المتقدم. لن تحتاج إليها لتصميم كلمة عربية أو شعار بسيط.
            </p>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              القسم
              <select className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                value={tab} onChange={(e) => setTab(e.target.value as Tab)}>
                {TABS.filter((name) => name !== "Calligraphy").map((name) => (
                  <option key={name} value={name}>{ADVANCED_LABELS[name]}</option>
                ))}
              </select>
            </label>
            {tab === "Properties" && <div className="space-y-3">
              <ArtboardSection /><hr className="border-border" /><GuideLayerSection />
              <hr className="border-border" /><ObjectSection /><hr className="border-border" /><PaintSection />
            </div>}
            {tab === "Cells" && <CellsTab />}
            {tab === "Objects" && <ObjectsTab />}
            {tab === "Grids" && <GridsTab />}
            {tab === "Snap" && <SnapTab />}
            {tab === "Precision" && <PrecisionTab />}
            {tab === "History" && <HistoryTab />}
          </div>
        )}
        </Suspense>
      </div>}
    </aside>
  );
}
