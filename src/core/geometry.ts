import { GeometryValidation, Point } from '../types';

const EPS = 1e-6;

export function dist(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

export function signedArea(pts: Point[]): number {
  if (pts.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    area += p1.x * p2.y - p2.x * p1.y;
  }
  return area * 0.5;
}

export function ensureCCW(pts: Point[]): Point[] {
  return signedArea(pts) < 0 ? [...pts].reverse() : [...pts];
}

export function ensureCW(pts: Point[]): Point[] {
  return signedArea(pts) > 0 ? [...pts].reverse() : [...pts];
}

export function computeBounds(contours: Point[][]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  w: number;
  h: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of contours) {
    for (const p of c) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, w: 0, h: 0 };
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    w: maxX - minX,
    h: maxY - minY,
  };
}

export function pointInPolygon(pt: Point, poly: Point[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function removeDuplicatePoints(pts: Point[], tol = 1e-4): { points: Point[]; removed: number } {
  if (pts.length === 0) return { points: [], removed: 0 };
  const out: Point[] = [pts[0]];
  let removed = 0;
  for (let i = 1; i < pts.length; i++) {
    if (dist(pts[i], out[out.length - 1]) > tol) {
      out.push(pts[i]);
    } else {
      removed++;
    }
  }
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= tol) {
    out.pop();
    removed++;
  }
  return { points: out, removed };
}

export function mergeCollinearPoints(pts: Point[], crossTol = 1e-3): { points: Point[]; merged: number } {
  if (pts.length < 3) return { points: [...pts], merged: 0 };
  const out: Point[] = [];
  let merged = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < EPS || l2 < EPS) {
      merged++;
      continue;
    }
    const sinAngle = Math.abs(v1x * v2y - v1y * v2x) / (l1 * l2);
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (sinAngle < crossTol && dot > 0) {
      merged++;
      continue;
    }
    out.push(curr);
  }
  return { points: out, merged };
}

export function pruneTinySegments(pts: Point[], minSeg = 0.08): { points: Point[]; removed: number } {
  if (pts.length < 4) return { points: [...pts], removed: 0 };
  const out: Point[] = [pts[0]];
  let removed = 0;
  for (let i = 1; i < pts.length; i++) {
    if (dist(pts[i], out[out.length - 1]) >= minSeg) {
      out.push(pts[i]);
    } else {
      removed++;
    }
  }
  if (out.length > 3 && dist(out[0], out[out.length - 1]) < minSeg) {
    out.pop();
    removed++;
  }
  return { points: out, removed };
}

function orient2d(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsProperlyIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  // Bounding box check first
  if (
    Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - EPS ||
    Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - EPS ||
    Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - EPS ||
    Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - EPS
  ) {
    return false;
  }

  const o1 = orient2d(a1, a2, b1);
  const o2 = orient2d(a1, a2, b2);
  const o3 = orient2d(b1, b2, a1);
  const o4 = orient2d(b1, b2, a2);

  return (
    ((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
    ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))
  );
}

export function detectSelfIntersections(contour: Point[]): Array<[number, number]> {
  const n = contour.length;
  if (n < 4) return [];
  const hits: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a1 = contour[i];
    const a2 = contour[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent wraparound edges
      const b1 = contour[j];
      const b2 = contour[(j + 1) % n];
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        hits.push([i, j]);
      }
    }
  }
  return hits;
}

/**
 * Performs 2-opt segment untangling on simple self-intersections.
 */
