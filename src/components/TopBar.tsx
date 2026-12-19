import React, { useEffect, useRef, useState } from 'react';
import { formatPresetSummary, suggestPresetName } from '../state/customPresets';
import { PRESETS } from '../state/presets';
import { useStudio } from '../state/store';

const RENDER_MODE_LABELS = {
  wireframe: '线稿',
  fill: '填充',
  'ice-gradient': '冰晶渐变',
} as const;

export const TopBar: React.FC = () => {
  const {
    state,
    setExperienceStage,
    applyPreset,
    saveCurrentAsPreset,
    deleteCustomPreset,
    randomizeParams,
    setExportDrawerOpen,
    setMobileNavOpen,
    setMobileParamsOpen,
  } = useStudio();

  const [presetPopoverOpen, setPresetPopoverOpen] = useState(false);
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const brandWrapperRef = useRef<HTMLDivElement | null>(null);
  const presetWrapperRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!brandMenuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBrandMenuOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (brandWrapperRef.current && !brandWrapperRef.current.contains(e.target as Node)) {
        setBrandMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [brandMenuOpen]);

  useEffect(() => {
    if (!presetPopoverOpen) return;

    const activeCustom = state.customPresets.find((p) => p.id === state.activePresetId);
    setPresetNameInput(activeCustom ? activeCustom.name : suggestPresetName(state.params));
    setNameError(null);
    setSavedNotice(null);

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetPopoverOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (presetWrapperRef.current && !presetWrapperRef.current.contains(e.target as Node)) {
        setPresetPopoverOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [presetPopoverOpen]);

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveCurrentAsPreset(presetNameInput);
    if (!res.ok) {
      setNameError(res.error ?? '请输入有效名称');
      return;
    }
    setNameError(null);
    setSavedNotice(`已保存预设「${res.preset?.name}」`);
    window.setTimeout(() => {
      setPresetPopoverOpen(false);
      setSavedNotice(null);
    }, 450);
  };

  return (
    <header className="sf-sketch-divider-b relative h-[52px] shrink-0 bg-[var(--color-bg-card)] border-b border-[var(--color-border)] px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-4 z-30">
      {/* Left: Mobile Nav Trigger + Brand Wordmark */}
      <div className="flex items-center gap-1 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(!state.mobileNavOpen)}
          aria-label="打开目录导航"
          className="min-[900px]:hidden h-7 w-7 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] transition-colors duration-150 shrink-0"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 4h11M2.5 8h11M2.5 12h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>

        <div ref={brandWrapperRef} className="relative shrink-0">
          <button
            type="button"
            data-testid="brand-menu-trigger"
            aria-expanded={brandMenuOpen}
            aria-haspopup="menu"
            aria-label="Snowflake Studio 信息菜单"
            onClick={() => {
              setBrandMenuOpen((prev) => !prev);
              setPresetPopoverOpen(false);
            }}
            className={`flex items-center gap-1 sm:gap-2 px-1 sm:px-1.5 py-1 rounded-[var(--radius-sm)] transition-colors duration-150 cursor-pointer ${
              brandMenuOpen
                ? 'bg-[var(--color-accent-primary-soft)]'
                : 'hover:bg-[var(--color-bg-hover)]'
            }`}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[#4A7DFF] shrink-0"
            >
              <g>
                <path
                  d="M12 2v20M3.34 7l17.32 10M20.66 7L3.34 17"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M12 5.5l2.2-1.5M12 5.5L9.8 4M12 18.5l2.2 1.5M12 18.5L9.8 20M6.4 8.75l-.3-2.6M6.4 8.75L4 9.9M17.6 15.25l.3 2.6M17.6 15.25l2.4-1.15M17.6 8.75l2.4 1.15M17.6 8.75l.3-2.6M6.4 15.25L4 14.1M6.4 15.25l-.3 2.6"
                  stroke="#7FD4E8"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </g>
            </svg>
            <span className="hidden sm:inline text-[16px] font-semibold tracking-[-0.01em] text-[var(--color-text-primary)] whitespace-nowrap">
              Snowflake Studio
            </span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className={`text-[var(--color-text-secondary)] shrink-0 transition-transform duration-150 ${
                brandMenuOpen ? 'rotate-180 text-[var(--color-accent-primary)]' : ''
              }`}
            >
              <path
                d="M4 6l4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          {brandMenuOpen && (
            <div
              role="menu"
              data-testid="brand-menu-dropdown"
              aria-label="应用信息"
              className="sf-sketch-card absolute left-0 top-full mt-1.5 min-w-[208px] w-max max-w-[calc(100vw-24px)] p-2.5 z-50"
            >
              <div
                role="menuitem"
                className="flex items-center gap-2 px-2 py-1.5 text-[12px] font-medium text-[var(--color-text-primary)]"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="text-[var(--color-accent-primary)] shrink-0"
                >
                  <path
                    d="M3 8.5l3 3 7-7"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>支持XTool全系列机型</span>
              </div>
              <div className="my-1 border-t border-[var(--color-border)]" />
              <div
                role="menuitem"
                className="flex items-center gap-2 px-2 py-1.5 text-[12px] text-[var(--color-text-secondary)]"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="text-[var(--color-accent-primary)] shrink-0"
                >
                  <circle cx="8" cy="5.5" r="2.5" stroke="currentColor" strokeWidth="1.4" />
                  <path
                    d="M3.2 13a4.8 4.8 0 0 1 9.6 0"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
                <span>作者：耿硕</span>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExperienceStage('house')}
          aria-label="返回姜饼屋"
          title="返回姜饼屋与雪花窗口"
          className="sf-sketch-outline h-7 w-7 sm:h-8 sm:w-8 md:w-auto px-0 md:px-2.5 inline-flex items-center justify-center gap-1.5 text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] bg-[var(--color-bg-app)] border border-[var(--color-border)] rounded-[var(--radius-sm)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="text-[var(--color-accent-primary)] shrink-0">
            <path
              d="M2.5 7.5L8 2.5l5.5 5M4 6.8V13.5h8V6.8"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="hidden md:inline">姜饼屋</span>
        </button>
      </div>

      {/* Right: Preset Select + Save Preset + Randomize + Mobile Params + Export */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0 min-w-0">
        <div ref={presetWrapperRef} className="relative flex items-center gap-1 sm:gap-1.5">
          <label
            htmlFor="preset-select"
            className="hidden md:inline text-[12px] text-[var(--color-text-secondary)] whitespace-nowrap"
          >
            预设
          </label>
          <select
            id="preset-select"
            aria-label="选择雪花预设"
            value={state.activePresetId ?? ''}
            onChange={(e) => {
              if (e.target.value) applyPreset(e.target.value);
            }}
            className="sf-sketch-outline h-7 sm:h-8 max-w-[68px] sm:max-w-[168px] px-1.5 sm:px-2.5 pr-4 sm:pr-7 text-[11px] sm:text-[12px] font-medium text-[var(--color-text-primary)] bg-[var(--color-bg-app)] border border-[var(--color-border)] rounded-[var(--radius-sm)] focus:outline-none transition-colors duration-150 cursor-pointer truncate"
          >
            <option value="" disabled>
              自定义参数
            </option>
            {state.customPresets.length > 0 && (
              <optgroup label="我的预设">
                {state.customPresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="内置预设">
              {PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </optgroup>
          </select>

          <button
            type="button"
            onClick={() => {
              setPresetPopoverOpen((prev) => !prev);
              setBrandMenuOpen(false);
            }}
            aria-expanded={presetPopoverOpen}
            aria-label="保存为预设"
            title="保存当前参数为预设或管理我的预设"
            className={`sf-sketch-outline h-7 w-7 sm:h-8 sm:w-auto px-0 sm:px-2.5 inline-flex items-center justify-center gap-1.5 text-[12px] font-medium border rounded-[var(--radius-sm)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
              presetPopoverOpen
                ? 'sf-sketch-outline-active bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)]'
                : 'bg-[var(--color-bg-card)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="text-[var(--color-accent-primary)] shrink-0">
              <path
                d="M4 2.5h8a1 1 0 0 1 1 1v10l-5-3-5 3v-10a1 1 0 0 1 1-1z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="hidden sm:inline">保存预设</span>
            {state.customPresets.length > 0 && (
              <span className="hidden lg:inline tabular-nums text-[10px] text-[var(--color-text-secondary)]">
                ({state.customPresets.length})
              </span>
            )}
          </button>

          {/* Save & Quick-Recall Preset Popover */}
          {presetPopoverOpen && (
            <div
              role="dialog"
              aria-label="保存与管理自定义预设"
              className="sf-sketch-card fixed left-3 right-3 top-[56px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-[324px] p-3.5 z-50"
            >
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-[13px] font-semibold text-[var(--color-text-primary)]">
                  保存当前参数为预设
                </h3>
                <button
                  type="button"
                  onClick={() => setPresetPopoverOpen(false)}
                  aria-label="关闭预设面板"
                  className="p-1 rounded-[4px] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] cursor-pointer"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </div>

              <form onSubmit={handleSaveSubmit} className="space-y-2.5">
                <div>
                  <label htmlFor="custom-preset-name" className="block text-[11px] text-[var(--color-text-secondary)] mb-1">
                    预设名称（保存在本地浏览器，下次打开可直接调用）
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={nameInputRef}
                      id="custom-preset-name"
                      type="text"
                      maxLength={40}
                      value={presetNameInput}
                      onChange={(e) => {
                        setPresetNameInput(e.target.value);
                        if (nameError) setNameError(null);
                      }}
                      placeholder="例如：-18°C 锐利星晶"
                      className="flex-1 min-w-0 h-8 px-2.5 text-[12px] text-[var(--color-text-primary)] bg-[var(--color-bg-app)] border border-[var(--color-border)] rounded-[var(--radius-sm)] focus:outline-none focus:border-[var(--color-accent-primary)]"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3 rounded-[var(--radius-sm)] bg-[var(--color-accent-primary)] hover:bg-[var(--color-accent-primary-hover)] text-white text-[12px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      保存
                    </button>
                  </div>
                  {nameError && (
                    <p className="mt-1 text-[11px] text-[var(--color-danger)]">{nameError}</p>
                  )}
                  {savedNotice && (
                    <p className="mt-1 text-[11px] text-[var(--color-success)]">{savedNotice}</p>
                  )}
                </div>

                <div className="px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--color-bg-app)] border border-[var(--color-border)] text-[11px] tabular-nums text-[var(--color-text-secondary)] flex items-center justify-between gap-2">
                  <span className="truncate">{formatPresetSummary(state.params)}</span>
                  <span className="shrink-0 text-[var(--color-accent-primary)]">
                    {RENDER_MODE_LABELS[state.renderMode]}
                  </span>
                </div>
              </form>

              <div className="mt-3 pt-3 border-t border-[var(--color-border)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                    我的预设 ({state.customPresets.length})
                  </span>
                  {state.customPresets.length > 0 && (
                    <span className="text-[10px] text-[var(--color-text-muted)]">点击即可一键调用</span>
                  )}
                </div>

                {state.customPresets.length === 0 ? (
                  <p className="text-[11px] text-[var(--color-text-muted)] py-1">
                    暂无已保存预设，调节参数后点击上方「保存」即可永久留存。
                  </p>
                ) : (
                  <ul className="max-h-[180px] overflow-y-auto sf-scroll space-y-1">
                    {state.customPresets.map((preset) => {
                      const isActive = state.activePresetId === preset.id;
                      return (
                        <li
                          key={preset.id}
                          className={`flex items-center gap-1.5 rounded-[var(--radius-sm)] border transition-colors duration-150 ${
                            isActive
                              ? 'border-[var(--color-accent-primary)] bg-[var(--color-accent-primary-soft)]'
                              : 'border-[var(--color-border)] bg-[var(--color-bg-app)] hover:bg-[var(--color-bg-hover)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              applyPreset(preset.id);
                              setPresetPopoverOpen(false);
                            }}
                            aria-label={`调用预设 ${preset.name}`}
                            className="flex-1 min-w-0 text-left px-2.5 py-1.5 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-medium text-[var(--color-text-primary)] truncate">
                                {preset.name}
                              </span>
                              <span className="text-[10px] text-[var(--color-text-secondary)] shrink-0">
                                {RENDER_MODE_LABELS[preset.renderMode]}
                              </span>
                            </div>
                            <div className="text-[10px] tabular-nums text-[var(--color-text-secondary)] truncate">
                              {preset.description}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteCustomPreset(preset.id)}
                            aria-label={`删除预设 ${preset.name}`}
                            title="删除该自定义预设"
                            className="p-1.5 mr-1 rounded-[4px] text-[var(--color-text-muted)] hover:text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)] transition-colors duration-150 shrink-0 cursor-pointer"
                          >
                            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <path
                                d="M3.5 4.5h9M6 4.5V3h4v1.5M5.5 7v4.5M8 7v4.5M10.5 7v4.5M4.5 4.5l.6 8.2a1 1 0 0 0 1 .8h3.8a1 1 0 0 0 1-.8l.6-8.2"
                                stroke="currentColor"
                                strokeWidth="1.3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={randomizeParams}
          aria-label="随机生成"
          title="随机生成"
          className="sf-sketch-outline h-7 w-7 sm:h-8 sm:w-auto px-0 sm:px-3 inline-flex items-center justify-center gap-1.5 text-[12px] font-medium text-[var(--color-text-primary)] bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-[var(--radius-sm)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="text-[var(--color-accent-primary)]">
            <path
              d="M2.5 5h2.3c1.1 0 1.9.5 2.7 1.7l1 1.6c.8 1.2 1.6 1.7 2.7 1.7H13.5M11.5 3l2 2-2 2M2.5 11h2.3c.9 0 1.6-.3 2.2-1M13.5 5h-2.3c-.9 0-1.6.3-2.2 1M11.5 9l2 2-2 2"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="hidden sm:inline">随机生成</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileParamsOpen(!state.mobileParamsOpen)}
          aria-label="打开参数调节面板"
          className="sf-sketch-outline min-[900px]:hidden h-7 sm:h-8 px-1.5 sm:px-2 inline-flex items-center gap-1 text-[11px] sm:text-[12px] font-medium text-[var(--color-text-primary)] bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-[var(--radius-sm)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 4h10M3 8h10M3 12h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="6" cy="4" r="1.5" fill="var(--color-bg-card)" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="11" cy="8" r="1.5" fill="var(--color-bg-card)" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="7" cy="12" r="1.5" fill="var(--color-bg-card)" stroke="currentColor" strokeWidth="1.3" />
          </svg>
          <span>参数</span>
        </button>

        <button
          type="button"
          onClick={() => setExportDrawerOpen(true)}
          className="sf-sketch-outline sf-sketch-outline-active h-7 sm:h-8 px-2 sm:px-3.5 inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-[12px] font-medium text-white bg-[var(--color-accent-primary)] hover:bg-[var(--color-accent-primary-hover)] rounded-[var(--radius-sm)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M8 2.5v7.5m0 0l-3-3m3 3l3-3M3 11.5v1.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>导出</span>
        </button>
      </div>
    </header>
  );
};
