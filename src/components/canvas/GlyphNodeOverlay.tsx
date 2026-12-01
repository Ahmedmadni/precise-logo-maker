import { memo, useMemo } from "react";
import type { LetteringItem } from "../../calligraphy/model";
import { glyphPointToWorld, outlineNodes } from "../../calligraphy/pathEditor";
import { visibleBezierNodes } from "./glyphSelection";

interface GlyphNodeOverlayProps {
  item: LetteringItem;
  path: string;
  selectedId: number | null;
  zoom: number;
  showAll: boolean;
}

/** Isolate glyph handles from unrelated canvas renders. Parsing depends only
 * on the displayed path, not zoom, selection, or glyph placement. */
export const GlyphNodeOverlay = memo(function GlyphNodeOverlay({
  item, path, selectedId, zoom, showAll,
}: GlyphNodeOverlayProps) {
  const nodes = useMemo(() => outlineNodes(path).slice(0, 350), [path]);
  const handles = useMemo(() =>
    visibleBezierNodes(nodes, selectedId, item, zoom, showAll).map(node => ({
      node, world: glyphPointToWorld(item, node.x, node.y),
    })), [nodes, selectedId, item, zoom, showAll]);
  return (
    <g>
      {handles.map(({ node: n, world }) => (
        <g key={n.id} data-outline-node={n.id}
          className="cursor-crosshair" aria-label={n.role === "anchor" ? "نقطة تثبيت الحرف" : "مقبض منحنى Bézier"}>
          <circle cx={world.x} cy={world.y}
            r={18 / zoom} fill="transparent" stroke="none" pointerEvents="all" />
          <circle cx={world.x} cy={world.y}
            r={(n.id === selectedId ? 8 : 6) / zoom}
            fill={n.role === "anchor" ? "var(--color-primary)" : "#45c5d5"}
            stroke="#171717" strokeWidth={1.5 / zoom} pointerEvents="none" />
        </g>
      ))}
    </g>
  );
});
