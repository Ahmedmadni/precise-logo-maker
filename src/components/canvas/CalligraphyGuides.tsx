import type { CalligraphyGuideSettings } from "../../calligraphy/harakaAnchoring";
import type { LetteringItem } from "../../calligraphy/model";
import { textBlockBaselines } from "../../calligraphy/textBlock";

const GUIDE_ROWS = [
  { id: "upper", label: "حد علوي", key: "upperOffset", color: "#7c93a3" },
  { id: "ascender", label: "ارتفاع الحروف", key: "ascenderOffset", color: "#d0a85d" },
  { id: "baseline", label: "سطر الأساس", key: null, color: "#cfa13d" },
  { id: "lower", label: "حد سفلي", key: "lowerOffset", color: "#7c93a3" },
  { id: "descender", label: "نزول الحروف", key: "descenderOffset", color: "#d0a85d" },
] as const;

/** Editor-only guides: SVG export deliberately omits them. */
export function CalligraphyGuides({ settings, width }: {
  settings: CalligraphyGuideSettings;
  width: number;
}) {
  if (!settings.visible) return null;
  return (
    <g aria-label="سطور الخط العربي المساعدة" pointerEvents="none">
      {GUIDE_ROWS.map((guide) => {
        const y = settings.baselineY + (guide.key ? settings[guide.key] : 0);
        return (
          <g key={guide.id}>
            <line x1={0} y1={y} x2={width} y2={y} stroke={guide.color}
              strokeWidth={guide.id === "baseline" ? 1.5 : 1}
              strokeDasharray={guide.id === "baseline" ? "none" : "9 7"}
              opacity={guide.id === "baseline" ? 0.78 : 0.45}
              vectorEffect="non-scaling-stroke" />
            <text x={Math.max(3, width - 12)} y={y - 5} textAnchor="end" fontSize="13"
              fill={guide.color} opacity={0.75}>{guide.label}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Per-line baselines of multi-line blocks; editor-only, never exported. */
export function TextBlockGuides({ items }: { items: LetteringItem[] }) {
  const guides = textBlockBaselines(items);
  if (!guides.length) return null;
  return (
    <g aria-label="خطوط أساس الأسطر" pointerEvents="none">
      {guides.map((guide) => (
        <g key={`${guide.textBlockId}:${guide.lineIndex}`}>
          <line x1={guide.x1} y1={guide.y} x2={guide.x2} y2={guide.y}
            stroke="#cfa13d" strokeWidth={1} strokeDasharray="6 5" opacity={0.55}
            vectorEffect="non-scaling-stroke" />
          <text x={guide.x2 + 4} y={guide.y - 4} fontSize="11" fill="#cfa13d" opacity={0.8}>
            {`سطر ${guide.lineIndex + 1}`}
          </text>
        </g>
      ))}
    </g>
  );
}
