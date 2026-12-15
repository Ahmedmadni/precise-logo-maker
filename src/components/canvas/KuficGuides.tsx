import { kuficGuideGeometry, type KuficSettings } from "../../calligraphy/kufic";

/** Editor-only Kufic cell grid + symmetry axes; export omits them. */
export function KuficGuides({
  settings,
  width,
  height,
}: {
  settings: KuficSettings;
  width: number;
  height: number;
}) {
  if (!settings.showGrid) return null;
  const geometry = kuficGuideGeometry(width, height, settings);
  if (!geometry) return null;
  return (
    <g aria-label="شبكة الكوفي" pointerEvents="none">
      {geometry.verticals.map((x) => (
        <line
          key={`v${x}`}
          x1={x}
          y1={0}
          x2={x}
          y2={height}
          stroke="#0e7490"
          strokeWidth={0.7}
          opacity={0.35}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {geometry.horizontals.map((y) => (
        <line
          key={`h${y}`}
          x1={0}
          y1={y}
          x2={width}
          y2={y}
          stroke="#0e7490"
          strokeWidth={0.7}
          opacity={0.35}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <line
        x1={geometry.centerX}
        y1={0}
        x2={geometry.centerX}
        y2={height}
        stroke="#0e7490"
        strokeWidth={1.2}
        strokeDasharray="8 5"
        opacity={0.8}
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={0}
        y1={geometry.centerY}
        x2={width}
        y2={geometry.centerY}
        stroke="#0e7490"
        strokeWidth={1.2}
        strokeDasharray="8 5"
        opacity={0.8}
        vectorEffect="non-scaling-stroke"
      />
      <text
        x={Math.max(3, width - 12)}
        y={16}
        textAnchor="end"
        fontSize="13"
        fill="#0e7490"
        opacity={0.85}
      >
        {settings.mode === "square" ? "شبكة الكوفي المربع" : "شبكة الكوفي الهندسي"}
      </text>
    </g>
  );
}
