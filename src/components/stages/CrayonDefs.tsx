import React, { useMemo } from 'react';
import { PresetFlakeGraphic } from '../../types';

/**
 * Global SVG filter definitions providing Blender Grease Pencil-style low-framerate
 * discrete line boil (~7 fps) on hand-drawn outlines and UI strokes.
 * Applied ONLY to graphic paths and decorative border overlays—never to text—so UI typography stays crisp.
 */
export const CrayonDefs: React.FC = () => (
  <svg
    aria-hidden="true"
    width="0"
    height="0"
    style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
  >
    <defs>
      {/* Low-frequency organic curvature for hero illustrations & window/box frames */}
      <filter id="crayon-sketch" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.012"
          numOctaves="2"
          seed="3"
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="4.4"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>

      {/* Natural hand-drawn curvature for studio UI card borders, buttons & dividers */}
      <filter id="crayon-sketch-light" x="-8%" y="-8%" width="116%" height="116%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.014"
          numOctaves="2"
          seed="7"
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="3.4"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
);

interface FlakeSlot {
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
  isAccentOutline: boolean;
}

const SNOW_SLOTS: FlakeSlot[] = [
  { leftPct: 5, sizePx: 30, durationSec: 13, delaySec: -2.1, swayPx: 22, opacity: 0.92, isAccentOutline: false },
  { leftPct: 12, sizePx: 22, durationSec: 16, delaySec: -8.4, swayPx: -18, opacity: 0.85, isAccentOutline: true },
  { leftPct: 19, sizePx: 36, durationSec: 12, delaySec: -5.2, swayPx: 26, opacity: 0.94, isAccentOutline: false },
  { leftPct: 26, sizePx: 20, durationSec: 18, delaySec: -11.0, swayPx: -14, opacity: 0.78, isAccentOutline: false },
  { leftPct: 33, sizePx: 28, durationSec: 14, delaySec: -1.3, swayPx: 20, opacity: 0.88, isAccentOutline: true },
  { leftPct: 41, sizePx: 24, durationSec: 15, delaySec: -9.8, swayPx: -22, opacity: 0.84, isAccentOutline: false },
  { leftPct: 49, sizePx: 34, durationSec: 13.5, delaySec: -6.7, swayPx: 16, opacity: 0.9, isAccentOutline: false },
  { leftPct: 57, sizePx: 21, durationSec: 17, delaySec: -14.2, swayPx: -16, opacity: 0.8, isAccentOutline: true },
  { leftPct: 65, sizePx: 32, durationSec: 12.5, delaySec: -3.5, swayPx: 24, opacity: 0.92, isAccentOutline: false },
  { leftPct: 73, sizePx: 25, durationSec: 15.5, delaySec: -10.5, swayPx: -20, opacity: 0.86, isAccentOutline: false },
  { leftPct: 80, sizePx: 35, durationSec: 13, delaySec: -7.1, swayPx: 18, opacity: 0.94, isAccentOutline: true },
  { leftPct: 87, sizePx: 23, durationSec: 16.5, delaySec: -4.0, swayPx: -24, opacity: 0.84, isAccentOutline: false },
  { leftPct: 93, sizePx: 29, durationSec: 14, delaySec: -12.6, swayPx: 15, opacity: 0.88, isAccentOutline: false },
  { leftPct: 8, sizePx: 18, durationSec: 19, delaySec: -15.4, swayPx: 14, opacity: 0.72, isAccentOutline: false },
  { leftPct: 61, sizePx: 19, durationSec: 18.5, delaySec: -0.9, swayPx: -15, opacity: 0.75, isAccentOutline: false },
  { leftPct: 90, sizePx: 26, durationSec: 14.5, delaySec: -8.9, swayPx: -19, opacity: 0.86, isAccentOutline: true },
];

interface FallingPresetSnowflakesProps {
  flakes: PresetFlakeGraphic[];
  maxCount?: number;
}

export const FallingPresetSnowflakes: React.FC<FallingPresetSnowflakesProps> = ({
  flakes,
  maxCount = 16,
}) => {
  const activeSlots = useMemo(() => {
    const visible = SNOW_SLOTS.slice(0, maxCount);
    if (flakes.length === 0) return [];
    return visible.map((slot, idx) => ({
      slot,
      flake: flakes[idx % flakes.length],
    }));
  }, [flakes, maxCount]);

  if (activeSlots.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="falling-preset-snowflakes"
      className="absolute inset-0 overflow-hidden pointer-events-none z-10"
    >
      {activeSlots.map(({ slot, flake }, idx) => {
        const strokeWidth = Math.max(1.2, flake.viewExtent * 0.025);
        return (
          <svg
            key={`${flake.id}-${idx}`}
            data-preset-id={flake.id}
            viewBox={`${-flake.viewExtent} ${-flake.viewExtent} ${flake.viewExtent * 2} ${flake.viewExtent * 2}`}
            width={slot.sizePx}
            height={slot.sizePx}
            className="sf-falling-flake absolute top-0 overflow-visible"
            style={
              {
                left: `${slot.leftPct}%`,
                animationDuration: `${slot.durationSec}s`,
                animationDelay: `${slot.delaySec}s`,
                '--sf-sway-x': `${slot.swayPx}px`,
                '--sf-flake-opacity': slot.opacity,
              } as React.CSSProperties
            }
          >
            <g filter="url(#crayon-sketch-light)">
              <path
                d={flake.pathD}
                fill="#FFFFFF"
                fillOpacity={0.92}
                fillRule="evenodd"
                stroke={slot.isAccentOutline ? '#4A7DFF' : '#2C3E5C'}
                strokeWidth={strokeWidth}
                strokeLinejoin="round"
              />
            </g>
          </svg>
        );
      })}
    </div>
  );
};
