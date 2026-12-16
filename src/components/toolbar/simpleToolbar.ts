import type { ToolId } from "../../store/studioStore";

/** Sections of the single overlay panel (mirrors the store union). */
export type SimplePanelSection =
  | "text"
  | "thuluth"
  | "diwani"
  | "kufic"
  | "ornaments"
  | "edit"
  | "layers"
  | "draw"
  | "assist"
  | "advanced";

/** Advanced tabs reachable directly from the simple toolbar. */
export type SimpleAdvancedTab = "Cells" | "Grids";

export interface SimpleToolAction {
  id: string;
  label: string;
  /** Tool activated immediately, if any. */
  tool?: ToolId;
  /** Overlay panel section to open, if any. */
  section?: SimplePanelSection;
  /** Advanced tab to preselect when section is "advanced". */
  tab?: SimpleAdvancedTab;
  /** Opens the header export menu instead of the overlay panel. */
  exportMenu?: boolean;
  /** History action instead of a tool/panel. */
  history?: "undo" | "redo";
}

/**
 * The one compact toolbar Ahmed asked for: canvas first, grid visible,
 * writing only when its icon is tapped. Every existing capability stays
 * reachable: the overlay panel keeps its full section navigation
 * (Thuluth/Diwani/Kufi/assistant/library/edit/advanced).
 */
export const SIMPLE_TOOLS: SimpleToolAction[] = [
  { id: "draw", label: "رسم", tool: "brush" },
  { id: "cells", label: "خلايا", tool: "cell" },
  { id: "grid", label: "شبكة", section: "advanced", tab: "Grids" },
  { id: "text", label: "كتابة", section: "text" },
  { id: "select", label: "تحديد", tool: "select" },
  { id: "shapes", label: "أشكال", tool: "polygon", section: "draw" },
  { id: "layers", label: "طبقات", section: "layers" },
  { id: "more", label: "المزيد", section: "thuluth" },
  { id: "export", label: "تصدير", exportMenu: true },
  { id: "undo", label: "تراجع", history: "undo" },
  { id: "redo", label: "إعادة", history: "redo" },
];

/** Opening state: big canvas, grid shown, free drawing ready, no panel. */
export const SIMPLE_DEFAULTS = {
  tool: "brush" as ToolId,
  section: "draw" as SimplePanelSection,
  showGrids: true,
  panelOpen: false,
} as const;
