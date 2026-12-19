import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PRESETS } from '../../state/presets';
import { useStudio } from '../../state/store';
import { FallingPresetSnowflakes } from './CrayonDefs';

const WINDOW_TITLES = [
  '尖拱彩窗',
  '庭院木窗',
  '阁楼方窗',
  '东侧暖窗',
  '松林木窗',
  '北墙拱窗',
];

export const WindowZoomStage: React.FC = () => {
  const { state, setExperienceStage, openStudioFromWindow } = useStudio();
  const [shuttersOpen, setShuttersOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const currentPreset = useMemo(() => {
    return (
      state.customPresets.find((p) => p.id === state.activePresetId) ??
      PRESETS.find((p) => p.id === state.activePresetId) ??
      PRESETS[state.selectedWindowIndex % PRESETS.length]
    );
  }, [state.activePresetId, state.customPresets, state.selectedWindowIndex]);

  const activeFlake = useMemo(() => {
    return (
      state.presetFlakes.find((f) => f.id === currentPreset.id) ??
      state.presetFlakes[0] ??
      null
    );
  }, [state.presetFlakes, currentPreset.id]);

  const handleOpenShutters = () => {
    if (shuttersOpen) return;
    setShuttersOpen(true);
    timerRef.current = window.setTimeout(() => {
      openStudioFromWindow();
    }, 640);
  };

  const windowIdx = state.selectedWindowIndex;
  const isArched = windowIdx === 0 || windowIdx === 5;

  return (
    <div
      data-testid="stage-window"
      className="relative h-dvh w-screen overflow-hidden sf-paper-sky flex flex-col items-center justify-between py-4 px-4 select-none"
    >
      <FallingPresetSnowflakes flakes={state.presetFlakes} maxCount={10} />

      {/* Top Navigation */}
      <header className="relative z-30 w-full max-w-[820px] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExperienceStage('house')}
          className="sf-sketch-card px-3 py-1.5 text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 cursor-pointer"
        >
          ← 返回姜饼屋
        </button>

        <span className="sf-sketch-card px-3.5 py-1 text-[12px] font-medium text-[var(--color-text-primary)]">
          {WINDOW_TITLES[windowIdx] ?? '雪花木窗'}
        </span>

        <button
          type="button"
          onClick={openStudioFromWindow}
          className="sf-sketch-card sf-sketch-card-accent px-3 py-1.5 text-[12px] font-semibold text-[var(--color-accent-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 cursor-pointer"
        >
          直接进入 →
        </button>
      </header>

      {/* Enlarged Hand-Drawn Window Frame + Hinged Double Shutters (Normal Wooden Window Look) */}
      <main className="relative z-20 flex-1 min-h-0 flex items-center justify-center w-full sf-window-zoom-enter">
        <div className="relative w-[290px] sm:w-[340px] h-[360px] sm:h-[420px] flex flex-col items-center justify-center">
          {/* Outer Decorative Window Frame SVG with Grease-Pencil Boil */}
          <svg
            viewBox="0 0 340 420"
            className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
            aria-hidden="true"
          >
            <g filter="url(#crayon-sketch)" stroke="#D96B4F" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              {isArched ? (
                <path
                  d="M22 396 V136 A148 130 0 0 1 318 136 V396 Z"
                  fill="#FFFDF8"
                />
              ) : (
                <>
                  <rect x="14" y="16" width="312" height="28" rx="5" fill="#FFFDF8" />
                  <rect x="24" y="44" width="292" height="352" rx="4" fill="#FFFDF8" />
                </>
              )}
              {/* Frosted Icing Window Sill */}
              <rect x="6" y="394" width="328" height="18" rx="5" fill="#FFFFFF" />
            </g>
          </svg>

          {/* Interactive Window Opening + 3D Shutters */}
          <button
            type="button"
            onClick={handleOpenShutters}
            data-testid="window-open-trigger"
            aria-label="点击打开窗户，进入雪花生成工坊"
            className={`sf-shutter-stage relative mt-[86px] sm:mt-[98px] w-[224px] sm:w-[258px] h-[258px] sm:h-[302px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-primary)] transition-transform duration-300 ${
              shuttersOpen ? 'sf-shutters-open scale-[1.08]' : 'hover:scale-[1.015]'
            }`}
          >
            {/* Inside the Open Window: Miniature Gift-Box-Themed Snowflake Studio Preview */}
            <div className="sf-sketch-outline absolute inset-0 bg-[#FAF5EC] border-2 border-[#D96B4F] rounded-[8px] overflow-hidden flex flex-col">
              {/* Mini TopBar */}
              <div className="h-6 px-2 bg-[#FFFDF8] border-b border-[#E8D9CA] flex items-center justify-between">
                <span className="text-[9px] font-semibold text-[#3D2820]">Snowflake Studio</span>
                <span className="text-[8px] px-1.5 py-0.5 rounded bg-[#D96B4F] text-white">2D / 3D</span>
              </div>
              {/* Mini 3-Pane Studio Interior */}
              <div className="flex-1 min-h-0 flex">
                <div className="w-10 bg-[#FFFDF8] border-r border-[#E8D9CA] p-1 space-y-1.5">
                  <div className="h-1.5 rounded bg-[#E8D9CA]" />
                  <div className="h-1.5 rounded bg-[#D96B4F]/45" />
                  <div className="h-1.5 rounded bg-[#E8D9CA]" />
                </div>
                <div className="flex-1 bg-[#FFFFFF] flex items-center justify-center p-3">
                  {activeFlake ? (
                    <svg
                      viewBox={`${-activeFlake.viewExtent} ${-activeFlake.viewExtent} ${activeFlake.viewExtent * 2} ${activeFlake.viewExtent * 2}`}
                      className="w-full h-full max-w-[140px] max-h-[140px]"
                      aria-hidden="true"
                    >
                      <path
                        d={activeFlake.pathD}
                        fill="#EAF4FF"
                        fillOpacity={0.75}
                        fillRule="evenodd"
                        stroke="#2C3E5C"
                        strokeWidth={activeFlake.viewExtent * 0.024}
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : null}
                </div>
                <div className="w-14 bg-[#FAF5EC] border-l border-[#E8D9CA] p-1.5 space-y-2">
                  <div className="h-1.5 rounded-full bg-[#D96B4F]/70" />
                  <div className="h-1.5 rounded-full bg-[#E5987E]/85" />
                  <div className="h-1.5 rounded-full bg-[#D96B4F]/45" />
                  <div className="h-1.5 rounded-full bg-[#E8D9CA]" />
                </div>
              </div>
            </div>

            {/* Left Hinged Normal Gingerbread Wood Shutter (Warm Lit Glass Panes, Terracotta Ink) */}
            <div className="sf-shutter-left absolute inset-y-0 left-0 w-1/2 pointer-events-none">
              <svg viewBox="0 0 130 300" preserveAspectRatio="none" className="w-full h-full overflow-visible" aria-hidden="true">
                <g filter="url(#crayon-sketch)" stroke="#D96B4F" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="126" height="296" rx="4" fill="#FFFDF8" />
                  <rect x="14" y="18" width="102" height="122" rx="3" fill="#FDE6B2" strokeWidth="2.4" />
                  <rect x="14" y="156" width="102" height="124" rx="3" fill="#FDE6B2" strokeWidth="2.4" />
                  {/* Subtle glass sheen strokes */}
                  <path d="M28 48l28-18M28 66l44-28M28 190l28-18" stroke="#FFFFFF" strokeWidth="2.4" opacity="0.85" />
                  <circle cx="114" cy="148" r="4.5" fill="#D96B4F" />
                </g>
              </svg>
            </div>

            {/* Right Hinged Normal Gingerbread Wood Shutter */}
            <div className="sf-shutter-right absolute inset-y-0 right-0 w-1/2 pointer-events-none">
              <svg viewBox="0 0 130 300" preserveAspectRatio="none" className="w-full h-full overflow-visible" aria-hidden="true">
                <g filter="url(#crayon-sketch)" stroke="#D96B4F" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="126" height="296" rx="4" fill="#FFFDF8" />
                  <rect x="14" y="18" width="102" height="122" rx="3" fill="#FDE6B2" strokeWidth="2.4" />
                  <rect x="14" y="156" width="102" height="124" rx="3" fill="#FDE6B2" strokeWidth="2.4" />
                  <path d="M28 48l28-18M28 190l28-18M28 208l44-28" stroke="#FFFFFF" strokeWidth="2.4" opacity="0.85" />
                  <circle cx="16" cy="148" r="4.5" fill="#D96B4F" />
                </g>
              </svg>
            </div>
          </button>
        </div>
      </main>

      {/* Bottom Action Hint */}
      <footer className="relative z-30 flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={handleOpenShutters}
          disabled={shuttersOpen}
          className="sf-sketch-card sf-sketch-card-accent px-5 py-2 text-[13px] font-semibold text-[var(--color-accent-primary)] hover:bg-[var(--color-bg-hover)] active:translate-y-0.5 transition-all duration-150 cursor-pointer"
        >
          {shuttersOpen ? '正在推开木窗进入工坊...' : '点击窗户推开木窗，进入雪花工坊'}
        </button>
        <p className="text-[11px] text-[var(--color-text-secondary)]">
          已为你预加载「{currentPreset.name}」雪花生成工坊
        </p>
      </footer>
    </div>
  );
};
