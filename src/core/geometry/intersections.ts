import {
  EPS,
  angleOf,
  arcContainsAngle,
  dist,
  normalize,
  pathSegments,
  pt,
  scale,
  sub,
} from "./math";
import type { ArcGeometry, CircleGeometry, Geometry, LineGeometry, PathGeometry, Point } from "./types";
import { lineCubicIntersections } from "./cubicLine";
import { circleCubicIntersections } from "./cubicCircle";
import { cubicCubicIntersections, type Cubic } from "./cubicPair";

const onSegment = (a: Point, b: Point, p: Point): boolean => {
  const minX = Math.min(a.x, b.x) - 1e-7;
  const maxX = Math.max(a.x, b.x) + 1e-7;
  const minY = Math.min(a.y, b.y) - 1e-7;
  const maxY = Math.max(a.y, b.y) + 1e-7;
  return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
};

export const lineLineIntersection = (l1: LineGeometry, l2: LineGeometry): Point[] => {
  const r = sub(l1.b, l1.a);
  const s = sub(l2.b, l2.a);
  const denom = r.x * s.y - r.y * s.x;
  if (Math.abs(denom) < EPS) return [];
  const qp = sub(l2.a, l1.a);
  const t = (qp.x * s.y - qp.y * s.x) / denom;
  const u = (qp.x * r.y - qp.y * r.x) / denom;
  if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return [];
  return [pt(l1.a.x + r.x * t, l1.a.y + r.y * t)];
};

export const lineCircleIntersection = (
  line: LineGeometry,
  circle: CircleGeometry,
): Point[] => {
  const d = sub(line.b, line.a);
  const f = sub(line.a, circle.center);
  const a = d.x * d.x + d.y * d.y;
  if (a < EPS) return [];
  const b = 2 * (f.x * d.x + f.y * d.y);
  const c = f.x * f.x + f.y * f.y - circle.radius * circle.radius;
  const disc = b * b - 4 * a * c;
  if (disc < -1e-9) return [];
  const sq = Math.sqrt(Math.max(0, disc));
  const ts = disc < 1e-9 ? [-b / (2 * a)] : [(-b - sq) / (2 * a), (-b + sq) / (2 * a)];
  return ts
    .filter((t) => t >= -1e-7 && t <= 1 + 1e-7)
    .map((t) => pt(line.a.x + d.x * t, line.a.y + d.y * t));
};

export const circleCircleIntersection = (
  c1: CircleGeometry,
  c2: CircleGeometry,
): Point[] => {
  const d = dist(c1.center, c2.center);
  if (d < EPS) return [];
  if (d > c1.radius + c2.radius + 1e-9) return [];
  if (d < Math.abs(c1.radius - c2.radius) - 1e-9) return [];
  const a = (c1.radius * c1.radius - c2.radius * c2.radius + d * d) / (2 * d);
  const h2 = c1.radius * c1.radius - a * a;
  const h = Math.sqrt(Math.max(0, h2));
  const dir = normalize(sub(c2.center, c1.center));
  const base = pt(c1.center.x + dir.x * a, c1.center.y + dir.y * a);
  if (h < 1e-7) return [base];
  const perp = pt(-dir.y, dir.x);
  return [
    pt(base.x + perp.x * h, base.y + perp.y * h),
    pt(base.x - perp.x * h, base.y - perp.y * h),
  ];
};

const asCircle = (g: CircleGeometry | ArcGeometry): CircleGeometry => ({
  kind: "circle",
  center: g.center,
  radius: g.radius,
});

const keepOnArc = (g: Geometry, points: Point[]): Point[] => {
  if (g.kind !== "arc") return points;
  return points.filter((p) => arcContainsAngle(g, angleOf(g.center, p)));
};

/** Preserve outer edge order, including the curved two-anchor return edge. */
function intersectPrimitivePath(primitive:LineGeometry|CircleGeometry|ArcGeometry,path:PathGeometry,primitiveFirst:boolean):Point[]{
  const edges=pathSegments(path.points,path.closed);
  if(path.closed&&path.points.length===2&&path.cubicSegments?.[1]){
    edges.push([path.points[1]!,path.points[0]!]);
  }
  const out:Point[]=[];
  const straight=(a:Point,b:Point)=>{
    const edge:LineGeometry={kind:"line",a,b};
    return primitive.kind==="line"
      ? (primitiveFirst?lineLineIntersection(primitive,edge):lineLineIntersection(edge,primitive))
      : keepOnArc(primitive,lineCircleIntersection(edge,asCircle(primitive)));
  };
  for(let i=0;i<edges.length;i++){
    const [a,b]=edges[i]!;
    const control=path.cubicSegments?.[i];
    const hits=control&&[control.control1?.x,control.control1?.y,control.control2?.x,control.control2?.y].every(Number.isFinite)
      ? (primitive.kind==="line" ? lineCubicIntersections(primitive,a,control,b)
        : keepOnArc(primitive,circleCubicIntersections(asCircle(primitive),a,control,b)))
      : straight(a,b);
    for(const point of hits)out.push(point);
  }
  if(path.closed)for(const ring of path.holes??[]){
    if(ring.length<3)continue;
    for(const [a,b] of pathSegments(ring,true))for(const point of straight(a,b))out.push(point);
  }
  return out;
}

