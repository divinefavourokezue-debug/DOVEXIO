import React from 'react';
import {
  AudioLines,
  Disc3,
  Grid2x2,
  Home,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Sliders,
  Square,
} from 'lucide-react';
import { Project, StudioNavSection } from '../types/studio';
import { formatBarBeat } from '../lib/musicTheory';

interface MobileBottomNavProps {
  activeSection: StudioNavSection;
  hasProject: boolean;
  project?: Project | null;
  isPlaying?: boolean;
  isRecording?: boolean;
  currentBeat?: number;
  showMiniTransport?: boolean;
  onSelectSection: (section: StudioNavSection) => void;
  onTogglePlay?: () => void;
  onStop?: () => void;
  onToggleRecord?: () => void;
  onToggleLoop?: () => void;
  onExpandStudio?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  hasProject,
  project,
  isPlaying = false,
  isRecording = false,
  currentBeat = 0,
  showMiniTransport = false,
  onSelectSection,
  onTogglePlay,
  onStop,
  onToggleRecord,
  onToggleLoop,
  onExpandStudio,
}) => {
  const tabs: Array<{
    id: StudioNavSection;
    label: string;
    icon: React.ReactNode;
    disabled?: boolean;
  }> = [
    {
      id: hasProject ? 'studio' : 'home',
      label: hasProject ? 'Studio' : 'Home',
      icon: hasProject ? <AudioLines className="h-4.5 w-4.5" /> : <Home className="h-4.5 w-4.5" />,
    },
    {
      id: 'vocal',
      label: 'Vocals',
      icon: <Mic2 className="h-4.5 w-4.5" />,
      disabled: !hasProject,
    },
    {
      id: 'beats',
      label: 'Beats',
      icon: <Grid2x2 className="h-4.5 w-4.5" />,
      disabled: !hasProject,
    },
    {
      id: 'library',
      label: 'Sounds',
      icon: <Disc3 className="h-4.5 w-4.5" />,
      disabled: !hasProject,
    },
    {
      id: 'mixer',
      label: 'Mixer',
      icon: <Sliders className="h-4.5 w-4.5" />,
      disabled: !hasProject,
    },
  ];

  return (
    <div className="md:hidden shrink-0 bg-[#151821]/92 backdrop-blur-xl shadow-[0_-10px_30px_-12px_rgba(4,10,28,0.72)]">
      <div aria-hidden="true" className="h-[1.5px] w-full studio-trim-line opacity-80" />
      {/* Thumb-Zone Mini Transport Strip (Docked cleanly above tabs outside Studio Timeline) */}
      {showMiniTransport && project && (
        <div
          role="region"
          aria-label="Mobile mini transport"
          className="flex h-11 items-center justify-between gap-2 border-b border-[#303542]/70 px-2.5"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onStop}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9299AB] active:bg-[#20242F] active:text-[#F1F3F9]"
              aria-label="Stop playback"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className={`flex h-9 w-10 items-center justify-center rounded-xl transition-all active:scale-95 ${
                isPlaying
                  ? 'bg-[#3B82F6] text-white studio-glow-blue'
                  : 'bg-[#20242F] text-[#F1F3F9]'
              }`}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleRecord}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all active:scale-95 ${
                isRecording
                  ? 'bg-[#EF4444] text-white studio-rec-pulse'
                  : 'text-[#EF4444] active:bg-[#EF4444]/15'
              }`}
              aria-label={isRecording ? 'Stop Recording' : 'Record'}
            >
              <span className="h-3 w-3 rounded-full bg-current" />
            </button>
            <button
              type="button"
              onClick={onToggleLoop}
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                project.loopEnabled ? 'bg-[#3B82F6]/15 text-[#3B82F6]' : 'text-[#9299AB]'
              }`}
              aria-label="Toggle Loop"
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-md border border-[#303542] studio-lcd px-2 py-1 font-mono text-[11px] font-medium text-[#F1F3F9] tabular-nums whitespace-nowrap">
              {formatBarBeat(currentBeat)}
            </span>
            <button
              type="button"
              onClick={onExpandStudio}
              className="flex h-9 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2.5 text-[11px] font-semibold text-[#F1F3F9] active:border-[#3B82F6] whitespace-nowrap"
            >
              <Maximize2 className="h-3 w-3 text-[#3B82F6]" />
              <span>Tracks</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary Thumb-Reach Navigation Tabs */}
      <nav
        aria-label="Mobile studio tabs"
        className="studio-mobile-nav-red grid grid-cols-5 items-center gap-1.5 border-t px-1.5 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))]"
      >
        {tabs.map((tab) => {
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSection(tab.id)}
              className={`studio-mobile-tab-3d group relative flex min-h-[48px] flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border px-1 text-[10.5px] font-bold tracking-tight transition-all duration-100 select-none touch-manipulation whitespace-nowrap ${
                isActive ? 'studio-mobile-tab-3d-active' : 'studio-mobile-tab-3d-idle'
              }`}
            >
              {/* Specular 3D keycap top gloss */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/18 to-transparent"
              />
              {isActive && (
                <span
                  aria-hidden="true"
                  className="relative z-10 h-[2.5px] w-7 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                />
              )}
              <span className="relative z-10">{tab.icon}</span>
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
