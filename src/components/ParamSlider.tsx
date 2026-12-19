import React from 'react';
import { ParamDefinition } from '../types';

interface ParamSliderProps {
  def: ParamDefinition;
  value: number;
  couplingBadge?: string | null;
  onChange: (value: number) => void;
  onReset: () => void;
  onRandomDice?: () => void;
}

export const ParamSlider: React.FC<ParamSliderProps> = ({
  def,
  value,
  couplingBadge,
  onChange,
  onReset,
  onRandomDice,
}) => {
  const displayValue = def.isInteger ? Math.round(value) : value;
  const formatted = displayValue.toFixed(def.precision);
  const ratio = Math.max(0, Math.min(1, (value - def.min) / Math.max(1e-9, def.max - def.min)));
  const percent = (ratio * 100).toFixed(2);
  const isModified = Math.abs(value - def.defaultValue) > 1e-3;

  const trackBackground = `linear-gradient(to right, var(--color-accent-primary) 0%, var(--color-accent-primary) ${percent}%, var(--color-border) ${percent}%, var(--color-border) 100%)`;

  return (
    <div className="group py-2 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <label
            htmlFor={`slider-${def.key}`}
            className="text-[12px] font-medium text-[var(--color-text-primary)] truncate"
          >
            {def.label}
          </label>
          {couplingBadge && (
            <span
              className="text-[10px] font-medium text-[var(--color-accent-primary)] bg-[var(--color-accent-primary-soft)] px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 tabular-nums"
              title="该参数的实际生效值正被物理环境耦合调制"
            >
              {couplingBadge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isModified && (
            <button
              type="button"
              onClick={onReset}
              aria-label={`重置 ${def.label} 为默认值`}
              title={`重置为默认 (${def.defaultValue}${def.unit ?? ''})`}
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-0.5 rounded text-[var(--color-text-muted)] hover:text-[var(--color-accent-primary)] hover:bg-[var(--color-bg-hover)] transition-opacity duration-150"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3.5 7.5A4.5 4.5 0 1 1 5 11.2M3.5 4.5v3h3"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}

          {def.hasDice && onRandomDice && (
            <button
              type="button"
              onClick={onRandomDice}
              aria-label="随机切换种子"
              title="随机切换种子"
              className="p-1 rounded border border-[var(--color-border)] bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] hover:border-[var(--color-accent-primary)] transition-colors duration-150"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="2" y="2" width="12" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="5.5" cy="5.5" r="1" fill="currentColor" />
                <circle cx="10.5" cy="5.5" r="1" fill="currentColor" />
                <circle cx="8" cy="8" r="1" fill="currentColor" />
                <circle cx="5.5" cy="10.5" r="1" fill="currentColor" />
                <circle cx="10.5" cy="10.5" r="1" fill="currentColor" />
              </svg>
            </button>
          )}

          <span className="text-[12px] tabular-nums text-[var(--color-text-primary)] min-w-[52px] text-right">
            {formatted}
            {def.unit ? <span className="text-[var(--color-text-secondary)] ml-0.5">{def.unit}</span> : null}
          </span>
        </div>
      </div>

      <input
        id={`slider-${def.key}`}
        type="range"
        className="sf-slider"
        min={def.min}
        max={def.max}
        step="any"
        value={value}
        style={{ background: trackBackground }}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          if (!Number.isNaN(parsed)) {
            onChange(def.isInteger ? Math.round(parsed) : parsed);
          }
        }}
      />

      <p className="mt-1 text-[11px] leading-[1.35] text-[var(--color-text-secondary)]">
        {def.description}
      </p>
    </div>
  );
};
