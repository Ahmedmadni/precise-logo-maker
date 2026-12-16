import { describe, expect, it } from "vitest";
import {
  gradientCss,
  isValidFillGradient,
  linearGradientEndpoints,
  normalizeFillGradient,
  type FillGradient,
} from "../core/gradient";
import { buildSvgDocument, exportContentBounds } from "./export";
import { buildVectorPdfContent, renderVectorPdf } from "./pdfVector";
import { parseProject, serializeProject } from "./project";
import type { DocumentState } from "../store/studioStore";

const gradient: FillGradient = {
  type: "linear",
  angle: 90,
  stops: [
    { offset: 0, color: "#ff0000", opacity: 1 },
    { offset: 0.5, color: "#00ff00", opacity: 0.5 },
    { offset: 1, color: "#0000ff", opacity: 1 },
  ],
};

const doc = (patch: Partial<DocumentState> = {}): DocumentState =>
  ({
    artboard: { width: 800, height: 400, unit: "px", background: "#ffffff" },
    objects: [
      {
        id: "shape-1",
        name: "شكل",
        type: "circle",
        layerId: "main",
        visible: true,
        locked: false,
        geometry: { kind: "circle", center: { x: 200, y: 150 }, radius: 50 },
        transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 },
        style: { fill: "#ff0000", stroke: "none", strokeWidth: 0, fillGradient: gradient },
      },
    ],
    grids: [],
    lettering: [
      {
        id: "glyph-1",
        kind: "outline",
        x: 400,
        y: 200,
        size: 100,
        rotation: 0,
        color: "#112233",
        unitsPerEm: 1000,
        pathData: "M 0 0 L 500 0 L 500 500 L 0 500 Z",
        fillGradient: { ...gradient, type: "radial" },
        overlapGaps: [{ id: "gap-1", frontId: "glyph-2", width: 5 }],
        outlines: [
          { id: "band-1", color: "#00aa00", width: 4, gap: 2, position: "outside", join: "round" },
        ],
      },
      {
        id: "glyph-2",
        kind: "outline",
        x: 430,
        y: 200,
        size: 100,
        rotation: 0,
        color: "#445566",
        unitsPerEm: 1000,
        pathData: "M 0 0 L 500 0 L 500 500 L 0 500 Z",
      },
    ],
    ...patch,
  }) as DocumentState;

describe("fill gradient model", () => {
  it("validates strictly and normalizes order/angle", () => {
    expect(isValidFillGradient(gradient)).toBe(true);
    expect(isValidFillGradient({ ...gradient, stops: [gradient.stops[0]] })).toBe(false);
    expect(
      isValidFillGradient({
        ...gradient,
        stops: [{ offset: 2, color: "#ff0000", opacity: 1 }, gradient.stops[1]],
      }),
    ).toBe(false);
    expect(
      isValidFillGradient({
        ...gradient,
        stops: [{ offset: 0, color: "red", opacity: 1 }, gradient.stops[1]],
      }),
    ).toBe(false);
    const normalized = normalizeFillGradient({
      type: "linear",
      angle: -270,
      stops: [gradient.stops[2], gradient.stops[0]],
    });
    expect(normalized?.angle).toBe(90);
    expect(normalized?.stops.map((s) => s.offset)).toEqual([0, 1]);
    expect(normalizeFillGradient(undefined)).toBeNull();
    expect(normalizeFillGradient({ type: "linear", angle: 0, stops: [] })).toBeNull();
  });

  it("maps angles to bounding-box endpoints", () => {
    expect(linearGradientEndpoints(0)).toEqual({ x1: 0, y1: 0.5, x2: 1, y2: 0.5 });
    const down = linearGradientEndpoints(90);
    expect(down.x1).toBeCloseTo(0.5);
    expect(down.y1).toBeCloseTo(0);
    expect(down.y2).toBeCloseTo(1);
    const diagonal = linearGradientEndpoints(45);
    expect(diagonal.x1).toBeCloseTo(0);
    expect(diagonal.y1).toBeCloseTo(0);
    expect(diagonal.x2).toBeCloseTo(1);
    expect(diagonal.y2).toBeCloseTo(1);
    expect(gradientCss(gradient)).toContain("linear-gradient(180deg");
    expect(gradientCss({ ...gradient, type: "radial" })).toContain("radial-gradient(circle");
  });
});

