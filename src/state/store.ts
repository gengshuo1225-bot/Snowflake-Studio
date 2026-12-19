import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import {
  CustomPresetSnapshot,
  ExperienceStage,
  ExportOptions,
  ExportResultItem,
  Material3D,
  ParamKey,
  PresetFlakeGraphic,
  RenderMode,
  SnowflakeParams,
  SnowflakeShape,
  ViewMode,
} from '../types';
import {
  loadCustomPresets,
  removeCustomPreset,
  saveCustomPresets,
  upsertCustomPreset,
} from './customPresets';
import {
  DEFAULT_PARAMS,
  PARAM_DEFINITIONS,
  PRESETS,
  sampleAestheticParams,
} from './presets';
import type { WorkerRequest, WorkerResponse } from '../workers/snowflake.worker';

export type NavGroupId =
  | 'morphology'
  | 'physics'
  | 'render'
  | 'fabrication'
  | 'export';

interface AppState {
  experienceStage: ExperienceStage;
  selectedWindowIndex: number;
  presetFlakes: PresetFlakeGraphic[];
  params: SnowflakeParams;
  shape: SnowflakeShape | null;
  isGenerating: boolean;
  renderMode: RenderMode;
  viewMode: ViewMode;
  material3D: Material3D;
  showEdges3D: boolean;
  activeSection: string;
  activePresetId: string | null;
  customPresets: CustomPresetSnapshot[];
  exportDrawerOpen: boolean;
  exportOptions: ExportOptions;
  lastExportResults: ExportResultItem[];
  previewFadeKey: number;
  mobileNavOpen: boolean;
  mobileParamsOpen: boolean;
}

type Action =
  | { type: 'SET_EXPERIENCE_STAGE'; stage: ExperienceStage }
  | { type: 'SET_SELECTED_WINDOW'; index: number }
  | { type: 'SET_PRESET_FLAKES'; flakes: PresetFlakeGraphic[] }
  | { type: 'SET_PARAM'; key: ParamKey; value: number | boolean }
  | { type: 'SET_PARAMS_BATCH'; params: SnowflakeParams; presetId?: string | null }
  | { type: 'RESET_GROUP'; group: 'morphology' | 'physics' | 'render' | 'fabrication' }
  | { type: 'SET_SHAPE'; shape: SnowflakeShape }
  | { type: 'SET_GENERATING'; value: boolean }
  | { type: 'SET_RENDER_MODE'; mode: RenderMode }
  | { type: 'SET_VIEW_MODE'; mode: ViewMode }
  | { type: 'SET_MATERIAL_3D'; material: Material3D }
  | { type: 'SET_SHOW_EDGES_3D'; show: boolean }
  | { type: 'SET_ACTIVE_SECTION'; section: string }
  | { type: 'SET_CUSTOM_PRESETS'; customPresets: CustomPresetSnapshot[]; activePresetId?: string | null }
  | { type: 'SET_EXPORT_DRAWER'; open: boolean }
  | { type: 'SET_EXPORT_OPTIONS'; options: Partial<ExportOptions> }
  | { type: 'SET_EXPORT_RESULTS'; results: ExportResultItem[] }
  | { type: 'TRIGGER_PREVIEW_FADE' }
  | { type: 'SET_MOBILE_NAV'; open: boolean }
  | { type: 'SET_MOBILE_PARAMS'; open: boolean };

function getInitialStage(): ExperienceStage {
  if (typeof window === 'undefined') return 'giftbox';
  const search = new URLSearchParams(window.location.search);
  return search.get('autostart') === '1' ? 'studio' : 'giftbox';
}

