import * as THREE from 'three';

export interface BvhTriangleInput {
  v0: [number, number, number];
  v1: [number, number, number];
  v2: [number, number, number];
  n0: [number, number, number];
  n1: [number, number, number];
  n2: [number, number, number];
  uv0: [number, number];
  uv1: [number, number];
  uv2: [number, number];
  matSlot: number; // 0 = front/back cap, 1 = side bevel/wall
}

export interface PackedBvhResult {
  texWidth: number;
  bvhTexHeight: number;
  triTexHeight: number;
  /** RGBA32F buffer, 2 texels per node */
  bvhData: Float32Array;
  /** RGBA32F buffer, 8 texels per triangle */
  triData: Float32Array;
  nodeCount: number;
  triangleCount: number;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  /** Reordered triangles matching triData indices (for CPU validation/tests) */
  orderedTriangles: BvhTriangleInput[];
}

export const BVH_TEX_WIDTH = 1024;
export const BVH_NODE_TEXELS = 2;
export const BVH_TRI_TEXELS = 8;

/**
 * Extracts world/model-space triangles from a Three.js BufferGeometry + Matrix4,
 * preserving ExtrudeGeometry group material indices (0 = cap, 1 = side bevel).
 */
export function extractTrianglesFromGeometry(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  out: BvhTriangleInput[],
): void {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return;

  const normAttr = geometry.getAttribute('normal');
  const uvAttr = geometry.getAttribute('uv');
  const indexAttr = geometry.getIndex();

  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();

  const totalIndices = indexAttr ? indexAttr.count : posAttr.count;
  const groups =
    geometry.groups.length > 0
      ? geometry.groups
      : [{ start: 0, count: totalIndices, materialIndex: 0 }];

  for (const group of groups) {
    const start = Math.max(0, group.start);
    const end = Math.min(totalIndices, group.start + group.count);
    const matSlot = group.materialIndex ?? 0;

    for (let i = start; i + 2 < end; i += 3) {
      const ia = indexAttr ? indexAttr.getX(i) : i;
      const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
      const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;

      vA.fromBufferAttribute(posAttr, ia).applyMatrix4(matrix);
      vB.fromBufferAttribute(posAttr, ib).applyMatrix4(matrix);
      vC.fromBufferAttribute(posAttr, ic).applyMatrix4(matrix);

      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      faceN.crossVectors(e1, e2);
      const area2 = faceN.length();
      if (area2 < 1e-9 || !Number.isFinite(area2)) continue;
      faceN.divideScalar(area2);

      if (normAttr) {
        nA.fromBufferAttribute(normAttr, ia).applyMatrix3(normalMatrix).normalize();
        nB.fromBufferAttribute(normAttr, ib).applyMatrix3(normalMatrix).normalize();
        nC.fromBufferAttribute(normAttr, ic).applyMatrix3(normalMatrix).normalize();
        if (nA.lengthSq() < 1e-6) nA.copy(faceN);
        if (nB.lengthSq() < 1e-6) nB.copy(faceN);
        if (nC.lengthSq() < 1e-6) nC.copy(faceN);
      } else {
        nA.copy(faceN);
        nB.copy(faceN);
        nC.copy(faceN);
      }

      const uv0: [number, number] = uvAttr ? [uvAttr.getX(ia), uvAttr.getY(ia)] : [0, 0];
      const uv1: [number, number] = uvAttr ? [uvAttr.getX(ib), uvAttr.getY(ib)] : [0, 0];
      const uv2: [number, number] = uvAttr ? [uvAttr.getX(ic), uvAttr.getY(ic)] : [0, 0];

      out.push({
        v0: [vA.x, vA.y, vA.z],
        v1: [vB.x, vB.y, vB.z],
        v2: [vC.x, vC.y, vC.z],
        n0: [nA.x, nA.y, nA.z],
        n1: [nB.x, nB.y, nB.z],
        n2: [nC.x, nC.y, nC.z],
        uv0,
        uv1,
        uv2,
        matSlot,
      });
    }
  }
}

