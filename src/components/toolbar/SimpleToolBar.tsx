import {
  Download,
  Grid3X3,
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
} from "lucide-react";
import { useStudio } from "../../store/studioStore";
import { cn } from "../../lib/utils";
import {
  SIMPLE_TOOLS,
  type SimpleAdvancedTab,
  type SimplePanelSection,
  type SimpleToolAction,
} from "./simpleToolbar";

const ICONS: Record<string, typeof Paintbrush> = {
  draw: Paintbrush,
  cells: PaintBucket,
  grid: Grid3X3,
  text: Type,
  select: MousePointer2,
  shapes: Shapes,
  layers: Layers3,
  more: Sparkles,
  export: Download,
  undo: Undo2,
  redo: Redo2,
};

/**
 * One compact Arabic icon bar (web + mobile/Android). Drawing/cells/select
 * act immediately on the canvas; writing/grid/layers/more open the single
 * overlay panel above the canvas; export opens the header export menu.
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

  const run = (action: SimpleToolAction) => {
    if (action.history === "undo") return undo();
    if (action.history === "redo") return redo();
    if (action.exportMenu) {
      closePanel();
      document.querySelector<HTMLButtonElement>("[data-studio-export]")?.click();
      return;
    }
    if (action.tool) setTool(action.tool);
    if (action.section) openPanel(action.section, action.tab);
    else closePanel();
  };

  const isActive = (action: SimpleToolAction) => {
    if (action.history || action.exportMenu) return false;
    if (action.section) return panelOpen && section === action.section;
    return !panelOpen && tool === action.tool;
  };

  return (
    <nav
      aria-label="الأدوات الرئيسية"
      dir="rtl"
      className="relative z-50 flex shrink-0 items-stretch gap-0.5 overflow-x-auto border-t border-border bg-card px-1 pt-1 pb-[max(env(safe-area-inset-bottom),4px)] [scrollbar-width:none]"
    >
      {SIMPLE_TOOLS.map((action) => {
        const Icon = ICONS[action.id] ?? LayoutGrid;
        const disabled =
          (action.history === "undo" && !canUndo) || (action.history === "redo" && !canRedo);
        return (
          <button
            key={action.id}
            type="button"
            aria-label={action.label}
            aria-pressed={isActive(action)}
            disabled={disabled}
            onClick={() => run(action)}
            className={cn(
              "flex min-h-[54px] min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg border border-transparent px-0.5 text-[11px] text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-35",
              isActive(action) && "border-primary/20 bg-primary/10 font-semibold text-primary",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="w-full truncate text-center">{action.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