const initialState: AppState = {
  experienceStage: getInitialStage(),
  selectedWindowIndex: 0,
  presetFlakes: [],
  params: { ...DEFAULT_PARAMS },
  shape: null,
  isGenerating: true,
  renderMode: 'wireframe',
  viewMode: '2d',
  material3D: 'acrylic',
  showEdges3D: false,
  activeSection: 'sec-symmetry',
  activePresetId: 'classic-dendrite',
  customPresets: loadCustomPresets(),
  exportDrawerOpen: false,
  exportOptions: {
    formats: ['svg', 'dxf'],
    gcodeFeedRate: 600,
    gcodePower: 80,
    groupByLayer: true,
  },
  lastExportResults: [],
  previewFadeKey: 0,
  mobileNavOpen: false,
  mobileParamsOpen: false,
};

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SET_EXPERIENCE_STAGE':
      return {
        ...state,
        experienceStage: action.stage,
      };
    case 'SET_SELECTED_WINDOW':
      return {
        ...state,
        selectedWindowIndex: action.index,
      };
    case 'SET_PRESET_FLAKES':
      return {
        ...state,
        presetFlakes: action.flakes,
      };
    case 'SET_PARAM':
      return {
        ...state,
        activePresetId: PURE_STYLE_KEYS.has(action.key) ? state.activePresetId : null,
        params: {
          ...state.params,
          [action.key]: action.value,
        },
      };
    case 'SET_PARAMS_BATCH':
      return {
        ...state,
        activePresetId: action.presetId !== undefined ? action.presetId : state.activePresetId,
        params: action.params,
      };
    case 'RESET_GROUP': {
      const next = { ...state.params };
      for (const def of PARAM_DEFINITIONS) {
        if (def.group === action.group) {
          (next as Record<string, number | boolean>)[def.key] = def.defaultValue;
        }
      }
      if (action.group === 'render') {
        next.showGrid = DEFAULT_PARAMS.showGrid;
      }
      return {
        ...state,
        activePresetId: null,
        params: next,
      };
    }
    case 'SET_SHAPE':
      return {
        ...state,
        shape: action.shape,
        isGenerating: false,
      };
    case 'SET_GENERATING':
      return {
        ...state,
        isGenerating: action.value,
      };
    case 'SET_RENDER_MODE':
      return {
        ...state,
        renderMode: action.mode,
      };
    case 'SET_VIEW_MODE':
      return {
        ...state,
        viewMode: action.mode,
      };
    case 'SET_MATERIAL_3D':
      return {
        ...state,
        material3D: action.material,
      };
    case 'SET_SHOW_EDGES_3D':
      return {
        ...state,
        showEdges3D: action.show,
      };
    case 'SET_ACTIVE_SECTION':
      return {
        ...state,
        activeSection: action.section,
      };
    case 'SET_CUSTOM_PRESETS':
      return {
        ...state,
        customPresets: action.customPresets,
        activePresetId:
          action.activePresetId !== undefined ? action.activePresetId : state.activePresetId,
      };
    case 'SET_EXPORT_DRAWER':
      return {
        ...state,
        exportDrawerOpen: action.open,
      };
    case 'SET_EXPORT_OPTIONS':
      return {
        ...state,
        exportOptions: {
          ...state.exportOptions,
          ...action.options,
        },
      };
    case 'SET_EXPORT_RESULTS':
      return {
        ...state,
        lastExportResults: action.results,
      };
    case 'TRIGGER_PREVIEW_FADE':
      return {
        ...state,
        previewFadeKey: state.previewFadeKey + 1,
      };
    case 'SET_MOBILE_NAV':
      return {
        ...state,
        mobileNavOpen: action.open,
        mobileParamsOpen: action.open ? false : state.mobileParamsOpen,
      };
    case 'SET_MOBILE_PARAMS':
      return {
        ...state,
        mobileParamsOpen: action.open,
        mobileNavOpen: action.open ? false : state.mobileNavOpen,
      };
    default:
      return state;
  }
}

const PURE_STYLE_KEYS = new Set<ParamKey>([
  'strokeWidth',
  'strokeOpacity',
  'fillOpacity',
  'gradientIntensity',
  'showGrid',
  'rotationSpeed3D',
  'thicknessMm',
  'kerfMm',
  'layers',
  'layerRotationDeg',
]);

function getGeometrySignature(p: SnowflakeParams): string {
  const keys = (Object.keys(p) as ParamKey[]).filter((k) => !PURE_STYLE_KEYS.has(k));
  return keys.map((k) => `${k}:${p[k]}`).join('|');
}