interface BuildNode {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  firstTri: number;
  triCount: number;
  rightChild: number; // -1 if leaf
}

/**
 * Builds an iterative binned-SAH / midpoint binary BVH in pre-order DFS layout,
 * packed into RGBA32F Float32Arrays for WebGL2 texelFetch traversal.
 */
export function buildTriangleBvh(triangles: BvhTriangleInput[]): PackedBvhResult {
  const n = triangles.length;
  if (n === 0) {
    const bvhTexHeight = 1;
    const triTexHeight = 1;
    const bvhData = new Float32Array(BVH_TEX_WIDTH * bvhTexHeight * 4);
    const triData = new Float32Array(BVH_TEX_WIDTH * triTexHeight * 4);
    // Single empty leaf node
    bvhData[0] = 0;
    bvhData[1] = 0;
    bvhData[2] = 0;
    bvhData[3] = 0;
    bvhData[4] = 0;
    bvhData[5] = 0;
    bvhData[6] = 0;
    bvhData[7] = 0;
    return {
      texWidth: BVH_TEX_WIDTH,
      bvhTexHeight,
      triTexHeight,
      bvhData,
      triData,
      nodeCount: 1,
      triangleCount: 0,
      boundsMin: [0, 0, 0],
      boundsMax: [0, 0, 0],
      orderedTriangles: [],
    };
  }

  // Precompute per-triangle AABBs & centroids
  const indices = new Int32Array(n);
  const tMinX = new Float32Array(n);
  const tMinY = new Float32Array(n);
  const tMinZ = new Float32Array(n);
  const tMaxX = new Float32Array(n);
  const tMaxY = new Float32Array(n);
  const tMaxZ = new Float32Array(n);
  const cX = new Float32Array(n);
  const cY = new Float32Array(n);
  const cZ = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    indices[i] = i;
    const t = triangles[i];
    const minX = Math.min(t.v0[0], t.v1[0], t.v2[0]);
    const minY = Math.min(t.v0[1], t.v1[1], t.v2[1]);
    const minZ = Math.min(t.v0[2], t.v1[2], t.v2[2]);
    const maxX = Math.max(t.v0[0], t.v1[0], t.v2[0]);
    const maxY = Math.max(t.v0[1], t.v1[1], t.v2[1]);
    const maxZ = Math.max(t.v0[2], t.v1[2], t.v2[2]);
    tMinX[i] = minX;
    tMinY[i] = minY;
    tMinZ[i] = minZ;
    tMaxX[i] = maxX;
    tMaxY[i] = maxY;
    tMaxZ[i] = maxZ;
    cX[i] = (t.v0[0] + t.v1[0] + t.v2[0]) / 3;
    cY[i] = (t.v0[1] + t.v1[1] + t.v2[1]) / 3;
    cZ[i] = (t.v0[2] + t.v1[2] + t.v2[2]) / 3;
  }

  const nodes: BuildNode[] = [];
  const MAX_LEAF_TRIS = 3;
  const BINS = 8;

  // Recursive builder in pre-order DFS (left child is always nodeIdx + 1)
  function buildRecursive(start: number, count: number): number {
    const nodeIdx = nodes.length;

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    let cMinX = Infinity;
    let cMinY = Infinity;
    let cMinZ = Infinity;
    let cMaxX = -Infinity;
    let cMaxY = -Infinity;
    let cMaxZ = -Infinity;

    for (let i = start; i < start + count; i++) {
      const idx = indices[i];
      if (tMinX[idx] < minX) minX = tMinX[idx];
      if (tMinY[idx] < minY) minY = tMinY[idx];
      if (tMinZ[idx] < minZ) minZ = tMinZ[idx];
      if (tMaxX[idx] > maxX) maxX = tMaxX[idx];
      if (tMaxY[idx] > maxY) maxY = tMaxY[idx];
      if (tMaxZ[idx] > maxZ) maxZ = tMaxZ[idx];

      if (cX[idx] < cMinX) cMinX = cX[idx];
      if (cY[idx] < cMinY) cMinY = cY[idx];
      if (cZ[idx] < cMinZ) cMinZ = cZ[idx];
      if (cX[idx] > cMaxX) cMaxX = cX[idx];
      if (cY[idx] > cMaxY) cMaxY = cY[idx];
      if (cZ[idx] > cMaxZ) cMaxZ = cZ[idx];
    }

    // Pad slightly to avoid flat-triangle zero-thickness AABB precision misses
    const eps = 1e-4;
    const node: BuildNode = {
      minX: minX - eps,
      minY: minY - eps,
      minZ: minZ - eps,
      maxX: maxX + eps,
      maxY: maxY + eps,
      maxZ: maxZ + eps,
      firstTri: start,
      triCount: count,
      rightChild: -1,
    };
    nodes.push(node);

    if (count <= MAX_LEAF_TRIS) {
      return nodeIdx;
    }

    // Choose split axis using SAH over BINS on all 3 axes
    const cExtents = [cMaxX - cMinX, cMaxY - cMinY, cMaxZ - cMinZ];
    let bestAxis = -1;
    let bestSplitVal = 0;
    let bestCost = Infinity;

    const binCount = new Int32Array(BINS);
    const binMinX = new Float32Array(BINS);
    const binMinY = new Float32Array(BINS);
    const binMinZ = new Float32Array(BINS);
    const binMaxX = new Float32Array(BINS);
    const binMaxY = new Float32Array(BINS);
    const binMaxZ = new Float32Array(BINS);

    const leftArea = new Float32Array(BINS - 1);
    const leftCount = new Int32Array(BINS - 1);

    for (let axis = 0; axis < 3; axis++) {
      const extent = cExtents[axis];
      if (extent < 1e-6) continue;

      const cMin = axis === 0 ? cMinX : axis === 1 ? cMinY : cMinZ;
      const cArr = axis === 0 ? cX : axis === 1 ? cY : cZ;
      const invExt = BINS / extent;

      binCount.fill(0);
      binMinX.fill(Infinity);
      binMinY.fill(Infinity);
      binMinZ.fill(Infinity);
      binMaxX.fill(-Infinity);
      binMaxY.fill(-Infinity);
      binMaxZ.fill(-Infinity);

      for (let i = start; i < start + count; i++) {
        const idx = indices[i];
        let b = Math.floor((cArr[idx] - cMin) * invExt);
        if (b < 0) b = 0;
        if (b >= BINS) b = BINS - 1;
        binCount[b]++;
        if (tMinX[idx] < binMinX[b]) binMinX[b] = tMinX[idx];
        if (tMinY[idx] < binMinY[b]) binMinY[b] = tMinY[idx];
        if (tMinZ[idx] < binMinZ[b]) binMinZ[b] = tMinZ[idx];
        if (tMaxX[idx] > binMaxX[b]) binMaxX[b] = tMaxX[idx];
        if (tMaxY[idx] > binMaxY[b]) binMaxY[b] = tMaxY[idx];
        if (tMaxZ[idx] > binMaxZ[b]) binMaxZ[b] = tMaxZ[idx];
      }

      // Sweep left-to-right
      let lMinX = Infinity;
      let lMinY = Infinity;
      let lMinZ = Infinity;
      let lMaxX = -Infinity;
      let lMaxY = -Infinity;
      let lMaxZ = -Infinity;
      let lSum = 0;

      for (let b = 0; b < BINS - 1; b++) {
        lSum += binCount[b];
        if (binCount[b] > 0) {
          if (binMinX[b] < lMinX) lMinX = binMinX[b];
          if (binMinY[b] < lMinY) lMinY = binMinY[b];
          if (binMinZ[b] < lMinZ) lMinZ = binMinZ[b];
          if (binMaxX[b] > lMaxX) lMaxX = binMaxX[b];
          if (binMaxY[b] > lMaxY) lMaxY = binMaxY[b];
          if (binMaxZ[b] > lMaxZ) lMaxZ = binMaxZ[b];
        }
        leftCount[b] = lSum;
        if (lSum === 0) {
          leftArea[b] = 0;
        } else {
          const dx = lMaxX - lMinX;
          const dy = lMaxY - lMinY;
          const dz = lMaxZ - lMinZ;
          leftArea[b] = dx * dy + dy * dz + dz * dx;
        }
      }

      // Sweep right-to-left
      let rMinX = Infinity;
      let rMinY = Infinity;
      let rMinZ = Infinity;
      let rMaxX = -Infinity;
      let rMaxY = -Infinity;
      let rMaxZ = -Infinity;
      let rSum = 0;

      for (let b = BINS - 1; b >= 1; b--) {
        rSum += binCount[b];
        if (binCount[b] > 0) {
          if (binMinX[b] < rMinX) rMinX = binMinX[b];
          if (binMinY[b] < rMinY) rMinY = binMinY[b];
          if (binMinZ[b] < rMinZ) rMinZ = binMinZ[b];
          if (binMaxX[b] > rMaxX) rMaxX = binMaxX[b];
          if (binMaxY[b] > rMaxY) rMaxY = binMaxY[b];
          if (binMaxZ[b] > rMaxZ) rMaxZ = binMaxZ[b];
        }
        const splitIdx = b - 1;
        const lc = leftCount[splitIdx];
        if (lc === 0 || rSum === 0) continue;

        const rDx = rMaxX - rMinX;
        const rDy = rMaxY - rMinY;
        const rDz = rMaxZ - rMinZ;
        const rArea = rDx * rDy + rDy * rDz + rDz * rDx;

        const cost = lc * leftArea[splitIdx] + rSum * rArea;
        if (cost < bestCost) {
          bestCost = cost;
          bestAxis = axis;
          bestSplitVal = cMin + (b / BINS) * extent;
        }
      }
    }

    let mid = start;
    if (bestAxis !== -1) {
      const cArr = bestAxis === 0 ? cX : bestAxis === 1 ? cY : cZ;
      let i = start;
      let j = start + count - 1;
      while (i <= j) {
        if (cArr[indices[i]] < bestSplitVal) {
          i++;
        } else {
          const tmp = indices[i];
          indices[i] = indices[j];
          indices[j] = tmp;
          j--;
        }
      }
      mid = i;
    }

    // Fallback to median split if SAH partition collapsed
    if (mid <= start || mid >= start + count) {
      mid = start + (count >> 1);
    }

    const leftCountFinal = mid - start;
    const rightCountFinal = count - leftCountFinal;

    // Internal node: triCount = 0; left child is nodeIdx + 1 immediately
    node.triCount = 0;
    buildRecursive(start, leftCountFinal);
    const rightIdx = buildRecursive(mid, rightCountFinal);
    node.rightChild = rightIdx;

    return nodeIdx;
  }

  buildRecursive(0, n);

  const nodeCount = nodes.length;
  const bvhTexels = nodeCount * BVH_NODE_TEXELS;
  const bvhTexHeight = Math.max(1, Math.ceil(bvhTexels / BVH_TEX_WIDTH));
  const bvhData = new Float32Array(BVH_TEX_WIDTH * bvhTexHeight * 4);

  for (let i = 0; i < nodeCount; i++) {
    const nd = nodes[i];
    const base = i * BVH_NODE_TEXELS * 4;
    // Texel 0: (minX, minY, minZ, firstTri)
    bvhData[base + 0] = nd.minX;
    bvhData[base + 1] = nd.minY;
    bvhData[base + 2] = nd.minZ;
    bvhData[base + 3] = nd.firstTri;
    // Texel 1: (maxX, maxY, maxZ, triCount > 0 ? triCount : -rightChild)
    bvhData[base + 4] = nd.maxX;
    bvhData[base + 5] = nd.maxY;
    bvhData[base + 6] = nd.maxZ;
    bvhData[base + 7] = nd.triCount > 0 ? nd.triCount : -nd.rightChild;
  }

  const triTexels = n * BVH_TRI_TEXELS;
  const triTexHeight = Math.max(1, Math.ceil(triTexels / BVH_TEX_WIDTH));
  const triData = new Float32Array(BVH_TEX_WIDTH * triTexHeight * 4);
  const orderedTriangles: BvhTriangleInput[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const t = triangles[indices[i]];
    orderedTriangles[i] = t;
    const base = i * BVH_TRI_TEXELS * 4;

    // 0: v0
    triData[base + 0] = t.v0[0];
    triData[base + 1] = t.v0[1];
    triData[base + 2] = t.v0[2];
    triData[base + 3] = 0;
    // 1: v1
    triData[base + 4] = t.v1[0];
    triData[base + 5] = t.v1[1];
    triData[base + 6] = t.v1[2];
    triData[base + 7] = 0;
    // 2: v2
    triData[base + 8] = t.v2[0];
    triData[base + 9] = t.v2[1];
    triData[base + 10] = t.v2[2];
    triData[base + 11] = 0;
    // 3: n0
    triData[base + 12] = t.n0[0];
    triData[base + 13] = t.n0[1];
    triData[base + 14] = t.n0[2];
    triData[base + 15] = 0;
    // 4: n1
    triData[base + 16] = t.n1[0];
    triData[base + 17] = t.n1[1];
    triData[base + 18] = t.n1[2];
    triData[base + 19] = 0;
    // 5: n2
    triData[base + 20] = t.n2[0];
    triData[base + 21] = t.n2[1];
    triData[base + 22] = t.n2[2];
    triData[base + 23] = 0;
    // 6: (uv0.x, uv0.y, uv1.x, uv1.y)
    triData[base + 24] = t.uv0[0];
    triData[base + 25] = t.uv0[1];
    triData[base + 26] = t.uv1[0];
    triData[base + 27] = t.uv1[1];
    // 7: (uv2.x, uv2.y, matSlot, 0)
    triData[base + 28] = t.uv2[0];
    triData[base + 29] = t.uv2[1];
    triData[base + 30] = t.matSlot;
    triData[base + 31] = 0;
  }

  const root = nodes[0];
  return {
    texWidth: BVH_TEX_WIDTH,
    bvhTexHeight,
    triTexHeight,
    bvhData,
    triData,
    nodeCount,
    triangleCount: n,
    boundsMin: [root.minX, root.minY, root.minZ],
    boundsMax: [root.maxX, root.maxY, root.maxZ],
    orderedTriangles,
  };
}

