/**
 * P06 — pure handle-interaction helpers shared by the glyph transform,
 * region, node and join handles.
 *
 * The visual handle stays small and screen-constant; only the invisible
 * hit target grows, and it grows more for touch than for mouse/pen so a
 * fingertip does not need pixel accuracy. Hover/active are editor-only
 * states and never enter exported artwork.
 */
export type HandlePointerType = "mouse" | "pen" | "touch" | string;

/** Invisible hit radius in screen pixels (diameter = 2x). */
export function handleHitRadiusPx(pointerType?: HandlePointerType): number {
  return pointerType === "touch" ? 28 : 22;
}

export type HandleVisualState = "idle" | "hover" | "active";

export function handleVisualState(
  edge: string,
  hoveredEdge: string | null | undefined,
  activeEdge: string | null | undefined,
): HandleVisualState {
  if (activeEdge && edge === activeEdge) return "active";
  if (hoveredEdge && edge === hoveredEdge) return "hover";
  return "idle";
}

/** Screen-pixel visual radius / ring for each state (hit area is separate). */
export function handleVisualRadiusPx(state: HandleVisualState, base = 6): number {
  return state === "active" ? base + 3 : state === "hover" ? base + 2 : base;
}

/**
 * Escape cancels any in-progress canvas gesture and restores the original,
 * not just the free-deform/thickness/region modes. A gesture is anything
 * that holds a preview or a drag ref; idle Escape keeps its other meanings
 * (deselect etc. live elsewhere), so this only fires while dragging.
 */
export interface ActiveGestureFlags {
  glyphHandle?: boolean;
  ribbon?: boolean;
  join?: boolean;
  node?: boolean;
  contour?: boolean;
  letter?: boolean;
  objectHandle?: boolean;
  objectDrag?: boolean;
  group?: boolean;
  lasso?: boolean;
  knife?: boolean;
  pen?: boolean;
  brush?: boolean;
  paint?: boolean;
  box?: boolean;
}

export function shouldCancelGestureOnEscape(flags: ActiveGestureFlags): boolean {
  return Object.values(flags).some(Boolean);
}

const signed = (value: number, digits = 0): string => {
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(digits)}`;
};

export type GlyphDragAxis =
  | "scaleX"
  | "scaleY"
  | "rotation"
  | "extend"
  | "extendY"
  | "bendX"
  | "bendY"
  | "deform"
  | "thickness"
  | "region";

/**
 * Arabic numeric readout shown while dragging a glyph handle, so scale,
 * rotation, stretch, bend, thickness and region drags report their amount
 * live instead of only the free-deform overlay doing so.
 * `value` is already in the axis' own unit: scale factor, degrees,
 * font-local units for extend/bend/region/deform, thickness amount.
 */
export function glyphDragReadout(axis: GlyphDragAxis, value: number, secondary?: number): string {
  if (!Number.isFinite(value)) return "";
  switch (axis) {
    case "scaleX":
      return `تحجيم أفقي ${Math.round(value * 100)}٪`;
    case "scaleY":
      return `تحجيم رأسي ${Math.round(value * 100)}٪`;
    case "rotation":
      return `تدوير ${signed(value, 1)}°`;
    case "extend":
      return `استطالة أفقية ${signed(value)} وحدة`;
    case "extendY":
      return `استطالة رأسية ${signed(value)} وحدة`;
    case "bendX":
      return `انحناء أفقي ${signed(value)} وحدة`;
    case "bendY":
      return `انحناء رأسي ${signed(value)} وحدة`;
    case "thickness":
      return value === 0
        ? "السماكة دون تغيير"
        : `${value > 0 ? "تسميك" : "ترقيق"} ${signed(value)} وحدة`;
    case "region":
      return `إزاحة المنطقة Δس ${signed(value)} · Δص ${signed(secondary ?? 0)} وحدة`;
    case "deform":
      return `تشويه حر Δس ${signed(value)} · Δص ${signed(secondary ?? 0)} وحدة`;
  }
}

/**
 * One completed drag = at most one undo entry. The preview is recomputed
 * from the gesture-start baseline every frame and only committed on
 * release when it actually changed; a tap or a cancelled drag commits
 * nothing. This mirrors commitLetteringPreview's change check.
 */
export function shouldCommitDragPreview<T extends Record<string, unknown>>(
  original: T | null | undefined,
  patch: Partial<T> | null | undefined,
  cancelled: boolean,
): boolean {
  if (cancelled || !original || !patch) return false;
  return Object.entries(patch).some(
    ([key, val]) => (original as Record<string, unknown>)[key] !== val,
  );
}
