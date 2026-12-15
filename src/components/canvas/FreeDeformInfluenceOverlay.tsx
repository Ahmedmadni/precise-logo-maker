import type { LetteringItem } from "../../calligraphy/model";
import { preciseGlyphBounds } from "../../calligraphy/morph";
import {
  freeDeformDisplacement,
  freeDeformInfluencePath,
  freeDeformScreenMetrics,
  type FreeDeformIndicator,
} from "./freeDeformInfluence";

/**
 * Free-deformation hit area plus its influence indicator. Both are
 * editor-only overlays: the indicator is pointer-transparent and lives
 * outside the document, so it never reaches SVG/PNG/PDF export.
 */
export function FreeDeformInfluenceOverlay({
  item,
  indicator,
  radius,
  zoom,
}: {
  item: LetteringItem;
  indicator: FreeDeformIndicator | null;
  radius: number;
  zoom: number;
}) {
  const bounds = preciseGlyphBounds(item);
  if (!bounds) return null;
  const active = indicator?.glyphId === item.id ? indicator : null;
  const metrics = freeDeformScreenMetrics(zoom);
  const outerPath = active ? freeDeformInfluencePath(item, active.center, radius) : null;
  const innerPath = active ? freeDeformInfluencePath(item, active.center, radius, 0.5) : null;
  const displacement = active?.dragging
    ? freeDeformDisplacement(item, active.center, active.current)
    : null;
  const dragVector = active
    ? {
        x: active.current.x - active.center.x,
        y: active.current.y - active.center.y,
      }
    : null;
  const dragLength = dragVector ? Math.hypot(dragVector.x, dragVector.y) : 0;
  const showVector = !!active?.dragging && !!metrics && dragLength * zoom > 2;
  const unit =
    showVector && dragVector
      ? { x: dragVector.x / dragLength, y: dragVector.y / dragLength }
      : null;
  const arrow =
    unit && active && metrics
      ? {
          tip: active.current,
          left: {
            x: active.current.x - unit.x * metrics.arrowSize - unit.y * metrics.arrowSize * 0.45,
            y: active.current.y - unit.y * metrics.arrowSize + unit.x * metrics.arrowSize * 0.45,
          },
          right: {
            x: active.current.x - unit.x * metrics.arrowSize + unit.y * metrics.arrowSize * 0.45,
            y: active.current.y - unit.y * metrics.arrowSize - unit.x * metrics.arrowSize * 0.45,
          },
        }
      : null;
  return (
    <g>
      <rect
        data-free-deform="true"
        x={bounds.x}
        y={bounds.y}
        width={Math.max(1, bounds.width)}
        height={Math.max(1, bounds.height)}
        fill="transparent"
        stroke="#a78bfa"
        strokeDasharray="4 4"
        className="cursor-crosshair"
      />
      {active && metrics && outerPath && (
        <g data-free-deform-influence="true" pointerEvents="none" aria-hidden="true">
          <path
            d={outerPath}
            fill="#a78bfa"
            fillOpacity={active.dragging ? 0.14 : 0.08}
            stroke="#a78bfa"
            strokeWidth={metrics.strokeWidth}
            strokeDasharray={metrics.dash}
            vectorEffect="non-scaling-stroke"
          />
          {innerPath && (
            <path
              d={innerPath}
              fill="none"
              stroke="#a78bfa"
              strokeOpacity={0.45}
              strokeWidth={metrics.strokeWidth}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {showVector && arrow && (
            <>
              <line
                x1={active.center.x}
                y1={active.center.y}
                x2={active.current.x}
                y2={active.current.y}
                stroke="#c4b5fd"
                strokeWidth={metrics.strokeWidth * 1.4}
                vectorEffect="non-scaling-stroke"
              />
              <polygon
                points={`${arrow.tip.x},${arrow.tip.y} ${arrow.left.x},${arrow.left.y} ${arrow.right.x},${arrow.right.y}`}
                fill="#c4b5fd"
              />
              {displacement && (
                <text
                  x={(active.center.x + active.current.x) / 2}
                  y={(active.center.y + active.current.y) / 2 - metrics.fontSize * 0.6}
                  textAnchor="middle"
                  fontSize={metrics.fontSize}
                  fill="#c4b5fd"
                  stroke="var(--color-background)"
                  strokeWidth={metrics.fontSize / 4}
                  paintOrder="stroke"
                >
                  {Math.round(displacement.magnitude)}
                </text>
              )}
            </>
          )}
          <circle
            cx={active.center.x}
            cy={active.center.y}
            r={metrics.centerRadius}
            fill="#a78bfa"
            stroke="var(--color-background)"
            strokeWidth={metrics.strokeWidth}
            vectorEffect="non-scaling-stroke"
          />
          {active.dragging && (
            <circle
              cx={active.current.x}
              cy={active.current.y}
              r={metrics.centerRadius}
              fill="none"
              stroke="#c4b5fd"
              strokeWidth={metrics.strokeWidth}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>
      )}
    </g>
  );
}