export interface CpuBvhHit {
  t: number;
  u: number;
  v: number;
  triIndex: number;
  matSlot: number;
}

function intersectAabbCpu(
  ox: number,
  oy: number,
  oz: number,
  invDx: number,
  invDy: number,
  invDz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  tMax: number,
): number {
  const tx1 = (minX - ox) * invDx;
  const tx2 = (maxX - ox) * invDx;
  let tmin = tx1 < tx2 ? tx1 : tx2;
  let tmax = tx1 > tx2 ? tx1 : tx2;

  const ty1 = (minY - oy) * invDy;
  const ty2 = (maxY - oy) * invDy;
  const tyMin = ty1 < ty2 ? ty1 : ty2;
  const tyMax = ty1 > ty2 ? ty1 : ty2;
  if (tyMin > tmin) tmin = tyMin;
  if (tyMax < tmax) tmax = tyMax;

  const tz1 = (minZ - oz) * invDz;
  const tz2 = (maxZ - oz) * invDz;
  const tzMin = tz1 < tz2 ? tz1 : tz2;
  const tzMax = tz1 > tz2 ? tz1 : tz2;
  if (tzMin > tmin) tmin = tzMin;
  if (tzMax < tmax) tmax = tzMax;

  if (tmax >= Math.max(0, tmin) && tmin < tMax) {
    return tmin;
  }
  return Infinity;
}

