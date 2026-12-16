import { memo, useMemo } from "react";
import type { Geometry, VectorObject } from "../../core/geometry/types";
import { geometryToPathData } from "../../objects/render";
import { gradientPaintId, linearGradientEndpoints, normalizeFillGradient } from "../../core/gradient";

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
  const gradient = o.guide ? null : normalizeFillGradient(o.style.fillGradient);
  const paintId = gradientPaintId(o.id);
  const ends = gradient?.type === "linear" ? linearGradientEndpoints(gradient.angle) : null;
  return (
    <>
    {gradient && (
      <defs>
        {gradient.type === "radial" ? (
          <radialGradient id={paintId} cx={0.5} cy={0.5} r={0.5}>
            {gradient.stops.map((s, i) => (
              <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
            ))}
          </radialGradient>
        ) : (
          <linearGradient id={paintId} x1={ends!.x1} y1={ends!.y1} x2={ends!.x2} y2={ends!.y2}>
            {gradient.stops.map((s, i) => (
              <stop key={i} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
            ))}
          </linearGradient>
        )}
      </defs>
    )}
    <path
      transform={offsetX !== undefined && offsetY !== undefined ? `translate(${offsetX} ${offsetY})` : undefined}
      d={d}
      fillRule={geometry.kind === "path" && geometry.closed && geometry.holes?.some(ring => ring.length >= 3) ? "evenodd" : "nonzero"}
      fill={o.guide ? "none" : gradient ? `url(#${paintId})` : o.style.fill}
      fillOpacity={o.style.fillOpacity ?? 1}
      opacity={o.guide ? 0.6 : (o.style.opacity ?? 1)}
      stroke={selected ? "var(--color-primary)" : o.style.stroke}
      strokeWidth={o.style.strokeWidth}
      strokeDasharray={o.guide ? "5 4" : o.style.dash && o.style.dash > 0 ? `${o.style.dash} ${o.style.dash}` : undefined}
      strokeLinecap={o.style.cap ?? "round"}
      strokeLinejoin={o.style.join ?? "round"}
      vectorEffect="non-scaling-stroke"
    />
    </>
  );
});