export function repairSelfIntersections(contour: Point[], maxPasses = 4): Point[] {
  let pts = [...contour];
  const n = pts.length;
  if (n < 4) return pts;

  for (let pass = 0; pass < maxPasses; pass++) {
    const hits = detectSelfIntersections(pts);
    if (hits.length === 0) break;

    let changed = false;
    for (const [i, j] of hits) {
      if (j - i >= 2 && j < pts.length) {
        // Reverse sub-array [i+1 .. j] to uncross edges (i, i+1) and (j, j+1)
        const middle = pts.slice(i + 1, j + 1).reverse();
        pts = [...pts.slice(0, i + 1), ...middle, ...pts.slice(j + 1)];
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return pts;
}

export function cleanContour(
  contour: Point[],
  minSegment = 0.08,
): {
  points: Point[];
  duplicatePointsRemoved: number;
  collinearPointsMerged: number;
  smallSegmentsRemoved: number;
  selfIntersectionCount: number;
} {
  const dedup = removeDuplicatePoints(contour, 1e-4);
  const collinear = mergeCollinearPoints(dedup.points, 5e-4);
  const pruned = pruneTinySegments(collinear.points, minSegment);
  let pts = pruned.points;

  let hits = detectSelfIntersections(pts);
  if (hits.length > 0) {
    pts = repairSelfIntersections(pts, 36);
    hits = detectSelfIntersections(pts);
  }

  return {
    points: pts,
    duplicatePointsRemoved: dedup.removed,
    collinearPointsMerged: collinear.merged,
    smallSegmentsRemoved: pruned.removed,
    selfIntersectionCount: hits.length,
  };
}

export function cleanContours(
  contours: Point[][],
  minSegment = 0.08,
  minFeatureThresholdMm = 1,
  targetSizeMm = 100,
): {
  contours: Point[][];
  validation: GeometryValidation;
} {
  let duplicatePointsRemoved = 0;
  let collinearPointsMerged = 0;
  let smallSegmentsRemoved = 0;
  let selfIntersectionCount = 0;

  const cleaned: Point[][] = [];
  for (const c of contours) {
    if (c.length < 3) continue;
    const res = cleanContour(c, minSegment);
    duplicatePointsRemoved += res.duplicatePointsRemoved;
    collinearPointsMerged += res.collinearPointsMerged;
    smallSegmentsRemoved += res.smallSegmentsRemoved;
    selfIntersectionCount += res.selfIntersectionCount;
    if (res.points.length >= 3 && Math.abs(signedArea(res.points)) > 1e-2) {
      cleaned.push(res.points);
    }
  }

  const bounds = computeBounds(cleaned);
  const maxDim = Math.max(bounds.w, bounds.h, 1e-6);
  const scaleToMm = targetSizeMm / maxDim;

  const minSegRaw = computeMinEdgeLength(cleaned);
  const minFeatureActualMm = minSegRaw * scaleToMm;
  const isClosed = cleaned.length > 0 && cleaned.every((c) => c.length >= 3);
  const hasSelfIntersection = selfIntersectionCount > 0;
  const minFeatureOk = minFeatureActualMm >= minFeatureThresholdMm * 0.65;

  const warnings: string[] = [];
  if (!isClosed) {
    warnings.push('存在未闭合或无效轮廓路径');
  }
  if (hasSelfIntersection) {
    warnings.push(`检测到 ${selfIntersectionCount} 处路径自交，建议减小噪声强度`);
  }
  if (!minFeatureOk) {
    warnings.push(
      `最小特征 ${minFeatureActualMm.toFixed(2)}mm 低于阈值 ${(minFeatureThresholdMm * 0.65).toFixed(2)}mm`,
    );
  }

  return {
    contours: cleaned,
    validation: {
      isClosed,
      hasSelfIntersection,
      selfIntersectionCount,
      minFeatureActualMm,
      minFeatureOk,
      smallSegmentsRemoved,
      duplicatePointsRemoved,
      collinearPointsMerged,
      warnings,
    },
  };
}

export function computeMinEdgeLength(contours: Point[][]): number {
  let minLen = Infinity;
  for (const c of contours) {
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const l = dist(c[i], c[(i + 1) % n]);
      if (l > 1e-6 && l < minLen) {
        minLen = l;
      }
    }
  }
  return Number.isFinite(minLen) ? minLen : 0;
}

/**
 * Exact 2D Planar Subdivision Boolean Union for CCW simple polygons.
 * Handles overlapping branches, collinear seams, and enclosed holes cleanly.
 */
export function unionPolygons(rawPolygons: Point[][]): Point[][] {
  const polygons = rawPolygons
    .map((p) => removeDuplicatePoints(p, 1e-4).points)
    .filter((p) => p.length >= 3 && Math.abs(signedArea(p)) > 1e-3)
    .map((p) => ensureCCW(p));

  if (polygons.length === 0) return [];
  if (polygons.length === 1) return [polygons[0]];

  // Collect all edges with bounding boxes
  interface Seg {
    polyIdx: number;
    a: Point;
    b: Point;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    splits: number[];
  }

  const segs: Seg[] = [];
  const polyBoxes = polygons.map((poly) => {
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, maxX, minY, maxY };
  });

  for (let pIdx = 0; pIdx < polygons.length; pIdx++) {
    const poly = polygons[pIdx];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (dist(a, b) < 1e-5) continue;
      segs.push({
        polyIdx: pIdx,
        a,
        b,
        minX: Math.min(a.x, b.x),
        maxX: Math.max(a.x, b.x),
        minY: Math.min(a.y, b.y),
        maxY: Math.max(a.y, b.y),
        splits: [0, 1],
      });
    }
  }

  // Sort segments by minX for fast sweep-and-prune intersection
  segs.sort((a, b) => a.minX - b.minX);

  // Pairwise segment intersection + collinear overlap splitting
  for (let i = 0; i < segs.length; i++) {
    const s1 = segs[i];
    const d1x = s1.b.x - s1.a.x;
    const d1y = s1.b.y - s1.a.y;
    const len1Sq = d1x * d1x + d1y * d1y;

    for (let j = i + 1; j < segs.length; j++) {
      const s2 = segs[j];
      if (s2.minX > s1.maxX + 1e-5) break;
      if (s1.polyIdx === s2.polyIdx) continue;
      if (s1.maxY < s2.minY - 1e-5 || s2.maxY < s1.minY - 1e-5) {
        continue;
      }

      const d2x = s2.b.x - s2.a.x;
      const d2y = s2.b.y - s2.a.y;
      const denom = d1x * d2y - d1y * d2x;
      const rx = s2.a.x - s1.a.x;
      const ry = s2.a.y - s1.a.y;

      if (Math.abs(denom) > 1e-8) {
        const t = (rx * d2y - ry * d2x) / denom;
        const u = (rx * d1y - ry * d1x) / denom;
        if (t >= -1e-5 && t <= 1 + 1e-5 && u >= -1e-5 && u <= 1 + 1e-5) {
          const tc = Math.max(0, Math.min(1, t));
          const uc = Math.max(0, Math.min(1, u));
          if (tc > 1e-5 && tc < 1 - 1e-5) s1.splits.push(tc);
          if (uc > 1e-5 && uc < 1 - 1e-5) s2.splits.push(uc);
        }
      } else {
        // Check if collinear
        const cross = Math.abs(rx * d1y - ry * d1x);
        if (cross < 1e-4 * Math.sqrt(len1Sq)) {
          const len2Sq = d2x * d2x + d2y * d2y;
          const tA = (rx * d1x + ry * d1y) / len1Sq;
          const tB = ((s2.b.x - s1.a.x) * d1x + (s2.b.y - s1.a.y) * d1y) / len1Sq;
          if (tA > 1e-5 && tA < 1 - 1e-5) s1.splits.push(tA);
          if (tB > 1e-5 && tB < 1 - 1e-5) s1.splits.push(tB);

          const uA = ((-rx) * d2x + (-ry) * d2y) / len2Sq;
          const uB = ((s1.b.x - s2.a.x) * d2x + (s1.b.y - s2.a.y) * d2y) / len2Sq;
          if (uA > 1e-5 && uA < 1 - 1e-5) s2.splits.push(uA);
          if (uB > 1e-5 && uB < 1 - 1e-5) s2.splits.push(uB);
        }
      }
    }
  }

  // Helper to test if point is inside union of polygons (excluding own polygon if needed)
  const insideAnyPoly = (pt: Point): boolean => {
    for (let k = 0; k < polygons.length; k++) {
      const box = polyBoxes[k];
      if (pt.x < box.minX - 1e-6 || pt.x > box.maxX + 1e-6 || pt.y < box.minY - 1e-6 || pt.y > box.maxY + 1e-6) {
        continue;
      }
      if (pointInPolygon(pt, polygons[k])) {
        return true;
      }
    }
    return false;
  };

  // Quantize vertices to a fine grid for robust topology stitching
  const SNAP = 10000;
  const snapVal = (v: number): number => Math.round(v * SNAP) / SNAP;
  const snapPt = (p: Point): Point => ({
    x: snapVal(p.x),
    y: snapVal(p.y),
  });
  const ptKey = (p: Point): string => `${Math.round(p.x * SNAP)},${Math.round(p.y * SNAP)}`;

  interface HalfEdge {
    a: Point;
    b: Point;
    aKey: string;
    bKey: string;
    angle: number;
    used: boolean;
  }

  const keptEdgeMap = new Map<string, HalfEdge>();

  for (const s of segs) {
    s.splits.sort((x, y) => x - y);
    const segTotalLen = dist(s.a, s.b);
    const minTDelta = Math.max(1e-5, 2e-4 / Math.max(1e-3, segTotalLen));
    const uniqueT: number[] = [0];
    for (let i = 1; i < s.splits.length - 1; i++) {
      if (s.splits[i] - uniqueT[uniqueT.length - 1] > minTDelta && 1 - s.splits[i] > minTDelta) {
        uniqueT.push(s.splits[i]);
      }
    }
    uniqueT.push(1);

    for (let i = 0; i < uniqueT.length - 1; i++) {
      const t0 = uniqueT[i];
      const t1 = uniqueT[i + 1];
      const a = snapPt({ x: s.a.x + (s.b.x - s.a.x) * t0, y: s.a.y + (s.b.y - s.a.y) * t0 });
      const b = snapPt({ x: s.a.x + (s.b.x - s.a.x) * t1, y: s.a.y + (s.b.y - s.a.y) * t1 });
      const aKey = ptKey(a);
      const bKey = ptKey(b);
      if (aKey === bKey) continue;

      const segLen = dist(a, b);
      if (segLen < 1e-4) continue;

      const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
      const dx = (b.x - a.x) / segLen;
      const dy = (b.y - a.y) / segLen;
      // For CCW polygon, interior is to the LEFT (-dy, dx), exterior is to the RIGHT (dy, -dx)
      const eps = Math.min(2e-3, Math.max(2e-4, segLen * 0.1));
      const rightPt = { x: mid.x + dy * eps, y: mid.y - dx * eps };
      const leftPt = { x: mid.x - dy * eps, y: mid.y + dx * eps };

      const rightIn = insideAnyPoly(rightPt);
      const leftIn = insideAnyPoly(leftPt);

      if (!rightIn && leftIn) {
        const dirKey = `${aKey}->${bKey}`;
        if (!keptEdgeMap.has(dirKey)) {
          keptEdgeMap.set(dirKey, {
            a,
            b,
            aKey,
            bKey,
            angle: Math.atan2(b.y - a.y, b.x - a.x),
            used: false,
          });
        }
      }
    }
  }

  // Build adjacency map
  const outgoing = new Map<string, HalfEdge[]>();
  const allEdges = Array.from(keptEdgeMap.values());
  for (const edge of allEdges) {
    const list = outgoing.get(edge.aKey);
    if (list) list.push(edge);
    else outgoing.set(edge.aKey, [edge]);
  }

  const result: Point[][] = [];
  const TWO_PI = Math.PI * 2;

  for (const startEdge of allEdges) {
    if (startEdge.used) continue;

    const loop: Point[] = [];
    let current: HalfEdge | undefined = startEdge;
    let closedProperly = false;
    let safety = 0;

    while (current && !current.used && safety < allEdges.length + 5) {
      current.used = true;
      loop.push(current.a);
      const nextKey: string = current.bKey;
      if (nextKey === startEdge.aKey) {
        closedProperly = true;
        break;
      }

      const candidates: HalfEdge[] | undefined = outgoing.get(nextKey)?.filter((e) => !e.used);
      if (!candidates || candidates.length === 0) {
        break;
      }

      if (candidates.length === 1) {
        current = candidates[0];
      } else {
        // Choose sharpest right turn (keeps simple non-crossing outer/hole boundaries)
        const inAngle = current.angle;
        let best = candidates[0];
        let bestTurn = Infinity;
        for (const cand of candidates) {
          let diff = (inAngle + Math.PI - cand.angle) % TWO_PI;
          if (diff <= 1e-6) diff += TWO_PI;
          if (diff < bestTurn) {
            bestTurn = diff;
            best = cand;
          }
        }
        current = best;
      }
      safety++;
    }

    if (closedProperly && loop.length >= 3 && Math.abs(signedArea(loop)) > 1e-2) {
      result.push(loop);
    }
  }

  return result;
}

