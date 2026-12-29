import React from 'react';
import { Maximize2, Pause, Play, Repeat, Square } from 'lucide-react';
import { Project } from '../types/studio';
import { formatBarBeat } from '../lib/musicTheory';

interface FloatingTransportProps {
  project: Project;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeat: number;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleRecord: () => void;
  onToggleLoop: () => void;
  onExpandStudio: () => void;
}

export const FloatingTransport: React.FC<FloatingTransportProps> = ({
  project,
  isPlaying,
  isRecording,
  currentBeat,
  onTogglePlay,
  onStop,
  onToggleRecord,
  onToggleLoop,
  onExpandStudio,
}) => {
  return (
    <div
      role="region"
      aria-label="Floating transport controller"
      className="fixed bottom-5 right-4 z-40 hidden md:flex items-center gap-1.5 rounded-2xl border border-[#3E4556]/80 bg-[#151821]/92 px-2.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_40px_-10px_rgba(0,0,0,0.75)] backdrop-blur-xl"
    >
      <button
        type="button"
        onClick={onStop}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] transition-colors"
        title="Stop"
        aria-label="Stop playback"
      >
        <Square className="h-3.5 w-3.5 fill-current" />
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all active:scale-95 ${
          isPlaying
            ? 'bg-[#3B82F6] text-white studio-glow-blue'
            : 'bg-[#20242F] text-[#F1F3F9] hover:bg-[#3B82F6]'
        }`}
        title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
      </button>

      <button
        type="button"
        onClick={onToggleRecord}
        className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all active:scale-95 ${
          isRecording
            ? 'bg-[#EF4444] text-white studio-rec-pulse'
            : 'text-[#EF4444] hover:bg-[#EF4444]/15'
        }`}
        title={isRecording ? 'Stop Recording' : 'Record'}
        aria-label={isRecording ? 'Stop Recording' : 'Record'}
      >
        <span className="h-2.5 w-2.5 rounded-full bg-current" />
      </button>

      <button
        type="button"
        onClick={onToggleLoop}
        className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
          project.loopEnabled
            ? 'bg-[#3B82F6]/15 text-[#3B82F6]'
            : 'text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]'
        }`}
        title="Toggle Loop"
        aria-label="Toggle Loop"
      >
        <Repeat className="h-3.5 w-3.5" />
      </button>

      <div className="h-5 w-px bg-[#303542] mx-0.5" />

      <div className="px-1.5 font-mono text-xs font-medium text-[#F1F3F9] tabular-nums whitespace-nowrap">
        {formatBarBeat(currentBeat)}
      </div>

      <button
        type="button"
        onClick={onExpandStudio}
        className="flex h-8 items-center gap-1 rounded-lg border border-[#303542] bg-[#20242F] px-2 text-[11px] font-medium text-[#F1F3F9] hover:border-[#3B82F6] transition-colors whitespace-nowrap"
        title="Return to Studio Timeline"
      >
        <Maximize2 className="h-3 w-3 text-[#3B82F6]" />
        <span className="hidden sm:inline">Studio</span>
      </button>
    </div>
  );
};
