import React from 'react';
import {
  Activity,
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Command,
  Disc3,
  Download,
  FolderOpen,
  Grid2x2,
  Home,
  Keyboard,
  Mic2,
  Moon,
  Settings,
  Sliders,
  Sparkles,
  Sun,
} from 'lucide-react';
import { StudioNavSection } from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';
import { StemlineLogo } from './StemlineLogo';

interface AppSidebarProps {
  activeSection: StudioNavSection;
  hasProject: boolean;
  collapsed: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onToggleCollapse: () => void;
  onSelectSection: (section: StudioNavSection) => void;
  onOpenCommandPalette: () => void;
}

interface NavGroup {
  label: string;
  accent?: 'red' | 'blue';
  items: Array<{
    id: StudioNavSection;
    label: string;
    icon: React.ReactNode;
    accent?: 'red' | 'blue';
    requiresProject?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'home', label: 'Studio Home', icon: <Home className="h-4 w-4 shrink-0" />, accent: 'blue' },
      { id: 'projects', label: 'My Projects', icon: <FolderOpen className="h-4 w-4 shrink-0" />, accent: 'blue' },
      { id: 'studio', label: 'Studio', icon: <AudioLines className="h-4 w-4 shrink-0" />, accent: 'blue', requiresProject: true },
      { id: 'library', label: 'Sound Library', icon: <Disc3 className="h-4 w-4 shrink-0" />, accent: 'red' },
    ],
  },
  {
    label: 'Produce',
    items: [
      { id: 'vocal', label: 'Vocal Studio', icon: <Mic2 className="h-4 w-4 shrink-0" />, accent: 'red', requiresProject: true },
      { id: 'beats', label: 'Beat Maker', icon: <Grid2x2 className="h-4 w-4 shrink-0" />, accent: 'red', requiresProject: true },
      { id: 'instruments', label: 'Instruments', icon: <Keyboard className="h-4 w-4 shrink-0" />, accent: 'blue', requiresProject: true },
    ],
  },
  {
    label: 'Mix & Ship',
    items: [
      { id: 'mixer', label: 'Mixer', icon: <Sliders className="h-4 w-4 shrink-0" />, accent: 'blue', requiresProject: true },
      { id: 'mastering', label: 'Mastering', icon: <Sparkles className="h-4 w-4 shrink-0" />, accent: 'red', requiresProject: true },
      { id: 'exports', label: 'Exports', icon: <Download className="h-4 w-4 shrink-0" />, accent: 'blue', requiresProject: true },
    ],
  },
];

