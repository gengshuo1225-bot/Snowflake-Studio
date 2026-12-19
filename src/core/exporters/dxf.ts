import { Point, SnowflakeParams } from '../../types';
import { ExportPreparationResult, prepareContoursForExport } from '../geometry';

export interface DxfExportOutput {
  content: string;
  prep: ExportPreparationResult;
}

/**
 * Generates an R12 (AC1009) ASCII DXF file in millimeters with closed POLYLINE entities (flag 1).
 * Compatible with LaserGRBL, LightBurn, and AutoCAD.
 */
export function exportSnowflakeDXF(
  rawContours: Point[][],
  rawBounds: { w: number; h: number },
  params: SnowflakeParams,
  groupByLayer = true,
): DxfExportOutput {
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
  const out: string[] = [];

  const pushPair = (code: number | string, val: string | number) => {
    out.push(String(code), String(val));
  };

  // HEADER section
  pushPair(0, 'SECTION');
  pushPair(2, 'HEADER');
  pushPair(9, '$ACADVER');
  pushPair(1, 'AC1009');
  pushPair(9, '$INSUNITS');
  pushPair(70, 4); // 4 = millimeters
  pushPair(9, '$MEASUREMENT');
  pushPair(70, 1); // 1 = metric
  pushPair(9, '$EXTMIN');
  pushPair(10, (-half).toFixed(4));
  pushPair(20, (-half).toFixed(4));
  pushPair(30, '0.0');
  pushPair(9, '$EXTMAX');
  pushPair(10, half.toFixed(4));
  pushPair(20, half.toFixed(4));
  pushPair(30, '0.0');
  pushPair(0, 'ENDSEC');

  // TABLES section (Layers)
  pushPair(0, 'SECTION');
  pushPair(2, 'TABLES');
  pushPair(0, 'TABLE');
  pushPair(2, 'LAYER');
  pushPair(70, groupByLayer ? prep.layers.length : 1);

  if (groupByLayer) {
    for (const layer of prep.layers) {
      pushPair(0, 'LAYER');
      pushPair(2, `SNOWFLAKE_L${layer.layerIndex}`);
      pushPair(70, 0);
      pushPair(62, (layer.layerIndex % 6) + 1); // AutoCAD color index
      pushPair(6, 'CONTINUOUS');
    }
  } else {
    pushPair(0, 'LAYER');
    pushPair(2, 'SNOWFLAKE');
    pushPair(70, 0);
    pushPair(62, 5);
    pushPair(6, 'CONTINUOUS');
  }
  pushPair(0, 'ENDTAB');
  pushPair(0, 'ENDSEC');

  // ENTITIES section
  pushPair(0, 'SECTION');
  pushPair(2, 'ENTITIES');

  for (const layer of prep.layers) {
    const layerName = groupByLayer ? `SNOWFLAKE_L${layer.layerIndex}` : 'SNOWFLAKE';
    for (const contour of layer.contours) {
      if (contour.length < 3) continue;

      pushPair(0, 'POLYLINE');
      pushPair(8, layerName);
      pushPair(66, 1); // vertices follow
      pushPair(10, '0.0');
      pushPair(20, '0.0');
      pushPair(30, '0.0');
      pushPair(70, 1); // 1 = closed polyline

      for (const pt of contour) {
        pushPair(0, 'VERTEX');
        pushPair(8, layerName);
        pushPair(10, pt.x.toFixed(4));
        pushPair(20, (-pt.y).toFixed(4)); // Flip SVG Y-down to CAD Y-up
        pushPair(30, '0.0');
      }

      pushPair(0, 'SEQEND');
      pushPair(8, layerName);
    }
  }

  pushPair(0, 'ENDSEC');
  pushPair(0, 'EOF');

  return {
    content: out.join('\n') + '\n',
    prep,
  };
}
