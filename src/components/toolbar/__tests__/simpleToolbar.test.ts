import { describe, expect, it } from "vitest";
import { SIMPLE_DEFAULTS, SIMPLE_TOOLS } from "../simpleToolbar";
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

  it("has the compact Arabic icons Ahmed asked for, in order", () => {
    expect(SIMPLE_TOOLS.map((tool) => tool.label)).toEqual([
      "رسم",
      "خلايا",
      "شبكة",
      "كتابة",
      "تحديد",
      "أشكال",
      "طبقات",
      "المزيد",
      "تصدير",
      "تراجع",
      "إعادة",
    ]);
  });

  it("draw/cells/select act immediately without opening a panel", () => {
    for (const id of ["draw", "cells", "select"]) {
      const action = SIMPLE_TOOLS.find((tool) => tool.id === id)!;
      expect(action.tool).toBeTruthy();
      expect(action.section).toBeUndefined();
    }
  });

  it("writing opens the text panel; grid opens grid settings", () => {
    expect(SIMPLE_TOOLS.find((t) => t.id === "text")?.section).toBe("text");
    const grid = SIMPLE_TOOLS.find((t) => t.id === "grid")!;
    expect(grid.section).toBe("advanced");
    expect(grid.tab).toBe("Grids");
    expect(SIMPLE_TOOLS.find((t) => t.id === "layers")?.section).toBe("layers");
    expect(SIMPLE_TOOLS.find((t) => t.id === "export")?.exportMenu).toBe(true);
  });
});
