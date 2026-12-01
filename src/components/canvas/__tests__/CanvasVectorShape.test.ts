import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { VectorObject } from "../../../core/geometry/types";
import { geometryToPathData } from "../../../objects/render";
import { CanvasVectorShape } from "../CanvasVectorShape";

const object = {
  id: "shape", visible: true, locked: false, guide: false,
  geometry: { kind: "path", closed: true, points: [{x:0,y:0},{x:20,y:0},{x:20,y:20}],
    holes: [[{x:2,y:2},{x:5,y:2},{x:5,y:5}]] },
  style: { fill: "#111111", stroke: "#222222", strokeWidth: 2, dash: 4, opacity: 0.7 },
} as VectorObject;

describe("canvas vector shape rendering", () => {
  it("keeps compound path holes, style and selection during translation", () => {
    const html = renderToStaticMarkup(createElement(CanvasVectorShape, {
      object, geometry: object.geometry, selected: true, offsetX: 0, offsetY: 7,
    }));
    expect(html).toContain('d="'+geometryToPathData(object.geometry)+'"');
    expect(html).toContain('fill-rule="evenodd"');
    expect(html).toContain('transform="translate(0 7)"');
    expect(html).toContain('stroke="var(--color-primary)"');
    expect(html).toContain('stroke-dasharray="4 4"');
    expect(html).toContain('opacity="0.7"');
  });
  it("uses the live geometry fill rule when preview adds or removes holes", () => {
    const solid = { kind: "path" as const, closed: true, points: [{x:0,y:0},{x:20,y:0},{x:20,y:20}] };
    const withHole = renderToStaticMarkup(createElement(CanvasVectorShape, {
      object: {...object, geometry:solid}, geometry:object.geometry, selected:false,
    }));
    expect(withHole).toContain('fill-rule="evenodd"');
    const withoutHole = renderToStaticMarkup(createElement(CanvasVectorShape, {
      object, geometry:solid, selected:false,
    }));
    expect(withoutHole).toContain('fill-rule="nonzero"');
  });
  it("ignores holes that are not serialized for open paths or incomplete rings", () => {
    const solid = { kind: "path" as const, closed: false, points: [{x:0,y:0},{x:20,y:0},{x:20,y:20}], holes: [[{x:2,y:2},{x:5,y:2},{x:5,y:5}]] };
    for (const geometry of [solid, {...solid, closed:true, holes:[[{x:2,y:2}]]}]) {
      const html = renderToStaticMarkup(createElement(CanvasVectorShape, {
        object, geometry, selected:false,
      }));
      expect(html).toContain('fill-rule="nonzero"');
    }
  });
  it("renders transient geometry rather than the committed shape and preserves guide styling", () => {
    const geometry = {kind:"line" as const,a:{x:1,y:2},b:{x:8,y:9}};
    const html = renderToStaticMarkup(createElement(CanvasVectorShape, {
      object: {...object,guide:true}, geometry, selected:false,
    }));
    expect(html).toContain('d="'+geometryToPathData(geometry)+'"');
    expect(html).toContain('fill="none"');
    expect(html).toContain('stroke-dasharray="5 4"');
    expect(html).not.toContain('transform=');
  });
});
