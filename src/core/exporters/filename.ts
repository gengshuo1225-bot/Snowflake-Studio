import { ExportFormat, SnowflakeParams } from '../../types';

export function buildExportFilename(params: SnowflakeParams, format: ExportFormat): string {
  const temp = Math.round(params.temperature);
  const dS = params.supersaturation.toFixed(2).replace(/\.?0+$/, '') || '0';
  const seed = String(Math.round(params.seed)).padStart(4, '0');
  const size = Math.round(params.targetSizeMm);
  return `Snowflake_T${temp}C_dS${dS}_seed${seed}_${size}mm.${format}`;
}
