import type { LetteringItem } from "../../calligraphy/model";
import { outlineNodes, glyphPointToWorld } from "../../calligraphy/pathEditor";
import { handleHitRadiusPx, handleVisualRadiusPx, handleVisualState, type HandlePointerType } from "./handleInteraction";

export type GlyphHandleAxis = "scaleX" | "scaleY" | "rotation" | "extend" | "extendY" | "bendX" | "bendY";
export type GlyphHandleEdge = "right" | "left" | "top" | "bottom" | "rotate" | "extend" | "extend-left" | "extend-up" | "extend-down" | "bend-right" | "bend-left" | "bend-up" | "bend-down";
export interface GlyphHandle { edge: GlyphHandleEdge; x: number; y: number; axis: GlyphHandleAxis; side: number; }

/** Controls follow the outline's own rotated axes, not a misleading viewport rectangle. */
export function glyphTransformHandles(item: LetteringItem): GlyphHandle[] {
  if (item.kind !== "outline" || !item.pathData) return [];
  const nodes = outlineNodes(item.pathData);
  if (!nodes.length) return [];
  const xs = nodes.map((p) => p.x), ys = nodes.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
  const fontOffset = Math.max(25, (item.unitsPerEm || 1000) * 24 / Math.max(20, item.size));
  const specs: { edge: GlyphHandleEdge; x: number; y: number; axis: GlyphHandleAxis; side: number }[] = [
    { edge: "right", x: maxX, y: midY, axis: "scaleX", side: 1 },
    { edge: "left", x: minX, y: midY, axis: "scaleX", side: -1 },
    { edge: "top", x: midX, y: maxY, axis: "scaleY", side: -1 },
    { edge: "bottom", x: midX, y: minY, axis: "scaleY", side: 1 },
    { edge: "extend", x: maxX + fontOffset * 2, y: midY, axis: "extend", side: 1 },
    { edge: "extend-left", x: minX - fontOffset * 2, y: midY, axis: "extend", side: -1 },
    { edge: "extend-up", x: midX, y: maxY + fontOffset * 3, axis: "extendY", side: 1 },
    { edge: "extend-down", x: midX, y: minY - fontOffset * 2, axis: "extendY", side: -1 },
    { edge: "bend-right", x: maxX + fontOffset * 4, y: midY, axis: "bendX", side: 1 },
    { edge: "bend-left", x: minX - fontOffset * 4, y: midY, axis: "bendX", side: -1 },
    { edge: "bend-up", x: midX, y: maxY + fontOffset * 5, axis: "bendY", side: 1 },
    { edge: "bend-down", x: midX, y: minY - fontOffset * 4, axis: "bendY", side: -1 },
    { edge: "rotate", x: midX, y: maxY + fontOffset, axis: "rotation", side: 1 },
  ];
  return specs.map((spec) => {
    const world = glyphPointToWorld(item, spec.x, spec.y);
    return { edge: spec.edge, x: world.x, y: world.y, axis: spec.axis, side: spec.side };
  });
}

/** Resolve overlapping touch targets by distance, not SVG paint order. */
export function nearestGlyphHandle(handles: GlyphHandle[], point: { x: number; y: number }, zoom: number, pointerType?: HandlePointerType): GlyphHandle | undefined {
  if (!Number.isFinite(zoom) || zoom <= 0) return undefined;
  let best: GlyphHandle | undefined;
  // P06: touch gets a 56px-diameter target, mouse/pen 44px; the visual
  // handle itself stays 12px so the canvas does not get busier.
  let distance = handleHitRadiusPx(pointerType) / zoom;
  for (const handle of handles) {
    const d = Math.hypot(handle.x - point.x, handle.y - point.y);
    if (d <= distance && (!best || d < distance)) {
      best = handle;
      distance = d;
    }
  }
  return best;
}

/** Interactive on-canvas glyph handles are not rendered in exported SVG. */
export function GlyphTransformHandles({ item, zoom, hoveredEdge, activeEdge }: { item: LetteringItem; zoom: number; hoveredEdge?: string | null; activeEdge?: string | null }) {
  const handles = glyphTransformHandles(item);
  const top = handles.find((h) => h.edge === "top");
  const rotate = handles.find((h) => h.edge === "rotate");
  return (
    <g pointerEvents="all" aria-label="مقابض تحجيم الحرف وتدويره ومده الموضعي وثنيه">
      {top && rotate && <path d={`M${top.x} ${top.y}L${rotate.x} ${rotate.y}`}
        stroke="#d9b76e" strokeWidth={1.5 / zoom} strokeDasharray={`${4 / zoom} ${4 / zoom}`} pointerEvents="none" />}
      {handles.map((handle) => (
        <g key={handle.edge} data-glyph-handle={handle.edge}
          className={handle.axis === "rotation" ? "cursor-grab" : "cursor-nwse-resize"}>
          <title>{handle.axis === "bendX" ? (handle.side === 1 ? "ثني الطرف الأيمن" : "ثني الطرف الأيسر") : handle.axis === "bendY" ? (handle.side === 1 ? "ثني الطرف العلوي" : "ثني الطرف السفلي") : handle.axis === "extend" ? (handle.side === 1 ? "مد موضعي لليمين" : "مد موضعي لليسار") : handle.axis === "extendY" ? (handle.side === 1 ? "مد موضعي للأعلى" : "مد موضعي للأسفل") : handle.edge}</title>
          <circle cx={handle.x} cy={handle.y} r={handleHitRadiusPx("touch") / zoom} fill="transparent"
            stroke="none" pointerEvents="all" />
          {(() => {
            const state = handleVisualState(handle.edge, hoveredEdge, activeEdge);
            return (<>
              {state !== "idle" && <circle cx={handle.x} cy={handle.y}
                r={(handleVisualRadiusPx(state) + 4) / zoom} fill="none"
                stroke={state === "active" ? "#ffffff" : "#d9b76e"}
                strokeWidth={1.5 / zoom} pointerEvents="none" />}
              <circle cx={handle.x} cy={handle.y} r={handleVisualRadiusPx(state) / zoom}
                fill={handle.axis === "bendX" || handle.axis === "bendY" ? "#a78bfa" : handle.axis === "extend" || handle.axis === "extendY" ? "#65c98a" : handle.axis === "rotation" ? "#40bfbf" : "#d1a95e"}
                stroke={state === "active" ? "#ffffff" : "#111111"}
                strokeWidth={(state === "active" ? 2.5 : 1.5) / zoom} pointerEvents="none" />
            </>);
          })()}
        </g>
      ))}
    </g>
  );
}