export const AppSidebar: React.FC<AppSidebarProps> = ({
  activeSection,
  collapsed,
  theme,
  onToggleTheme,
  onToggleCollapse,
  onSelectSection,
  onOpenCommandPalette,
}) => {
  return (
    <aside
      aria-label="Primary studio navigation"
      className={`hidden md:flex shrink-0 flex-col border-r border-[#303542] bg-[#151821] bg-[radial-gradient(ellipse_110%_38%_at_0%_100%,rgba(239,68,68,0.16),transparent_70%),linear-gradient(180deg,#152B5C_0%,#10224A_52%,#0D1C3F_100%)] transition-[width] duration-200 select-none ${
        collapsed ? 'w-[68px]' : 'w-[236px]'
      }`}
    >
      {/* Brand Bar */}
      <div className="relative flex h-14 shrink-0 items-center justify-between border-b border-[#303542]/85 px-3">
        <button
          type="button"
          onClick={() => onSelectSection('home')}
          className="flex items-center gap-2.5 min-w-0 text-left group"
          title="DOVEXIO BY D.VORTEXX — Record. Mix. Master."
        >
          <StemlineLogo size="md" className="group-hover:border-[#3B82F6]/80 transition-colors" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-display text-[15px] font-extrabold tracking-[0.06em] text-[#F1F3F9] truncate leading-none">
                DOVEXIO
              </div>
              <div className="mt-1 text-[9px] font-semibold tracking-[0.18em] text-[#9299AB] truncate leading-none">
                BY D.VORTEXX
              </div>
              <div className="mt-1.5 flex items-center gap-1">
                <span className="h-[2px] w-4 rounded-full bg-[#EF4444] shadow-[0_0_6px_rgba(239,68,68,0.6)]" />
                <span className="h-[2px] w-6 rounded-full bg-[#3B82F6] shadow-[0_0_6px_rgba(59,130,246,0.6)]" />
              </div>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] transition-colors"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Quick Command Search Trigger */}
      <div className="px-2.5 pt-3">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className={`group flex w-full items-center rounded-xl border border-[#303542]/90 bg-[#0B0D12] text-xs font-medium text-[#9299AB] shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] hover:border-[#3B82F6]/65 hover:text-[#F1F3F9] transition-colors ${
            collapsed ? 'h-9 justify-center px-0' : 'h-8.5 justify-between px-2.5'
          }`}
          title="Quick Command Palette (Ctrl/Cmd + K)"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Command className="h-3.5 w-3.5 text-[#3B82F6] transition-transform duration-150 group-hover:scale-110" />
            {!collapsed && <span>Quick actions</span>}
          </span>
          {!collapsed && (
            <kbd className="rounded-md border border-[#303542] bg-[#151821] px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#9299AB]">
              Ctrl K
            </kbd>
          )}
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto studio-scroll px-2.5 py-3.5 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#646D82]">
                {group.label}
              </div>
            )}
            {group.items.map((item) => {
              const isActive = activeSection === item.id;
              const isRed = item.accent === 'red';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  title={item.label}
                  className={`relative flex w-full items-center rounded-xl text-[12.5px] transition-colors duration-150 whitespace-nowrap ${
                    collapsed ? 'h-9.5 justify-center px-0' : 'h-9 gap-2.5 px-2.5'
                  } ${
                    isActive
                      ? isRed
                        ? 'bg-gradient-to-r from-[#EF4444]/18 to-[#EF4444]/5 font-semibold text-[#F1F3F9]'
                        : 'bg-gradient-to-r from-[#3B82F6]/20 to-[#3B82F6]/5 font-semibold text-[#F1F3F9]'
                      : 'font-medium text-[#9299AB] hover:bg-[#20242F]/75 hover:text-[#F1F3F9]'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full ${
                        isRed
                          ? 'bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                          : 'bg-[#3B82F6] shadow-[0_0_8px_rgba(59,130,246,0.85)]'
                      }`}
                    />
                  )}
                  <span
                    className={
                      isActive
                        ? isRed
                          ? 'text-[#F87171]'
                          : 'text-[#60A5FA]'
                        : isRed
                          ? 'text-[#EF4444]/75'
                          : 'text-[#3B82F6]/75'
                    }
                  >
                    {item.icon}
                  </span>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Theme Toggle, Settings & Install PWA */}
      <div className="border-t border-[#303542] p-2.5 space-y-1.5">
        {!collapsed && (
          <div className="px-0.5">
            <PWAInstallButton compact />
          </div>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          aria-label={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          className={`flex w-full items-center rounded-lg text-xs font-medium transition-colors whitespace-nowrap border border-transparent text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] ${
            collapsed ? 'h-9 justify-center px-0' : 'h-9 justify-between px-2.5'
          }`}
        >
          <span className="flex items-center gap-2.5">
            {theme === 'light' ? (
              <Moon className="h-4 w-4 shrink-0 text-[#3B82F6]" />
            ) : (
              <Sun className="h-4 w-4 shrink-0 text-[#F59E0B]" />
            )}
            {!collapsed && <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>}
          </span>
          {!collapsed && (
            <span className="rounded bg-[#20242F] px-1.5 py-0.5 text-[10px] font-semibold text-[#9299AB]">
              {theme === 'light' ? 'Light' : 'Dark'}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onSelectSection('settings')}
          title="Settings"
          className={`flex w-full items-center rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            collapsed ? 'h-9 justify-center px-0' : 'h-9 gap-2.5 px-2.5'
          } ${
            activeSection === 'settings'
              ? 'bg-[#3B82F6]/16 text-[#F1F3F9] border border-[#3B82F6]/50'
              : 'text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] border border-transparent'
          }`}
        >
          <Settings className={`h-4 w-4 shrink-0 ${activeSection === 'settings' ? 'text-[#3B82F6]' : ''}`} />
          {!collapsed && <span>Settings</span>}
        </button>
      </div>
    </aside>
  );
};
