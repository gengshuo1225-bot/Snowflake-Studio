import { CoupledParams, MorphologyWeights, SnowflakeParams } from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function gaussian(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-0.5 * d * d);
}

/**
 * Simplified Nakaya Snow Crystal Morphology Diagram.
 * Maps temperature (-30C .. 0C) to normalized morphology weights:
 * - ~ -2C: Thin hexagonal plates
 * - ~ -5C: Needles & hollow columns
 * - ~ -15C: Stellar dendrites
 * - ~ -22C: Cold thick plates & sector plates
 */
export function computeTemperatureMorphology(temperatureC: number): MorphologyWeights {
  const t = clamp(temperatureC, -30, 0);

  const warmPlate = gaussian(t, -2.0, 2.0);
  const needle = gaussian(t, -5.5, 2.3);
  const dendrite = gaussian(t, -15.0, 3.6);
  const coldPlate = gaussian(t, -23.0, 4.2);

  const rawPlate = warmPlate + coldPlate * 0.92;
  const rawNeedle = needle;
  const rawDendrite = dendrite;

  const total = Math.max(1e-6, rawPlate + rawNeedle + rawDendrite);
  const plateWeight = rawPlate / total;
  const needleWeight = rawNeedle / total;
  const dendriteWeight = rawDendrite / total;

  let regimeLabel = '混合晶系';
  if (dendriteWeight >= plateWeight && dendriteWeight >= needleWeight) {
    regimeLabel = t < -17.5 ? '蕨叶枝晶区' : '经典星状枝晶区';
  } else if (needleWeight >= plateWeight && needleWeight >= dendriteWeight) {
    regimeLabel = '针柱晶区';
  } else {
    regimeLabel = t > -4 ? '薄六角板区' : '低温厚板区';
  }

  return {
    plateWeight,
    needleWeight,
    dendriteWeight,
    regimeLabel,
  };
}

/**
 * Computes physically coupled effective parameters from user slider baselines
 * and environmental/thermodynamic controls.
 */
