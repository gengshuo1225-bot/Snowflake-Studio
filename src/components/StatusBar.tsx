import React from 'react';
import { useStudio } from '../state/store';

export const StatusBar: React.FC = () => {
  const { state, setExportDrawerOpen } = useStudio();
  const { params, shape, isGenerating } = state;

  const hasIssue =
    shape && (!shape.validation.isClosed || shape.validation.hasSelfIntersection || !shape.validation.minFeatureOk);

  return (
    <footer className="sf-sketch-divider-t h-9 shrink-0 bg-[var(--color-bg-card)] border-t border-[var(--color-border)] px-4 flex items-center justify-between gap-4 text-[11px] text-[var(--color-text-secondary)] z-20">
      <div className="flex items-center gap-3 min-w-0 overflow-hidden whitespace-nowrap">
        <span className="truncate tabular-nums">
          T {params.temperature.toFixed(1)}°C · 过饱和 {params.supersaturation.toFixed(2)} ·{' '}
          {Math.round(params.symmetry)} 重对称 · 种子 {String(Math.round(params.seed)).padStart(4, '0')} ·{' '}
          {Math.round(params.targetSizeMm)} mm
        </span>
        {shape && (
          <span className="hidden md:inline text-[var(--color-text-muted)]">
            · {shape.meta.regimeLabel}
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 tabular-nums">
        {shape ? (
          <>
            <span className="hidden sm:inline">
              耗时 <strong className="font-medium text-[var(--color-text-primary)]">{shape.meta.generationMs.toFixed(1)} ms</strong>
            </span>
            <span>
              路径 <strong className="font-medium text-[var(--color-text-primary)]">{shape.pathCount}</strong>
            </span>
            <span
              className={`font-medium ${
                hasIssue ? 'text-[var(--color-danger)]' : 'text-[var(--color-success)]'
              }`}
            >
              {hasIssue
                ? `校验告警 (${shape.validation.warnings[0] ?? '需检查'})`
                : '几何校验通过'}
            </span>
          </>
        ) : (
          <span>{isGenerating ? '正在计算晶体骨架...' : '就绪'}</span>
        )}

        <button
          type="button"
          onClick={() => setExportDrawerOpen(true)}
          className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-accent-primary)] hover:text-[var(--color-accent-primary-hover)] transition-colors duration-150 cursor-pointer"
        >
          <span>导出</span>
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </footer>
  );
};