interface StudioContextValue {
  state: AppState;
  setExperienceStage: (stage: ExperienceStage) => void;
  openHouseWindow: (windowIndex: number, presetId: string) => void;
  openStudioFromWindow: () => void;
  setParam: (key: ParamKey, value: number | boolean) => void;
  resetParam: (key: ParamKey) => void;
  resetGroup: (group: 'morphology' | 'physics' | 'render' | 'fabrication') => void;
  applyPreset: (presetId: string) => void;
  saveCurrentAsPreset: (name: string) => {
    ok: boolean;
    error?: string;
    preset?: CustomPresetSnapshot;
  };
  deleteCustomPreset: (presetId: string) => void;
  randomizeParams: () => void;
  randomizeSeed: () => void;
  setRenderMode: (mode: RenderMode) => void;
  setViewMode: (mode: ViewMode) => void;
  setMaterial3D: (material: Material3D) => void;
  setShowEdges3D: (show: boolean) => void;
  setActiveSection: (section: string) => void;
  setExportDrawerOpen: (open: boolean) => void;
  setExportOptions: (opts: Partial<ExportOptions>) => void;
  setExportResults: (results: ExportResultItem[]) => void;
  setMobileNavOpen: (open: boolean) => void;
  setMobileParamsOpen: (open: boolean) => void;
  getGroupModifiedCount: (group: 'morphology' | 'physics' | 'render' | 'fabrication') => number;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(reducer, initialState);

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const batchRequestIdRef = useRef(0);
  const latestParamsRef = useRef(state.params);
  latestParamsRef.current = state.params;
  const latestRenderModeRef = useRef(state.renderMode);
  latestRenderModeRef.current = state.renderMode;
  const customPresetsRef = useRef(state.customPresets);
  customPresetsRef.current = state.customPresets;
  const activePresetIdRef = useRef(state.activePresetId);
  activePresetIdRef.current = state.activePresetId;

  const lastGeoSigRef = useRef<string>('');
  const rafThrottleRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const presetAnimRef = useRef<number | null>(null);

  const dispatchWorker = useCallback((paramsToRun: SnowflakeParams) => {
    const worker = workerRef.current;
    if (!worker) return;
    requestIdRef.current += 1;
    const req: WorkerRequest = {
      type: 'generate',
      id: requestIdRef.current,
      params: paramsToRun,
    };
    dispatch({ type: 'SET_GENERATING', value: true });
    worker.postMessage(req);
  }, []);

  const dispatchPresetBatch = useCallback((customList: CustomPresetSnapshot[]) => {
    const worker = workerRef.current;
    if (!worker) return;
    batchRequestIdRef.current += 1;
    const combinedPresets = [
      ...customList.map((p) => ({
        id: p.id,
        name: p.name,
        params: { ...DEFAULT_PARAMS, ...p.params },
      })),
      ...PRESETS.map((p) => ({
        id: p.id,
        name: p.name,
        params: { ...DEFAULT_PARAMS, ...p.params },
      })),
    ];
    const req: WorkerRequest = {
      type: 'preset-batch',
      id: batchRequestIdRef.current,
      presets: combinedPresets,
    };
    worker.postMessage(req);
  }, []);

  // Initialize Web Worker once
  useEffect(() => {
    const worker = new Worker(new URL('../workers/snowflake.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'preset-batch') {
        if (msg.id < batchRequestIdRef.current) return;
        dispatch({ type: 'SET_PRESET_FLAKES', flakes: msg.flakes });
        return;
      }
      // Ignore stale out-of-order shape responses
      if (msg.id < requestIdRef.current - 1) return;
      dispatch({ type: 'SET_SHAPE', shape: msg.shape });
    };

    lastGeoSigRef.current = getGeometrySignature(latestParamsRef.current);
    dispatchWorker(latestParamsRef.current);
    dispatchPresetBatch(customPresetsRef.current);

    return () => {
      worker.terminate();
      workerRef.current = null;
      if (rafThrottleRef.current !== null) cancelAnimationFrame(rafThrottleRef.current);
      if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
      if (presetAnimRef.current !== null) cancelAnimationFrame(presetAnimRef.current);
    };
  }, [dispatchWorker, dispatchPresetBatch]);

  // Recompute preset batch silhouettes whenever saved custom presets update
  useEffect(() => {
    dispatchPresetBatch(state.customPresets);
  }, [state.customPresets, dispatchPresetBatch]);