/**
 * Reference CPU BVH traversal matching the GLSL shader traversal logic,
 * used for deterministic unit testing.
 */
export function intersectBvhCpu(
  bvh: PackedBvhResult,
  origin: [number, number, number],
  dir: [number, number, number],
  tMaxInit = 1e9,
): CpuBvhHit | null {
  if (bvh.triangleCount === 0) return null;

  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];
  const dx = dir[0];
  const dy = dir[1];
  const dz = dir[2];
  const invDx = Math.abs(dx) > 1e-12 ? 1 / dx : 1e12;
  const invDy = Math.abs(dy) > 1e-12 ? 1 / dy : 1e12;
  const invDz = Math.abs(dz) > 1e-12 ? 1 / dz : 1e12;

  const stack = new Int32Array(64);
  let sp = 0;
  stack[sp++] = 0;

  let bestT = tMaxInit;
  let bestU = 0;
  let bestV = 0;
  let bestTri = -1;
  let bestMat = 0;

  const { bvhData, triData } = bvh;

  while (sp > 0) {
    const nodeIdx = stack[--sp];
    const base = nodeIdx * BVH_NODE_TEXELS * 4;
    const minX = bvhData[base + 0];
    const minY = bvhData[base + 1];
    const minZ = bvhData[base + 2];
    const firstOrStart = Math.round(bvhData[base + 3]);
    const maxX = bvhData[base + 4];
    const maxY = bvhData[base + 5];
    const maxZ = bvhData[base + 6];
    const countOrNegRight = Math.round(bvhData[base + 7]);

    const tBox = intersectAabbCpu(
      ox,
      oy,
      oz,
      invDx,
      invDy,
      invDz,
      minX,
      minY,
      minZ,
      maxX,
      maxY,
      maxZ,
      bestT,
    );
    if (!Number.isFinite(tBox)) continue;

    if (countOrNegRight > 0) {
      for (let k = 0; k < countOrNegRight; k++) {
        const triIdx = firstOrStart + k;
        const tb = triIdx * BVH_TRI_TEXELS * 4;
        const v0x = triData[tb + 0];
        const v0y = triData[tb + 1];
        const v0z = triData[tb + 2];
        const v1x = triData[tb + 4];
        const v1y = triData[tb + 5];
        const v1z = triData[tb + 6];
        const v2x = triData[tb + 8];
        const v2y = triData[tb + 9];
        const v2z = triData[tb + 10];

        const e1x = v1x - v0x;
        const e1y = v1y - v0y;
        const e1z = v1z - v0z;
        const e2x = v2x - v0x;
        const e2y = v2y - v0y;
        const e2z = v2z - v0z;

        // pvec = cross(dir, e2)
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-8) continue;

        const invDet = 1 / det;
        const tx = ox - v0x;
        const ty = oy - v0y;
        const tz = oz - v0z;
        const u = (tx * px + ty * py + tz * pz) * invDet;
        if (u < 0 || u > 1) continue;

        // qvec = cross(tvec, e1)
        const qx = ty * e1z - tz * e1y;
        const qy = tz * e1x - tx * e1z;
        const qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * invDet;
        if (v < 0 || u + v > 1) continue;

        const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
        if (t > 1e-4 && t < bestT) {
          bestT = t;
          bestU = u;
          bestV = v;
          bestTri = triIdx;
          bestMat = Math.round(triData[tb + 30]);
        }
      }
    } else {
      const leftIdx = nodeIdx + 1;
      const rightIdx = -countOrNegRight;
      stack[sp++] = rightIdx;
      stack[sp++] = leftIdx;
    }
  }

  if (bestTri === -1) return null;
  return {
    t: bestT,
    u: bestU,
    v: bestV,
    triIndex: bestTri,
    matSlot: bestMat,
  };
}
