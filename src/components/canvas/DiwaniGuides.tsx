import { diwaniGuideGeometry, type DiwaniSettings } from "../../calligraphy/diwani";

/** Editor-only Diwani/Jali composition guides; export omits them. */
export function DiwaniGuides({
  settings,
  width,
  height,
}: {
  settings: DiwaniSettings;
  width: number;
  height: number;
}) {
  if (!settings.showGuides) return null;
  const geometry = diwaniGuideGeometry(width, height, settings);
  if (!geometry) return null;
  const { ellipse, slantLines } = geometry;
  return (
    <g aria-label="أدلة تركيب الديواني" pointerEvents="none">
      <ellipse
        cx={ellipse.cx}
        cy={ellipse.cy}
        rx={ellipse.rx}
        ry={ellipse.ry}
        fill="none"
        stroke="#7c5cbf"
        strokeWidth={1.2}
        strokeDasharray="6 5"
        opacity={0.65}
        vectorEffect="non-scaling-stroke"
      />
      {slantLines.map((line, i) => (
        <line
          key={i}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          stroke="#7c5cbf"
          strokeWidth={0.8}
          strokeDasharray="2 6"
          opacity={0.4}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <text
        x={Math.max(3, width - 12)}
        y={Math.max(16, ellipse.cy - ellipse.ry - 6)}
        textAnchor="end"
        fontSize="13"
        fill="#7c5cbf"
        opacity={0.85}
      >
        {settings.mode === "jali" ? "إطار تركيب الديواني الجلي" : "إطار انسياب الديواني"}
      </text>
    </g>
  );
}
