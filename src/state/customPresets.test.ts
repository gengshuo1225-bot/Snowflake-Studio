import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_PRESETS_STORAGE_KEY,
  loadCustomPresets,
  removeCustomPreset,
  saveCustomPresets,
  upsertCustomPreset,
} from './customPresets';
import { DEFAULT_PARAMS } from './presets';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('upsertCustomPreset creates, saves, and loads back identically across sessions', () => {
  const storage = createMemoryStorage();
  const modified = {
    ...DEFAULT_PARAMS,
    temperature: -21.5,
    symmetry: 5,
    plateRatio: 0.72,
    strokeWidth: 3.4,
    targetSizeMm: 140,
    showGrid: true,
  };

  const { presets, savedPreset, error } = upsertCustomPreset(
    [],
    '极寒五角厚板',
    modified,
    'ice-gradient',
  );
  assert.equal(error, undefined);
  assert.equal(presets.length, 1);
  assert.equal(savedPreset.name, '极寒五角厚板');
  assert.equal(savedPreset.renderMode, 'ice-gradient');
  assert.equal(savedPreset.params.temperature, -21.5);
  assert.equal(savedPreset.params.symmetry, 5);
  assert.equal(savedPreset.params.showGrid, true);

  assert.equal(saveCustomPresets(presets, storage), true);
  assert.ok(storage.getItem(CUSTOM_PRESETS_STORAGE_KEY));

  const reloaded = loadCustomPresets(storage);
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].id, savedPreset.id);
  assert.equal(reloaded[0].name, '极寒五角厚板');
  assert.equal(reloaded[0].renderMode, 'ice-gradient');
  assert.equal(reloaded[0].params.temperature, -21.5);
  assert.equal(reloaded[0].params.targetSizeMm, 140);
});

test('upsertCustomPreset rejects blank names and updates matching name without duplicates', () => {
  const blankRes = upsertCustomPreset([], '   ', DEFAULT_PARAMS, 'wireframe');
  assert.ok(blankRes.error);
  assert.equal(blankRes.presets.length, 0);

  const first = upsertCustomPreset([], '星晶一号', DEFAULT_PARAMS, 'wireframe');
  const second = upsertCustomPreset(
    first.presets,
    '星晶一号',
    { ...DEFAULT_PARAMS, temperature: -4.5 },
    'fill',
  );
  assert.equal(second.presets.length, 1);
  assert.equal(second.savedPreset.id, first.savedPreset.id);
  assert.equal(second.savedPreset.params.temperature, -4.5);
  assert.equal(second.savedPreset.renderMode, 'fill');
});

test('loadCustomPresets gracefully handles corrupt JSON and clamps out-of-range values', () => {
  const corruptStorage = {
    getItem: () => '{bad json',
  };
  assert.deepEqual(loadCustomPresets(corruptStorage), []);

  const weirdStorage = {
    getItem: () =>
      JSON.stringify([
        {
          id: 'custom-1',
          name: '边界测试',
          renderMode: 'unknown-mode',
          params: { temperature: -999, symmetry: 99 },
        },
        { id: '', name: 'missing id' },
      ]),
  };
  const loaded = loadCustomPresets(weirdStorage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].renderMode, 'wireframe');
  assert.equal(loaded[0].params.temperature, -30);
  assert.equal(loaded[0].params.symmetry, 6);
});

test('removeCustomPreset deletes only the targeted custom preset', () => {
  const p1 = upsertCustomPreset([], 'A', DEFAULT_PARAMS, 'wireframe');
  const p2 = upsertCustomPreset(p1.presets, 'B', DEFAULT_PARAMS, 'fill');
  const remaining = removeCustomPreset(p2.presets, p1.savedPreset.id);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].name, 'B');
});
