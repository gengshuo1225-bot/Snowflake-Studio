import {
  Line,
  Point,
  SnowflakeParams,
  SnowflakeShape,
} from '../types';
import {
  cleanContours,
  computeBounds,
  dist,
  ensureCCW,
  signedArea,
  unionPolygons,
} from './geometry';
import { SimplexNoise2D } from './noise';
import { computeCoupledParams } from './physics';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeRegularHexagon(cx: number, cy: number, radius: number, rotationRad = 0, sides = 6): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotationRad + (i * Math.PI * 2) / sides;
    pts.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return ensureCCW(pts);
}

/**
 * Generates a curved tapered branch polygon from centerline samples and tip sharpness.
 */
function buildBranchPolygon(
  centerline: Point[],
  baseWidth: number,
  tipWidth: number,
  tipSharpness: number,
): Point[] {
  const n = centerline.length;
  if (n < 2) return [];

  const leftSide: Point[] = [];
  const rightSide: Point[] = [];

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const halfW = Math.max(0.25, (baseWidth * (1 - t) + tipWidth * t) * 0.5);

    let tx: number;
    let ty: number;
    if (i === 0) {
      tx = centerline[1].x - centerline[0].x;
      ty = centerline[1].y - centerline[0].y;
    } else if (i === n - 1) {
      tx = centerline[n - 1].x - centerline[n - 2].x;
      ty = centerline[n - 1].y - centerline[n - 2].y;
    } else {
      tx = centerline[i + 1].x - centerline[i - 1].x;
      ty = centerline[i + 1].y - centerline[i - 1].y;
    }
    const tLen = Math.hypot(tx, ty) || 1;
    const nx = -ty / tLen;
    const ny = tx / tLen;

    leftSide.push({
      x: centerline[i].x + nx * halfW,
      y: centerline[i].y + ny * halfW,
    });
    rightSide.push({
      x: centerline[i].x - nx * halfW,
      y: centerline[i].y - ny * halfW,
    });
  }

  // Build tip cap according to tipSharpness (0 = rounded, 0.5 = faceted, 1 = sharp spear)
  const end = centerline[n - 1];
  const prev = centerline[n - 2];
  const dirLen = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
  const dx = (end.x - prev.x) / dirLen;
  const dy = (end.y - prev.y) / dirLen;
  const endHalfW = Math.max(0.25, tipWidth * 0.5);

  const tipPts: Point[] = [];
  if (tipSharpness < 0.35) {
    // Rounded tip
    const baseAngle = Math.atan2(dy, dx);
    const steps = 4;
    for (let s = 1; s < steps; s++) {
      const a = baseAngle - Math.PI * 0.5 + (Math.PI * s) / steps;
      tipPts.push({
        x: end.x + Math.cos(a) * endHalfW,
        y: end.y + Math.sin(a) * endHalfW,
      });
    }
  } else {
    // Faceted to sharp crystalline needle tip
    const tipReach = endHalfW * (0.65 + tipSharpness * 1.9);
    tipPts.push({
      x: end.x + dx * tipReach,
      y: end.y + dy * tipReach,
    });
  }

  // Combine in CCW order: rightSide (start->end), tipPts (right->left), leftSide (end->start)
  const poly: Point[] = [...rightSide, ...tipPts, ...leftSide.reverse()];
  return ensureCCW(poly);
}

function sampleCurvedCenterline(
  origin: Point,
  angleRad: number,
  length: number,
  curvature: number,
): Point[] {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const end = {
    x: origin.x + cos * length,
    y: origin.y + sin * length,
  };

  if (Math.abs(curvature) < 0.04) {
    return [origin, end];
  }

  // Perpendicular normal for quadratic Bezier control point
  const nx = -sin;
  const ny = cos;
  const bend = curvature * length * 0.24;
  const ctrl = {
    x: (origin.x + end.x) * 0.5 + nx * bend,
    y: (origin.y + end.y) * 0.5 + ny * bend,
  };

  const segments = 4;
  const pts: Point[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * origin.x + 2 * mt * t * ctrl.x + t * t * end.x,
      y: mt * mt * origin.y + 2 * mt * t * ctrl.y + t * t * end.y,
    });
  }
  return pts;
}

