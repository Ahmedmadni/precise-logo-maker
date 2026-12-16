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
  /** Opens the small grid-preset sheet instead of the overlay panel. */
  gridSheet?: boolean;
  /** Opens the small "more" sheet (shapes/layers/export/history/help). */
  moreSheet?: boolean;
}

/**
 * Second simplification round: only the six essentials stay on screen —
 * draw, cells, writing, grid, select, more. Shapes, layers, export,
 * undo/redo and help live one tap inside «المزيد»; grid presets are one
 * tap inside «شبكة». Every existing capability stays reachable in at most
 * two taps, and the overlay panel keeps its full section navigation.
 */
export const SIMPLE_TOOLS: SimpleToolAction[] = [
  { id: "draw", label: "رسم", tool: "brush" },
  { id: "cells", label: "خلايا", tool: "cell" },
  { id: "text", label: "كتابة", section: "text" },
  { id: "grid", label: "شبكة", gridSheet: true },
  { id: "select", label: "تحديد", tool: "select" },
  { id: "more", label: "المزيد", moreSheet: true },
];

/** Actions inside the «المزيد» sheet: everything that left the main bar. */
export interface MoreSheetAction {
  id: string;
  label: string;
  tool?: ToolId;
  section?: SimplePanelSection;
  exportMenu?: boolean;
  history?: "undo" | "redo";
  help?: boolean;
}

export const MORE_SHEET_ACTIONS: MoreSheetAction[] = [
  { id: "shapes", label: "أشكال", tool: "polygon", section: "draw" },
  { id: "layers", label: "طبقات", section: "layers" },
  { id: "export", label: "تصدير", exportMenu: true },
  { id: "undo", label: "تراجع", history: "undo" },
  { id: "redo", label: "إعادة", history: "redo" },
  { id: "help", label: "مساعدة", help: true },
  { id: "all-tools", label: "كل الأدوات", section: "thuluth" },
];

/** Opening state: big canvas, grid shown, free drawing ready, no panel. */
export const SIMPLE_DEFAULTS = {
  tool: "brush" as ToolId,
  section: "draw" as SimplePanelSection,
  showGrids: true,
  panelOpen: false,
} as const;

/** First-visit hint: shown once, dismissed forever, reopened from help. */
export const HINT_STORAGE_KEY = "precise-logo-maker.simple-hint-seen";
export const HINT_EVENT = "precise-logo-maker:show-hint";

export const shouldShowHint = (stored: string | null): boolean => stored !== "1";
