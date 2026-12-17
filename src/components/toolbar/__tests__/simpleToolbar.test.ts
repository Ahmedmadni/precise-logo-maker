import { describe, expect, it } from "vitest";
import {
  MORE_SHEET_ACTIONS,
  SIMPLE_DEFAULTS,
  SIMPLE_TOOLS,
  shouldShowHint,
} from "../simpleToolbar";
import { useStudio } from "../../../store/studioStore";

describe("simple canvas-first toolbar", () => {
  it("opens on free drawing with the grid shown and no panel", () => {
    expect(SIMPLE_DEFAULTS).toEqual({
      tool: "brush",
      section: "draw",
      showGrids: true,
      panelOpen: false,
    });
    const state = useStudio.getState();
    expect(state.tool).toBe("brush");
    expect(state.workspaceSection).toBe("draw");
    expect(state.showGrids).toBe(true);
    expect(state.doc.grids.length).toBeGreaterThan(0);
    expect(state.doc.grids.some((grid) => grid.visible)).toBe(true);
  });

  it("keeps only the six essentials on the main bar, in order", () => {
    expect(SIMPLE_TOOLS.map((tool) => tool.label)).toEqual([
      "رسم",
      "خلايا",
      "كتابة",
      "شبكة",
      "تحديد",
      "المزيد",
    ]);
  });

  it("draw/cells/select act immediately without opening a panel", () => {
    for (const id of ["draw", "cells", "select"]) {
      const action = SIMPLE_TOOLS.find((tool) => tool.id === id)!;
      expect(action.tool).toBeTruthy();
      expect(action.section).toBeUndefined();
    }
  });

  it("writing opens the text panel; grid and more open small sheets", () => {
    expect(SIMPLE_TOOLS.find((t) => t.id === "text")?.section).toBe("text");
    expect(SIMPLE_TOOLS.find((t) => t.id === "grid")?.gridSheet).toBe(true);
    expect(SIMPLE_TOOLS.find((t) => t.id === "more")?.moreSheet).toBe(true);
  });

  it("everything that left the bar stays one tap inside المزيد", () => {
    expect(MORE_SHEET_ACTIONS.map((action) => action.label)).toEqual([
      "أشكال",
      "طبقات",
      "تصدير",
      "تراجع",
      "إعادة",
      "مساعدة",
      "كل الأدوات",
    ]);
    expect(MORE_SHEET_ACTIONS.find((a) => a.id === "shapes")?.section).toBe("draw");
    expect(MORE_SHEET_ACTIONS.find((a) => a.id === "layers")?.section).toBe("layers");
    expect(MORE_SHEET_ACTIONS.find((a) => a.id === "export")?.exportMenu).toBe(true);
    expect(MORE_SHEET_ACTIONS.find((a) => a.id === "help")?.help).toBe(true);
  });

  it("shows the first-visit hint once only", () => {
    expect(shouldShowHint(null)).toBe(true);
    expect(shouldShowHint("1")).toBe(false);
  });

  it("grid presets apply through the store as one undoable step", () => {
    const state = useStudio.getState();
    const pastBefore = state.past.length;
    state.applyGridPreset("circular");
    const after = useStudio.getState();
    expect(after.showGrids).toBe(true);
    expect(
      after.doc.grids
        .filter((g) => g.visible)
        .map((g) => g.kind)
        .sort(),
    ).toEqual(["concentric", "radial"]);
    expect(after.past.length).toBe(pastBefore + 1);
    after.applyGridPreset("none");
    expect(useStudio.getState().showGrids).toBe(false);
    useStudio.getState().undo();
    useStudio.getState().applyGridPreset("square");
    expect(useStudio.getState().showGrids).toBe(true);
  });

  it("brush eraser mode clears when switching tools", () => {
    const state = useStudio.getState();
    state.setTool("brush");
    state.setBrushEraser(true);
    expect(useStudio.getState().brushEraser).toBe(true);
    useStudio.getState().setTool("cell");
    expect(useStudio.getState().brushEraser).toBe(false);
    useStudio.getState().setTool("brush");
  });
});