type PathEdge = { line:LineGeometry; cubic?:Cubic };
function pathEdges(path:PathGeometry):PathEdge[]{
  const edges=pathSegments(path.points,path.closed);
  if(path.closed&&path.points.length===2&&path.cubicSegments?.[1]){
    edges.push([path.points[1]!,path.points[0]!]);
  }
  const out=edges.map(([a,b],i):PathEdge=>{
    const line:LineGeometry={kind:"line",a,b};
    const c=path.cubicSegments?.[i];
    return c&&[c.control1?.x,c.control1?.y,c.control2?.x,c.control2?.y].every(Number.isFinite)
      ? {line,cubic:[a,c.control1,c.control2,b]} : {line};
  });
  if(path.closed)for(const ring of path.holes??[]){
    if(ring.length<3)continue;
    for(const [a,b] of pathSegments(ring,true))out.push({line:{kind:"line",a,b}});
  }
  return out;
}
function intersectPathEdges(a:PathEdge,b:PathEdge):Point[]{
  if(a.cubic&&b.cubic)return cubicCubicIntersections(a.cubic,b.cubic);
  if(a.cubic){
    const [start,control1,control2,end]=a.cubic;
    return lineCubicIntersections(b.line,start,{control1,control2},end);
  }
  if(b.cubic){
    const [start,control1,control2,end]=b.cubic;
    return lineCubicIntersections(a.line,start,{control1,control2},end);
  }
  return lineLineIntersection(a.line,b.line);
}

/** Intersections between any two supported primitives, filtered to real spans. */
export const intersectGeometry = (g1: Geometry, g2: Geometry): Point[] => {
  if(g1.kind!=="path"&&g2.kind==="path")return intersectPrimitivePath(g1,g2,true);
  if(g1.kind==="path"&&g2.kind!=="path")return intersectPrimitivePath(g2,g1,false);
  if(g1.kind==="path"&&g2.kind==="path"){
    const first=pathEdges(g1),second=pathEdges(g2),out:Point[]=[];
    for(const a of first)for(const b of second)for(const point of intersectPathEdges(a,b))out.push(point);
    return out;
  }
  // Exhaustive path handling above; retain a narrowing guard for primitives.
  if(g1.kind==="path"||g2.kind==="path")return [];

  const raw = ((): Point[] => {
    if (g1.kind === "line" && g2.kind === "line") return lineLineIntersection(g1, g2);
    if (g1.kind === "line" && g2.kind !== "line") return lineCircleIntersection(g1, asCircle(g2));
    if (g2.kind === "line" && g1.kind !== "line") return lineCircleIntersection(g2, asCircle(g1));
    if (g1.kind === "line" || g2.kind === "line") return [];
    return circleCircleIntersection(asCircle(g1), asCircle(g2));
  })();

  return keepOnArc(g2, keepOnArc(g1, raw));
};

/** Tangent points on a circle as seen from an external point. */
export const tangentPointsFromPoint = (
  circle: CircleGeometry,
  from: Point,
): Point[] => {
  const d = dist(from, circle.center);
  if (d <= circle.radius + 1e-9) return [];
  const a = (circle.radius * circle.radius) / d;
  const h = Math.sqrt(Math.max(0, circle.radius * circle.radius - a * a));
  const dir = normalize(sub(from, circle.center));
  const perp = pt(-dir.y, dir.x);
  const base = pt(circle.center.x + dir.x * a, circle.center.y + dir.y * a);
  return [
    pt(base.x + perp.x * h, base.y + perp.y * h),
    pt(base.x - perp.x * h, base.y - perp.y * h),
  ];
};

export const offsetAlong = (from: Point, dir: Point, amount: number): Point => {
  const n = normalize(dir);
  return pt(from.x + n.x * amount, from.y + n.y * amount);
};

export const midOfPoints = (points: Point[]): Point =>
  points.length === 0
    ? pt(0, 0)
    : scale(
        points.reduce((acc, p) => pt(acc.x + p.x, acc.y + p.y), pt(0, 0)),
        1 / points.length,
      );
