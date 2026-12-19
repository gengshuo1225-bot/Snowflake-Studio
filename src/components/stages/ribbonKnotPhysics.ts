import * as THREE from 'three';

export interface RibbonSampleFrame {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  /** Unit vector across the width of the flat satin ribbon */
  widthDir: THREE.Vector3;
  /** Unit vector across the thin thickness normal of the ribbon */
  normalDir: THREE.Vector3;
}

export const LID_TOP_SURFACE_Y = 0.13;
export const STRAP_WIDTH = 0.36;
export const STRAP_THICK = 0.016;
export const BOW_RIBBON_WIDTH = 0.24;
export const BOW_RIBBON_THICK = 0.016;

function evalStrapBridgeFactor(absCoord: number): number {
  const flatHalf = STRAP_WIDTH * 0.5 + 0.02; // 0.20 — stays completely above strapX across its full width
  const rampEnd = flatHalf + 0.22; // 0.42 — gentle smooth descent back to lid surface
  if (absCoord <= flatHalf) return 1;
  if (absCoord >= rampEnd) return 0;
  const t = 1 - (absCoord - flatHalf) / (rampEnd - flatHalf);
  return t * t * (3 - 2 * t);
}

/**
 * Exact upper surface Y height of the crossed box straps at local (x, z) on the lid.
 * - strapX rests directly on LID_TOP_SURFACE_Y (top = 0.146).
 * - strapZ bridges smoothly OVER strapX across its full crossing width (crest top = 0.168) with zero clipping.
 */
export function getCrossStrapTopY(x: number, z: number): number {
  const halfStrap = STRAP_WIDTH * 0.5;
  const onX = Math.abs(z) <= halfStrap + 0.04;
  const onZ = Math.abs(x) <= halfStrap + 0.04;
  if (onZ) {
    const smooth = evalStrapBridgeFactor(Math.abs(z));
    return LID_TOP_SURFACE_Y + STRAP_THICK + smooth * (STRAP_THICK + 0.006);
  }
  if (onX) {
    return LID_TOP_SURFACE_Y + STRAP_THICK;
  }
  return LID_TOP_SURFACE_Y;
}

/**
 * Generates frames for a flat cross strap lying on top of the lid and wrapping down the lid skirt sides.
 */
export function buildLidCrossStrapFrames(
  axis: 'x' | 'z',
  lidWidth: number,
  skirtHeight: number,
): RibbonSampleFrame[] {
  const halfLid = lidWidth * 0.5 + 0.012;
  const skirtBottomY = -skirtHeight + 0.045;
  const baseTopY = LID_TOP_SURFACE_Y + STRAP_THICK * 0.5;

  const points: THREE.Vector3[] = [];
  const sampleSegs = 28;

  // Left/Back vertical skirt up to lid top corner
  points.push(
    axis === 'x'
      ? new THREE.Vector3(-halfLid, skirtBottomY, 0)
      : new THREE.Vector3(0, skirtBottomY, -halfLid),
  );
  points.push(
    axis === 'x'
      ? new THREE.Vector3(-halfLid, LID_TOP_SURFACE_Y - 0.008, 0)
      : new THREE.Vector3(0, LID_TOP_SURFACE_Y - 0.008, -halfLid),
  );

  // Across top of lid
  for (let i = 0; i <= sampleSegs; i++) {
    const s = -halfLid + 0.012 + ((lidWidth + 0.024 - 0.024) * i) / sampleSegs;
    let y = baseTopY;
    if (axis === 'z') {
      // Bridge cleanly OVER strapX across its entire width without interpenetration
      const smooth = evalStrapBridgeFactor(Math.abs(s));
      y += smooth * (STRAP_THICK + 0.006);
    }
    points.push(axis === 'x' ? new THREE.Vector3(s, y, 0) : new THREE.Vector3(0, y, s));
  }

  // Right/Front corner down vertical skirt
  points.push(
    axis === 'x'
      ? new THREE.Vector3(halfLid, LID_TOP_SURFACE_Y - 0.008, 0)
      : new THREE.Vector3(0, LID_TOP_SURFACE_Y - 0.008, halfLid),
  );
  points.push(
    axis === 'x'
      ? new THREE.Vector3(halfLid, skirtBottomY, 0)
      : new THREE.Vector3(0, skirtBottomY, halfLid),
  );

  const frames: RibbonSampleFrame[] = [];
  const widthDir = axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    const normalDir = new THREE.Vector3().crossVectors(tangent, widthDir).normalize();
    frames.push({
      pos: points[i],
      tangent,
      widthDir: widthDir.clone(),
      normalDir,
    });
  }

  return frames;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep01(v: number): number {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
}

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();

function evalCubicBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
): void {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;

  outPos
    .copy(p0)
    .multiplyScalar(uu * u)
    .addScaledVector(p1, 3 * uu * t)
    .addScaledVector(p2, 3 * u * tt)
    .addScaledVector(p3, tt * t);

  outTan
    .copy(p1)
    .sub(p0)
    .multiplyScalar(3 * uu)
    .addScaledVector(_tmpV1.copy(p2).sub(p1), 6 * u * t)
    .addScaledVector(_tmpV2.copy(p3).sub(p2), 3 * tt);

  if (outTan.lengthSq() < 1e-8) {
    outTan.set(1, 0, 0);
  } else {
    outTan.normalize();
  }
}

function samplePiecewiseBeziers(
  segmentsDef: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]>,
  sampleCount: number,
  normalHints: THREE.Vector3[],
): RibbonSampleFrame[] {
  const frames: RibbonSampleFrame[] = [];
  const totalSegs = segmentsDef.length;
  const prevNormal = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= sampleCount; i++) {
    const globalT = i / sampleCount;
    const scaled = globalT * totalSegs;
    const segIdx = Math.min(totalSegs - 1, Math.floor(scaled));
    const localT = segIdx === totalSegs - 1 && globalT >= 1 ? 1 : scaled - segIdx;

    const [p0, p1, p2, p3] = segmentsDef[segIdx];
    const pos = new THREE.Vector3();
    const tan = new THREE.Vector3();
    evalCubicBezier(p0, p1, p2, p3, localT, pos, tan);

    const hint = normalHints[segIdx] ?? prevNormal;
    const normal = hint.clone().addScaledVector(tan, -hint.dot(tan));
    if (normal.lengthSq() < 1e-6) {
      normal.copy(prevNormal).addScaledVector(tan, -prevNormal.dot(tan));
    }
    if (normal.lengthSq() < 1e-6) {
      normal.set(0, 1, 0);
    }
    normal.normalize();
    prevNormal.copy(normal);

    const widthDir = new THREE.Vector3().crossVectors(normal, tan).normalize();
    normal.crossVectors(tan, widthDir).normalize();

    frames.push({ pos, tangent: tan, widthDir, normalDir: normal });
  }
  return frames;
}

export interface BowKnotPoseFrames {
  /** Continuous left strand: under-crossing at core -> slip loop bight -> swallowtail free end */
  leftStrand: RibbonSampleFrame[];
  /** Continuous right strand: over-crossing at core -> slip loop bight -> swallowtail free end */
  rightStrand: RibbonSampleFrame[];
  /** Center wrap collar cinching cleanly over both crossing strands when tied, uncurling flat when untied */
  knotCollar: RibbonSampleFrame[];
  /** Minimum clearance above lid/cross-straps across all ribbon centers minus half-thickness */
  minLidClearance: number;
  /** Vertical over/under clearance between leftStrand and rightStrand inside the core crossing */
  crossingSeparation: number;
  /** Remaining folded bow loop amplitude (1 when tied, 0 when pulled through into tails) */
  loopSpanRatio: number;
  /** Right tail tip outward X coordinate (increases monotonically as loop unspools into tail) */
  tailExtensionX: number;
}

/**
 * Computes physically grounded flat-ribbon bow knot geometry and slip-untying kinematics for u in [0, 1].
 *
 * Layer ordering inside core knot (when tied, u = 0):
 *   y = 0.130..0.146 : strapX (fixed on lid)
 *   y = 0.146..0.168 : strapZ (bridges cleanly over strapX)
 *   y = 0.172..0.188 : knotCollar lower cradle (rests on strapZ, under strands)
 *   y = 0.194..0.210 : leftStrand (under-crossing strand)
 *   y = 0.232..0.248 : rightStrand (over-crossing strand, > 2x thickness gap above leftStrand!)
 *   y = 0.284..0.300 : knotCollar upper arch (cinches cleanly over rightStrand)
 */
