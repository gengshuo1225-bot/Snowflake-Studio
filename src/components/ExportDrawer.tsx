import React, { useMemo, useState } from 'react';
import { exportSnowflakeDXF } from '../core/exporters/dxf';
import { buildExportFilename } from '../core/exporters/filename';
import { exportSnowflakeGcode } from '../core/exporters/gcode';
import { exportSnowflakeSTL } from '../core/exporters/stl';
import { exportSnowflakeSVG } from '../core/exporters/svg';
import { prepareContoursForExport } from '../core/geometry';
import { useStudio } from '../state/store';
import { ExportFormat, ExportResultItem } from '../types';

const FORMAT_OPTIONS: Array<{ id: ExportFormat; title: string; desc: string }> = [
  { id: 'svg', title: 'SVG (1:1 矢量)', desc: 'viewBox 与物理尺寸均为 mm，闭合 <path> fill="none"' },
  { id: 'dxf', title: 'DXF (R12 激光切割)', desc: 'ASCII POLYLINE 闭合实体，兼容 LaserGRBL / LightBurn / AutoCAD' },
  { id: 'stl', title: 'STL (3D 打印实体)', desc: '按材料厚度与层数挤出为封闭流形二进制网格' },
  { id: 'gcode', title: 'G-code (2D 切割刀路)', desc: '包含 G0 空移与 G1 线性切割指令，支持进给与功率调节' },
];

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExportDrawer: React.FC = () => {
  const {
    state,
    setExportDrawerOpen,
    setExportOptions,
    setExportResults,
  } = useStudio();

  const { exportDrawerOpen, exportOptions, shape, params, lastExportResults } = state;
  const [exporting, setExporting] = useState(false);

  const preflight = useMemo(() => {
    if (!shape) return null;
    return prepareContoursForExport(
      shape.contours,
      shape.bounds,
      params.targetSizeMm,
      params.kerfMm,
      params.minFeatureMm,
      params.layers,
      params.layerRotationDeg,
    );
  }, [shape, params.targetSizeMm, params.kerfMm, params.minFeatureMm, params.layers, params.layerRotationDeg]);

  const toggleFormat = (fmt: ExportFormat) => {
    const exists = exportOptions.formats.includes(fmt);
    const next = exists
      ? exportOptions.formats.filter((f) => f !== fmt)
      : [...exportOptions.formats, fmt];
    setExportOptions({ formats: next });
  };

  const handleExport = () => {
    if (!shape || exportOptions.formats.length === 0) return;
    setExporting(true);

    const results: ExportResultItem[] = [];
    for (const fmt of exportOptions.formats) {
      const fileName = buildExportFilename(params, fmt);

      if (fmt === 'svg') {
        const res = exportSnowflakeSVG(shape.contours, shape.bounds, params, exportOptions.groupByLayer);
        const blob = new Blob([res.content], { type: 'image/svg+xml;charset=utf-8' });
        triggerBlobDownload(blob, fileName);
        results.push({
          format: 'svg',
          fileName,
          sizeBytes: blob.size,
          pathCount: res.prep.totalPathCount,
          validationSummary:
            res.prep.validation.warnings.length === 0
              ? '闭合且无自交，尺寸校验通过'
              : res.prep.validation.warnings.join('；'),
          hasWarnings: res.prep.validation.warnings.length > 0,
        });
      } else if (fmt === 'dxf') {
        const res = exportSnowflakeDXF(shape.contours, shape.bounds, params, exportOptions.groupByLayer);
        const blob = new Blob([res.content], { type: 'application/dxf;charset=utf-8' });
        triggerBlobDownload(blob, fileName);
        results.push({
          format: 'dxf',
          fileName,
          sizeBytes: blob.size,
          pathCount: res.prep.totalPathCount,
          validationSummary:
            res.prep.validation.warnings.length === 0
              ? 'R12 闭合 POLYLINE 校验通过'
              : res.prep.validation.warnings.join('；'),
          hasWarnings: res.prep.validation.warnings.length > 0,
        });
      } else if (fmt === 'stl') {
        const res = exportSnowflakeSTL(shape.contours, shape.bounds, params);
        const arrayBuf = res.buffer.buffer.slice(
          res.buffer.byteOffset,
          res.buffer.byteOffset + res.buffer.byteLength,
        ) as ArrayBuffer;
        const blob = new Blob([arrayBuf], { type: 'application/octet-stream' });
        triggerBlobDownload(blob, fileName);
        results.push({
          format: 'stl',
          fileName,
          sizeBytes: blob.size,
          pathCount: res.triangleCount,
          validationSummary: `共 ${res.triangleCount} 个三角面片，封闭流形网格`,
          hasWarnings: res.prep.validation.warnings.length > 0,
        });
      } else if (fmt === 'gcode') {
        const res = exportSnowflakeGcode(
          shape.contours,
          shape.bounds,
          params,
          exportOptions.gcodeFeedRate,
          exportOptions.gcodePower,
        );
        const blob = new Blob([res.content], { type: 'text/plain;charset=utf-8' });
        triggerBlobDownload(blob, fileName);
        results.push({
          format: 'gcode',
          fileName,
          sizeBytes: blob.size,
          pathCount: res.prep.totalPathCount,
          validationSummary: `F${Math.round(exportOptions.gcodeFeedRate)} · S${Math.round((exportOptions.gcodePower / 100) * 1000)}`,
          hasWarnings: res.prep.validation.warnings.length > 0,
        });
      }
    }

    setExportResults(results);
    setExporting(false);
  };

  if (!exportDrawerOpen) return null;

  const feedPercent = (((exportOptions.gcodeFeedRate - 100) / 2900) * 100).toFixed(2);
  const powerPercent = (((exportOptions.gcodePower - 10) / 90) * 100).toFixed(2);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="工程导出面板">
      <div
        className="fixed inset-0 bg-[#3D2820]/20 transition-opacity duration-200"
        onClick={() => setExportDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside className="sf-sketch-card relative w-[380px] max-w-[94vw] h-full bg-[var(--color-bg-card)] border-l border-[var(--color-border)] shadow-[var(--shadow-card)] flex flex-col z-10">
        <div className="sf-sketch-divider-b h-[52px] px-5 border-b border-[var(--color-border)] flex items-center justify-between shrink-0">
          <h2 className="text-[15px] font-semibold text-[var(--color-text-primary)]">导出切割与打印文件</h2>
          <button
            type="button"
            onClick={() => setExportDrawerOpen(false)}
            aria-label="关闭导出面板"
            className="p-1.5 rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto sf-scroll p-5 space-y-5">
          {/* Format Selection */}
          <div>
            <h3 className="text-[12px] font-semibold text-[var(--color-text-primary)] mb-2.5">
              选择导出格式（可多选）
            </h3>
            <div className="space-y-2">
              {FORMAT_OPTIONS.map((opt) => {
                const checked = exportOptions.formats.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3 rounded-[var(--radius-md)] border cursor-pointer transition-colors duration-150 ${
                      checked
                        ? 'border-[var(--color-accent-primary)] bg-[var(--color-accent-primary-soft)]'
                        : 'border-[var(--color-border)] bg-[var(--color-bg-app)] hover:bg-[var(--color-bg-hover)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFormat(opt.id)}
                      className="mt-0.5 accent-[var(--color-accent-primary)]"
                    />
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold text-[var(--color-text-primary)]">
                        {opt.title}
                      </div>
                      <div className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                        {opt.desc}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Layer Grouping Option */}
          <div className="flex items-center justify-between py-2 border-y border-[var(--color-border)]">
            <div>
              <div className="text-[12px] font-medium text-[var(--color-text-primary)]">
                按层分组输出
              </div>
              <div className="text-[11px] text-[var(--color-text-secondary)]">
                SVG 生成 &lt;g id="layer-n"&gt;，DXF 分配独立图层
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="按层分组输出"
              checked={exportOptions.groupByLayer}
              onChange={(e) => setExportOptions({ groupByLayer: e.target.checked })}
              className="accent-[var(--color-accent-primary)]"
            />
          </div>

          {/* G-code Parameters (Sliders only) */}
          {exportOptions.formats.includes('gcode') && (
            <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-bg-app)] border border-[var(--color-border)] space-y-3">
              <div className="text-[12px] font-semibold text-[var(--color-text-primary)]">
                G-code 加工参数
              </div>

              <div>
                <div className="flex justify-between text-[12px] mb-1">
                  <label htmlFor="gcode-feed" className="text-[var(--color-text-primary)]">
                    进给速度
                  </label>
                  <span className="tabular-nums text-[var(--color-text-primary)]">
                    {Math.round(exportOptions.gcodeFeedRate)} mm/min
                  </span>
                </div>
                <input
                  id="gcode-feed"
                  type="range"
                  className="sf-slider"
                  min={100}
                  max={3000}
                  step="any"
                  value={exportOptions.gcodeFeedRate}
                  style={{
                    background: `linear-gradient(to right, var(--color-accent-primary) 0%, var(--color-accent-primary) ${feedPercent}%, var(--color-border) ${feedPercent}%, var(--color-border) 100%)`,
                  }}
                  onChange={(e) => setExportOptions({ gcodeFeedRate: parseFloat(e.target.value) })}
                />
              </div>

              <div>
                <div className="flex justify-between text-[12px] mb-1">
                  <label htmlFor="gcode-power" className="text-[var(--color-text-primary)]">
                    激光 / 主轴功率
                  </label>
                  <span className="tabular-nums text-[var(--color-text-primary)]">
                    {Math.round(exportOptions.gcodePower)} %
                  </span>
                </div>
                <input
                  id="gcode-power"
                  type="range"
                  className="sf-slider"
                  min={10}
                  max={100}
                  step="any"
                  value={exportOptions.gcodePower}
                  style={{
                    background: `linear-gradient(to right, var(--color-accent-primary) 0%, var(--color-accent-primary) ${powerPercent}%, var(--color-border) ${powerPercent}%, var(--color-border) 100%)`,
                  }}
                  onChange={(e) => setExportOptions({ gcodePower: parseFloat(e.target.value) })}
                />
              </div>
            </div>
          )}

          {/* Preflight Check Summary */}
          {preflight && (
            <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--color-bg-app)] border border-[var(--color-border)] space-y-1.5 text-[11px]">
              <div className="text-[12px] font-semibold text-[var(--color-text-primary)] mb-1">
                导出前几何校验
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[var(--color-text-secondary)]">物理外接尺寸</span>
                <span className="text-[var(--color-text-primary)]">
                  {preflight.boundsMm.w.toFixed(1)} × {preflight.boundsMm.h.toFixed(1)} mm
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[var(--color-text-secondary)]">切缝补偿 kerf</span>
                <span className="text-[var(--color-text-primary)]">{params.kerfMm.toFixed(2)} mm</span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[var(--color-text-secondary)]">总导出路径 / 层数</span>
                <span className="text-[var(--color-text-primary)]">
                  {preflight.totalPathCount} 条 · {preflight.layers.length} 层
                </span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span className="text-[var(--color-text-secondary)]">最小特征边长</span>
                <span
                  className={
                    preflight.validation.minFeatureOk
                      ? 'text-[var(--color-success)] font-medium'
                      : 'text-[var(--color-danger)] font-medium'
                  }
                >
                  {preflight.validation.minFeatureActualMm.toFixed(2)} mm (阈值 {params.minFeatureMm.toFixed(2)} mm)
                </span>
              </div>

              {preflight.validation.warnings.length > 0 && (
                <div className="mt-2 p-2 rounded bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] text-[var(--color-danger)]">
                  {preflight.validation.warnings.map((w, idx) => (
                    <div key={idx}>{w}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Export Results Log */}
          {lastExportResults.length > 0 && (
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[var(--color-text-primary)]">
                最近导出结果
              </div>
              {lastExportResults.map((item) => (
                <div
                  key={item.fileName}
                  className="p-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-card)] text-[11px] space-y-1"
                >
                  <div className="font-medium text-[var(--color-text-primary)] break-all tabular-nums">
                    {item.fileName}
                  </div>
                  <div className="text-[var(--color-text-secondary)] tabular-nums">
                    大小 {formatBytes(item.sizeBytes)} · {item.format === 'stl' ? `${item.pathCount} 面片` : `${item.pathCount} 条路径`}
                  </div>
                  <div className={item.hasWarnings ? 'text-[var(--color-warning)]' : 'text-[var(--color-success)]'}>
                    {item.validationSummary}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--color-border)] bg-[var(--color-bg-card)] shrink-0">
          <button
            type="button"
            disabled={exporting || exportOptions.formats.length === 0 || !shape}
            onClick={handleExport}
            className="w-full h-10 rounded-[var(--radius-sm)] bg-[var(--color-accent-primary)] hover:bg-[var(--color-accent-primary-hover)] disabled:opacity-45 text-white text-[13px] font-semibold transition-colors duration-150 cursor-pointer"
          >
            {exporting
              ? '正在生成文件...'
              : `导出所选格式 (${exportOptions.formats.length})`}
          </button>
        </div>
      </aside>
    </div>
  );
};
