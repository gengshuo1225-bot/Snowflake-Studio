import { Point, SnowflakeParams } from '../../types';
import { ExportPreparationResult, prepareContoursForExport } from '../geometry';

export interface GcodeExportOutput {
  content: string;
  prep: ExportPreparationResult;
}

/**
 * Generates standard 2D laser/CNC cutting G-code (mm, absolute coordinates).
 * Uses G0 rapid moves and G1 linear cutting moves with feedrate and S power.
 */
export function exportSnowflakeGcode(
  rawContours: Point[][],
  rawBounds: { w: number; h: number },
  params: SnowflakeParams,
  feedRate = 600,
  powerPercent = 80,
): GcodeExportOutput {
  const prep = prepareContoursForExport(
    rawContours,
    rawBounds,
    params.targetSizeMm,
    params.kerfMm,
    params.minFeatureMm,
    params.layers,
    params.layerRotationDeg,
  );

  const half = params.targetSizeMm * 0.5;
  const sValue = Math.round(Math.max(0, Math.min(1000, (powerPercent / 100) * 1000)));
  const feed = Math.round(Math.max(50, feedRate));

  const lines: string[] = [
    `; Snowflake Studio G-code`,
    `; Size: ${params.targetSizeMm.toFixed(1)}mm x ${params.targetSizeMm.toFixed(1)}mm`,
    `; Kerf compensation: ${params.kerfMm.toFixed(2)}mm | Feed: ${feed} mm/min | Power: ${powerPercent}% (S${sValue})`,
    `G21 ; Set units to millimeters`,
    `G90 ; Absolute positioning`,
    `M5 ; Ensure laser/spindle off`,
    `G0 F3000`,
  ];

  for (const layer of prep.layers) {
    lines.push(`; --- Layer ${layer.layerIndex} (rotation ${layer.rotationDeg.toFixed(1)} deg) ---`);
    for (let cIdx = 0; cIdx < layer.contours.length; cIdx++) {
      const contour = layer.contours[cIdx];
      if (contour.length < 3) continue;

      const start = contour[0];
      const sx = (start.x + half).toFixed(3);
      const sy = (-start.y + half).toFixed(3);

      lines.push(`; Path ${cIdx + 1}`);
      lines.push(`G0 X${sx} Y${sy}`);
      lines.push(`M3 S${sValue}`);

      for (let i = 1; i < contour.length; i++) {
        const pt = contour[i];
        const px = (pt.x + half).toFixed(3);
        const py = (-pt.y + half).toFixed(3);
        lines.push(`G1 X${px} Y${py} F${feed}`);
      }

      // Close loop back to start
      lines.push(`G1 X${sx} Y${sy} F${feed}`);
      lines.push(`M5`);
    }
  }

  lines.push(`G0 X0.000 Y0.000`);
  lines.push(`M2 ; End program`);

  return {
    content: lines.join('\n') + '\n',
    prep,
  };
}