  // Schedule Web Worker computation with rAF throttling + trailing debounce
  useEffect(() => {
    const sig = getGeometrySignature(state.params);
    if (sig === lastGeoSigRef.current) return;
    lastGeoSigRef.current = sig;

    if (rafThrottleRef.current === null) {
      rafThrottleRef.current = requestAnimationFrame(() => {
        rafThrottleRef.current = null;
        dispatchWorker(latestParamsRef.current);
      });
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      dispatchWorker(latestParamsRef.current);
    }, 90);
  }, [state.params, dispatchWorker]);

  const cancelPresetAnimation = useCallback(() => {
    if (presetAnimRef.current !== null) {
      cancelAnimationFrame(presetAnimRef.current);
      presetAnimRef.current = null;
    }
  }, []);

  const setParam = useCallback(
    (key: ParamKey, value: number | boolean) => {
      cancelPresetAnimation();
      dispatch({ type: 'SET_PARAM', key, value });
    },
    [cancelPresetAnimation],
  );

  const resetParam = useCallback(
    (key: ParamKey) => {
      cancelPresetAnimation();
      dispatch({ type: 'SET_PARAM', key, value: DEFAULT_PARAMS[key] });
    },
    [cancelPresetAnimation],
  );

  const resetGroup = useCallback(
    (group: 'morphology' | 'physics' | 'render' | 'fabrication') => {
      cancelPresetAnimation();
      dispatch({ type: 'RESET_GROUP', group });
    },
    [cancelPresetAnimation],
  );

  const applyPreset = useCallback(
    (presetId: string) => {
      const customPreset = customPresetsRef.current.find((p) => p.id === presetId);
      const builtinPreset = customPreset ? undefined : PRESETS.find((p) => p.id === presetId);
      const preset = customPreset ?? builtinPreset;
      if (!preset) return;

      cancelPresetAnimation();
      const startParams = { ...latestParamsRef.current };
      const targetParams: SnowflakeParams = customPreset
        ? {
            ...DEFAULT_PARAMS,
            ...customPreset.params,
          }
        : {
            ...DEFAULT_PARAMS,
            ...preset.params,
            // Preserve render & fabrication user settings for built-in presets
            strokeWidth: startParams.strokeWidth,
            strokeOpacity: startParams.strokeOpacity,
            fillOpacity: startParams.fillOpacity,
            gradientIntensity: startParams.gradientIntensity,
            showGrid: startParams.showGrid,
            targetSizeMm: startParams.targetSizeMm,
            thicknessMm: startParams.thicknessMm,
            kerfMm: startParams.kerfMm,
            minFeatureMm: startParams.minFeatureMm,
            layers: startParams.layers,
            layerRotationDeg: startParams.layerRotationDeg,
            rotationSpeed3D: startParams.rotationSpeed3D,
          };

      if (customPreset?.renderMode) {
        dispatch({ type: 'SET_RENDER_MODE', mode: customPreset.renderMode });
      }

      const startTime = performance.now();
      const durationMs = 150;

      const step = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - rawT, 3); // ease-out cubic

        const interpolated: SnowflakeParams = { ...targetParams };
        (Object.keys(targetParams) as ParamKey[]).forEach((key) => {
          const fromVal = startParams[key];
          const toVal = targetParams[key];
          if (typeof fromVal === 'number' && typeof toVal === 'number') {
            (interpolated as unknown as Record<string, number | boolean>)[key] =
              rawT >= 1 ? toVal : fromVal + (toVal - fromVal) * eased;
          }
        });

        dispatch({
          type: 'SET_PARAMS_BATCH',
          params: interpolated,
          presetId,
        });

        if (rawT < 1) {
          presetAnimRef.current = requestAnimationFrame(step);
        } else {
          presetAnimRef.current = null;
        }
      };

      presetAnimRef.current = requestAnimationFrame(step);
    },
    [cancelPresetAnimation],
  );

  const setExperienceStage = useCallback((stage: ExperienceStage) => {
    dispatch({ type: 'SET_EXPERIENCE_STAGE', stage });
  }, []);

  const openHouseWindow = useCallback(
    (windowIndex: number, presetId: string) => {
      dispatch({ type: 'SET_SELECTED_WINDOW', index: windowIndex });
      applyPreset(presetId);
      dispatch({ type: 'SET_EXPERIENCE_STAGE', stage: 'window' });
    },
    [applyPreset],
  );

  const openStudioFromWindow = useCallback(() => {
    dispatch({ type: 'SET_EXPERIENCE_STAGE', stage: 'studio' });
  }, []);

  const saveCurrentAsPreset = useCallback((rawName: string) => {
    const result = upsertCustomPreset(
      customPresetsRef.current,
      rawName,
      latestParamsRef.current,
      latestRenderModeRef.current,
    );
    if (result.error) {
      return { ok: false, error: result.error };
    }
    saveCustomPresets(result.presets);
    dispatch({
      type: 'SET_CUSTOM_PRESETS',
      customPresets: result.presets,
      activePresetId: result.savedPreset.id,
    });
    return { ok: true, preset: result.savedPreset };
  }, []);

  const deleteCustomPreset = useCallback((presetId: string) => {
    const next = removeCustomPreset(customPresetsRef.current, presetId);
    saveCustomPresets(next);
    dispatch({
      type: 'SET_CUSTOM_PRESETS',
      customPresets: next,
      activePresetId: activePresetIdRef.current === presetId ? null : activePresetIdRef.current,
    });
  }, []);

  const randomizeParams = useCallback(() => {
    cancelPresetAnimation();
    const sampled = sampleAestheticParams(latestParamsRef.current);
    dispatch({ type: 'SET_PARAMS_BATCH', params: sampled, presetId: null });
    dispatch({ type: 'TRIGGER_PREVIEW_FADE' });
  }, [cancelPresetAnimation]);

  const randomizeSeed = useCallback(() => {
    cancelPresetAnimation();
    const nextSeed = Math.floor(Math.random() * 10000);
    dispatch({ type: 'SET_PARAM', key: 'seed', value: nextSeed });
  }, [cancelPresetAnimation]);

  const setRenderMode = useCallback((mode: RenderMode) => {
    dispatch({ type: 'SET_RENDER_MODE', mode });
  }, []);

  const setViewMode = useCallback((mode: ViewMode) => {
    dispatch({ type: 'SET_VIEW_MODE', mode });
  }, []);

  const setMaterial3D = useCallback((material: Material3D) => {
    dispatch({ type: 'SET_MATERIAL_3D', material });
  }, []);

  const setShowEdges3D = useCallback((show: boolean) => {
    dispatch({ type: 'SET_SHOW_EDGES_3D', show });
  }, []);

  const setActiveSection = useCallback((section: string) => {
    dispatch({ type: 'SET_ACTIVE_SECTION', section });
  }, []);

  const setExportDrawerOpen = useCallback((open: boolean) => {
    dispatch({ type: 'SET_EXPORT_DRAWER', open });
  }, []);

  const setExportOptions = useCallback((options: Partial<ExportOptions>) => {
    dispatch({ type: 'SET_EXPORT_OPTIONS', options });
  }, []);

  const setExportResults = useCallback((results: ExportResultItem[]) => {
    dispatch({ type: 'SET_EXPORT_RESULTS', results });
  }, []);

  const setMobileNavOpen = useCallback((open: boolean) => {
    dispatch({ type: 'SET_MOBILE_NAV', open });
  }, []);

  const setMobileParamsOpen = useCallback((open: boolean) => {
    dispatch({ type: 'SET_MOBILE_PARAMS', open });
  }, []);

  const getGroupModifiedCount = useCallback(
    (group: 'morphology' | 'physics' | 'render' | 'fabrication') => {
      let count = 0;
      for (const def of PARAM_DEFINITIONS) {
        if (def.group !== group) continue;
        const curr = state.params[def.key];
        const base = def.defaultValue;
        if (typeof curr === 'number' && Math.abs(curr - base) > 1e-3) {
          count++;
        }
      }
      if (group === 'render' && state.params.showGrid !== DEFAULT_PARAMS.showGrid) {
        count++;
      }
      return count;
    },
    [state.params],
  );

  const value = useMemo<StudioContextValue>(
    () => ({
      state,
      setExperienceStage,
      openHouseWindow,
      openStudioFromWindow,
      setParam,
      resetParam,
      resetGroup,
      applyPreset,
      saveCurrentAsPreset,
      deleteCustomPreset,
      randomizeParams,
      randomizeSeed,
      setRenderMode,
      setViewMode,
      setMaterial3D,
      setShowEdges3D,
      setActiveSection,
      setExportDrawerOpen,
      setExportOptions,
      setExportResults,
      setMobileNavOpen,
      setMobileParamsOpen,
      getGroupModifiedCount,
    }),
    [
      state,
      setExperienceStage,
      openHouseWindow,
      openStudioFromWindow,
      setParam,
      resetParam,
      resetGroup,
      applyPreset,
      saveCurrentAsPreset,
      deleteCustomPreset,
      randomizeParams,
      randomizeSeed,
      setRenderMode,
      setViewMode,
      setMaterial3D,
      setShowEdges3D,
      setActiveSection,
      setExportDrawerOpen,
      setExportOptions,
      setExportResults,
      setMobileNavOpen,
      setMobileParamsOpen,
      getGroupModifiedCount,
    ],
  );

  return React.createElement(StudioContext.Provider, { value }, children);
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudio must be used within StudioProvider');
  }
  return ctx;
}
