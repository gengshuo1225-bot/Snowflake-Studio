export interface Point {
  x: number;
  y: number;
}

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  level?: number;
}

export interface SnowflakeParams {
  // 1. 雪花形态 (Morphology)
  symmetry: number; // 3 - 6 (default 6)
  nucleusRadius: number; // 0 - 40 (default 8)
  mainLength: number; // 20 - 100 (default 60)
  trunkWidth: number; // 1 - 12 (default 4)
  branchLevels: number; // 1 - 5 (default 3)
  branchAngle: number; // 20 - 80 deg (default 60)
  branchLengthRatio: number; // 0.1 - 0.8 (default 0.55)
  branchSpacing: number; // 0.05 - 0.5 (default 0.18)
  widthDecay: number; // 0.3 - 0.9 (default 0.65)
  tipSharpness: number; // 0 - 1 (default 0.5)
  curvature: number; // -1 - 1 (default 0)
  plateRatio: number; // 0 - 1 (default 0.15)
  imperfection: number; // 0 - 1 (default 0.05)

  // 2. 物理环境 (Physics & Environment)
  temperature: number; // -30 - 0 C (default -15)
  supersaturation: number; // 0 - 1 (default 0.6)
  humidity: number; // 0 - 100 % (default 70)
  pressure: number; // 30 - 110 kPa (default 101)
  growthTime: number; // 0 - 100 (default 50)
  stickingProb: number; // 0 - 1 (default 0.5)
  diffusionCoeff: number; // 0 - 1 (default 0.5)

  // 扰动与噪声 (Perturbation & Noise)
  noiseStrength: number; // 0 - 1 (default 0.12)
  noiseFrequency: number; // 0.1 - 10 (default 2.5)
  seed: number; // 0 - 9999 (default 421)

  // 3. 渲染样式 (Render Style)
  strokeWidth: number; // 0.5 - 8 (default 2.2)
  strokeOpacity: number; // 0 - 1 (default 1)
  fillOpacity: number; // 0 - 1 (default 0)
  gradientIntensity: number; // 0 - 1 (default 0.3)
  showGrid: boolean; // default false

  // 4. 3D 与切割 (3D & Fabrication)
  targetSizeMm: number; // 20 - 300 mm (default 100)
  thicknessMm: number; // 0.5 - 10 mm (default 3)
  kerfMm: number; // 0 - 1 mm (default 0.2)
  minFeatureMm: number; // 0.2 - 5 mm (default 1)
  layers: number; // 1 - 5 (default 1)
  layerRotationDeg: number; // 0 - 60 deg (default 0)
  rotationSpeed3D: number; // 0 - 1 (default 0.2)
}

export type RenderMode = 'wireframe' | 'fill' | 'ice-gradient';
export type ViewMode = '2d' | '3d';
export type Material3D = 'acrylic' | 'metal' | 'wood' | 'ice';
export type ExportFormat = 'svg' | 'dxf' | 'stl' | 'gcode';

export interface MorphologyWeights {
  plateWeight: number;
  needleWeight: number;
  dendriteWeight: number;
  regimeLabel: string;
}

export interface CoupledParams {
  weights: MorphologyWeights;
  effectiveMainLengthFactor: number;
  effectiveBranchLevels: number;
  effectiveBranchAngle: number;
  effectiveBranchLengthRatio: number;
  effectivePlateRatio: number;
  effectiveTipSharpness: number;
  effectiveTrunkWidth: number;
  effectiveBranchSpacing: number;
  multipliers: {
    mainLength: number;
    branchLevels: number;
    branchAngle: number;
    branchLengthRatio: number;
    plateRatio: number;
    tipSharpness: number;
    trunkWidth: number;
    branchSpacing: number;
  };
}

export interface GeometryValidation {
  isClosed: boolean;
  hasSelfIntersection: boolean;
  selfIntersectionCount: number;
  minFeatureActualMm: number;
  minFeatureOk: boolean;
  smallSegmentsRemoved: number;
  duplicatePointsRemoved: number;
  collinearPointsMerged: number;
  warnings: string[];
}

export interface SnowflakeShape {
  contours: Point[][];
  skeleton: Line[];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    w: number;
    h: number;
  };
  pathCount: number;
  validation: GeometryValidation;
  coupled: CoupledParams;
  meta: {
    temperature: number;
    supersaturation: number;
    humidity: number;
    pressure: number;
    seed: number;
    symmetry: number;
    regimeLabel: string;
    generationMs: number;
  };
}

export interface ExportOptions {
  formats: ExportFormat[];
  gcodeFeedRate: number; // 100 - 3000 mm/min
  gcodePower: number; // 10 - 100 %
  groupByLayer: boolean;
}

export interface ExportResultItem {
  format: ExportFormat;
  fileName: string;
  sizeBytes: number;
  pathCount: number;
  validationSummary: string;
  hasWarnings: boolean;
}

export type ParamKey = keyof SnowflakeParams;

export interface ParamDefinition {
  key: ParamKey;
  label: string;
  unit?: string;
  min: number;
  max: number;
  defaultValue: number;
  precision: number;
  description: string;
  group: 'morphology' | 'physics' | 'render' | 'fabrication';
  subgroup?: string;
  couplingSource?: 'temperature' | 'supersaturation' | 'environment';
  isInteger?: boolean;
  hasDice?: boolean;
}

export interface PresetSnapshot {
  id: string;
  name: string;
  description: string;
  params: Partial<SnowflakeParams>;
}

export interface CustomPresetSnapshot extends PresetSnapshot {
  isCustom: true;
  createdAt: number;
  renderMode: RenderMode;
  params: SnowflakeParams;
}

export type ExperienceStage = 'giftbox' | 'house' | 'window' | 'studio';

export interface PresetFlakeGraphic {
  id: string;
  name: string;
  pathD: string;
  viewExtent: number;
}
