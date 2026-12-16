import { useEffect, useState } from "react";
import {
  cloneFillGradient,
  defaultFillGradient,
  gradientCss,
  MAX_GRADIENT_STOPS,
  type FillGradient,
} from "../../core/gradient";

const input = "min-h-11 w-full rounded-lg border border-border bg-background px-2 text-xs";
const button =
  "min-h-11 rounded-lg border border-border px-2 text-xs font-semibold hover:bg-accent disabled:opacity-40";
const HEX6 = /^#[0-9a-fA-F]{6}$/;

/**
 * Arabic fill-gradient editor shared by shapes and lettering. Edits are
 * drafted locally (live preview bar) and committed once when the control
 * is released/blurred, so each completed edit is a single undo step.
 * `onChange(undefined)` disables the gradient back to the solid colour.
 */
export function GradientEditor({
  value,
  solidColor,
  onChange,
}: {
  value: FillGradient | undefined;
  solidColor: string;
  onChange: (gradient: FillGradient | undefined) => void;
}) {
  const [draft, setDraft] = useState<FillGradient | undefined>(() => cloneFillGradient(value));
  // Re-sync when the selection/document value changes underneath us.
  const valueKey = JSON.stringify(value ?? null);
  useEffect(() => {
    setDraft(cloneFillGradient(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueKey]);

  const commit = (next: FillGradient | undefined) => {
    setDraft(cloneFillGradient(next));
    if (JSON.stringify(next ?? null) !== valueKey) onChange(next);
  };

  if (!draft) {
    return (
      <button
        type="button"
        className={button + " w-full"}
        onClick={() => commit(defaultFillGradient(solidColor))}
      >
        تفعيل تعبئة متدرجة
      </button>
    );
  }

  const patchStop = (index: number, patch: Partial<FillGradient["stops"][number]>) =>
    setDraft({
      ...draft,
      stops: draft.stops.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  const commitDraft = () => commit(draft);

  return (
    <div className="space-y-3 rounded-lg border border-border p-3" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold">تعبئة متدرجة</span>
        <button type="button" className={button} onClick={() => commit(undefined)}>
          إلغاء التدرج
        </button>
      </div>
      <div
        aria-label="معاينة التدرج"
        className="h-8 w-full rounded-lg border border-border"
        style={{ background: gradientCss(draft) }}
      />
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1 text-xs">
          النوع
          <select
            className={input}
            value={draft.type}
            onChange={(e) => commit({ ...draft, type: e.target.value as FillGradient["type"] })}
          >
            <option value="linear">خطي</option>
            <option value="radial">شعاعي</option>
          </select>
        </label>
        {draft.type === "linear" && (
          <label className="block space-y-1 text-xs">
            الزاوية ({Math.round(draft.angle)}°)
            <input
              type="range"
              className="min-h-11 w-full"
              min={0}
              max={360}
              step={5}
              value={draft.angle}
              onChange={(e) => setDraft({ ...draft, angle: Number(e.target.value) })}
              onPointerUp={commitDraft}
              onBlur={commitDraft}
            />
          </label>
        )}
      </div>
      {draft.stops.map((stop, index) => (
        <div key={index} className="space-y-2 rounded-lg border border-border p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">
              {index === 0
                ? "لون البداية"
                : index === draft.stops.length - 1
                  ? "لون النهاية"
                  : `نقطة لون ${index + 1}`}
            </span>
            {draft.stops.length > 2 && (
              <button
                type="button"
                className={button}
                aria-label={`حذف نقطة اللون ${index + 1}`}
                onClick={() =>
                  commit({ ...draft, stops: draft.stops.filter((_, i) => i !== index) })
                }
              >
                حذف
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1 text-xs">
              اللون
              <input
                type="color"
                className="h-11 w-full cursor-pointer rounded-lg border border-border bg-background p-1"
                value={HEX6.test(stop.color) ? stop.color : "#000000"}
                onChange={(e) => patchStop(index, { color: e.target.value })}
                onBlur={commitDraft}
              />
            </label>
            <label className="block space-y-1 text-xs">
              الموضع %
              <input
                type="number"
                className={input}
                dir="ltr"
                min={0}
                max={100}
                step={5}
                value={Math.round(stop.offset * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v))
                    patchStop(index, { offset: Math.min(1, Math.max(0, v / 100)) });
                }}
                onBlur={commitDraft}
              />
            </label>
            <label className="block space-y-1 text-xs">
              الشفافية %
              <input
                type="number"
                className={input}
                dir="ltr"
                min={0}
                max={100}
                step={5}
                value={Math.round(stop.opacity * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v))
                    patchStop(index, { opacity: Math.min(1, Math.max(0, v / 100)) });
                }}
                onBlur={commitDraft}
              />
            </label>
          </div>
        </div>
      ))}
      <button
        type="button"
        className={button + " w-full"}
        disabled={draft.stops.length >= MAX_GRADIENT_STOPS}
        onClick={() =>
          commit({
            ...draft,
            stops: [
              ...draft.stops.slice(0, -1),
              { offset: 0.5, color: "#f4b942", opacity: 1 },
              draft.stops[draft.stops.length - 1]!,
            ],
          })
        }
      >
        إضافة نقطة لون
      </button>
      <p className="text-[11px] leading-5 text-muted-foreground">
        التدرج يمتد على حدود العنصر نفسه ويُصدَّر حقيقيًا في SVG وPNG، وفي PDF الفيكتور كتظليل
        (shading) مقصوص على المسار مع شفافية النقاط. حدّ الحرف الإضافي (السماكة) يبقى باللون المصمت.
      </p>
    </div>
  );
}