export function computeBowKnotPose(uRaw: number, sampleCount = 48): BowKnotPoseFrames {
  const u = clamp01(uRaw);

  // Stage A (0 .. 0.68): pulling free tails unspools both slip loops through the knot collar
  const slipPull = smoothstep01(u / 0.68);
  const loopScale = 1 - slipPull;

  // Stage B (0.50 .. 1.00): uncrossed collar relaxes open and strands uncross flat onto lid surface
  const uncross = smoothstep01((u - 0.50) / 0.50);

  const underCoreY = 0.200; // bottom 0.192, top 0.208
  const overCoreY = 0.246; // bottom 0.238, top 0.254 (0.046 center-to-center >= 2.8x ribbon thick!)

  const loopSpanX = 0.90 * loopScale;
  const loopH = 0.36 * loopScale;

  // ---- LEFT STRAND (Under-crossing -> Left Loop -> Left Tail) ----
  const lStart = new THREE.Vector3(
    THREE.MathUtils.lerp(0.06, -0.06, uncross),
    THREE.MathUtils.lerp(underCoreY, 0.188, uncross),
    THREE.MathUtils.lerp(-0.04, -0.04, uncross),
  );
  const lCore = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.22, -0.26, uncross),
    THREE.MathUtils.lerp(underCoreY, 0.184, uncross),
    THREE.MathUtils.lerp(0.02, 0.0, uncross),
  );

  // As loopScale -> 0, loop control points smoothly glide outward monotonically into the straightened tail!
  const lLoopApex = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.30 - loopSpanX, -0.46, 1 - loopScale),
    THREE.MathUtils.lerp(underCoreY + 0.04 + loopH, 0.184, 1 - loopScale),
    THREE.MathUtils.lerp(0.08, 0.08, uncross),
  );
  const lLoopTip = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.34 - loopSpanX * 1.12, -0.66, 1 - loopScale),
    THREE.MathUtils.lerp(underCoreY + 0.02 + loopH * 0.32, 0.180, 1 - loopScale),
    THREE.MathUtils.lerp(-0.05, 0.16, 1 - loopScale),
  );
  const lReturn = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.14, -0.84, 1 - loopScale),
    THREE.MathUtils.lerp(underCoreY - 0.004, 0.178, 1 - loopScale),
    THREE.MathUtils.lerp(0.05, 0.24, 1 - loopScale),
  );

  const lTailMid = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.48, -1.12, slipPull) - uncross * 0.10,
    THREE.MathUtils.lerp(underCoreY - 0.012, 0.176, 1 - loopScale),
    THREE.MathUtils.lerp(0.28, 0.36, slipPull),
  );
  const lTailTipX = THREE.MathUtils.lerp(-0.88, -1.42, slipPull) - uncross * 0.14;
  const lTailTipZ = THREE.MathUtils.lerp(0.42, 0.52, slipPull);
  const lTailTipY = Math.max(getCrossStrapTopY(lTailTipX, lTailTipZ) + BOW_RIBBON_THICK * 0.5 + 0.006, 0.172);
  const lTailTip = new THREE.Vector3(lTailTipX, lTailTipY, lTailTipZ);

  const leftSegs: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
    [
      lStart,
      lCore,
      new THREE.Vector3(
        THREE.MathUtils.lerp(-0.52 - loopSpanX * 0.35, -0.36, 1 - loopScale),
        THREE.MathUtils.lerp(underCoreY + 0.01 + loopH * 0.36, 0.184, 1 - loopScale),
        0.06,
      ),
      lLoopApex,
    ],
    [
      lLoopApex,
      lLoopTip,
      new THREE.Vector3(
        THREE.MathUtils.lerp(lLoopTip.x * 0.50, -0.74, 1 - loopScale),
        THREE.MathUtils.lerp(underCoreY + 0.008 + loopH * 0.08, 0.178, 1 - loopScale),
        THREE.MathUtils.lerp(-0.02, 0.20, 1 - loopScale),
      ),
      lReturn,
    ],
    [
      lReturn,
      new THREE.Vector3(
        THREE.MathUtils.lerp(lReturn.x - 0.22, -0.96, 1 - loopScale),
        THREE.MathUtils.lerp(underCoreY - 0.008, 0.176, 1 - loopScale),
        THREE.MathUtils.lerp(0.18, 0.30, 1 - loopScale),
      ),
      lTailMid,
      lTailTip,
    ],
  ];

  // ---- RIGHT STRAND (Over-crossing -> Right Loop -> Right Tail) ----
  const rStart = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.06, 0.06, uncross),
    THREE.MathUtils.lerp(overCoreY, 0.192, uncross),
    THREE.MathUtils.lerp(0.04, 0.04, uncross),
  );
  const rCore = new THREE.Vector3(
    THREE.MathUtils.lerp(0.22, 0.26, uncross),
    THREE.MathUtils.lerp(overCoreY, 0.186, uncross),
    THREE.MathUtils.lerp(-0.02, 0.0, uncross),
  );

  const rLoopApex = new THREE.Vector3(
    THREE.MathUtils.lerp(0.30 + loopSpanX, 0.46, 1 - loopScale),
    THREE.MathUtils.lerp(overCoreY + 0.03 + loopH, 0.184, 1 - loopScale),
    THREE.MathUtils.lerp(-0.08, 0.08, 1 - loopScale),
  );
  const rLoopTip = new THREE.Vector3(
    THREE.MathUtils.lerp(0.34 + loopSpanX * 1.12, 0.66, 1 - loopScale),
    THREE.MathUtils.lerp(overCoreY + 0.015 + loopH * 0.32, 0.180, 1 - loopScale),
    THREE.MathUtils.lerp(0.05, 0.16, 1 - loopScale),
  );
  const rReturn = new THREE.Vector3(
    THREE.MathUtils.lerp(0.14, 0.84, 1 - loopScale),
    THREE.MathUtils.lerp(overCoreY - 0.004, 0.178, 1 - loopScale),
    THREE.MathUtils.lerp(-0.05, 0.24, 1 - loopScale),
  );

  const rTailMid = new THREE.Vector3(
    THREE.MathUtils.lerp(0.48, 1.12, slipPull) + uncross * 0.10,
    THREE.MathUtils.lerp(underCoreY - 0.004, 0.176, 1 - loopScale),
    THREE.MathUtils.lerp(0.28, 0.36, slipPull),
  );
  const rTailTipX = THREE.MathUtils.lerp(0.88, 1.42, slipPull) + uncross * 0.14;
  const rTailTipZ = THREE.MathUtils.lerp(0.42, 0.52, slipPull);
  const rTailTipY = Math.max(getCrossStrapTopY(rTailTipX, rTailTipZ) + BOW_RIBBON_THICK * 0.5 + 0.006, 0.172);
  const rTailTip = new THREE.Vector3(rTailTipX, rTailTipY, rTailTipZ);

  const rightSegs: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
    [
      rStart,
      rCore,
      new THREE.Vector3(
        THREE.MathUtils.lerp(0.52 + loopSpanX * 0.35, 0.36, 1 - loopScale),
        THREE.MathUtils.lerp(overCoreY + 0.01 + loopH * 0.36, 0.184, 1 - loopScale),
        THREE.MathUtils.lerp(-0.06, 0.04, 1 - loopScale),
      ),
      rLoopApex,
    ],
    [
      rLoopApex,
      rLoopTip,
      new THREE.Vector3(
        THREE.MathUtils.lerp(rLoopTip.x * 0.50, 0.74, 1 - loopScale),
        THREE.MathUtils.lerp(overCoreY + 0.008 + loopH * 0.08, 0.178, 1 - loopScale),
        THREE.MathUtils.lerp(0.02, 0.20, 1 - loopScale),
      ),
      rReturn,
    ],
    [
      rReturn,
      new THREE.Vector3(
        THREE.MathUtils.lerp(rReturn.x + 0.22, 0.96, 1 - loopScale),
        THREE.MathUtils.lerp(underCoreY + 0.018, 0.176, 1 - loopScale),
        THREE.MathUtils.lerp(0.18, 0.30, 1 - loopScale),
      ),
      rTailMid,
      rTailTip,
    ],
  ];

  // Blend ribbon face hints smoothly toward flat-up (+Y) as the loop unspools onto the tabletop lid
  const up = new THREE.Vector3(0, 1, 0);
  const leftHints = [
    new THREE.Vector3(0, 0.85, 0.52).normalize().lerp(up, 1 - loopScale).normalize(),
    new THREE.Vector3(0, 0.92, -0.38).normalize().lerp(up, 1 - loopScale).normalize(),
    new THREE.Vector3(0, 0.98, 0.16).normalize(),
  ];
  const rightHints = [
    new THREE.Vector3(0, 0.85, -0.52).normalize().lerp(up, 1 - loopScale).normalize(),
    new THREE.Vector3(0, 0.92, 0.38).normalize().lerp(up, 1 - loopScale).normalize(),
    new THREE.Vector3(0, 0.98, 0.16).normalize(),
  ];

  // ---- CENTER KNOT WRAP COLLAR ----
  // Wraps over rightStrand (y = 0.292 top arch) & cradles cleanly on strapZ (y = 0.180) when tied,
  // uncurling cleanly into a flat relaxed satin center strip resting on top of the cross strap at u=1.
  const collarSamples = 22;
  const collarFrames: RibbonSampleFrame[] = [];
  const collarRadY = THREE.MathUtils.lerp(0.056, 0.008, uncross);
  const collarRadZ = THREE.MathUtils.lerp(0.115, 0.18, uncross);
  const collarCenterY = THREE.MathUtils.lerp(0.238, 0.178, uncross);
  const collarArcStart = THREE.MathUtils.lerp(-Math.PI * 0.90, -Math.PI * 0.28, uncross);
  const collarArcEnd = THREE.MathUtils.lerp(Math.PI * 0.90, Math.PI * 0.28, uncross);

  for (let i = 0; i <= collarSamples; i++) {
    const t = i / collarSamples;
    const ang = THREE.MathUtils.lerp(collarArcStart, collarArcEnd, t);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const z = sinA * collarRadZ;
    const rawY = collarCenterY + cosA * collarRadY;
    const minCollarY = getCrossStrapTopY(0, z) + BOW_RIBBON_THICK * 0.5 + 0.003;
    const y = Math.max(minCollarY, rawY);

    const x = THREE.MathUtils.lerp(0, (t - 0.5) * 0.16, uncross);
    const pos = new THREE.Vector3(x, y, z);
    const tan = new THREE.Vector3(
      THREE.MathUtils.lerp(0, 0.22, uncross),
      -sinA * collarRadY,
      cosA * collarRadZ,
    ).normalize();
    const normal = new THREE.Vector3(0, Math.max(0.1, cosA), sinA).lerp(up, uncross).normalize();
    const widthDir = new THREE.Vector3().crossVectors(normal, tan).normalize();
    normal.crossVectors(tan, widthDir).normalize();
    collarFrames.push({ pos, tangent: tan, widthDir, normalDir: normal });
  }

  const leftStrand = samplePiecewiseBeziers(leftSegs, sampleCount, leftHints);
  const rightStrand = samplePiecewiseBeziers(rightSegs, sampleCount, rightHints);

  // Enforce strict minimum clearance above lid & cross straps at every sample point
  let minLidClearance = Infinity;
  for (const frame of [...leftStrand, ...rightStrand, ...collarFrames]) {
    const floorAtXZ = getCrossStrapTopY(frame.pos.x, frame.pos.z) + BOW_RIBBON_THICK * 0.5;
    const safeY = floorAtXZ + 0.002;
    if (frame.pos.y < safeY) {
      frame.pos.y = safeY;
    }
    const clearance = frame.pos.y - floorAtXZ;
    if (clearance < minLidClearance) minLidClearance = clearance;
  }

  // Verify core over/under separation between leftStrand and rightStrand
  let crossingSeparation = Infinity;
  for (const lf of leftStrand) {
    if (Math.abs(lf.pos.x) > 0.15 || Math.abs(lf.pos.z) > 0.15) continue;
    for (const rf of rightStrand) {
      if (Math.abs(rf.pos.x) > 0.15 || Math.abs(rf.pos.z) > 0.15) continue;
      if (Math.hypot(lf.pos.x - rf.pos.x, lf.pos.z - rf.pos.z) < 0.11) {
        const dy = Math.abs(rf.pos.y - lf.pos.y);
        if (dy < crossingSeparation) crossingSeparation = dy;
      }
    }
  }

  return {
    leftStrand,
    rightStrand,
    knotCollar: collarFrames,
    minLidClearance,
    crossingSeparation,
    loopSpanRatio: loopScale,
    tailExtensionX: rTailTip.x,
  };
}

