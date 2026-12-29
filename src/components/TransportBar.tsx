import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Circle,
  Command,
  Download,
  FileText,
  Keyboard,
  LayoutGrid,
  Library,
  LocateFixed,
  Moon,
  PanelRight,
  Pause,
  Play,
  Redo2,
  Repeat,
  SkipBack,
  SlidersHorizontal,
  Square,
  Sun,
  Timer,
  Undo2,
  Volume2,
} from 'lucide-react';
import { Project, RootKey, ScaleType } from '../types/studio';
import {
  ROOT_KEYS,
  SCALE_LABELS,
  beatsToSeconds,
  formatBarBeat,
  formatTimecode,
  getBeatsPerBar,
} from '../lib/musicTheory';

interface TransportBarProps {
  project: Project;
  studioMode?: 'simple' | 'pro';
  onChangeStudioMode?: (mode: 'simple' | 'pro') => void;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeat: number;
  countInBeat: number | null;
  canUndo: boolean;
  canRedo: boolean;
  showLoopDrawer: boolean;
  showPresetDrawer: boolean;
  showInspector?: boolean;
  saveStatus?: 'saved' | 'saving';
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onBackToHub: () => void;
  onRenameProject: (name: string) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onReturnZero: () => void;
  onToggleRecord: () => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onToggleCountIn?: () => void;
  onChangeBpm: (bpm: number) => void;
  onChangeTimeSignature?: (sig: Project['timeSignature']) => void;
  onChangeKey: (rootKey: RootKey) => void;
  onChangeScale: (scale: ScaleType) => void;
  followPlayhead?: boolean;
  onToggleFollowPlayhead?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleLoopDrawer: () => void;
  onTogglePresetDrawer: () => void;
  onToggleInspector?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenInstruments?: () => void;
  onOpenExport: () => void;
  onOpenLyrics: () => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  project,
  studioMode = 'simple',
  onChangeStudioMode,
  isPlaying,
  isRecording,
  currentBeat,
  countInBeat,
  canUndo,
  canRedo,
  showLoopDrawer,
  showPresetDrawer,
  showInspector = false,
  saveStatus = 'saved',
  theme = 'dark',
  onToggleTheme,
  onBackToHub,
  onRenameProject,
  onTogglePlay,
  onStop,
  onReturnZero,
  onToggleRecord,
  onToggleLoop,
  onToggleMetronome,
  onToggleCountIn,
  onChangeBpm,
  onChangeTimeSignature,
  onChangeKey,
  onChangeScale,
  followPlayhead,
  onToggleFollowPlayhead,
  onUndo,
  onRedo,
  onToggleLoopDrawer,
  onTogglePresetDrawer,
  onToggleInspector,
  onOpenCommandPalette,
  onOpenInstruments,
  onOpenExport,
  onOpenLyrics,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileTempoOpen, setMobileTempoOpen] = useState(false);
  const [desktopTempoOpen, setDesktopTempoOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const tempoRef = useRef<HTMLDivElement>(null);
  const desktopTempoRef = useRef<HTMLDivElement>(null);
  const tapTimesRef = useRef<number[]>([]);

  const timeSeconds = beatsToSeconds(currentBeat, project.bpm);
  const beatsPerBar = getBeatsPerBar(project.timeSignature);
  const anyPanelOpen = showLoopDrawer || showPresetDrawer || showInspector;

  useEffect(() => {
    if (!toolsOpen && !mobileTempoOpen && !desktopTempoOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (toolsOpen && toolsRef.current && !toolsRef.current.contains(target)) {
        setToolsOpen(false);
      }
      if (mobileTempoOpen && tempoRef.current && !tempoRef.current.contains(target)) {
        setMobileTempoOpen(false);
      }
      if (desktopTempoOpen && desktopTempoRef.current && !desktopTempoRef.current.contains(target)) {
        setDesktopTempoOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsOpen(false);
        setMobileTempoOpen(false);
        setDesktopTempoOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [desktopTempoOpen, mobileTempoOpen, toolsOpen]);

  const handleTapTempo = () => {
    const now = performance.now();
    const prev = tapTimesRef.current;
    if (prev.length > 0 && now - prev[prev.length - 1] > 2200) {
      tapTimesRef.current = [now];
      return;
    }
    const next = [...prev.slice(-5), now];
    tapTimesRef.current = next;
    if (next.length >= 2) {
      let sum = 0;
      for (let i = 1; i < next.length; i++) {
        sum += next[i] - next[i - 1];
      }
      const avgMs = sum / (next.length - 1);
      const bpm = Math.max(40, Math.min(240, Math.round(60000 / avgMs)));
      onChangeBpm(bpm);
    }
  };

  const runAction = (fn: () => void) => {
    fn();
    setToolsOpen(false);
  };

  const shortScaleLabel = SCALE_LABELS[project.scale]?.split(' ')[0] ?? project.scale;

  return (
    <header className="relative z-50 flex shrink-0 flex-col bg-[#151821] bg-[radial-gradient(ellipse_48%_140%_at_92%_50%,rgba(239,68,68,0.18),transparent_70%),linear-gradient(180deg,#162F66_0%,#11234C_100%)] shadow-[0_8px_26px_-12px_rgba(4,10,28,0.72)]">
      {/* Row 1: Primary App Bar (clean & uncrowded on every phone, tablet & desktop) */}
      <div className="flex h-12.5 items-center justify-between gap-2 px-2 md:px-4">
        {/* Left: Back, Project Title, Save State, Desktop Undo/Redo */}
        <div className="flex items-center gap-1 min-w-0 flex-1 lg:flex-initial">
          <button
            type="button"
            onClick={onBackToHub}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] transition-colors shrink-0"
            title="Back to Studio Home"
            aria-label="Back to Studio Home"
          >
            <ChevronLeft className="h-4.5 w-4.5" />
          </button>

          <input
            type="text"
            value={project.name}
            onChange={(e) => onRenameProject(e.target.value)}
            className="min-w-0 flex-1 sm:flex-initial sm:w-40 md:w-44 rounded-lg bg-transparent px-1.5 py-1 font-display text-sm font-semibold text-[#F1F3F9] hover:bg-[#20242F] focus:bg-[#20242F] focus:outline-none truncate"
            aria-label="Project title"
          />

          <span
            className="hidden xl:inline-block text-[11px] text-[#646D82] whitespace-nowrap shrink-0"
            title="Local IndexedDB auto-save status"
          >
            ·{' '}
            <span className={saveStatus === 'saving' ? 'text-[#60A5FA]' : 'text-[#22C55E]'}>
              {saveStatus === 'saving' ? 'Saving' : 'Saved'}
            </span>
          </span>

          <div className="hidden lg:flex items-center gap-0.5 ml-1 shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] disabled:opacity-30 transition-colors"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] disabled:opacity-30 transition-colors"
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center (Desktop lg+): Calm Simple Transport OR Full Pro Console */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 rounded-xl border border-[#303542] bg-[#0B0D12] p-0.5 shadow-[inset_0_1px_3px_rgba(0,0,0,0.55)]">
            <button
              type="button"
              onClick={onReturnZero}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] transition-colors"
              title="Back to Start (Home)"
              aria-label="Return to start"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            {studioMode === 'pro' && (
              <button
                type="button"
                onClick={onStop}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] transition-colors"
                title="Stop"
                aria-label="Stop playback"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onTogglePlay}
              className={`flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap active:scale-[0.97] ${
                isPlaying
                  ? 'bg-[#3B82F6] text-white studio-glow-blue'
                  : 'bg-[#20242F] text-[#F1F3F9] hover:bg-[#3B82F6] hover:text-white'
              }`}
              title="Play / Pause (Space)"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              {studioMode === 'simple' && <span>{isPlaying ? 'Pause' : 'Play'}</span>}
            </button>
            <button
              type="button"
              onClick={onToggleRecord}
              className={`flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap active:scale-[0.97] ${
                isRecording || countInBeat !== null
                  ? 'bg-[#EF4444] text-white studio-rec-pulse'
                  : 'text-[#EF4444] hover:bg-[#EF4444]/15'
              }`}
              title="Record microphone onto armed track"
              aria-label={isRecording ? 'Stop recording' : 'Start recording'}
            >
              <Circle className="h-3 w-3 fill-current" />
              {studioMode === 'simple' && (
                <span>{isRecording ? 'Stop Rec' : 'Rec'}</span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleLoop}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                project.loopEnabled
                  ? 'bg-[#3B82F6]/22 text-[#60A5FA]'
                  : 'text-[#646D82] hover:bg-[#20242F] hover:text-[#F1F3F9]'
              }`}
              title="Loop playback"
              aria-label="Toggle loop"
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>
          </div>

          {studioMode === 'simple' ? (
            <div ref={desktopTempoRef} className="relative">
              <button
                type="button"
                onClick={() => setDesktopTempoOpen((v) => !v)}
                className={`flex h-9 items-center gap-2.5 rounded-lg border px-3 font-mono text-xs tabular-nums transition-colors ${
                  desktopTempoOpen
                    ? 'border-[#3B82F6] bg-[#3B82F6]/12'
                    : 'border-[#303542] studio-lcd hover:border-[#3B82F6]/60'
                }`}
                style={{ fontStyle: 'normal' }}
                title="Click to adjust speed (BPM) or song key"
              >
                <span className="font-semibold text-[#F1F3F9]">
                  {countInBeat !== null
                    ? `IN ${countInBeat}`
                    : formatTimecode(timeSeconds).slice(0, 8)}
                </span>
                <span className="h-3.5 w-px bg-[#303542]" />
                <span className="text-[#60A5FA] font-semibold">
                  {project.bpm} BPM
                </span>
                <span className="text-[#9299AB] font-sans text-[11px]">
                  {project.rootKey} {shortScaleLabel}
                </span>
                <ChevronDown className="h-3 w-3 text-[#646D82]" />
              </button>

              {desktopTempoOpen && (
                <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-72 rounded-2xl border border-[#303542] bg-[#151821] p-3.5 shadow-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F1F3F9]">Song Speed &amp; Key</span>
                    <span className="font-mono text-[11px] text-[#60A5FA] tabular-nums" style={{ fontStyle: 'normal' }}>
                      Bar {formatBarBeat(currentBeat, beatsPerBar)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeBpm(Math.max(40, project.bpm - 1))}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-sm font-bold text-[#F1F3F9] hover:border-[#3B82F6]"
                      aria-label="Decrease BPM"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={40}
                      max={240}
                      value={project.bpm}
                      onChange={(e) =>
                        onChangeBpm(Math.max(40, Math.min(240, Number(e.target.value) || 120)))
                      }
                      className="h-9 flex-1 rounded-lg border border-[#303542] bg-[#0B0D12] text-center font-mono text-sm font-bold text-[#60A5FA] focus:outline-none"
                      style={{ fontStyle: 'normal' }}
                    />
                    <button
                      type="button"
                      onClick={() => onChangeBpm(Math.min(240, project.bpm + 1))}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-sm font-bold text-[#F1F3F9] hover:border-[#3B82F6]"
                      aria-label="Increase BPM"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={handleTapTempo}
                      className="h-9 rounded-lg border border-[#303542] bg-[#20242F] px-3 text-xs font-semibold text-[#F1F3F9] hover:border-[#EF4444]"
                    >
                      Tap
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[10px] text-[#9299AB]">Key</span>
                      <select
                        value={project.rootKey}
                        onChange={(e) => onChangeKey(e.target.value as RootKey)}
                        className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs font-semibold text-[#F1F3F9]"
                      >
                        {ROOT_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[10px] text-[#9299AB]">Scale</span>
                      <select
                        value={project.scale}
                        onChange={(e) => onChangeScale(e.target.value as ScaleType)}
                        className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs font-medium text-[#F1F3F9]"
                      >
                        {Object.entries(SCALE_LABELS).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              className="flex items-center gap-2 rounded-lg border border-[#303542] studio-lcd px-2.5 py-1 font-mono tabular-nums"
              style={{ fontStyle: 'normal' }}
            >
              <span className="text-xs font-semibold text-[#F1F3F9] min-w-[56px]">
                {countInBeat !== null
                  ? `IN ${countInBeat}`
                  : formatBarBeat(currentBeat, beatsPerBar)}
              </span>
              <span className="text-xs text-[#60A5FA] min-w-[74px] text-right">
                {formatTimecode(timeSeconds)}
              </span>

              <div className="h-4 w-px bg-[#303542]" />

              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={40}
                  max={240}
                  value={project.bpm}
                  onChange={(e) => {
                    const v = Math.max(40, Math.min(240, Number(e.target.value) || 120));
                    onChangeBpm(v);
                  }}
                  aria-label="Project BPM"
                  className="w-10 bg-transparent text-xs font-semibold text-[#3B82F6] focus:outline-none text-right"
                />
                <span className="text-[10px] text-[#646D82]">BPM</span>
                <button
                  type="button"
                  onClick={handleTapTempo}
                  className="ml-0.5 rounded border border-[#303542] bg-[#151821] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#9299AB] hover:border-[#EF4444] hover:text-[#F1F3F9] transition-colors"
                  title="Tap tempo"
                >
                  Tap
                </button>
              </div>

              {onChangeTimeSignature && (
                <>
                  <div className="h-4 w-px bg-[#303542]" />
                  <select
                    value={project.timeSignature || '4/4'}
                    onChange={(e) =>
                      onChangeTimeSignature(e.target.value as Project['timeSignature'])
                    }
                    aria-label="Time signature"
                    className="bg-transparent text-xs font-semibold text-[#F1F3F9] focus:outline-none"
                  >
                    <option value="4/4" className="bg-[#151821]">4/4</option>
                    <option value="3/4" className="bg-[#151821]">3/4</option>
                    <option value="6/8" className="bg-[#151821]">6/8</option>
                  </select>
                </>
              )}

              <div className="h-4 w-px bg-[#303542]" />

              <div className="flex items-center gap-1">
                <select
                  value={project.rootKey}
                  onChange={(e) => onChangeKey(e.target.value as RootKey)}
                  className="bg-transparent text-xs font-semibold text-[#F1F3F9] focus:outline-none"
                  aria-label="Project root key"
                >
                  {ROOT_KEYS.map((k) => (
                    <option key={k} value={k} className="bg-[#151821]">
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  value={project.scale}
                  onChange={(e) => onChangeScale(e.target.value as ScaleType)}
                  className="bg-transparent text-xs text-[#9299AB] focus:outline-none max-w-[82px]"
                  aria-label="Project scale"
                >
                  {Object.entries(SCALE_LABELS).map(([id, label]) => (
                    <option key={id} value={id} className="bg-[#151821]">
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Right: Simple/Pro Mode Switch + Tools Button + Export CTA */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onChangeStudioMode && (
            <div
              className="hidden sm:flex items-center rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5"
              role="group"
              aria-label="Studio complexity mode"
            >
              <button
                type="button"
                onClick={() => onChangeStudioMode('simple')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  studioMode === 'simple'
                    ? 'bg-[#22C55E]/20 text-[#22C55E]'
                    : 'text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
                title="Beginner-friendly studio layout"
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => onChangeStudioMode('pro')}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  studioMode === 'pro'
                    ? 'bg-[#3B82F6] text-white'
                    : 'text-[#9299AB] hover:text-[#F1F3F9]'
                }`}
                title="Show all pro controls, EQ knobs, and automation lanes"
              >
                Pro
              </button>
            </div>
          )}

          <div ref={toolsRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMobileTempoOpen(false);
                setDesktopTempoOpen(false);
                setToolsOpen((v) => !v);
              }}
              aria-expanded={toolsOpen}
              aria-haspopup="menu"
              className={`flex h-9 sm:h-8 items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                toolsOpen || anyPanelOpen
                  ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F1F3F9]'
                  : 'border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:border-[#3B82F6]'
              }`}
              title="Open all studio tools, FX, presets, sounds, lyrics, and settings"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span>Tools</span>
              <ChevronDown
                className={`h-3 w-3 text-[#9299AB] transition-transform duration-150 ${
                  toolsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {toolsOpen && (
              <div
                role="menu"
                className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-10 z-50 sm:w-80 max-h-[75dvh] overflow-y-auto studio-scroll rounded-2xl border border-[#303542] bg-[#151821] p-2.5 shadow-2xl"
              >
                {/* Mobile Simple / Pro Mode + Undo / Redo */}
                {onChangeStudioMode && (
                  <div className="flex sm:hidden items-center justify-between gap-2 pb-2 mb-2 border-b border-[#303542]">
                    <span className="px-1 text-xs font-medium text-[#9299AB]">Studio Mode</span>
                    <div className="grid grid-cols-2 rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5">
                      <button
                        type="button"
                        onClick={() => onChangeStudioMode('simple')}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          studioMode === 'simple'
                            ? 'bg-[#22C55E]/20 text-[#22C55E]'
                            : 'text-[#9299AB]'
                        }`}
                      >
                        Simple
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeStudioMode('pro')}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          studioMode === 'pro'
                            ? 'bg-[#3B82F6] text-white'
                            : 'text-[#9299AB]'
                        }`}
                      >
                        Pro
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex lg:hidden items-center justify-between gap-2 pb-2 mb-2 border-b border-[#303542]">
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={() => {
                      onUndo();
                    }}
                    className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#303542] bg-[#0B0D12] text-xs font-medium text-[#F1F3F9] disabled:opacity-35"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canRedo}
                    onClick={() => {
                      onRedo();
                    }}
                    className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#303542] bg-[#0B0D12] text-xs font-medium text-[#F1F3F9] disabled:opacity-35"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                    <span>Redo</span>
                  </button>
                </div>

                {/* Section 1: Panels & Creative Tools */}
                <div className="px-2 pb-1.5 text-[11px] font-medium text-[#646D82]">
                  Studio Panels
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(onTogglePresetDrawer)}
                    className={`flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      showPresetDrawer
                        ? 'bg-[#3B82F6]/18 text-[#F1F3F9]'
                        : 'text-[#F1F3F9] hover:bg-[#20242F]'
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4 text-[#3B82F6] shrink-0" />
                    <span className="truncate">FX & Presets</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(onToggleLoopDrawer)}
                    className={`flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      showLoopDrawer
                        ? 'bg-[#EF4444]/18 text-[#F1F3F9]'
                        : 'text-[#F1F3F9] hover:bg-[#20242F]'
                    }`}
                  >
                    <Library className="h-4 w-4 text-[#EF4444] shrink-0" />
                    <span className="truncate">Sounds</span>
                  </button>

                  {onOpenInstruments && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAction(onOpenInstruments)}
                      className="flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                    >
                      <Keyboard className="h-4 w-4 text-[#3B82F6] shrink-0" />
                      <span className="truncate">Instruments</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runAction(onOpenLyrics)}
                    className="flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                  >
                    <FileText className="h-4 w-4 text-[#EF4444] shrink-0" />
                    <span className="truncate">Lyrics Pad</span>
                  </button>

                  {onToggleInspector && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAction(onToggleInspector)}
                      className={`flex min-h-[40px] items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                        showInspector
                          ? 'bg-[#3B82F6]/18 text-[#F1F3F9]'
                          : 'text-[#F1F3F9] hover:bg-[#20242F]'
                      }`}
                    >
                      <PanelRight className="h-4 w-4 text-[#3B82F6] shrink-0" />
                      <span className="truncate">Inspector</span>
                    </button>
                  )}
                </div>

                <div className="my-2 h-px bg-[#303542]" />

                {/* Section 2: Quick Playback Toggles */}
                <div className="px-2 pb-1 text-[11px] font-medium text-[#646D82]">
                  Playback & Recording
                </div>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={project.metronomeEnabled}
                    onClick={onToggleMetronome}
                    className="flex w-full min-h-[40px] items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Volume2 className="h-3.5 w-3.5 text-[#9299AB]" />
                      <span>Metronome Click</span>
                    </span>
                    <span
                      className={`flex items-center gap-1 text-[11px] font-medium ${
                        project.metronomeEnabled ? 'text-[#3B82F6]' : 'text-[#646D82]'
                      }`}
                    >
                      {project.metronomeEnabled && <Check className="h-3 w-3" />}
                      {project.metronomeEnabled ? 'On' : 'Off'}
                    </span>
                  </button>

                  {onToggleCountIn && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={Boolean(project.countInEnabled)}
                      onClick={onToggleCountIn}
                      className="flex w-full min-h-[40px] items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <Timer className="h-3.5 w-3.5 text-[#9299AB]" />
                        <span>Recording Count-In</span>
                      </span>
                      <span
                        className={`flex items-center gap-1 text-[11px] font-medium ${
                          project.countInEnabled ? 'text-[#EF4444]' : 'text-[#646D82]'
                        }`}
                      >
                        {project.countInEnabled && <Check className="h-3 w-3" />}
                        {project.countInEnabled ? 'On' : 'Off'}
                      </span>
                    </button>
                  )}

                  {onToggleFollowPlayhead && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={Boolean(followPlayhead)}
                      onClick={onToggleFollowPlayhead}
                      className="flex w-full min-h-[40px] items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <LocateFixed className="h-3.5 w-3.5 text-[#9299AB]" />
                        <span>Follow Playhead</span>
                      </span>
                      <span
                        className={`flex items-center gap-1 text-[11px] font-medium ${
                          followPlayhead ? 'text-[#22C55E]' : 'text-[#646D82]'
                        }`}
                      >
                        {followPlayhead && <Check className="h-3 w-3" />}
                        {followPlayhead ? 'On' : 'Off'}
                      </span>
                    </button>
                  )}
                </div>

                {(onOpenCommandPalette || onToggleTheme) && (
                  <>
                    <div className="my-2 h-px bg-[#303542]" />
                    <div className="space-y-0.5">
                      {onOpenCommandPalette && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runAction(onOpenCommandPalette)}
                          className="flex w-full min-h-[40px] items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <Command className="h-3.5 w-3.5 text-[#9299AB]" />
                            <span>Quick Search</span>
                          </span>
                          <span
                            className="font-mono text-[10px] text-[#646D82]"
                            style={{ fontStyle: 'normal' }}
                          >
                            Ctrl+K
                          </span>
                        </button>
                      )}
                      {onToggleTheme && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={onToggleTheme}
                          className="flex w-full min-h-[40px] items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            {theme === 'light' ? (
                              <Moon className="h-3.5 w-3.5 text-[#3B82F6]" />
                            ) : (
                              <Sun className="h-3.5 w-3.5 text-[#F59E0B]" />
                            )}
                            <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                          </span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export project"
            className="studio-brand-gradient flex h-9 w-9 sm:w-auto sm:h-8 items-center justify-center gap-1.5 rounded-xl sm:px-3.5 text-xs font-semibold text-white hover:brightness-110 active:scale-[0.97] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </div>

      {/* Row 2 (Mobile & Tablet <lg): Clean, Balanced Transport + Collapsible Tempo/Key Chip */}
      <div
        ref={tempoRef}
        className="studio-red-bar relative flex lg:hidden h-11 items-center justify-between gap-1.5 min-[380px]:gap-2 border-t px-2 min-[380px]:px-2.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
      >
        {/* Left: Crisp evenly spaced transport controls */}
        <div className="flex items-center gap-0.5 min-[380px]:gap-1 shrink-0">
          <button
            type="button"
            onClick={onReturnZero}
            className="hidden min-[360px]:flex h-8 w-8 items-center justify-center rounded-lg text-white/85 active:bg-black/25"
            aria-label="Return to bar 1"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onStop}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 active:bg-black/25"
            aria-label="Stop playback"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className={`flex h-8 w-9 items-center justify-center rounded-lg transition-colors ${
              isPlaying ? 'bg-white text-[#7F1D1D]' : 'bg-black/30 text-white border border-white/20'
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
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              isRecording || countInBeat !== null
                ? 'bg-white text-[#DC2626] shadow-[0_0_12px_rgba(255,255,255,0.6)]'
                : 'bg-black/25 text-[#FECACA] border border-white/20 active:bg-black/40'
            }`}
            aria-label={isRecording ? 'Stop recording' : 'Start recording'}
          >
            <Circle className="h-3.5 w-3.5 fill-current" />
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              project.loopEnabled ? 'bg-black/35 text-white border border-white/30' : 'text-white/75'
            }`}
            aria-label="Toggle loop"
          >
            <Repeat className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right: Single clean tappable Time + BPM/Key Readout */}
        <button
          type="button"
          onClick={() => {
            setToolsOpen(false);
            setMobileTempoOpen((v) => !v);
          }}
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2 min-[380px]:px-2.5 text-right transition-colors min-w-0 ${
            mobileTempoOpen
              ? 'border-white/60 bg-black/40'
              : 'border-white/25 bg-black/30'
          }`}
          aria-expanded={mobileTempoOpen}
          aria-label="Edit tempo, time signature, and key"
        >
          <div className="flex flex-col leading-none font-mono tabular-nums min-w-0" style={{ fontStyle: 'normal' }}>
            <span className="text-[11px] font-semibold text-white whitespace-nowrap">
              {countInBeat !== null ? `IN ${countInBeat}` : formatTimecode(timeSeconds).slice(0, 8)}
            </span>
            <span className="text-[9px] text-[#FECACA] mt-0.5 truncate max-w-[112px]">
              {project.bpm} BPM · {project.rootKey} {shortScaleLabel}
            </span>
          </div>
          <ChevronDown
            className={`h-3 w-3 text-white/80 shrink-0 transition-transform duration-150 ${
              mobileTempoOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Clean Collapsible Mobile Tempo & Key Panel */}
        {mobileTempoOpen && (
          <div className="absolute right-2.5 top-[calc(100%+6px)] z-50 w-[min(19rem,calc(100vw-1.25rem))] rounded-2xl border border-[#303542] bg-[#151821] p-3 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#646D82]">Tempo (BPM)</span>
              <span className="font-mono text-xs text-[#F1F3F9] tabular-nums" style={{ fontStyle: 'normal' }}>
                Bar {formatBarBeat(currentBeat, beatsPerBar)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeBpm(Math.max(40, project.bpm - 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#303542] bg-[#0B0D12] text-sm font-bold text-[#F1F3F9]"
                aria-label="Decrease BPM"
              >
                -
              </button>
              <input
                type="number"
                min={40}
                max={240}
                value={project.bpm}
                onChange={(e) =>
                  onChangeBpm(Math.max(40, Math.min(240, Number(e.target.value) || 120)))
                }
                className="h-10 flex-1 rounded-xl border border-[#303542] bg-[#0B0D12] text-center font-mono text-sm font-bold text-[#60A5FA] focus:outline-none"
                style={{ fontStyle: 'normal' }}
              />
              <button
                type="button"
                onClick={() => onChangeBpm(Math.min(240, project.bpm + 1))}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#303542] bg-[#0B0D12] text-sm font-bold text-[#F1F3F9]"
                aria-label="Increase BPM"
              >
                +
              </button>
              <button
                type="button"
                onClick={handleTapTempo}
                className="h-10 rounded-xl border border-[#303542] bg-[#20242F] px-3 text-xs font-semibold text-[#F1F3F9] active:border-[#EF4444]"
              >
                Tap
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {onChangeTimeSignature && (
                <label className="space-y-1">
                  <span className="block text-[10px] text-[#646D82]">Meter</span>
                  <select
                    value={project.timeSignature || '4/4'}
                    onChange={(e) =>
                      onChangeTimeSignature(e.target.value as Project['timeSignature'])
                    }
                    className="h-9 w-full rounded-xl border border-[#303542] bg-[#0B0D12] px-2 text-xs font-semibold text-[#F1F3F9]"
                  >
                    <option value="4/4">4/4</option>
                    <option value="3/4">3/4</option>
                    <option value="6/8">6/8</option>
                  </select>
                </label>
              )}
              <label className="space-y-1">
                <span className="block text-[10px] text-[#646D82]">Key</span>
                <select
                  value={project.rootKey}
                  onChange={(e) => onChangeKey(e.target.value as RootKey)}
                  className="h-9 w-full rounded-xl border border-[#303542] bg-[#0B0D12] px-2 text-xs font-semibold text-[#F1F3F9]"
                >
                  {ROOT_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] text-[#646D82]">Scale</span>
                <select
                  value={project.scale}
                  onChange={(e) => onChangeScale(e.target.value as ScaleType)}
                  className="h-9 w-full rounded-xl border border-[#303542] bg-[#0B0D12] px-1.5 text-xs font-medium text-[#F1F3F9]"
                >
                  {Object.entries(SCALE_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}
      </div>
      {/* Signature Blue-to-Red bottom trim hairline */}
      <div aria-hidden="true" className="h-[1.5px] w-full shrink-0 studio-trim-line opacity-80" />
    </header>
  );
};