/**
 * Offsets a simple closed contour along vertex angle bisectors (with miter limit)
 * for kerf compensation. Positive delta expands CCW outer contours outward.
 */
export function offsetContour(contour: Point[], delta: number): Point[] {
  if (Math.abs(delta) < 1e-6 || contour.length < 3) return [...contour];
  const n = contour.length;
  const out: Point[] = [];
  const miterLimit = Math.abs(delta) * 2.5;

  for (let i = 0; i < n; i++) {
    const prev = contour[(i - 1 + n) % n];
    const curr = contour[i];
    const next = contour[(i + 1) % n];

    const e1x = curr.x - prev.x;
    const e1y = curr.y - prev.y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const n1x = e1y / l1; // outward right normal for CCW
    const n1y = -e1x / l1;

    const e2x = next.x - curr.x;
    const e2y = next.y - curr.y;
    const l2 = Math.hypot(e2x, e2y) || 1;
    const n2x = e2y / l2;
    const n2y = -e2x / l2;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    const blen = Math.hypot(bx, by);
    if (blen < 1e-5) {
      out.push({ x: curr.x + n1x * delta, y: curr.y + n1y * delta });
      continue;
    }
    bx /= blen;
    by /= blen;

    const cosHalf = Math.max(0.25, bx * n1x + by * n1y);
    let offsetDist = delta / cosHalf;
    if (Math.abs(offsetDist) > miterLimit) {
      offsetDist = Math.sign(offsetDist) * miterLimit;
    }

    out.push({
      x: curr.x + bx * offsetDist,
      y: curr.y + by * offsetDist,
    });
  }

  return out;
}

