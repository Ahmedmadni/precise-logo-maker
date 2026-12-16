import { useEffect, useState } from "react";
import {
  Check,
  Circle,
  Download,
  Grid3X3,
  HelpCircle,
  Layers3,
  LayoutGrid,
  MousePointer2,
  Paintbrush,
  PaintBucket,
  Redo2,
  Shapes,
  Sparkles,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { useStudio } from "../../store/studioStore";
import { cn } from "../../lib/utils";
import { GRID_PRESETS, activeGridPreset, type GridPresetId } from "../../grids/presets";
import { ContextToolStrip } from "./ContextToolStrip";
import {
  HINT_EVENT,
  MORE_SHEET_ACTIONS,
  SIMPLE_TOOLS,
  type MoreSheetAction,
  type SimpleAdvancedTab,
  type SimplePanelSection,
  type SimpleToolAction,
} from "./simpleToolbar";

const ICONS: Record<string, typeof Paintbrush> = {
  draw: Paintbrush,
  cells: PaintBucket,
  text: Type,
  grid: Grid3X3,
  select: MousePointer2,
  more: Sparkles,
  shapes: Shapes,
  layers: Layers3,
  export: Download,
  undo: Undo2,
  redo: Redo2,
  help: HelpCircle,
  "all-tools": LayoutGrid,
};

const PRESET_ICONS: Record<GridPresetId, typeof Grid3X3> = {
  square: Grid3X3,
  kufic: LayoutGrid,
  circular: Circle,
  none: X,
};

type Sheet = "grid" | "more" | null;

/**
 * Six essentials only (draw/cells/writing/grid/select/more) plus a slim
 * contextual strip for the active tool. Grid presets and the old bar
 * actions (shapes/layers/export/undo/redo/help) open as small sheets
 * above the bar — everything within two taps, canvas stays visible.
 */
export function SimpleToolBar({
  panelOpen,
  openPanel,
  closePanel,
}: {
  panelOpen: boolean;
  openPanel: (section: SimplePanelSection, tab?: SimpleAdvancedTab) => void;
  closePanel: () => void;
}) {
  const tool = useStudio((s) => s.tool);
  const setTool = useStudio((s) => s.setTool);
  const section = useStudio((s) => s.workspaceSection);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);
  const canUndo = useStudio((s) => s.past.length > 0);
  const canRedo = useStudio((s) => s.future.length > 0);
  const grids = useStudio((s) => s.doc.grids);
  const showGrids = useStudio((s) => s.showGrids);
  const applyGridPreset = useStudio((s) => s.applyGridPreset);
  const [sheet, setSheet] = useState<Sheet>(null);

  useEffect(() => {
    if (panelOpen) setSheet(null);
  }, [panelOpen]);

  useEffect(() => {
    if (!sheet) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheet(null);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [sheet]);

  const run = (action: SimpleToolAction) => {
    if (action.gridSheet || action.moreSheet) {
      closePanel();
      setSheet((current) =>
        current === (action.gridSheet ? "grid" : "more")
          ? null
          : action.gridSheet
            ? "grid"
            : "more",
      );
      return;
    }
    setSheet(null);
    if (action.tool) setTool(action.tool);
    if (action.section) openPanel(action.section, action.tab);
    else closePanel();
  };

  const runMore = (action: MoreSheetAction) => {
    if (action.history === "undo") return undo();
    if (action.history === "redo") return redo();
    setSheet(null);
    if (action.help) {
      closePanel();
      window.dispatchEvent(new Event(HINT_EVENT));
      return;
    }
    if (action.exportMenu) {
      closePanel();
      document.querySelector<HTMLButtonElement>("[data-studio-export]")?.click();
      return;
    }
    if (action.tool) setTool(action.tool);
    if (action.section) openPanel(action.section);
  };

  const isActive = (action: SimpleToolAction) => {
    if (action.gridSheet) return sheet === "grid";
    if (action.moreSheet) return sheet === "more" || panelOpen;
    if (action.section) return panelOpen && section === action.section;
    return !panelOpen && !sheet && tool === action.tool;
  };

  const currentPreset = activeGridPreset(grids, showGrids);

  return (
    <div className="relative shrink-0">
      <ContextToolStrip panelOpen={panelOpen} openPanel={openPanel} />
      {sheet && !panelOpen && (
        <>
          <button
            type="button"
            aria-label="إغلاق القائمة"
            className="fixed inset-0 z-40 bg-black/30"
            onClick={() => setSheet(null)}
          />
          <div
            dir="rtl"
            role="dialog"
            aria-label={sheet === "grid" ? "شبكات جاهزة" : "المزيد"}
            className="absolute inset-x-2 bottom-full z-50 mx-auto mb-2 max-w-md rounded-2xl border border-border bg-card p-2 shadow-2xl"
          >
            {sheet === "grid" ? (
              <>
                <div className="grid grid-cols-4 gap-1.5">
                  {GRID_PRESETS.map((preset) => {
                    const Icon = PRESET_ICONS[preset.id];
                    const active = currentPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          applyGridPreset(preset.id);
                          setSheet(null);
                        }}
                        className={cn(
                          "flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-1 text-xs font-semibold",
                          active
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border text-muted-foreground",
                        )}
                      >
                        <Icon className="h-5 w-5" aria-hidden />
                        {preset.label}
                        {active && <Check className="h-3.5 w-3.5" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSheet(null);
                    openPanel("advanced", "Grids");
                  }}
                  className="mt-1.5 flex min-h-11 w-full items-center justify-center rounded-xl border border-border text-xs font-semibold text-muted-foreground"
                >
                  إعدادات شبكة تفصيلية
                </button>
              </>
            ) : (
              <div className="grid grid-cols-4 gap-1.5">
                {MORE_SHEET_ACTIONS.map((action) => {
                  const Icon = ICONS[action.id] ?? LayoutGrid;
                  const disabled =
                    (action.history === "undo" && !canUndo) ||
                    (action.history === "redo" && !canRedo);
                  return (
                    <button
                      key={action.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => runMore(action)}
                      className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-border px-1 text-xs font-semibold text-muted-foreground disabled:opacity-35"
                    >
                      <Icon className="h-5 w-5" aria-hidden />
                      {action.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
      <nav
        aria-label="الأدوات الرئيسية"
        dir="rtl"
        className="relative z-50 flex shrink-0 items-stretch gap-0.5 border-t border-border bg-card px-1 pt-1 pb-[max(env(safe-area-inset-bottom),4px)]"
      >
        {SIMPLE_TOOLS.map((action) => {
          const Icon = ICONS[action.id] ?? LayoutGrid;
          return (
            <button
              key={action.id}
              type="button"
              aria-label={action.label}
              aria-pressed={isActive(action)}
              aria-expanded={action.gridSheet || action.moreSheet ? isActive(action) : undefined}
              onClick={() => run(action)}
              className={cn(
                "flex min-h-[54px] min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg border border-transparent px-0.5 text-[11px] text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                isActive(action) && "border-primary/20 bg-primary/10 font-semibold text-primary",
              )}
            >
              <Icon className="h-5 w-5" aria-hidden />
              <span className="w-full truncate text-center">{action.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
