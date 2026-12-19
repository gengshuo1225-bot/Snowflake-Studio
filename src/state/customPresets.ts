import { CustomPresetSnapshot, ParamKey, RenderMode, SnowflakeParams } from '../types';
import { DEFAULT_PARAMS, PARAM_DEFINITIONS } from './presets';

export const CUSTOM_PRESETS_STORAGE_KEY = 'snowflake_studio_custom_presets_v1';

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

function getBrowserStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizePresetParams(raw: unknown): SnowflakeParams {
  const base: SnowflakeParams = { ...DEFAULT_PARAMS };
  if (!raw || typeof raw !== 'object') return base;

  const input = raw as Record<string, unknown>;
  for (const def of PARAM_DEFINITIONS) {
    const val = input[def.key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const clamped = clamp(val, def.min, def.max);
      (base as unknown as Record<string, number | boolean>)[def.key] = def.isInteger
        ? Math.round(clamped)
        : clamped;
    }
  }
  if (typeof input.showGrid === 'boolean') {
    base.showGrid = input.showGrid;
  }
  return base;
}

function sanitizeRenderMode(raw: unknown): RenderMode {
  if (raw === 'wireframe' || raw === 'fill' || raw === 'ice-gradient') {
    return raw;
  }
  return 'wireframe';
}

export function formatPresetSummary(params: SnowflakeParams): string {
  const temp = `${params.temperature.toFixed(1)}°C`;
  const sym = `${Math.round(params.symmetry)}重`;
  const size = `${Math.round(params.targetSizeMm)}mm`;
  return `T ${temp} · ${sym} · 种子 ${String(Math.round(params.seed)).padStart(4, '0')} · ${size}`;
}

export function suggestPresetName(params: SnowflakeParams): string {
  const temp = Math.round(params.temperature);
  const sym = Math.round(params.symmetry);
  return `雪晶 ${temp}°C · ${sym}重`;
}

export function loadCustomPresets(storage?: StorageReader | null): CustomPresetSnapshot[] {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return [];

  try {
    const rawJson = store.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!rawJson) return [];
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];

    const valid: CustomPresetSnapshot[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
      const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
      if (!id || !name || seenIds.has(id)) continue;
      seenIds.add(id);

      const params = sanitizePresetParams(obj.params);
      const createdAt =
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now();
      const description =
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim()
          : formatPresetSummary(params);

      valid.push({
        id,
        name: name.slice(0, 40),
        description,
        isCustom: true,
        createdAt,
        renderMode: sanitizeRenderMode(obj.renderMode),
        params,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomPresets(
  presets: CustomPresetSnapshot[],
  storage?: StorageWriter | null,
): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

export function upsertCustomPreset(
  existing: CustomPresetSnapshot[],
  rawName: string,
  params: SnowflakeParams,
  renderMode: RenderMode,
): { presets: CustomPresetSnapshot[]; savedPreset: CustomPresetSnapshot; error?: string } {
  const name = rawName.trim().slice(0, 40);
  if (!name) {
    return {
      presets: existing,
      savedPreset: existing[0],
      error: '请输入预设名称',
    };
  }

  const sanitizedParams = sanitizePresetParams(params);
  // Copy all numeric/boolean values cleanly
  const snapshotParams: SnowflakeParams = { ...sanitizedParams };
  (Object.keys(DEFAULT_PARAMS) as ParamKey[]).forEach((k) => {
    (snapshotParams as unknown as Record<string, number | boolean>)[k] = sanitizedParams[k];
  });

  const now = Date.now();
  const matchIdx = existing.findIndex(
    (p) => p.name.toLowerCase() === name.toLowerCase(),
  );

  if (matchIdx >= 0) {
    const updated: CustomPresetSnapshot = {
      ...existing[matchIdx],
      name,
      description: formatPresetSummary(snapshotParams),
      createdAt: now,
      renderMode: sanitizeRenderMode(renderMode),
      params: snapshotParams,
    };
    const next = [updated, ...existing.filter((_, idx) => idx !== matchIdx)];
    return { presets: next, savedPreset: updated };
  }

  const created: CustomPresetSnapshot = {
    id: `custom-${now}-${Math.floor(Math.random() * 10000)}`,
    name,
    description: formatPresetSummary(snapshotParams),
    isCustom: true,
    createdAt: now,
    renderMode: sanitizeRenderMode(renderMode),
    params: snapshotParams,
  };
  return {
    presets: [created, ...existing],
    savedPreset: created,
  };
}

export function removeCustomPreset(
  existing: CustomPresetSnapshot[],
  presetId: string,
): CustomPresetSnapshot[] {
  return existing.filter((p) => p.id !== presetId);
}