function subdivideForNoise(contour: Point[], maxEdgeLen: number): Point[] {
  if (contour.length < 3) return contour;
  const out: Point[] = [];
  const n = contour.length;
  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    out.push(a);
    const d = dist(a, b);
    if (d > maxEdgeLen) {
      const steps = Math.min(8, Math.ceil(d / maxEdgeLen));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        out.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        });
      }
    }
  }
  return out;
}

export function generateSnowflake(params: SnowflakeParams): SnowflakeShape {
  const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const symmetry = clamp(Math.round(params.symmetry), 3, 6);
  const seed = Math.round(clamp(params.seed, 0, 9999));
  const coupled = computeCoupledParams(params);
  const {
    weights,
    effectiveMainLengthFactor,
    effectiveBranchLevels,
    effectiveBranchAngle,
    effectiveBranchLengthRatio,
    effectivePlateRatio,
    effectiveTipSharpness,
    effectiveTrunkWidth,
    effectiveBranchSpacing,
  } = coupled;

  const mainLen = clamp(params.mainLength * effectiveMainLengthFactor, 14, 160);
  const minCore = Math.max(effectiveTrunkWidth * 0.9, 2.2);
  const nucleusR = clamp(
    Math.max(minCore, params.nucleusRadius * (0.75 + weights.plateWeight * 0.45)),
    2.0,
    46,
  );

  // Step 1: Symmetric skeleton & branch polygons in 1/N sector (axis angle = 0)
  // Note: keep central nucleus separate (added once in Step 3) to avoid N identical overlapping copies.
  const sectorPolys: Point[][] = [];
  const sectorSkeleton: Line[] = [];

  const coreSides = symmetry === 6 || symmetry === 3 ? 6 : symmetry * 2;
  const nucleusPoly = makeRegularHexagon(0, 0, nucleusR, Math.PI / coreSides, coreSides);

  const branchAngleRad = (effectiveBranchAngle * Math.PI) / 180;
  const maxPolysPerSector = 42;
  const sectorHalfSin = Math.sin(Math.PI / symmetry);

  const spawnBranch = (
    origin: Point,
    angleRad: number,
    length: number,
    width: number,
    level: number,
    curveSign: number,
  ) => {
    if (length < 2.2 || width < 0.55 || sectorPolys.length >= maxPolysPerSector) return;

    const centerline = sampleCurvedCenterline(origin, angleRad, length, params.curvature * curveSign);
    for (let i = 0; i < centerline.length - 1; i++) {
      sectorSkeleton.push({
        x1: centerline[i].x,
        y1: centerline[i].y,
        x2: centerline[i + 1].x,
        y2: centerline[i + 1].y,
        level,
      });
    }

    const tipWidth = Math.max(0.55, width * (0.58 - effectiveTipSharpness * 0.34));
    const poly = buildBranchPolygon(centerline, width, tipWidth, effectiveTipSharpness);
    if (poly.length >= 3 && Math.abs(signedArea(poly)) > 1e-2) {
      sectorPolys.push(poly);
    }

    // Step 2 (inline tip plates for level 1 & level 2 when plateRatio is notable)
    if (effectivePlateRatio > 0.05 && level <= 2 && sectorPolys.length < maxPolysPerSector) {
      const tip = centerline[centerline.length - 1];
      const plateScale = level === 1 ? 0.2 : 0.13;
      const plateR = length * plateScale * effectivePlateRatio * (0.7 + weights.plateWeight * 0.55);
      if (plateR > 1.4) {
        sectorPolys.push(makeRegularHexagon(tip.x, tip.y, plateR, angleRad, 6));
      }
    }

    if (level >= effectiveBranchLevels) return;

    // Spawn side branches along centerline
    const startFrac = level === 1 ? Math.max(0.24, (nucleusR * 0.85) / Math.max(1, mainLen) + 0.06) : 0.28;
    const step = clamp(effectiveBranchSpacing, 0.09, 0.5);
    const childWidth = width * clamp(params.widthDecay, 0.3, 0.9);

    for (let frac = startFrac; frac <= 0.85; frac += step) {
      if (sectorPolys.length >= maxPolysPerSector) break;

      const scaledIdx = frac * (centerline.length - 1);
      const idx0 = Math.min(centerline.length - 2, Math.floor(scaledIdx));
      const localT = scaledIdx - idx0;
      const pt = {
        x: centerline[idx0].x + (centerline[idx0 + 1].x - centerline[idx0].x) * localT,
        y: centerline[idx0].y + (centerline[idx0 + 1].y - centerline[idx0].y) * localT,
      };

      const envelope = Math.sin(Math.PI * clamp((frac - 0.08) / 0.85, 0.08, 0.94));
      const taper = 1 - frac * 0.35;
      let childLen = length * effectiveBranchLengthRatio * 0.62 * envelope * taper;

      if (level === 1) {
        const radialDist = Math.hypot(pt.x, pt.y);
        const maxSectorReach =
          (radialDist * sectorHalfSin * 0.84) / Math.max(0.3, Math.sin(branchAngleRad));
        childLen = Math.min(childLen, maxSectorReach);
      }

      if (childLen >= 2.6) {
        spawnBranch(pt, angleRad + branchAngleRad, childLen, childWidth, level + 1, 1);
        spawnBranch(pt, angleRad - branchAngleRad, childLen, childWidth, level + 1, -1);
      }
    }
  };

  // Primary branch rooted inside nucleus edge and extending clearly past nucleus radius
  const effectiveArmTotal = Math.max(mainLen, nucleusR * 1.25 + 6);
  const startOrigin: Point = { x: nucleusR * 0.55, y: 0 };
  spawnBranch(startOrigin, 0, effectiveArmTotal - startOrigin.x, effectiveTrunkWidth, 1, 1);

  // Step 2: Additional sector collar / edge hexagonal plates when plateRatio > 0
  if (effectivePlateRatio > 0.06) {
    const collarDist = nucleusR + effectiveArmTotal * 0.18 * effectivePlateRatio;
    const collarR = Math.max(1.8, effectiveArmTotal * 0.14 * effectivePlateRatio * (0.75 + weights.plateWeight * 0.6));
    if (collarR > 1.5) {
      sectorPolys.push(makeRegularHexagon(collarDist * 0.55, 0, collarR, 0, 6));
    }
    if (weights.plateWeight > 0.45 && effectivePlateRatio > 0.25) {
      const midR = effectiveArmTotal * 0.11 * effectivePlateRatio;
      sectorPolys.push(makeRegularHexagon(effectiveArmTotal * 0.62, 0, midR, 0, 6));
    }
  }

  // Union primitives inside 1 sector arm
  const cleanSector = unionPolygons(sectorPolys);
  const sectorShapes = cleanSector.length > 0 ? cleanSector : sectorPolys;

  // Step 3: Rotate N copies around origin (starting at -90 deg so primary axis points up)
  const allPolysToUnion: Point[][] = [nucleusPoly];
  const skeleton: Line[] = [];
  const baseRotation = -Math.PI / 2;

  for (let k = 0; k < symmetry; k++) {
    const theta = baseRotation + (k * Math.PI * 2) / symmetry;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);

    for (const poly of sectorShapes) {
      allPolysToUnion.push(
        poly.map((p) => ({
          x: p.x * cos - p.y * sin,
          y: p.x * sin + p.y * cos,
        })),
      );
    }

    for (const seg of sectorSkeleton) {
      skeleton.push({
        x1: seg.x1 * cos - seg.y1 * sin,
        y1: seg.x1 * sin + seg.y1 * cos,
        x2: seg.x2 * cos - seg.y2 * sin,
        y2: seg.x2 * sin + seg.y2 * cos,
        level: seg.level,
      });
    }
  }

  // Union singular central nucleus + all N rotated sector arms into unified watertight contours
  let mergedContours = unionPolygons(allPolysToUnion);
  if (mergedContours.length === 0) {
    mergedContours = [nucleusPoly];
  }

  // Apply Simplex Noise perturbation along outward normal
  const noiseAmp = clamp(params.noiseStrength, 0, 1) * 1.8;
  const noiseFreq = clamp(params.noiseFrequency, 0.1, 10) * 0.045;
  const impAmp = clamp(params.imperfection, 0, 1) * 2.2;

  if (noiseAmp > 0.015 || impAmp > 0.015) {
    const symNoise = new SimplexNoise2D(seed);
    const impNoise = new SimplexNoise2D(seed + 7919);
    const sectorSpan = (Math.PI * 2) / symmetry;
    const halfSector = sectorSpan * 0.5;

    mergedContours = mergedContours.map((contour) => {
      const dense = subdivideForNoise(contour, 4.8);
      const n = dense.length;
      const perturbed: Point[] = [];

      for (let i = 0; i < n; i++) {
        const prev = dense[(i - 1 + n) % n];
        const curr = dense[i];
        const next = dense[(i + 1) % n];

        // Outward normal estimate
        const tx = next.x - prev.x;
        const ty = next.y - prev.y;
        const tLen = Math.hypot(tx, ty) || 1;
        const nx = ty / tLen;
        const ny = -tx / tLen;

        let disp = 0;
        if (noiseAmp > 0.015) {
          const r = Math.hypot(curr.x, curr.y);
          let ang = Math.atan2(curr.y, curr.x) - baseRotation;
          ang = ((ang % sectorSpan) + sectorSpan) % sectorSpan;
          if (ang > halfSector) ang = sectorSpan - ang;
          const fx = Math.cos(ang) * r;
          const fy = Math.sin(ang) * r;
          disp += symNoise.fbm(fx * noiseFreq, fy * noiseFreq, 2) * noiseAmp;
        }

        if (impAmp > 0.015) {
          const impFreq = Math.max(0.018, noiseFreq * 0.55);
          disp += impNoise.fbm(curr.x * impFreq, curr.y * impFreq, 2) * impAmp;
        }

        const rCurr = Math.hypot(curr.x, curr.y);
        const safeDisp = clamp(disp, -Math.min(0.42, rCurr * 0.15), 1.65);

        perturbed.push({
          x: curr.x + nx * safeDisp,
          y: curr.y + ny * safeDisp,
        });
      }
      return perturbed;
    });
  }

  // Final cleanup scaled cleanly so natural crystal edges aren't flagged as sub-mm slivers
  const estBounds = computeBounds(mergedContours);
  const estScale = params.targetSizeMm / Math.max(estBounds.w, estBounds.h, 1);
  const minSegUnits = Math.max(0.45, (params.minFeatureMm * 0.72) / Math.max(0.1, estScale));

  const { contours, validation } = cleanContours(
    mergedContours,
    minSegUnits,
    params.minFeatureMm,
    params.targetSizeMm,
  );

  const bounds = computeBounds(contours);
  const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    contours,
    skeleton,
    bounds,
    pathCount: contours.length,
    validation,
    coupled,
    meta: {
      temperature: params.temperature,
      supersaturation: params.supersaturation,
      humidity: params.humidity,
      pressure: params.pressure,
      seed,
      symmetry,
      regimeLabel: weights.regimeLabel,
      generationMs: Math.max(0.1, tEnd - tStart),
    },
  };
}
