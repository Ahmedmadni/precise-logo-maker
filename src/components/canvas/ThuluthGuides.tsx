import { nuqtaGuideLines, type ThuluthSettings } from "../../calligraphy/thuluth";

/** Editor-only nuqta proportion guides; SVG/PNG/PDF export omits them. */
export function ThuluthGuides({
  settings,
  baselineY,
  width,
  height,
}: {
  settings: ThuluthSettings;
  baselineY: number;
  width: number;
  height: number;
}) {
  if (!settings.showNuqta) return null;
  const lines = nuqtaGuideLines(baselineY, height, settings);
  return (
    <g aria-label="أدلة قياس الثلث بالنقاط" pointerEvents="none">
      {lines.map((line) => (
        <g key={line.nuqta}>
          <line
            x1={0}
            y1={line.y}
            x2={width}
            y2={line.y}
            stroke={line.major ? "#cfa13d" : "#8c9bab"}
            strokeWidth={line.major ? 1.4 : 0.8}
            strokeDasharray={line.major ? "none" : "2 6"}
            opacity={line.major ? 0.8 : 0.4}
            vectorEffect="non-scaling-stroke"
          />
          {line.major && (
            <text
              x={Math.max(3, width - 12)}
              y={line.y - 5}
              textAnchor="end"
              fontSize="13"
              fill="#cfa13d"
              opacity={0.85}
            >
              {line.label}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}
