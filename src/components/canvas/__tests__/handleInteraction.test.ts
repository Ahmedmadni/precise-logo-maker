import { describe, expect, it } from "vitest";
import {
  glyphDragReadout,
  handleHitRadiusPx,
  handleVisualRadiusPx,
  handleVisualState,
  shouldCancelGestureOnEscape,
  shouldCommitDragPreview,
} from "../handleInteraction";

describe("P06 handle interaction", () => {
  it("gives touch a larger invisible hit target than mouse/pen", () => {
    expect(handleHitRadiusPx("touch")).toBe(28);
    expect(handleHitRadiusPx("mouse")).toBe(22);
    expect(handleHitRadiusPx("pen")).toBe(22);
    expect(handleHitRadiusPx(undefined)).toBe(22);
    // 56px touch diameter clears the 44px touch-target guideline.
    expect(handleHitRadiusPx("touch") * 2).toBeGreaterThanOrEqual(44);
  });

  it("distinguishes idle, hover and active without enlarging the hit area", () => {
    expect(handleVisualState("right", null, null)).toBe("idle");
    expect(handleVisualState("right", "right", null)).toBe("hover");
    expect(handleVisualState("right", "right", "right")).toBe("active");
    expect(handleVisualState("left", "right", "right")).toBe("idle");
    expect(handleVisualRadiusPx("idle")).toBe(6);
    expect(handleVisualRadiusPx("hover")).toBe(8);
    expect(handleVisualRadiusPx("active")).toBe(9);
  });

  it("Escape cancels every drag kind, not only deform/thickness/region", () => {
    for (const key of [
      "glyphHandle",
      "ribbon",
      "join",
      "node",
      "contour",
      "letter",
      "objectHandle",
      "objectDrag",
      "group",
      "lasso",
      "knife",
      "pen",
      "brush",
      "paint",
      "box",
    ] as const) {
      expect(shouldCancelGestureOnEscape({ [key]: true })).toBe(true);
    }
    expect(shouldCancelGestureOnEscape({})).toBe(false);
    expect(shouldCancelGestureOnEscape({ node: false, letter: false })).toBe(false);
  });

  it("reports an Arabic numeric readout for every glyph drag axis", () => {
    expect(glyphDragReadout("scaleX", 1.25)).toContain("125٪");
    expect(glyphDragReadout("scaleY", 0.8)).toContain("80٪");
    expect(glyphDragReadout("rotation", -12.34)).toContain("-12.3°");
    expect(glyphDragReadout("extend", 140)).toContain("+140");
    expect(glyphDragReadout("extendY", -60)).toContain("-60");
    expect(glyphDragReadout("bendX", 90)).toContain("انحناء");
    expect(glyphDragReadout("bendY", 90)).toContain("انحناء");
    expect(glyphDragReadout("thickness", 20)).toContain("تسميك");
    expect(glyphDragReadout("thickness", -20)).toContain("ترقيق");
    expect(glyphDragReadout("thickness", 0)).toContain("دون تغيير");
    expect(glyphDragReadout("region", 30, -45)).toContain("Δص -45");
    expect(glyphDragReadout("deform", 30, -45)).toContain("تشويه حر");
    expect(glyphDragReadout("scaleX", Number.NaN)).toBe("");
  });

  it("commits at most one undo entry: only a changed, uncancelled drag", () => {
    const original = { scaleX: 1, rotation: 0, pathData: "M0 0" };
    expect(shouldCommitDragPreview(original, { scaleX: 1.2 }, false)).toBe(true);
    // A tap (preview equals the original) commits nothing.
    expect(shouldCommitDragPreview(original, { scaleX: 1 }, false)).toBe(false);
    expect(shouldCommitDragPreview(original, {}, false)).toBe(false);
    // Escape / pointer-cancel restores the original: never commits.
    expect(shouldCommitDragPreview(original, { scaleX: 1.2 }, true)).toBe(false);
    expect(shouldCommitDragPreview(original, null, false)).toBe(false);
    expect(shouldCommitDragPreview(null, { scaleX: 1.2 }, false)).toBe(false);
  });
});
