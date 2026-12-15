import { glyphPointToWorld, outlineNodes, parseOutline } from "./pathEditor";
import type { LetteringItem } from "./model";

export type MorphDirection = "right" | "left" | "up" | "down";
export type MorphProfile = "gradual" | "tip" | "balanced";
export type MorphRegion = "whole" | "outer-third" | "outer-half";
type CoordinatePair = { x: number; y: number };
// Do not round untouched coordinates in a local outline deformation.
const serializeCoordinate = (value: number): string => String(value);

/**
 * This operates on glyph outlines, not on Unicode letters or a visual CSS scale.
 * It preserves the original start of a stroke and gradually extends its far end.
 * All Bézier anchors and handles are warped together, so edits survive SVG export.
 */
export function morphOutline(
  d: string,
  direction: MorphDirection,
  amountInFontUnits: number,
  profile: MorphProfile = "gradual",
  region: MorphRegion = "whole",
): string | null {
  if (!Number.isFinite(amountInFontUnits) || Math.abs(amountInFontUnits) > 5000) return null;
  const segments = parseOutline(d);
  const nodes = outlineNodes(d);
  if (!segments || !nodes.length) return null;
  if (amountInFontUnits === 0) return d;
  const axis = direction === "left" || direction === "right" ? "x" : "y";
  let min = Infinity, max = -Infinity;
  for (const point of nodes) {
    min = Math.min(min, point[axis]); max = Math.max(max, point[axis]);
  }
  const span = max - min;
  if (!Number.isFinite(span) || span < 0.01) return null;
  const atPositiveEnd = direction === "right" || direction === "up";
  const cutoff = region === "outer-third" ? 2 / 3 : region === "outer-half" ? 0.5 : 0;
  const exponent = profile === "tip" ? 4 : profile === "balanced" ? 1 : 2;
  // Bound the maximum derivative of the contraction to prevent axial foldover.
  const maxContraction = Math.min(span * 0.4, span * (1 - cutoff) * 0.9 / exponent);
  const amount = Math.min(span * 1.5, Math.max(-maxContraction, amountInFontUnits));
  let hasChange = false;
  const warped = segments.map((segment) => {
    if (segment.cmd === "Z") return "Z";
    const v = [...segment.values];
    for (let j = 0; j < v.length; j += 2) {
      const coordinate = v[j + (axis === "x" ? 0 : 1)]!;
      const t = (coordinate - min) / span;
      // Smooth easing keeps the joining/base region almost unchanged.
      const u = Math.max(0, Math.min(1, atPositiveEnd ? t : 1 - t));
      const local = Math.max(0, (u - cutoff) / (1 - cutoff));
      const influence = profile === "tip" ? local ** 4 : profile === "balanced" ? local : local * local;
      const delta = influence * amount * (atPositiveEnd ? 1 : -1);
      const index = j + (axis === "x" ? 0 : 1);
      if (delta !== 0) {
        v[index] = coordinate + delta;
        if (v[index] !== coordinate) hasChange = true;
      }
    }
    return segment.cmd + v.map(serializeCoordinate).join(" ");
  }).join(" ");
  return hasChange && warped.length <= 500_000 && parseOutline(warped) ? warped : null;
}

/** Unit conversion lets the designer request an extension in canvas pixels. */
export function morphGlyphPixels(item: LetteringItem, direction: MorphDirection, pixels: number, profile: MorphProfile = "gradual", region: MorphRegion = "whole"): string | null {
  if (item.kind !== "outline" || !item.pathData || !Number.isFinite(pixels)) return null;
  const horizontal = direction === "left" || direction === "right";
  const axisScale = horizontal ? item.scaleX ?? 1 : item.scaleY ?? 1;
  if (!Number.isFinite(axisScale) || Math.abs(axisScale) < 0.01) return null;
  // Measure a font-unit vector using the same affine transform as rendering.
  // Remove translation to avoid cancellation for far-away artboard positions.
  const origin = { ...item, x: 0, y: 0 };
  const axis = glyphPointToWorld(origin, horizontal ? 1 : 0, horizontal ? 0 : 1);
  const pixelsPerUnit = Math.hypot(axis.x, axis.y);
  if (!Number.isFinite(pixelsPerUnit) || pixelsPerUnit <= 0) return null;
  const units = Math.max(-2000, Math.min(2000, pixels / pixelsPerUnit));
  return morphOutline(item.pathData, direction, units, profile, region);
}

