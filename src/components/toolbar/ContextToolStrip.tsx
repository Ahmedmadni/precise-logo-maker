import { Eraser, Minus, PaintBucket, Plus, Type } from "lucide-react";
import { useStudio } from "../../store/studioStore";
import { cn } from "../../lib/utils";
import type { SimplePanelSection } from "./simpleToolbar";

const SWATCHES = ["#111827", "#5b8cff", "#c9a227", "#0f766e", "#b91c1c", "#ffffff"];

const stripButton =
  "flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary";

function ColorSwatches({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (color: string) => void;
  label: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={label}>
      {SWATCHES.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`${label} ${color}`}
          aria-pressed={value.toLowerCase() === color}
          onClick={() => onChange(color)}
          className={cn(
            "h-9 w-9 shrink-0 rounded-full border-2",
            value.toLowerCase() === color ? "border-primary" : "border-border",
          )}
          style={{ backgroundColor: color }}
        />
      ))}
      <label
        className="relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border text-sm"
        aria-label={`${label} مخصص`}
      >
        +
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label={`${label} مخصص`}
        />
      </label>
    </div>
  );
}

/**
 * Slim contextual strip above the main bar, only for the active tool:
 * drawing (colour/size/eraser), cells (fill/erase/colour/cell size) and a
 * writing shortcut. No big panel needed for the everyday adjustments.
 */
export function ContextToolStrip({
  panelOpen,
  openPanel,
}: {
  panelOpen: boolean;
  openPanel: (section: SimplePanelSection) => void;
}) {
  const tool = useStudio((s) => s.tool);
  const brush = useStudio((s) => s.brush);
  const setBrush = useStudio((s) => s.setBrush);
  const brushEraser = useStudio((s) => s.brushEraser);
  const setBrushEraser = useStudio((s) => s.setBrushEraser);
  const paint = useStudio((s) => s.paint);
  const setPaint = useStudio((s) => s.setPaint);
  const grids = useStudio((s) => s.doc.grids);
  const updateGrid = useStudio((s) => s.updateGrid);

  if (panelOpen) return null;
  if (tool !== "brush" && tool !== "cell" && tool !== "lettering") return null;

  const squareGrid =
    grids.find((grid) => grid.kind === "square" && grid.visible) ??
    grids.find((grid) => grid.kind === "square");
  const cellSpacing = squareGrid?.kind === "square" ? Math.round(squareGrid.spacing) : null;
  const resizeCells = (factor: number) => {
    if (squareGrid?.kind !== "square") return;
    const spacing = Math.max(6, Math.min(256, Math.round(squareGrid.spacing * factor)));
    if (spacing !== squareGrid.spacing) updateGrid(squareGrid.id, { spacing });
  };

  return (
    <div
      dir="rtl"
      aria-label="أدوات سريعة"
      className="relative z-40 flex shrink-0 items-center gap-2 overflow-x-auto border-t border-border bg-card/95 px-2 py-1 [scrollbar-width:none]"
    >
      {tool === "brush" && (
        <>
          <ColorSwatches
            label="لون الرسم"
            value={brush.color}
            onChange={(color) => {
              setBrush({ color });
              setBrushEraser(false);
            }}
          />
          <label className="flex shrink-0 items-center gap-1.5 text-xs">
            سمك
            <input
              type="range"
              min={1}
              max={100}
              value={brush.size}
              aria-label="سمك الفرشاة"
              onChange={(event) => setBrush({ size: Number(event.target.value) })}
              className="w-24 accent-[var(--color-primary)] sm:w-32"
            />
            <output className="w-8 tabular-nums" dir="ltr">
              {brush.size}
            </output>
          </label>
          <button
            type="button"
            aria-pressed={brushEraser}
            onClick={() => setBrushEraser(!brushEraser)}
            className={cn(
              stripButton,
              brushEraser
                ? "border-destructive/50 bg-destructive/10 text-destructive"
                : "border-border text-muted-foreground",
            )}
          >
            <Eraser className="h-4 w-4" aria-hidden />
            ممحاة
          </button>
        </>
      )}

      {tool === "cell" && (
        <>
          <button
            type="button"
            aria-pressed={!paint.eraser}
            onClick={() => setPaint({ eraser: false })}
            className={cn(
              stripButton,
              !paint.eraser
                ? "border-primary/30 bg-primary/10 text-primary"
                : "border-border text-muted-foreground",
            )}
          >
            <PaintBucket className="h-4 w-4" aria-hidden />
            ملء
          </button>
          <button
            type="button"
            aria-pressed={paint.eraser}
            onClick={() => setPaint({ eraser: true })}
            className={cn(
              stripButton,
              paint.eraser
                ? "border-destructive/50 bg-destructive/10 text-destructive"
                : "border-border text-muted-foreground",
            )}
          >
            <Eraser className="h-4 w-4" aria-hidden />
            مسح
          </button>
          <ColorSwatches
            label="لون الخلايا"
            value={paint.color}
            onChange={(color) => setPaint({ color, eraser: false })}
          />
          {cellSpacing !== null && (
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label="حجم الخلية">
              <span className="text-xs">حجم الخلية</span>
              <button
                type="button"
                aria-label="تصغير الخلايا"
                onClick={() => resizeCells(0.8)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-border"
              >
                <Minus className="h-4 w-4" aria-hidden />
              </button>
              <output className="w-8 text-center tabular-nums" dir="ltr">
                {cellSpacing}
              </output>
              <button
                type="button"
                aria-label="تكبير الخلايا"
                onClick={() => resizeCells(1.25)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-border"
              >
                <Plus className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}
        </>
      )}

      {tool === "lettering" && (
        <button
          type="button"
          onClick={() => openPanel("text")}
          className={cn(stripButton, "border-primary/30 bg-primary/10 text-primary")}
        >
          <Type className="h-4 w-4" aria-hidden />
          اختر خطًا واكتب
        </button>
      )}
    </div>
  );
}
