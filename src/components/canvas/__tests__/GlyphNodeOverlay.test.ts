import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createLettering } from "../../../calligraphy/model";
import { GlyphNodeOverlay } from "../GlyphNodeOverlay";

const item = { ...createLettering(100, 200), kind: "outline" as const,
  size: 100, unitsPerEm: 1000, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, skewY: 0 };
const path = "M0 0 C10 20 40 50 100 0";
const render = (p: string, selectedId: number | null, zoom = 1, showAll = true) =>
  renderToStaticMarkup(createElement(GlyphNodeOverlay, { item, path: p, selectedId, zoom, showAll }));

describe("glyph node overlay", () => {
  it("renders the live outline rather than the stored glyph path", () => {
    const html = render("M0 0 L200 100", null);
    expect(html).toContain('data-outline-node="1"');
    expect(html).toContain('cx="120"');
    expect(html).toContain('cy="190"');
    expect(html).not.toContain('data-outline-node="2"');
  });
  it("retains hit targets and selected handle size at different zoom levels", () => {
    const html = render(path, 1, 2);
    // P06: 28px touch hit radius at zoom 2; selected visual stays 8px.
    expect(html).toContain('r="14"');
    expect(html).toContain('r="4"');
    expect(html).toContain('pointer-events="all"');
    expect(html).toContain('pointer-events="none"');
  });
  it("keeps dense-node visibility filtering and handles invalid paths", () => {
    const html = render(path, null, 1, false);
    expect(html).toContain('data-outline-node="0"');
    expect(html).not.toContain('data-outline-node="1"');
    expect(render("invalid", null)).not.toContain("data-outline-node");
  });
});