export function letteringGroupBounds(items: LetteringItem[]): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const item of items) {
    const b = preciseGlyphBounds(item);
    if (!b) continue;
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width); maxY = Math.max(maxY, b.y + b.height);
  }
  if (![minX,minY,maxX,maxY].every(Number.isFinite)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Keep a recomposed variant on exactly the same visual center as its predecessor. */
export function centerLetteringAt(items: LetteringItem[], target: CoordinatePair): LetteringItem[] {
  const bounds = letteringGroupBounds(items);
  if (!bounds || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return items;
  const dx = target.x - (bounds.x + bounds.width / 2);
  const dy = target.y - (bounds.y + bounds.height / 2);
  return items.map((item) => ({ ...item, x: item.x + dx, y: item.y + dy }));
}

/** Local transverse expansion around the outline's geometric centerline.
 * This is a geometric width adjustment, not a typographic stroke offset.
 */
export function adjustOutlineRegionWidth(d: string, direction: MorphDirection, factor: number, region: MorphRegion = "outer-third"): string | null {
  if (!Number.isFinite(factor) || factor < 0.5 || factor > 1.5) return null;
  const segments = parseOutline(d), nodes = outlineNodes(d);
  if (!segments || !nodes.length) return null;
  if (factor === 1) return d;
  const horizontal = direction === "left" || direction === "right";
  const axis = horizontal ? "x" : "y", transverse = horizontal ? "y" : "x";
  let min = Infinity, max = -Infinity, acrossMin = Infinity, acrossMax = -Infinity;
  for (const n of nodes) {
    min = Math.min(min,n[axis]); max = Math.max(max,n[axis]);
    acrossMin = Math.min(acrossMin,n[transverse]); acrossMax = Math.max(acrossMax,n[transverse]);
  }
  const span = max - min, center = acrossMin/2 + acrossMax/2;
  if (!Number.isFinite(span) || span < 0.01) return null;
  const positive = direction === "right" || direction === "up";
  const cutoff = region === "outer-third" ? 2 / 3 : region === "outer-half" ? 0.5 : 0;
  const warped = segments.map(segment => {
    if (segment.cmd === "Z") return "Z";
    const v = [...segment.values];
    for (let i = 0; i < v.length; i += 2) {
      const a = i + (horizontal ? 0 : 1), b = i + (horizontal ? 1 : 0);
      const t = (v[a]! - min) / span;
      const u = Math.max(0, Math.min(1, ((positive ? t : 1 - t) - cutoff) / (1 - cutoff)));
      if (u === 0) continue; // preserve the protected joining region exactly
      const weight = u * u * (3 - 2 * u);
      v[b] = v[b]! + (v[b]! - center) * (factor - 1) * weight;
    }
    return segment.cmd + v.map(serializeCoordinate).join(" ");
  }).join(" ");
  return warped.length <= 500_000 && parseOutline(warped) ? warped : null;
}


type GlyphBounds = { x:number; y:number; width:number; height:number };
const boundsFields = ["pathData","x","y","size","rotation","scaleX","scaleY","skewX","skewY","unitsPerEm"] as const;
const boundsCache = new WeakMap<LetteringItem,{signature:unknown[];bounds:GlyphBounds|null}>();

/** Tight bounds of the transformed vector outline (not its control polygon).
 * Affine glyph transforms preserve the degree of quadratic/cubic Béziers.
 * Include endpoints and all internal roots of each coordinate derivative.
 */
export function preciseGlyphBounds(item: LetteringItem): { x:number; y:number; width:number; height:number } | null {
  if (item.kind !== "outline" || !item.pathData) return null;
  // Weak keys let old document/history snapshots be collected. Check every
  // geometry input even for callers that mutate an imported glyph in place.
  const signature=boundsFields.map(key=>item[key]);
  const cached=boundsCache.get(item);
  if(cached&&signature.every((value,i)=>Object.is(value,cached.signature[i])))
    return cached.bounds?{...cached.bounds}:null;
  const bounds=precisePathBounds(item.pathData,(x,y)=>glyphPointToWorld(item,x,y));
  boundsCache.set(item,{signature,bounds});
  // Callers own the returned bounds, not the cached record.
  return bounds?{...bounds}:null;
}

/** Tight bounds of an SVG outline under an affine coordinate mapping. */
export function precisePathBounds(path:string,world:(x:number,y:number)=>CoordinatePair): { x:number; y:number; width:number; height:number } | null {
  const segments = parseOutline(path);
  if (!segments?.length) return null;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const include=(p:CoordinatePair)=>{
    minX=Math.min(minX,p.x); maxX=Math.max(maxX,p.x);
    minY=Math.min(minY,p.y); maxY=Math.max(maxY,p.y);
  };
  const roots=(p:number[]):number[]=>{
    const [a,b,c,d]=p;
    if(a===undefined||b===undefined||c===undefined)return [];
    // Work with adjacent differences, not absolute positions. Normalizing
    // the derivative keeps tiny curves and translated glyphs well conditioned.
    const first=b-a,second=c-b,third=d===undefined?0:d-c;
    const scale=Math.max(Math.abs(first),Math.abs(second),Math.abs(third));
    if(!Number.isFinite(scale)||scale===0)return [];
    const u=first/scale,v=second/scale,w=third/scale;
    if(d===undefined) {
      const denominator=v-u;
      return denominator===0?[]:[-u/denominator];
    }
    const A=(w-v)-(v-u),B=2*(v-u),C=u;
    if(A===0)return B===0?[]:[-C/B];
    const disc=B*B-4*A*C;
    if(disc<0)return [];
    const s=Math.sqrt(disc);
    // Stable quadratic formula avoids cancellation of the smaller root.
    const q=-0.5*(B+(B>=0?s:-s));
    return q===0?[-B/(2*A)]:[q/A,C/q];
  };
  let cursor:CoordinatePair|null=null, origin:CoordinatePair|null=null;
  for(const seg of segments){
    const v=seg.values;
    if(seg.cmd==="Z"){ if(origin){cursor=origin;include(origin);} continue; }
    const points:CoordinatePair[]=[];
    for(let j=0;j<v.length;j+=2)points.push(world(v[j]!,v[j+1]!));
    if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
    const end=points.at(-1);
    if(!end)return null;
    if(seg.cmd==="M"){cursor=end;origin=end;include(end);continue;}
    if(!cursor)return null;
    include(cursor);include(end);
    if(seg.cmd==="Q"||seg.cmd==="C"){
      const controls=[cursor,...points];
      const times=[...roots(controls.map(p=>p.x)),...roots(controls.map(p=>p.y))];
      for(const t of times){
        if(!(t>0&&t<1))continue;
        let level=controls;
        while(level.length>1)level=level.slice(0,-1).map((p,i)=>({
          x:p.x+(level[i+1]!.x-p.x)*t,y:p.y+(level[i+1]!.y-p.y)*t,
        }));
        include(level[0]!);
      }
    }
    cursor=end;
  }
  if(![minX,minY,maxX,maxY].every(Number.isFinite))return null;
  return {x:minX,y:minY,width:maxX-minX,height:maxY-minY};
}


/** Bend a selectable geometric region transversely while keeping the protected region fixed.
 * This warps Bézier control points, not a true constant-width pen stroke.
 */
export function bendOutline(d: string, direction: MorphDirection, amount: number, region: MorphRegion = "outer-half"): string | null {
  if (!Number.isFinite(amount) || Math.abs(amount) > 5000) return null;
  const segments = parseOutline(d), nodes = outlineNodes(d);
  if (!segments || !nodes.length) return null;
  if (amount === 0) return d;
  const horizontal = direction === "right" || direction === "left";
  const positive = direction === "right" || direction === "up";
  const axis = horizontal ? "x" : "y";
  let min = Infinity, max = -Infinity;
  for (const n of nodes) { min = Math.min(min, n[axis]); max = Math.max(max, n[axis]); }
  const span = max - min;
  if (!Number.isFinite(span) || span < 0.01) return null;
  const displacement = Math.max(-span, Math.min(span, amount));
  const cutoff = region === "outer-third" ? 2 / 3 : region === "outer-half" ? 0.5 : 0;
  const warped = segments.map(segment => {
    if (segment.cmd === "Z") return "Z";
    const v = [...segment.values];
    for (let i = 0; i < v.length; i += 2) {
      const a = i + (horizontal ? 0 : 1), b = i + (horizontal ? 1 : 0);
      const t = (v[a]! - min) / span;
      const u = Math.max(0, Math.min(1, ((positive ? t : 1 - t) - cutoff) / (1 - cutoff)));
      if (u > 0) v[b] = v[b]! + displacement * u * u;
    }
    return segment.cmd + v.map(serializeCoordinate).join(" ");
  }).join(" ");
  return warped.length <= 500_000 && parseOutline(warped) ? warped : null;
}


export interface DeformRegionOptions {
  /** Displacement multiplier, clamped to 0..2. Default 1. */
  strength?: number | undefined;
  /**
   * Falloff exponent applied to the smoothstep weight, clamped to 0.25..4.
   * Above 1 concentrates the effect near the centre with a softer edge;
   * below 1 spreads it more evenly across the radius. Default 1.
   */
  falloff?: number | undefined;
}

/** Move a broad circular region of an outline with smooth falloff.
 * Coordinates and radius are in glyph-local font units. Outside points stay fixed.
 */
export function deformOutlineRegion(d: string, center: CoordinatePair, delta: CoordinatePair, radius: number, options: DeformRegionOptions = {}): string | null {
  if (![center.x, center.y, delta.x, delta.y, radius].every(Number.isFinite) || radius <= 0) return null;
  const segments = parseOutline(d);
  if (!segments?.length) return null;
  const strength = Number.isFinite(options.strength)
    ? Math.max(0, Math.min(2, options.strength!)) : 1;
  const falloff = Number.isFinite(options.falloff)
    ? Math.max(0.25, Math.min(4, options.falloff!)) : 1;
  if (strength === 0 || (delta.x === 0 && delta.y === 0)) return d;
  const effective = { x: delta.x * strength, y: delta.y * strength };
  // Limit the displacement relative to radius to reduce local foldover.
  const length = Math.hypot(effective.x, effective.y);
  if (!Number.isFinite(length)) return null;
  const scale = Math.min(1, radius * 0.5 / length);
  let changed = false;
  const warped = segments.map(segment => {
    if (segment.cmd === "Z") return "Z";
    const v = [...segment.values];
    for (let i = 0; i < v.length; i += 2) {
      const distance = Math.hypot(v[i]! - center.x, v[i + 1]! - center.y);
      if (distance >= radius) continue;
      const t = 1 - distance / radius;
      const smooth = t * t * (3 - 2 * t);
      const weight = Math.pow(smooth, falloff) * scale;
      v[i] = v[i]! + effective.x * weight;
      v[i + 1] = v[i + 1]! + effective.y * weight;
      changed = true;
    }
    return segment.cmd + v.map(serializeCoordinate).join(" ");
  }).join(" ");
  return !changed ? d : warped.length <= 500_000 && parseOutline(warped) ? warped : null;
}

export interface ThicknessOptions {
  /** Region centre in glyph-local font units. Omit for the whole glyph. */
  center?: CoordinatePair | undefined;
  /** Region radius in font units; omit/Infinity for the whole glyph. */
  radius?: number | undefined;
  /** Falloff exponent for the regional gradient, clamped to 0.25..4. */
  softness?: number | undefined;
}

/** Hard bound for one thickness edit, in glyph-local font units per side. */
export const MAX_THICKNESS_AMOUNT = 150;

type ThicknessRef = { segment: number; pair: number };
type ThicknessPoint = { point: CoordinatePair; refs: ThicknessRef[] };
type ThicknessContour = {
  points: ThicknessPoint[];
  polygon: CoordinatePair[];
  closed: boolean;
  area: number;
  minX: number; minY: number; maxX: number; maxY: number;
  depth: number;
};

const thicknessPointInPolygon = (point: CoordinatePair, polygon: CoordinatePair[]): boolean => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/**
 * True geometric glyph-thickness adjustment: every anchor and Bézier control
 * moves along the contour normal away from (positive amount) or toward
 * (negative amount) the filled material, so the result is editable vector
 * geometry — not an SVG stroke. Counter (hole) contours are detected by
 * nesting depth and move opposite to outer contours, and their movement is
 * capped relative to the counter size so a counter cannot collapse shut in
 * one edit. Miter factors are capped to limit spikes/self-intersection at
 * sharp corners. With a centre+radius the amount fades with a smoothstep
 * gradient, leaving points outside the radius exactly unchanged.
 */
export function adjustOutlineThickness(
  d: string,
  amountInFontUnits: number,
  options: ThicknessOptions = {},
): string | null {
  if (!Number.isFinite(amountInFontUnits)) return null;
  const segments = parseOutline(d);
  if (!segments?.length) return null;
  if (amountInFontUnits === 0) return d;
  const amount = Math.max(-MAX_THICKNESS_AMOUNT, Math.min(MAX_THICKNESS_AMOUNT, amountInFontUnits));
  const center = options.center;
  const radius = options.radius;
  const regional = !!center && radius !== undefined && Number.isFinite(radius);
  if (center && (!Number.isFinite(center.x) || !Number.isFinite(center.y))) return null;
  if (radius !== undefined && radius !== Infinity && (!Number.isFinite(radius) || radius <= 0)) return null;
  const softness = Number.isFinite(options.softness)
    ? Math.max(0.25, Math.min(4, options.softness!)) : 1;

  // Split into contours, keeping references back into the segment list and
  // a flattened polygon (curves sampled) for area/nesting decisions.
  const contours: ThicknessContour[] = [];
  let contour: ThicknessContour | null = null;
  let cursor: CoordinatePair | null = null;
  const sample = (points: CoordinatePair[]) => {
    for (let step = 1; step <= 8; step++) {
      const t = step / 8;
      let level = points;
      while (level.length > 1) {
        level = level.slice(0, -1).map((p, i) => ({
          x: p.x + (level[i + 1]!.x - p.x) * t,
          y: p.y + (level[i + 1]!.y - p.y) * t,
        }));
      }
      contour!.polygon.push(level[0]!);
    }
  };
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]!;
    if (segment.cmd === "Z") {
      if (contour) { contour.closed = true; contours.push(contour); contour = null; }
      continue;
    }
    const points: CoordinatePair[] = [];
    for (let pair = 0; pair < segment.values.length / 2; pair++) {
      points.push({ x: segment.values[pair * 2]!, y: segment.values[pair * 2 + 1]! });
    }
    if (segment.cmd === "M") {
      if (contour) contours.push(contour);
      contour = { points: [], polygon: [points[0]!], closed: false, area: 0,
        minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, depth: 0 };
      cursor = points[0]!;
    } else {
      if (!contour || !cursor) return null;
      sample([cursor, ...points]);
      cursor = points[points.length - 1]!;
    }
    for (let pair = 0; pair < points.length; pair++) {
      contour.points.push({ point: points[pair]!, refs: [{ segment: index, pair }] });
    }
  }
  if (contour) contours.push(contour);
  if (!contours.length || contours.some((c) => c.points.length < 2)) return null;

  for (const c of contours) {
    // A coincident closing anchor is the same point as the contour start:
    // merge its references so both copies move identically (no seam tear).
    if (c.closed && c.points.length > 2) {
      const first = c.points[0]!, last = c.points[c.points.length - 1]!;
      if (Math.hypot(last.point.x - first.point.x, last.point.y - first.point.y) < 0.001) {
        first.refs.push(...last.refs);
        c.points.pop();
      }
    }
    let area = 0;
    for (let i = 0, j = c.polygon.length - 1; i < c.polygon.length; j = i++) {
      const a = c.polygon[i]!, b = c.polygon[j]!;
      area += b.x * a.y - a.x * b.y;
      c.minX = Math.min(c.minX, a.x); c.maxX = Math.max(c.maxX, a.x);
      c.minY = Math.min(c.minY, a.y); c.maxY = Math.max(c.maxY, a.y);
    }
    c.area = area / 2;
  }
  for (const c of contours) {
    if (!c.closed) continue;
    const probe = c.polygon[0]!;
    c.depth = contours.filter((other) =>
      other !== c && other.closed && other.polygon.length > 2 &&
      thicknessPointInPolygon(probe, other.polygon)).length;
  }

  const values = segments.map((segment) => [...segment.values]);
  let changed = false;
  for (const c of contours) {
    const hole = c.depth % 2 === 1;
    const minDimension = Math.min(c.maxX - c.minX, c.maxY - c.minY);
    // Expanding an outer contour is unbounded (besides the global clamp);
    // every movement that could collapse a counter or a thin separate
    // contour (dot, kashida) is capped at 40% of its smaller dimension.
    const contourAmount = amount > 0 && !hole
      ? amount
      : Math.sign(amount) * Math.min(Math.abs(amount), Math.max(0, minDimension * 0.4));
    if (contourAmount === 0) continue;
    const orientation = c.area < 0 ? -1 : 1;
    const count = c.points.length;
    for (let i = 0; i < count; i++) {
      const { point, refs } = c.points[i]!;
      const prev = c.points[c.closed ? (i - 1 + count) % count : Math.max(0, i - 1)]!.point;
      const next = c.points[c.closed ? (i + 1) % count : Math.min(count - 1, i + 1)]!.point;
      // Bisector of the unit edge directions: a plain prev→next chord would
      // skew the normal toward the longer edge at unequal corners.
      const inX = point.x - prev.x, inY = point.y - prev.y;
      const outX = next.x - point.x, outY = next.y - point.y;
      const inLength = Math.hypot(inX, inY), outLength = Math.hypot(outX, outY);
      if (inLength < 1e-9 && outLength < 1e-9) continue;
      const ux = inLength > 1e-9 ? inX / inLength : outX / outLength;
      const uy = inLength > 1e-9 ? inY / inLength : outY / outLength;
      const vx = outLength > 1e-9 ? outX / outLength : ux;
      const vy = outLength > 1e-9 ? outY / outLength : uy;
      let tx = ux + vx, ty = uy + vy;
      if (Math.hypot(tx, ty) < 1e-6) { tx = ux; ty = uy; }
      const tangentLength = Math.hypot(tx, ty);
      if (!Number.isFinite(tangentLength) || tangentLength < 1e-9) continue;
      // Outward normal of the contour; holes move the opposite way so the
      // filled material thickens into the counter instead of away from it.
      const side = orientation * (hole ? -1 : 1);
      const nx = (ty / tangentLength) * side;
      const ny = (-tx / tangentLength) * side;
      // Capped miter keeps sharp corners pointed without long spikes.
      let miter = 1;
      if (inLength > 1e-9 && outLength > 1e-9) {
        const dot = Math.max(-1, Math.min(1, ux * vx + uy * vy));
        miter = Math.min(2, 1 / Math.max(0.5, Math.sqrt((1 + dot) / 2)));
      }
      let weight = 1;
      if (regional) {
        const distance = Math.hypot(point.x - center!.x, point.y - center!.y);
        if (distance >= radius!) continue;
        const t = 1 - distance / radius!;
        weight = Math.pow(t * t * (3 - 2 * t), softness);
      }
      const move = contourAmount * weight * miter;
      if (move === 0) continue;
      const x = point.x + nx * move, y = point.y + ny * move;
      if (!Number.isFinite(x) || !Number.isFinite(y) ||
          Math.abs(x) > 100_000 || Math.abs(y) > 100_000) return null;
      for (const ref of refs) {
        values[ref.segment]![ref.pair * 2] = x;
        values[ref.segment]![ref.pair * 2 + 1] = y;
      }
      changed = true;
    }
  }
  if (!changed) return d;
  const warped = segments.map((segment, index) =>
    segment.cmd === "Z" ? "Z" : segment.cmd + values[index]!.map(serializeCoordinate).join(" "),
  ).join(" ");
  return warped.length <= 500_000 && parseOutline(warped) ? warped : null;
}

/**
 * Map a screen-space drag to a thickness amount: dragging up/right thickens,
 * down/left thins. Screen pixels keep the gesture consistent across zoom,
 * glyph rotation and non-uniform scale.
 */
export function thicknessAmountFromDrag(
  startClient: CoordinatePair,
  currentClient: CoordinatePair,
): number {
  if (![startClient.x, startClient.y, currentClient.x, currentClient.y].every(Number.isFinite)) return 0;
  const amount = ((currentClient.x - startClient.x) - (currentClient.y - startClient.y)) * 0.35;
  return Math.max(-60, Math.min(80, amount));
}