export function computeCoupledParams(params: SnowflakeParams): CoupledParams {
  const weights = computeTemperatureMorphology(params.temperature);
  const { plateWeight, needleWeight, dendriteWeight } = weights;

  // Normalized thermodynamic drivers
  const sup = clamp(params.supersaturation, 0, 1); // 0..1 (default 0.6)
  const hum = clamp(params.humidity, 0, 100) / 100; // 0..1 (default 0.7)
  const pressureFactor = clamp(101 / Math.max(30, params.pressure), 0.85, 1.45); // lower pressure -> faster vapor diffusion
  const timeNorm = clamp(params.growthTime, 0, 100) / 100; // 0..1 (default 0.5)
  const stick = clamp(params.stickingProb, 0, 1); // default 0.5
  const diff = clamp(params.diffusionCoeff, 0, 1); // default 0.5

  // Main length factor: driven by temperature regime, supersaturation, humidity, growth time, diffusion
  const tempLengthFactor = 0.74 + dendriteWeight * 0.36 + needleWeight * 0.28 + plateWeight * 0.04;
  const supLengthFactor = 0.55 + sup * 0.65 + (hum - 0.5) * 0.22;
  const kineticsFactor = (0.48 + timeNorm * 0.92) * (0.88 + diff * 0.24) * (0.9 + 0.1 * pressureFactor);
  const mainLengthMult = clamp(tempLengthFactor * supLengthFactor * kineticsFactor, 0.35, 1.9);

  // Branch levels: dendrites + supersaturation + diffusion encourage deeper recursion; plates & needles moderate gently
  const levelTempMult = 0.78 + dendriteWeight * 0.42 - plateWeight * 0.14 - needleWeight * 0.1;
  const levelSupMult = 0.8 + sup * 0.36 + (diff - 0.5) * 0.14;
  const branchLevelsMult = clamp(levelTempMult * levelSupMult, 0.72, 1.55);
  const effectiveBranchLevels = clamp(
    Math.round(params.branchLevels * branchLevelsMult),
    1,
    5,
  );

  // Branch angle: dendrites stay near 60 deg, needles pull sharper (smaller angle), plates flare slightly wider
  const branchAngleMult = clamp(
    1.0 * dendriteWeight + 0.72 * needleWeight + 1.08 * plateWeight,
    0.65,
    1.25,
  );
  const effectiveBranchAngle = clamp(params.branchAngle * branchAngleMult, 18, 82);

  // Branch length ratio: dendrites & diffusion extend side arms; needles keep main axis dominant
  const branchLenMult = clamp(
    (0.65 + dendriteWeight * 0.48 + plateWeight * 0.12 - needleWeight * 0.28) *
      (0.78 + sup * 0.34 + (diff - 0.5) * 0.2),
    0.35,
    1.55,
  );
  const effectiveBranchLengthRatio = clamp(params.branchLengthRatio * branchLenMult, 0.1, 0.88);

  // Plate ratio: amplified strongly in plate regimes and suppressed in needle regime
  const plateMult = clamp(
    (0.35 + plateWeight * 1.65 + dendriteWeight * 0.2 - needleWeight * 0.25) *
      (0.8 + (1 - sup) * 0.35),
    0.2,
    2.2,
  );
  const effectivePlateRatio = clamp(params.plateRatio * plateMult, 0, 1);

  // Tip sharpness: needles and high sticking probability sharpen tips; plates flatten/round them
  const tipMult = clamp(
    (0.75 + needleWeight * 0.55 + dendriteWeight * 0.25 - plateWeight * 0.3) *
      (0.82 + stick * 0.36),
    0.4,
    1.7,
  );
  const effectiveTipSharpness = clamp(params.tipSharpness * tipMult, 0, 1);

  // Trunk width: plates & warm/low-supersaturation thicken trunks; needles make slender trunks
  const trunkMult = clamp(
    (0.8 + plateWeight * 0.45 - needleWeight * 0.35 + (1 - sup) * 0.15) *
      (0.85 + stick * 0.25),
    0.55,
    1.65,
  );
  const effectiveTrunkWidth = clamp(params.trunkWidth * trunkMult, 0.8, 16);

  // Branch spacing: high supersaturation & diffusion pack branches denser (smaller spacing)
  const spacingMult = clamp(
    (1.18 - sup * 0.32 - dendriteWeight * 0.16 + needleWeight * 0.15) /
      Math.max(0.75, 0.8 + pressureFactor * 0.2),
    0.6,
    1.5,
  );
  const effectiveBranchSpacing = clamp(params.branchSpacing * spacingMult, 0.05, 0.55);

  return {
    weights,
    effectiveMainLengthFactor: mainLengthMult,
    effectiveBranchLevels,
    effectiveBranchAngle,
    effectiveBranchLengthRatio,
    effectivePlateRatio,
    effectiveTipSharpness,
    effectiveTrunkWidth,
    effectiveBranchSpacing,
    multipliers: {
      mainLength: mainLengthMult,
      branchLevels: branchLevelsMult,
      branchAngle: branchAngleMult,
      branchLengthRatio: branchLenMult,
      plateRatio: plateMult,
      tipSharpness: tipMult,
      trunkWidth: trunkMult,
      branchSpacing: spacingMult,
    },
  };
}

export function formatCouplingBadge(
  source: 'temperature' | 'supersaturation' | 'environment' | undefined,
  multiplier: number | undefined,
): string | null {
  if (!source || multiplier === undefined) return null;
  if (Math.abs(multiplier - 1) < 0.04) return null;
  const prefix =
    source === 'temperature'
      ? '受温度影响'
      : source === 'supersaturation'
        ? '受过饱和影响'
        : '受环境影响';
  return `${prefix} ×${multiplier.toFixed(2)}`;
}
