import { memo, useMemo } from "react";
import type { Geometry, VectorObject } from "../../core/geometry/types";
import { geometryToPathData } from "../../objects/render";

interface CanvasVectorShapeProps {
  object: VectorObject;
  geometry: Geometry;
  selected: boolean;
  offsetX?: number | undefined;
  offsetY?: number | undefined;
}

/** Static shapes skip unrelated canvas updates. A translation or selection
 * change reuses the serialized geometry; a live geometry edit recomputes it. */
export const CanvasVectorShape = memo(function CanvasVectorShape({
  object: o, geometry, selected, offsetX, offsetY,
}: CanvasVectorShapeProps) {
  const d = useMemo(() => geometryToPathData(geometry), [geometry]);
  return (
    <path
      transform={offsetX !== undefined && offsetY !== undefined ? `translate(${offsetX} ${offsetY})` : undefined}
      d={d}
      fillRule={geometry.kind === "path" && geometry.closed && geometry.holes?.some(ring => ring.length >= 3) ? "evenodd" : "nonzero"}
      fill={o.guide ? "none" : o.style.fill}
      fillOpacity={o.style.fillOpacity ?? 1}
      opacity={o.guide ? 0.6 : (o.style.opacity ?? 1)}
      stroke={selected ? "var(--color-primary)" : o.style.stroke}
      strokeWidth={o.style.strokeWidth}
      strokeDasharray={o.guide ? "5 4" : o.style.dash && o.style.dash > 0 ? `${o.style.dash} ${o.style.dash}` : undefined}
      strokeLinecap={o.style.cap ?? "round"}
      strokeLinejoin={o.style.join ?? "round"}
      vectorEffect="non-scaling-stroke"
    />
  );
});
