import { Point, SnowflakeParams } from '../../types';
import { ExportPreparationResult, prepareContoursForExport } from '../geometry';

function formatPathD(pts: Point[], offsetX: number, offsetY: number): string {
  if (pts.length === 0) return '';
  const parts: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const x = (pts[i].x + offsetX).toFixed(3);
    const y = (pts[i].y + offsetY).toFixed(3);
    parts.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export interface SvgExportOutput {
  content: string;
  prep: ExportPreparationResult;
}

export function exportSnowflakeSVG(
  rawContours: Point[][],
  rawBounds: { w: number; h: number },
  params: SnowflakeParams,
  groupByLayer = true,
): SvgExportOutput {
  const prep = prepareContoursForExport(
    rawContours,
    rawBounds,
    params.targetSizeMm,
    params.kerfMm,
    params.minFeatureMm,
    params.layers,
    params.layerRotationDeg,
  );

  const canvasSize = Number(params.targetSizeMm.toFixed(3));
  const half = canvasSize * 0.5;
  const strokeW = Math.max(0.1, Math.min(0.4, params.strokeWidth * 0.08)).toFixed(3);

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasSize}mm" height="${canvasSize}mm" viewBox="0 0 ${canvasSize} ${canvasSize}">`,
    `  <!-- Snowflake Studio | T=${params.temperature.toFixed(1)}C | dS=${params.supersaturation.toFixed(2)} | seed=${Math.round(params.seed)} | kerf=${params.kerfMm.toFixed(2)}mm -->`,
  ];

  if (groupByLayer) {
    for (const layer of prep.layers) {
      lines.push(`  <g id="layer-${layer.layerIndex}" data-rotation-deg="${layer.rotationDeg.toFixed(1)}">`);
      for (const contour of layer.contours) {
        const d = formatPathD(contour, half, half);
        lines.push(
          `    <path d="${d}" fill="none" stroke="#2C3E5C" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round" />`,
        );
      }
      lines.push(`  </g>`);
    }
  } else {
    for (const layer of prep.layers) {
      for (const contour of layer.contours) {
        const d = formatPathD(contour, half, half);
        lines.push(
          `  <path d="${d}" fill="none" stroke="#2C3E5C" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round" />`,
        );
      }
    }
  }

  lines.push(`</svg>`);

  return {
    content: lines.join('\n'),
    prep,
  };
}
