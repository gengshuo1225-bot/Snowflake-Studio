import React, { useEffect, useState } from 'react';
import { computeCoupledParams, formatCouplingBadge } from '../core/physics';
import { PARAM_DEFINITIONS } from '../state/presets';
import { useStudio } from '../state/store';
import { ParamDefinition, ParamKey } from '../types';
import { ParamSlider } from './ParamSlider';

interface ParamPanelProps {
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

const COUPLING_MULTIPLIER_KEY: Partial<
  Record<ParamKey, keyof ReturnType<typeof computeCoupledParams>['multipliers']>
> = {
  mainLength: 'mainLength',
  trunkWidth: 'trunkWidth',
  branchLevels: 'branchLevels',
  branchAngle: 'branchAngle',
  branchLengthRatio: 'branchLengthRatio',
  branchSpacing: 'branchSpacing',
  tipSharpness: 'tipSharpness',
  plateRatio: 'plateRatio',
};

export const ParamPanel: React.FC<ParamPanelProps> = ({ scrollContainerRef }) => {
  const {
    state,
    setParam,
    resetParam,
    resetGroup,
    randomizeSeed,
    setActiveSection,
    setExportDrawerOpen,
    setMobileParamsOpen,
    getGroupModifiedCount,
  } = useStudio();

  // All accordion cards expanded by default
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    morphology: true,
    physics: true,
    render: true,
    fabrication: true,
    export: true,
  });

  const toggleCard = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Use live coupled physics computation for instantaneous multiplier badges
  const coupled = state.shape?.coupled ?? computeCoupledParams(state.params);

  // IntersectionObserver for automatic SideNav scroll highlight
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const sectionIds = [
      'sec-symmetry',
      'sec-dendrite',
      'sec-plates',
      'sec-thermo',
      'sec-kinetics',
      'sec-perturbation',
      'sec-render',
      'sec-fabrication',
      'sec-export',
    ];

    const observer = new IntersectionObserver(
      (entries) => {
        let bestId: string | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestId = entry.target.id;
          }
        }
        if (bestId) {
          setActiveSection(bestId);
        }
      },
      {
        root: container,
        rootMargin: '-10% 0px -65% 0px',
        threshold: [0.1, 0.3, 0.6],
      },
    );

    sectionIds.forEach((id) => {
      const el = container.querySelector(`#${id}`);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [scrollContainerRef, setActiveSection]);

  const renderSliderList = (defs: ParamDefinition[]) =>
    defs.map((def) => {
      const multKey = COUPLING_MULTIPLIER_KEY[def.key];
      const multVal = multKey ? coupled.multipliers[multKey] : undefined;
      const badge = formatCouplingBadge(def.couplingSource, multVal);
      const val = state.params[def.key];
      if (typeof val !== 'number') return null;

      return (
        <ParamSlider
          key={def.key}
          def={def}
          value={val}
          couplingBadge={badge}
          onChange={(v) => setParam(def.key, v)}
          onReset={() => resetParam(def.key)}
          onRandomDice={def.hasDice ? randomizeSeed : undefined}
        />
      );
    });

  const bySubgroup = (group: ParamDefinition['group'], subgroup?: string) =>
    PARAM_DEFINITIONS.filter(
      (d) => d.group === group && (subgroup ? d.subgroup === subgroup : true),
    );

  const panelBody = (
    <div
      ref={scrollContainerRef}
      className="h-full overflow-y-auto sf-scroll p-3 space-y-3"
    >
      {/* 1. 雪花形态 */}
      <section className="sf-sketch-card overflow-hidden">
        <button
          type="button"
          aria-expanded={expanded.morphology}
          onClick={() => toggleCard('morphology')}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--color-bg-app)] transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">
              1. 雪花形态
            </span>
            {getGroupModifiedCount('morphology') > 0 && (
              <span className="text-[11px] tabular-nums text-[var(--color-accent-primary)]">
                · {getGroupModifiedCount('morphology')} 项已调
              </span>
            )}
          </div>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className={`text-[var(--color-text-muted)] transition-transform duration-150 ${expanded.morphology ? 'rotate-0' : '-rotate-90'}`}
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {expanded.morphology && (
          <div className="sf-sketch-divider-t px-4 pb-3 border-t border-[var(--color-border)] divide-y divide-[var(--color-border)]">
            <div id="sec-symmetry" className="py-3">
              <h3 className="text-[11px] font-semibold text-[var(--color-text-secondary)] mb-2">
                对称与基础
              </h3>
              {renderSliderList(bySubgroup('morphology', '对称与基础'))}
            </div>

            <div id="sec-dendrite" className="py-3">
              <h3 className="text-[11px] font-semibold text-[var(--color-text-secondary)] mb-2">
                枝晶结构
              </h3>
              {renderSliderList(bySubgroup('morphology', '枝晶结构'))}
            </div>

            <div id="sec-plates" className="py-3">
              <h3 className="text-[11px] font-semibold text-[var(--color-text-secondary)] mb-2">
                板片与边缘
              </h3>
              {renderSliderList(bySubgroup('morphology', '板片与边缘'))}
            </div>

            <div className="pt-2.5 flex justify-end">
              <button
                type="button"
                onClick={() => resetGroup('morphology')}
                className="text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 cursor-pointer"
              >
                本组重置
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. 物理环境 */}
      <section className="sf-sketch-card overflow-hidden">
        <button
          type="button"
          aria-expanded={expanded.physics}
          onClick={() => toggleCard('physics')}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--color-bg-app)] transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">
              2. 物理环境
            </span>
            {getGroupModifiedCount('physics') > 0 && (
              <span className="text-[11px] tabular-nums text-[var(--color-accent-primary)]">
                · {getGroupModifiedCount('physics')} 项已调
              </span>
            )}
          </div>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className={`text-[var(--color-text-muted)] transition-transform duration-150 ${expanded.physics ? 'rotate-0' : '-rotate-90'}`}
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {expanded.physics && (
          <div className="sf-sketch-divider-t px-4 pb-3 border-t border-[var(--color-border)] divide-y divide-[var(--color-border)]">
            {/* Nakaya Morphology Coupling Readout */}
            <div className="py-3">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="text-[var(--color-text-secondary)]">Nakaya 结晶习性</span>
                <span className="font-semibold text-[var(--color-accent-primary)]">
                  {coupled.weights.regimeLabel}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px] tabular-nums text-[var(--color-text-secondary)]">
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span>板状</span>
                    <span>{Math.round(coupled.weights.plateWeight * 100)}%</span>
                  </div>
                  <div className="h-1 bg-[var(--color-border)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--color-accent-cyan)] transition-all duration-150"
                      style={{ width: `${Math.round(coupled.weights.plateWeight * 100)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span>针状</span>
                    <span>{Math.round(coupled.weights.needleWeight * 100)}%</span>
                  </div>
                  <div className="h-1 bg-[var(--color-border)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--color-text-secondary)] transition-all duration-150"
                      style={{ width: `${Math.round(coupled.weights.needleWeight * 100)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span>枝晶</span>
                    <span>{Math.round(coupled.weights.dendriteWeight * 100)}%</span>
                  </div>
                  <div className="h-1 bg-[var(--color-border)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--color-accent-primary)] transition-all duration-150"
                      style={{ width: `${Math.round(coupled.weights.dendriteWeight * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div id="sec-thermo" className="py-3">
              <h3 className="text-[11px] font-semibold text-[var(--color-text-secondary)] mb-2">
                温度与湿度
              </h3>
              {renderSliderList(bySubgroup('physics', '温度与湿度'))}
            </div>

            <div id="sec-kinetics" className="py-3">
              <h3 className="text-[11px] font-semibold text-[var(--color-text-secondary)] mb-2">
                生长动力学
              </h3>
              {renderSliderList(bySubgroup('physics', '生长动力学'))}
            </div>

            <div id="sec-perturbation" className="py-3">
              <h3 className="text-[11px] font-semibold text-[var(--color-text-secondary)] mb-2">
                扰动与噪声
              </h3>
              {renderSliderList(bySubgroup('physics', '扰动与噪声'))}
            </div>

            <div className="pt-2.5 flex justify-end">
              <button
                type="button"
                onClick={() => resetGroup('physics')}
                className="text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 cursor-pointer"
              >
                本组重置
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. 渲染样式 */}
      <section
        id="sec-render"
        className="sf-sketch-card overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={expanded.render}
          onClick={() => toggleCard('render')}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--color-bg-app)] transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">
              3. 渲染样式
            </span>
            {getGroupModifiedCount('render') > 0 && (
              <span className="text-[11px] tabular-nums text-[var(--color-accent-primary)]">
                · {getGroupModifiedCount('render')} 项已调
              </span>
            )}
          </div>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className={`text-[var(--color-text-muted)] transition-transform duration-150 ${expanded.render ? 'rotate-0' : '-rotate-90'}`}
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {expanded.render && (
          <div className="sf-sketch-divider-t px-4 pb-3 pt-3 border-t border-[var(--color-border)]">
            {renderSliderList(bySubgroup('render'))}

            <div className="mt-2 pt-2.5 border-t border-[var(--color-border)] flex items-center justify-between">
              <label
                htmlFor="toggle-grid"
                className="text-[12px] font-medium text-[var(--color-text-primary)] cursor-pointer"
              >
                显示画布参考网格
              </label>
              <button
                id="toggle-grid"
                type="button"
                role="switch"
                aria-checked={state.params.showGrid}
                onClick={() => setParam('showGrid', !state.params.showGrid)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-150 cursor-pointer ${
                  state.params.showGrid ? 'bg-[var(--color-accent-primary)]' : 'bg-[var(--color-border-strong)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-150 ${
                    state.params.showGrid ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="mt-3 pt-2.5 border-t border-[var(--color-border)] flex justify-end">
              <button
                type="button"
                onClick={() => resetGroup('render')}
                className="text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 cursor-pointer"
              >
                本组重置
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4. 3D 与切割 */}
      <section
        id="sec-fabrication"
        className="sf-sketch-card overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={expanded.fabrication}
          onClick={() => toggleCard('fabrication')}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--color-bg-app)] transition-colors duration-150 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">
              4. 3D 与切割
            </span>
            {getGroupModifiedCount('fabrication') > 0 && (
              <span className="text-[11px] tabular-nums text-[var(--color-accent-primary)]">
                · {getGroupModifiedCount('fabrication')} 项已调
              </span>
            )}
          </div>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className={`text-[var(--color-text-muted)] transition-transform duration-150 ${expanded.fabrication ? 'rotate-0' : '-rotate-90'}`}
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {expanded.fabrication && (
          <div className="sf-sketch-divider-t px-4 pb-3 pt-3 border-t border-[var(--color-border)]">
            {renderSliderList(bySubgroup('fabrication'))}

            <div className="mt-3 pt-2.5 border-t border-[var(--color-border)] flex justify-end">
              <button
                type="button"
                onClick={() => resetGroup('fabrication')}
                className="text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 cursor-pointer"
              >
                本组重置
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 5. 导出 */}
      <section
        id="sec-export"
        className="sf-sketch-card overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={expanded.export}
          onClick={() => toggleCard('export')}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--color-bg-app)] transition-colors duration-150 cursor-pointer"
        >
          <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">
            5. 导出
          </span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className={`text-[var(--color-text-muted)] transition-transform duration-150 ${expanded.export ? 'rotate-0' : '-rotate-90'}`}
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {expanded.export && (
          <div className="sf-sketch-divider-t px-4 pb-4 pt-3 border-t border-[var(--color-border)] space-y-2.5">
            <p className="text-[12px] text-[var(--color-text-secondary)]">
              导出前将自动按 <span className="tabular-nums text-[var(--color-text-primary)] font-medium">{state.params.targetSizeMm.toFixed(0)} mm</span> 缩放，应用{' '}
              <span className="tabular-nums text-[var(--color-text-primary)] font-medium">{state.params.kerfMm.toFixed(2)} mm</span> 切缝补偿并执行路径闭合与自交校验。
            </p>
            <button
              type="button"
              onClick={() => setExportDrawerOpen(true)}
              className="sf-sketch-outline sf-sketch-outline-active w-full h-9 rounded-[var(--radius-sm)] bg-[var(--color-accent-primary)] hover:bg-[var(--color-accent-primary-hover)] text-white text-[12px] font-medium transition-colors duration-150 cursor-pointer"
            >
              打开导出面板 (SVG / DXF / STL / G-code)
            </button>
          </div>
        )}
      </section>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Right Panel (>= 900px) */}
      <aside className="sf-sketch-divider-l hidden min-[900px]:block w-[352px] shrink-0 bg-[var(--color-bg-app)] border-l border-[var(--color-border)] h-full overflow-hidden">
        {panelBody}
      </aside>

      {/* Mobile Drawer (< 900px) */}
      {state.mobileParamsOpen && (
        <div className="min-[900px]:hidden fixed inset-0 z-40 flex justify-end">
          <div
            className="fixed inset-0 bg-[#3D2820]/20"
            onClick={() => setMobileParamsOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[340px] max-w-[92vw] h-full bg-[var(--color-bg-app)] border-l border-[var(--color-border)] flex flex-col z-50">
            <div className="h-[52px] px-4 bg-[var(--color-bg-card)] border-b border-[var(--color-border)] flex items-center justify-between shrink-0">
              <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">参数调节</span>
              <button
                type="button"
                onClick={() => setMobileParamsOpen(false)}
                aria-label="关闭参数面板"
                className="p-1.5 rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="flex-1 min-h-0">{panelBody}</div>
          </aside>
        </div>
      )}
    </>
  );
};
