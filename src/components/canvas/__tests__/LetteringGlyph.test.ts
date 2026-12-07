import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createLettering, type LetteringItem } from "../../../calligraphy/model";
import { buildRibbonPath, createRibbonLink } from "../../../calligraphy/ribbonJoin";
import { LetteringGlyph, sameLetteringGlyphProps } from "../LetteringGlyph";

const glyph = (id: string, x: number): LetteringItem => ({
  ...createLettering(x, 100), id, kind: "outline", size: 100, unitsPerEm: 1000,
  pathData: "M0 0 L100 0 L100 100 Z",
  joinAnchors: { entry: { x: 100, y: 50 }, exit: { x: 0, y: 50 } },
});
const source = glyph("source", 100);
const target = glyph("target", 300);
const unrelated = glyph("unrelated", 500);
const bridge = createRibbonLink(source, target)!;
const props = { item: bridge, selected: false, allItems: [source, target, unrelated] };

describe("ribbon canvas render dependencies", () => {
  it("skips redraw for unrelated glyph changes or list reordering", () => {
    expect(sameLetteringGlyphProps(props, {
      ...props, allItems: [{ ...unrelated, x: 600 }, target, source],
    })).toBe(true);
  });
  it("invalidates on either endpoint replacement, removal or restoration", () => {
    const moved = { ...source, x: 130 };
    const edited = { ...target, joinAnchors: { ...target.joinAnchors, entry: { x: 200, y: 50 } } };
    expect(sameLetteringGlyphProps(props, { ...props, allItems: [moved, target] })).toBe(false);
    expect(sameLetteringGlyphProps(props, { ...props, allItems: [source, edited] })).toBe(false);
    const missing = { ...props, allItems: [source] };
    expect(sameLetteringGlyphProps(props, missing)).toBe(false);
    expect(sameLetteringGlyphProps(missing, props)).toBe(false);
  });
  it("invalidates on selection and ribbon parameter changes", () => {
    expect(sameLetteringGlyphProps(props, { ...props, selected: true })).toBe(false);
    expect(sameLetteringGlyphProps(props, {
      ...props, item: { ...bridge, ribbon: { ...bridge.ribbon!, curvature: 0.2 } },
    })).toBe(false);
  });
  it("keeps canvas geometry identical to the shared ribbon builder", () => {
    const moved = { ...source, x: 130 };
    const allItems = [moved, target, unrelated];
    const d = buildRibbonPath(bridge, allItems);
    expect(d).not.toBeNull();
    expect(renderToStaticMarkup(createElement(LetteringGlyph, { ...props, allItems }))).toContain(`d="${d}"`);
    expect(renderToStaticMarkup(createElement(LetteringGlyph, { ...props, allItems: [source] }))).toBe("");
  });
});

it("indexes large immutable canvas snapshots once for repeated bridge comparisons",()=>{
  const others=Array.from({length:1100},(_,i)=>glyph("extra"+i,i*20));
  const before=[source,target,...others];
  const after=[source,target,...others.slice(1),{...others[0]!,x:999}];
  const a={...props,allItems:before},b={...props,allItems:after};
  for(let i=0;i<100;i++)expect(sameLetteringGlyphProps(a,b)).toBe(true);
  expect(sameLetteringGlyphProps(a,{...b,allItems:[...after.filter(g=>g.id!==target.id),{...target,x:340}]})).toBe(false);
});