/**
 * Allocates or updates a watertight closed flat-ribbon BufferGeometry from sampled RibbonSampleFrames.
 */
export function buildOrUpdateRibbonStripGeometry(
  frames: RibbonSampleFrame[],
  width: number,
  thickness: number,
  options: { swallowtailTip?: boolean; existing?: THREE.BufferGeometry },
): THREE.BufferGeometry {
  const n = frames.length;
  const vertCount = n * 4;
  const ringTris = (n - 1) * 8;
  const capTris = 4;
  const indexCount = (ringTris + capTris) * 3;

  let geo = options.existing;
  let posAttr: THREE.BufferAttribute;

  if (!geo || geo.attributes.position.count !== vertCount) {
    geo = new THREE.BufferGeometry();
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = new Uint16Array(indexCount);

    let ptr = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = i * 4;
      const b = (i + 1) * 4;
      for (let side = 0; side < 4; side++) {
        const sNext = (side + 1) % 4;
        const v0 = a + side;
        const v1 = a + sNext;
        const v2 = b + sNext;
        const v3 = b + side;
        indices[ptr++] = v0;
        indices[ptr++] = v2;
        indices[ptr++] = v1;
        indices[ptr++] = v0;
        indices[ptr++] = v3;
        indices[ptr++] = v2;
      }
    }
    indices[ptr++] = 0;
    indices[ptr++] = 1;
    indices[ptr++] = 2;
    indices[ptr++] = 0;
    indices[ptr++] = 2;
    indices[ptr++] = 3;

    const e = (n - 1) * 4;
    indices[ptr++] = e + 0;
    indices[ptr++] = e + 3;
    indices[ptr++] = e + 2;
    indices[ptr++] = e + 0;
    indices[ptr++] = e + 2;
    indices[ptr++] = e + 1;

    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n - 1);
      uvs[(i * 4 + 0) * 2 + 0] = u;
      uvs[(i * 4 + 0) * 2 + 1] = 0;
      uvs[(i * 4 + 1) * 2 + 0] = u;
      uvs[(i * 4 + 1) * 2 + 1] = 1;
      uvs[(i * 4 + 2) * 2 + 0] = u;
      uvs[(i * 4 + 2) * 2 + 1] = 1;
      uvs[(i * 4 + 3) * 2 + 0] = u;
      uvs[(i * 4 + 3) * 2 + 1] = 0;
    }

    posAttr = new THREE.BufferAttribute(positions, 3);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
  } else {
    posAttr = geo.attributes.position as THREE.BufferAttribute;
  }

  const hw = width * 0.5;
  const ht = thickness * 0.5;

  for (let i = 0; i < n; i++) {
    const f = frames[i];
    const flare = options.swallowtailTip && i === n - 1 ? 1.15 : 1.0;
    const wScale = hw * flare;

    const bx = f.pos.x;
    const by = f.pos.y;
    const bz = f.pos.z;

    const wx = f.widthDir.x * wScale;
    const wy = f.widthDir.y * wScale;
    const wz = f.widthDir.z * wScale;

    const nx = f.normalDir.x * ht;
    const ny = f.normalDir.y * ht;
    const nz = f.normalDir.z * ht;

    const baseIdx = i * 4;
    posAttr.setXYZ(baseIdx + 0, bx - wx + nx, by - wy + ny, bz - wz + nz);
    posAttr.setXYZ(baseIdx + 1, bx + wx + nx, by + wy + ny, bz + wz + nz);
    posAttr.setXYZ(baseIdx + 2, bx + wx - nx, by + wy - ny, bz + wz - nz);
    posAttr.setXYZ(baseIdx + 3, bx - wx - nx, by - wy - ny, bz - wz - nz);
  }

  posAttr.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
