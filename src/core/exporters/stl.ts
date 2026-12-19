import { Point, SnowflakeParams } from '../../types';
import {
  ensureCCW,
  ExportPreparationResult,
  pointInPolygon,
  prepareContoursForExport,
  signedArea,
} from '../geometry';

interface Tri3D {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
}

function pointInTri2D(p: Point, a: Point, b: Point, c: Point): boolean {
  const c1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const c2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
  const c3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
  return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
}

/**
 * Bridges a CW hole polygon into a CCW outer polygon along a horizontal/visible bridge edge.
 */
function bridgeHole(outer: Point[], hole: Point[]): Point[] {
  // Find rightmost vertex in hole
  let hIdx = 0;
  for (let i = 1; i < hole.length; i++) {
    if (hole[i].x > hole[hIdx].x) hIdx = i;
  }
  const hp = hole[hIdx];

  // Find closest visible vertex on outer polygon to the right (or nearest overall)
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < outer.length; i++) {
    const op = outer[i];
    const d = Math.hypot(op.x - hp.x, op.y - hp.y);
    const weight = op.x >= hp.x ? d : d * 4;
    if (weight < bestDist) {
      bestDist = weight;
      bestIdx = i;
    }
  }

  const merged: Point[] = [];
  for (let i = 0; i <= bestIdx; i++) {
    merged.push(outer[i]);
  }
  for (let k = 0; k < hole.length; k++) {
    merged.push(hole[(hIdx + k) % hole.length]);
  }
  merged.push(hole[hIdx]);
  for (let i = bestIdx; i < outer.length; i++) {
    merged.push(outer[i]);
  }
  return merged;
}

/**
 * Ear-clipping triangulation for a simple CCW 2D polygon.
 */
function triangulateCCW(poly: Point[]): Array<[Point, Point, Point]> {
  const pts = [...poly];
  const tris: Array<[Point, Point, Point]> = [];
  if (pts.length < 3) return tris;

  let guard = 0;
  const maxIter = pts.length * pts.length + 20;

  while (pts.length > 3 && guard < maxIter) {
    guard++;
    const n = pts.length;
    let earFound = false;

    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];

      const cross = (curr.x - prev.x) * (next.y - prev.y) - (curr.y - prev.y) * (next.x - prev.x);
      if (cross <= 1e-8) continue; // reflex or collinear

      let containsAny = false;
      for (let j = 0; j < n; j++) {
        if (j === (i - 1 + n) % n || j === i || j === (i + 1) % n) continue;
        if (pointInTri2D(pts[j], prev, curr, next)) {
          containsAny = true;
          break;
        }
      }

      if (!containsAny) {
        tris.push([prev, curr, next]);
        pts.splice(i, 1);
        earFound = true;
        break;
      }
    }

    if (!earFound) {
      // Degenerate vertex fallback: drop most nearly collinear point
      let minCross = Infinity;
      let dropIdx = 0;
      for (let i = 0; i < n; i++) {
        const prev = pts[(i - 1 + n) % n];
        const curr = pts[i];
        const next = pts[(i + 1) % n];
        const c = Math.abs((curr.x - prev.x) * (next.y - prev.y) - (curr.y - prev.y) * (next.x - prev.x));
        if (c < minCross) {
          minCross = c;
          dropIdx = i;
        }
      }
      pts.splice(dropIdx, 1);
    }
  }

  if (pts.length === 3) {
    tris.push([pts[0], pts[1], pts[2]]);
  }
  return tris;
}

