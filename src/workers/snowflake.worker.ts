import { generateSnowflake } from '../core/snowflake';
import { PresetFlakeGraphic, SnowflakeParams, SnowflakeShape } from '../types';

export type WorkerRequest =
  | {
      type?: 'generate';
      id: number;
      params: SnowflakeParams;
    }
  | {
      type: 'preset-batch';
      id: number;
      presets: Array<{ id: string; name: string; params: SnowflakeParams }>;
    };

export type WorkerResponse =
  | {
      type: 'generate';
      id: number;
      shape: SnowflakeShape;
    }
  | {
      type: 'preset-batch';
      id: number;
      flakes: PresetFlakeGraphic[];
    };

function buildCenteredPathD(shape: SnowflakeShape): { pathD: string; viewExtent: number } {
  if (!shape.contours.length) return { pathD: '', viewExtent: 80 };
  const cx = (shape.bounds.minX + shape.bounds.maxX) * 0.5;
  const cy = (shape.bounds.minY + shape.bounds.maxY) * 0.5;
  const viewExtent = Math.max(shape.bounds.w, shape.bounds.h, 40) * 0.62;
  const pathD = shape.contours
    .map((contour) => {
      if (!contour.length) return '';
      const segs = contour.map(
        (p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x - cx).toFixed(1)} ${(p.y - cy).toFixed(1)}`,
      );
      segs.push('Z');
      return segs.join(' ');
    })
    .filter(Boolean)
    .join(' ');
  return { pathD, viewExtent };
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const data = event.data;
  if (data.type === 'preset-batch') {
    const flakes: PresetFlakeGraphic[] = data.presets.map((preset) => {
      const shape = generateSnowflake(preset.params);
      const { pathD, viewExtent } = buildCenteredPathD(shape);
      return {
        id: preset.id,
        name: preset.name,
        pathD,
        viewExtent,
      };
    });
    const response: WorkerResponse = {
      type: 'preset-batch',
      id: data.id,
      flakes,
    };
    self.postMessage(response);
    return;
  }

  const shape = generateSnowflake(data.params);
  const response: WorkerResponse = { type: 'generate', id: data.id, shape };
  self.postMessage(response);
};
