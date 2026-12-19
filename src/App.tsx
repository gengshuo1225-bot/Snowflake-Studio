import React, { useCallback, useRef } from 'react';
import { ExportDrawer } from './components/ExportDrawer';
import { ParamPanel } from './components/ParamPanel';
import { Preview2D } from './components/Preview2D';
import { Preview3D } from './components/Preview3D';
import { SideNav } from './components/SideNav';
import { StatusBar } from './components/StatusBar';
import { TopBar } from './components/TopBar';
import { CrayonDefs } from './components/stages/CrayonDefs';
import { WindowZoomStage } from './components/stages/WindowZoomStage';
import { Winter3DStage } from './components/stages/Winter3DStage';
import { StudioProvider, useStudio } from './state/store';

const StudioWorkspace: React.FC = () => {
  const { state, setViewMode, setActiveSection } = useStudio();
  const paramScrollRef = useRef<HTMLDivElement | null>(null);

  const handleNavigateSection = useCallback(
    (sectionId: string) => {
      setActiveSection(sectionId);
      const container = paramScrollRef.current;
      if (!container) return;
      const target = container.querySelector(`#${sectionId}`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [setActiveSection],
  );

  return (
    <div
      data-testid="stage-studio"
      className="h-dvh w-screen flex flex-col overflow-hidden bg-[var(--color-bg-app)] text-[var(--color-text-primary)] sf-stage-enter"
    >
      <TopBar />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <SideNav onNavigateSection={handleNavigateSection} />

        {/* Central Preview Viewport */}
        <main className="relative flex-1 min-w-0 h-full overflow-hidden bg-[var(--color-canvas-bg)]">
          {/* Top-Right 2D / 3D Segmented Controller */}
          <div className="sf-sketch-outline absolute top-3 right-3 z-20 inline-flex items-center p-0.5 bg-[var(--color-bg-app)] shadow-[var(--shadow-card)]">
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              aria-pressed={state.viewMode === '2d'}
              className={`px-3 py-1 text-[11px] font-semibold rounded-[5px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                state.viewMode === '2d'
                  ? 'bg-[var(--color-bg-card)] text-[var(--color-accent-primary)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              2D 矢量
            </button>
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              aria-pressed={state.viewMode === '3d'}
              className={`px-3 py-1 text-[11px] font-semibold rounded-[5px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                state.viewMode === '3d'
                  ? 'bg-[var(--color-bg-card)] text-[var(--color-accent-primary)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              3D 实体
            </button>
          </div>

          {state.viewMode === '2d' ? <Preview2D /> : <Preview3D />}
        </main>

        <ParamPanel scrollContainerRef={paramScrollRef} />
      </div>

      <StatusBar />
      <ExportDrawer />
    </div>
  );
};

const ExperienceRouter: React.FC = () => {
  const { state } = useStudio();

  return (
    <>
      <CrayonDefs />
      {(state.experienceStage === 'giftbox' || state.experienceStage === 'house') && (
        <Winter3DStage />
      )}
      {state.experienceStage === 'window' && <WindowZoomStage />}
      {state.experienceStage === 'studio' && <StudioWorkspace />}
    </>
  );
};

export default function App() {
  return (
    <StudioProvider>
      <ExperienceRouter />
    </StudioProvider>
  );
}
