import React, { useState } from 'react';
import { useStudio } from '../state/store';

interface NavGroup {
  id: 'morphology' | 'physics' | 'render' | 'fabrication' | 'export';
  label: string;
  items: Array<{ id: string; label: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'morphology',
    label: '雪花形态',
    items: [
      { id: 'sec-symmetry', label: '对称与基础' },
      { id: 'sec-dendrite', label: '枝晶结构' },
      { id: 'sec-plates', label: '板片与边缘' },
    ],
  },
  {
    id: 'physics',
    label: '物理环境',
    items: [
      { id: 'sec-thermo', label: '温度与湿度' },
      { id: 'sec-kinetics', label: '生长动力学' },
      { id: 'sec-perturbation', label: '扰动与噪声' },
    ],
  },
  {
    id: 'render',
    label: '渲染样式',
    items: [{ id: 'sec-render', label: '画布与描边' }],
  },
  {
    id: 'fabrication',
    label: '3D 与切割',
    items: [{ id: 'sec-fabrication', label: '尺寸与工艺' }],
  },
  {
    id: 'export',
    label: '导出',
    items: [{ id: 'sec-export', label: '工程文件导出' }],
  },
];

interface SideNavProps {
  onNavigateSection: (sectionId: string) => void;
}

export const SideNav: React.FC<SideNavProps> = ({ onNavigateSection }) => {
  const { state, getGroupModifiedCount, setMobileNavOpen, setExportDrawerOpen } = useStudio();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleGroup = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleItemClick = (itemId: string) => {
    onNavigateSection(itemId);
    setMobileNavOpen(false);
    if (itemId === 'sec-export') {
      setExportDrawerOpen(true);
    }
  };

  const navContent = (
    <nav aria-label="参数目录导航" className="py-3 px-2.5 flex flex-col gap-2">
      {NAV_GROUPS.map((group) => {
        const isCollapsed = Boolean(collapsed[group.id]);
        const modCount =
          group.id === 'export'
            ? 0
            : getGroupModifiedCount(group.id);

        return (
          <div key={group.id} className="sf-sketch-divider-b border-b border-[var(--color-border)] pb-2 last:border-b-0">
            <button
              type="button"
              aria-expanded={!isCollapsed}
              onClick={() => toggleGroup(group.id)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                  className={`text-[var(--color-text-muted)] transition-transform duration-150 ${isCollapsed ? '-rotate-90' : 'rotate-0'}`}
                >
                  <path
                    d="M3 4.5l3 3 3-3"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{group.label}</span>
              </span>

              {modCount > 0 && (
                <span
                  className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)] text-[10px] font-semibold tabular-nums inline-flex items-center justify-center"
                  title={`${modCount} 项已修改参数`}
                >
                  {modCount}
                </span>
              )}
            </button>

            {!isCollapsed && (
              <ul className="mt-1 space-y-0.5 pl-4">
                {group.items.map((item) => {
                  const active = state.activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleItemClick(item.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[12px] transition-colors duration-150 cursor-pointer ${
                          active
                            ? 'bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)] font-medium'
                            : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop Fixed 200px SideNav (>= 900px: custom breakpoint via min-[900px]) */}
      <aside className="sf-sketch-divider-r hidden min-[900px]:block w-[200px] shrink-0 bg-[var(--color-bg-card)] border-r border-[var(--color-border)] overflow-y-auto sf-scroll">
        {navContent}
      </aside>

      {/* Mobile Drawer (< 900px) */}
      {state.mobileNavOpen && (
        <div className="min-[900px]:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#3D2820]/20"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[220px] max-w-[80vw] h-full bg-[var(--color-bg-card)] border-r border-[var(--color-border)] overflow-y-auto sf-scroll z-50">
            <div className="h-[52px] px-4 border-b border-[var(--color-border)] flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[var(--color-text-primary)]">参数目录</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="关闭目录导航"
                className="p-1.5 rounded-[var(--radius-sm)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)]"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
