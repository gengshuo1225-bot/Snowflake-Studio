import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RenderMode } from '../types';
import { useStudio } from '../state/store';

export const Preview2D: React.FC = () => {
  const { state, setRenderMode, setParam } = useStudio();
  const { shape, params, renderMode, previewFadeKey } = state;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((prev) => Math.max(0.25, Math.min(8, prev * factor)));
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
    },
    [pan],
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  }, []);

  const handlePointerUp = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  // Build SVG path strings centered at (0, 0)
  const { combinedPathD, contourPaths, viewExtent } = useMemo(() => {
    if (!shape || shape.contours.length === 0) {
      return { combinedPathD: '', contourPaths: [] as string[], viewExtent: 120 };
    }

    const cx = (shape.bounds.minX + shape.bounds.maxX) * 0.5;
    const cy = (shape.bounds.minY + shape.bounds.maxY) * 0.5;
    const maxDim = Math.max(shape.bounds.w, shape.bounds.h, 40);

    const paths = shape.contours.map((contour) => {
      if (contour.length === 0) return '';
      const segs = contour.map(
        (p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x - cx).toFixed(2)} ${(p.y - cy).toFixed(2)}`,
      );
      segs.push('Z');
      return segs.join(' ');
    });

    return {
      combinedPathD: paths.join(' '),
      contourPaths: paths,
      viewExtent: maxDim * 0.72,
    };
  }, [shape]);

  const effectiveFillOpacity =
    renderMode === 'wireframe'
      ? params.fillOpacity
      : Math.max(renderMode === 'fill' ? 0.35 : 0.65, params.fillOpacity);

  const gradAlpha = Math.max(0.15, Math.min(0.95, 0.25 + params.gradientIntensity * 0.7));

  // Scale bar calculation in mm
  const scaleInfo = useMemo(() => {
    const rawDim = shape ? Math.max(shape.bounds.w, shape.bounds.h, 1) : 100;
    const pxPerRawUnit = 260 / (viewExtent * 2); // approximate viewport fit
    const mmPerRawUnit = params.targetSizeMm / rawDim;
    const pxPerMm = (pxPerRawUnit * zoom) / mmPerRawUnit;

    const niceSteps = [5, 10, 20, 25, 50, 100, 150];
    let barMm = 20;
    for (const candidate of niceSteps) {
      const px = candidate * pxPerMm;
      if (px >= 48 && px <= 130) {
        barMm = candidate;
        break;
      }
    }
    const barPx = Math.max(36, Math.min(160, barMm * pxPerMm));
    return { barMm, barPx };
  }, [shape, viewExtent, params.targetSizeMm, zoom]);

  const validation = shape?.validation;
  const closedOk = validation ? validation.isClosed && !validation.hasSelfIntersection : true;
  const minFeatOk = validation ? validation.minFeatureOk : true;

  const modes: Array<{ id: RenderMode; label: string }> = [
    { id: 'wireframe', label: '线稿' },
    { id: 'fill', label: '填充' },
    { id: 'ice-gradient', label: '冰晶渐变' },
  ];

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={resetView}
      data-testid="preview-2d-canvas"
      className="relative w-full h-full bg-[var(--color-canvas-bg)] overflow-hidden select-none cursor-grab active:cursor-grabbing"
    >
      {/* Subtle 1px Reference Grid */}
      {params.showGrid && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, var(--color-canvas-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--color-canvas-grid) 1px, transparent 1px)',
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
            backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)`,
          }}
        />
      )}

      {/* Top-Left Render Mode Segmented Control & Grid Toggle */}
      <div
        className="absolute top-3 left-3 z-10 flex items-center gap-2"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="sf-sketch-outline inline-flex items-center p-0.5 bg-[var(--color-bg-app)] border border-[var(--color-border)] rounded-[var(--radius-sm)] shadow-[var(--shadow-card)]">
          {modes.map((m) => {
            const active = renderMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setRenderMode(m.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-[4px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--color-bg-card)] text-[var(--color-accent-primary)] shadow-[var(--shadow-card)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setParam('showGrid', !params.showGrid)}
          aria-pressed={params.showGrid}
          title="切换画布参考网格"
          className={`sf-sketch-outline h-7 px-2.5 text-[11px] font-medium rounded-[var(--radius-sm)] border transition-colors duration-150 whitespace-nowrap cursor-pointer ${
            params.showGrid
              ? 'sf-sketch-outline-active bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)]'
              : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          }`}
        >
          网格
        </button>
      </div>

      {/* Main Snowflake SVG (Steady, Non-Flickering, Original Ice-Blue Colors Preserved) */}
      <div
        key={previewFadeKey}
        className="w-full h-full flex items-center justify-center sf-preview-fade pointer-events-none"
      >
        <svg
          className="w-[82%] h-[82%] max-w-[660px] max-h-[660px] overflow-visible"
          viewBox={`${-viewExtent} ${-viewExtent} ${viewExtent * 2} ${viewExtent * 2}`}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transition: dragRef.current.active ? 'none' : 'transform 120ms var(--ease-out)',
          }}
        >
          <defs>
            <radialGradient id="iceCrystalGrad" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.95} />
              <stop offset="55%" stopColor="#7FD4E8" stopOpacity={gradAlpha * 0.72} />
              <stop offset="100%" stopColor="#4A7DFF" stopOpacity={gradAlpha} />
            </radialGradient>
          </defs>

          <g>
            {/* Optional subtle skeleton centerline in wireframe mode */}
            {renderMode === 'wireframe' && shape && (
              <g opacity={0.3}>
                {shape.skeleton.map((seg, idx) => {
                  const cx = (shape.bounds.minX + shape.bounds.maxX) * 0.5;
                  const cy = (shape.bounds.minY + shape.bounds.maxY) * 0.5;
                  return (
                    <line
                      key={idx}
                      x1={seg.x1 - cx}
                      y1={seg.y1 - cy}
                      x2={seg.x2 - cx}
                      y2={seg.y2 - cy}
                      stroke="#7FD4E8"
                      strokeWidth={0.7}
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>
            )}

            {/* Fill Layer (even-odd preserves inner ice windows) */}
            {combinedPathD && (renderMode !== 'wireframe' || params.fillOpacity > 0) && (
              <path
                d={combinedPathD}
                fill={renderMode === 'ice-gradient' ? 'url(#iceCrystalGrad)' : 'var(--color-snowflake-fill)'}
                fillOpacity={effectiveFillOpacity}
                fillRule="evenodd"
              />
            )}

            {/* Crisp Contours Stroke (#2C3E5C) */}
            {contourPaths.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="none"
                stroke="var(--color-snowflake-stroke)"
                strokeWidth={params.strokeWidth}
                vectorEffect="non-scaling-stroke"
                strokeOpacity={params.strokeOpacity}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
          </g>
        </svg>
      </div>

      {/* Physical mm Scale Ruler (Bottom Right) */}
      <div
        className="absolute bottom-3 right-3 z-10 flex flex-col items-end gap-1 pointer-events-none"
        aria-label="物理尺寸标尺"
      >
        <div className="sf-sketch-outline bg-[var(--color-bg-card)]/92 border border-[var(--color-border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 shadow-[var(--shadow-card)] flex flex-col items-end gap-1">
          <div className="flex items-center gap-2 text-[10px] tabular-nums text-[var(--color-text-secondary)]">
            <span>直径 {params.targetSizeMm.toFixed(0)} mm</span>
            <span>·</span>
            <span>{(zoom * 100).toFixed(0)}%</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] tabular-nums text-[var(--color-text-primary)] font-medium">
              {scaleInfo.barMm} mm
            </span>
            <div
              className="h-1.5 border-x border-b border-[var(--color-text-primary)]"
              style={{ width: `${scaleInfo.barPx}px` }}
            />
          </div>
        </div>
        <span className="text-[10px] text-[var(--color-text-muted)]">滚轮缩放 · 拖拽平移 · 双击复位</span>
      </div>

      {/* Bottom-Left 3 Validation Badges */}
      <div
        className="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-1.5 max-w-[65%]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span className="sf-sketch-outline inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-bg-card)] border border-[var(--color-border)] text-[11px] tabular-nums text-[var(--color-text-primary)] shadow-[var(--shadow-card)]">
          <span className="text-[var(--color-text-secondary)]">路径数</span>
          <strong>{shape ? shape.pathCount : '--'}</strong>
        </span>

        <span
          className={`sf-sketch-outline inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] border text-[11px] shadow-[var(--shadow-card)] ${
            closedOk
              ? 'bg-[var(--color-bg-card)] text-[var(--color-success)]'
              : 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]'
          }`}
          title={validation?.warnings.join('；') || '所有轮廓闭合且无自交'}
        >
          {closedOk ? (
            <>
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>闭合无自交</span>
            </>
          ) : (
            <>
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 4v4.5M8 11.5v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <span>
                {validation?.hasSelfIntersection
                  ? `自交 ${validation.selfIntersectionCount} 处`
                  : '路径未闭合'}
              </span>
            </>
          )}
        </span>

        <span
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] border text-[11px] tabular-nums shadow-[var(--shadow-card)] ${
            minFeatOk
              ? 'bg-[var(--color-bg-card)] border-[var(--color-border)] text-[var(--color-text-primary)]'
              : 'bg-[var(--color-danger-bg)] border-[var(--color-danger-border)] text-[var(--color-danger)]'
          }`}
          title={
            minFeatOk
              ? '最小特征尺寸满足加工阈值'
              : `最小特征 ${validation?.minFeatureActualMm.toFixed(2)}mm 低于阈值，建议适当增大主枝尺度或降低噪声`
          }
        >
          <span className={minFeatOk ? 'text-[var(--color-text-secondary)]' : 'text-[var(--color-danger)]'}>
            最小特征
          </span>
          <strong>
            {validation ? `${validation.minFeatureActualMm.toFixed(2)}mm` : '--'}
          </strong>
          {!minFeatOk && <span>(过小)</span>}
        </span>
      </div>
    </div>
  );
};