function extrudeContoursToTriangles(contours: Point[][], z0: number, z1: number): Tri3D[] {
  const outers: Point[][] = [];
  const holes: Point[][] = [];

  for (const c of contours) {
    if (c.length < 3) continue;
    if (signedArea(c) >= 0) {
      outers.push(ensureCCW(c));
    } else {
      holes.push(c); // keep CW for holes
    }
  }

  // Fallback if all contours happened to be CW
  if (outers.length === 0 && holes.length > 0) {
    for (const h of holes) outers.push(ensureCCW(h));
    holes.length = 0;
  }

  // Assign each hole to its smallest containing outer contour
  const holeMap = new Map<number, Point[][]>();
  for (const hole of holes) {
    let hostIdx = -1;
    let minArea = Infinity;
    for (let i = 0; i < outers.length; i++) {
      if (pointInPolygon(hole[0], outers[i])) {
        const a = Math.abs(signedArea(outers[i]));
        if (a < minArea) {
          minArea = a;
          hostIdx = i;
        }
      }
    }
    if (hostIdx >= 0) {
      const list = holeMap.get(hostIdx) ?? [];
      list.push(hole);
      holeMap.set(hostIdx, list);
    } else {
      outers.push(ensureCCW(hole));
    }
  }

  const tris: Tri3D[] = [];

  // Triangulate top (+Z) and bottom (-Z) caps
  for (let i = 0; i < outers.length; i++) {
    let merged = outers[i];
    const assignedHoles = holeMap.get(i) ?? [];
    // Sort holes rightmost-first for clean bridging
    assignedHoles.sort((a, b) => Math.max(...b.map((p) => p.x)) - Math.max(...a.map((p) => p.x)));
    for (const h of assignedHoles) {
      merged = bridgeHole(merged, h);
    }

    const cap2D = triangulateCCW(merged);
    for (const [a, b, c] of cap2D) {
      // Top face (CCW when viewed from +Z, flip Y for CAD Y-up)
      tris.push({
        ax: a.x,
        ay: -a.y,
        az: z1,
        bx: c.x,
        by: -c.y,
        bz: z1,
        cx: b.x,
        cy: -b.y,
        cz: z1,
      });
      // Bottom face (opposite winding)
      tris.push({
        ax: a.x,
        ay: -a.y,
        az: z0,
        bx: b.x,
        by: -b.y,
        bz: z0,
        cx: c.x,
        cy: -c.y,
        cz: z0,
      });
    }
  }

  // Side walls for all outer + hole loops
  for (const loop of [...outers, ...holes]) {
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const p1 = loop[i];
      const p2 = loop[(i + 1) % n];
      const x1 = p1.x;
      const y1 = -p1.y;
      const x2 = p2.x;
      const y2 = -p2.y;

      // Side quad (two triangles)
      tris.push({
        ax: x1,
        ay: y1,
        az: z0,
        bx: x2,
        by: y2,
        bz: z0,
        cx: x2,
        cy: y2,
        cz: z1,
      });
      tris.push({
        ax: x1,
        ay: y1,
        az: z0,
        bx: x2,
        by: y2,
        bz: z1,
        cx: x1,
        cy: y1,
        cz: z1,
      });
    }
  }

  return tris;
}

export interface StlExportOutput {
  buffer: Uint8Array;
  triangleCount: number;
  prep: ExportPreparationResult;
}

/**
 * Exports a watertight binary STL file (units: mm) extruded across thicknessMm * layers.
 */
export function exportSnowflakeSTL(
  rawContours: Point[][],
  rawBounds: { w: number; h: number },
  params: SnowflakeParams,
): StlExportOutput {
  const prep = prepareContoursForExport(
    rawContours,
    rawBounds,
    params.targetSizeMm,
    params.kerfMm,
    params.minFeatureMm,
    params.layers,
    params.layerRotationDeg,
  );

  const allTris: Tri3D[] = [];
  const layerThickness = params.thicknessMm;

  for (let i = 0; i < prep.layers.length; i++) {
    const z0 = i * layerThickness;
    const z1 = (i + 1) * layerThickness;
    const layerTris = extrudeContoursToTriangles(prep.layers[i].contours, z0, z1);
    allTris.push(...layerTris);
  }

  const triCount = allTris.length;
  const byteLength = 84 + triCount * 50;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  // 80-byte ASCII header
  const headerStr = `Snowflake Studio Binary STL | ${params.targetSizeMm.toFixed(1)}mm | ${triCount} tris`;
  for (let i = 0; i < 80; i++) {
    view.setUint8(i, i < headerStr.length ? headerStr.charCodeAt(i) : 32);
  }
  view.setUint32(80, triCount, true);

  let offset = 84;
  for (let i = 0; i < triCount; i++) {
    const t = allTris[i];
    const ux = t.bx - t.ax;
    const uy = t.by - t.ay;
    const uz = t.bz - t.az;
    const vx = t.cx - t.ax;
    const vy = t.cy - t.ay;
    const vz = t.cz - t.az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);

    view.setFloat32(offset + 12, t.ax, true);
    view.setFloat32(offset + 16, t.ay, true);
    view.setFloat32(offset + 20, t.az, true);

    view.setFloat32(offset + 24, t.bx, true);
    view.setFloat32(offset + 28, t.by, true);
    view.setFloat32(offset + 32, t.bz, true);

    view.setFloat32(offset + 36, t.cx, true);
    view.setFloat32(offset + 40, t.cy, true);
    view.setFloat32(offset + 44, t.cz, true);

    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  return {
    buffer: new Uint8Array(buffer),
    triangleCount: triCount,
    prep,
  };
}