describe("gradient export", () => {
  it("exports real SVG linear/radial gradients for shapes and glyphs, keeping gap mask and bands", () => {
    const svg = buildSvgDocument(doc(), { background: false });
    expect(svg).toContain('<linearGradient id="fill-gradient-shape-1"');
    expect(svg).toContain('fill="url(#fill-gradient-shape-1)"');
    expect(svg).toContain('<stop offset="0.5" stop-color="#00ff00" stop-opacity="0.5" />');
    expect(svg).toContain('<radialGradient id="fill-gradient-glyph-1"');
    expect(svg).toContain('fill="url(#fill-gradient-glyph-1)"');
    // P08 mask and P09 band still present alongside the gradient.
    expect(svg).toContain('mask="url(#overlap-gap-glyph-1)"');
    expect(svg).toContain('fill="#00aa00"');
  });

  it("solid fill is unchanged when no gradient is set", () => {
    const plain = doc();
    delete plain.objects[0]!.style.fillGradient;
    delete plain.lettering![0]!.fillGradient;
    const svg = buildSvgDocument(plain, { background: false });
    expect(svg).not.toContain("Gradient");
    expect(svg).toContain('fill="#ff0000"');
  });

  it("gradient-only shape still counts as painted content for cropping", () => {
    const only = doc({ lettering: [] });
    only.objects[0]!.style.fill = "none";
    expect(exportContentBounds(only)).toEqual({ x: 150, y: 100, width: 100, height: 100 });
  });

  it("paints PDF shading clipped to the path, with a gray alpha mask for translucent stops", async () => {
    const { content, shadings, extGStates } = buildVectorPdfContent(
      doc(),
      { background: false },
      { width: 800, height: 400 },
    );
    expect(content).toContain("W n");
    expect(content).toMatch(/\/Sh\d+ sh/);
    // Shape (linear) + glyph (radial) shadings, plus gray alpha masks.
    expect(
      shadings
        .filter((s) => !s.gray)
        .map((s) => s.type)
        .sort(),
    ).toEqual(["linear", "radial"]);
    const masks = extGStates.filter((g) => g.maskShadings?.length);
    expect(masks.length).toBeGreaterThan(0);
    expect(masks[0]!.maskContent).toContain(" sh");
    expect(masks[0]!.maskShadings![0]!.gray).toBe(true);

    const blob = await renderVectorPdf(doc(), { background: false }, { width: 800, height: 400 });
    const bytes = new TextDecoder("latin1").decode(await blob.arrayBuffer());
    expect(bytes).toContain("/ShadingType 2");
    expect(bytes).toContain("/ShadingType 3");
    expect(bytes).toContain("/FunctionType 3");
    expect(bytes).toContain("/DeviceRGB");
    expect(bytes).toContain("/DeviceGray");
  });
});

describe("gradient project persistence", () => {
  it("round-trips gradients and accepts older projects without the field", () => {
    const parsed = parseProject(serializeProject(doc()));
    expect(parsed?.objects[0]?.style.fillGradient).toEqual(gradient);
    expect(parsed?.lettering?.[0]?.fillGradient?.type).toBe("radial");

    const legacy = doc();
    delete legacy.objects[0]!.style.fillGradient;
    delete legacy.lettering![0]!.fillGradient;
    expect(parseProject(serializeProject(legacy))?.objects[0]?.style.fill).toBe("#ff0000");
  });

  it("rejects malformed gradients in imported projects", () => {
    const badShape = doc();
    (badShape.objects[0]!.style as { fillGradient: unknown }).fillGradient = {
      type: "linear",
      angle: 0,
      stops: [{ offset: 0, color: "#ff0000", opacity: 2 }],
    };
    expect(parseProject(serializeProject(badShape))).toBeNull();

    const badGlyph = doc();
    (badGlyph.lettering![0] as { fillGradient: unknown }).fillGradient = "url(evil)";
    expect(parseProject(serializeProject(badGlyph))).toBeNull();
  });
});