export function deduplicateContours(contours: Point[][], tol = 1e-2): Point[][] {
  const unique: Point[][] = [];
  const signatures = new Set<string>();

  for (const c of contours) {
    if (c.length < 3) continue;
    const area = Math.abs(signedArea(c));
    if (area < 1e-3) continue;
    const b = computeBounds([c]);
    const sig = `${Math.round(area / tol)}_${Math.round(b.minX / tol)}_${Math.round(b.maxX / tol)}_${Math.round(b.minY / tol)}_${Math.round(b.maxY / tol)}`;
    if (!signatures.has(sig)) {
      signatures.add(sig);
      unique.push(c);
    }
  }
  return unique;
}

export interface ExportPreparedLayer {
  layerIndex: number;
  rotationDeg: number;
  contours: Point[][];
}

export interface ExportPreparationResult {
  layers: ExportPreparedLayer[];
  totalPathCount: number;
  boundsMm: { minX: number; maxX: number; minY: number; maxY: number; w: number; h: number };
  validation: GeometryValidation;
  removedSmallContours: number;
}

export function prepareContoursForExport(
  rawContours: Point[][],
  rawBounds: { w: number; h: number },
  targetSizeMm: number,
  kerfMm: number,
  minFeatureMm: number,
  layerCount: number,
  layerRotationDeg: number,
): ExportPreparationResult {
  const maxDim = Math.max(rawBounds.w, rawBounds.h, 1e-6);
  const scale = targetSizeMm / maxDim;
  const deduped = deduplicateContours(rawContours);

  // Scale to mm centered around (0, 0)
  const centerX = rawContours.reduce((acc, c) => acc + c.reduce((s, p) => s + p.x, 0) / c.length, 0) / Math.max(1, rawContours.length);
  const centerY = rawContours.reduce((acc, c) => acc + c.reduce((s, p) => s + p.y, 0) / c.length, 0) / Math.max(1, rawContours.length);

  // Determine outer vs inner hole winding by signed area
  const scaledAndKerfed: Point[][] = [];
  let removedSmallContours = 0;

  for (const c of deduped) {
    const scaled = c.map((p) => ({
      x: (p.x - centerX) * scale,
      y: (p.y - centerY) * scale,
    }));

    // Check bounding box size against minFeatureMm
    const b = computeBounds([scaled]);
    if (Math.max(b.w, b.h) < minFeatureMm) {
      removedSmallContours++;
      continue;
    }

    const area = signedArea(scaled);
    const isOuter = area >= 0;
    const kerfDelta = isOuter ? kerfMm * 0.5 : -kerfMm * 0.5;
    const compensated = kerfMm > 1e-4 ? offsetContour(scaled, kerfDelta) : scaled;
    const cleaned = cleanContour(compensated, Math.max(0.05, minFeatureMm * 0.15));
    if (cleaned.points.length >= 3 && Math.abs(signedArea(cleaned.points)) > 1e-3) {
      scaledAndKerfed.push(cleaned.points);
    }
  }

  // Replicate across layers with layerRotationDeg
  const layers: ExportPreparedLayer[] = [];
  const totalLayers = Math.max(1, Math.min(5, Math.round(layerCount)));
  const allContoursForValidation: Point[][] = [];

  for (let l = 0; l < totalLayers; l++) {
    const angleDeg = l * layerRotationDeg;
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const layerContours = scaledAndKerfed.map((c) =>
      c.map((p) => ({
        x: p.x * cos - p.y * sin,
        y: p.x * sin + p.y * cos,
      })),
    );
    layers.push({
      layerIndex: l + 1,
      rotationDeg: angleDeg,
      contours: layerContours,
    });
    allContoursForValidation.push(...layerContours);
  }

  // Run final validation on prepared mm contours
  let selfIntersectionCount = 0;
  for (const c of allContoursForValidation) {
    selfIntersectionCount += detectSelfIntersections(c).length;
  }
  const minFeatureActualMm = computeMinEdgeLength(allContoursForValidation);
  const isClosed = allContoursForValidation.length > 0 && allContoursForValidation.every((c) => c.length >= 3);
  const hasSelfIntersection = selfIntersectionCount > 0;
  const minFeatureOk = minFeatureActualMm >= minFeatureMm * 0.5;

  const warnings: string[] = [];
  if (!isClosed) warnings.push('未检测到有效的闭合切割路径');
  if (hasSelfIntersection) warnings.push(`存在 ${selfIntersectionCount} 处路径自交`);
  if (removedSmallContours > 0) warnings.push(`已自动剔除 ${removedSmallContours} 个小于最小特征尺寸的碎片`);
  if (!minFeatureOk) warnings.push(`最小特征边长 ${minFeatureActualMm.toFixed(2)}mm 偏小`);

  return {
    layers,
    totalPathCount: allContoursForValidation.length,
    boundsMm: computeBounds(allContoursForValidation),
    removedSmallContours,
    validation: {
      isClosed,
      hasSelfIntersection,
      selfIntersectionCount,
      minFeatureActualMm,
      minFeatureOk,
      smallSegmentsRemoved: removedSmallContours,
      duplicatePointsRemoved: 0,
      collinearPointsMerged: 0,
      warnings,
    },
  };
}
