import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  Download,
  FolderUp,
  Grid2x2,
  LayoutGrid,
  List,
  Mic2,
  Minimize2,
  Minus,
  Moon,
  MoreVertical,
  Maximize2,
  Pencil,
  Play,
  Plus,
  Search,
  Square,
  Star,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { Project, SYNTH_PRESETS, StudioNavSection } from '../types/studio';
import { PROJECT_TEMPLATES, TemplateId } from '../lib/projectTemplates';
import { audioEngine } from '../lib/audioEngine';
import { rootKeyToSemitone } from '../lib/musicTheory';
import { PWAInstallButton } from './PWAInstallButton';
import { StemlineLogo } from './StemlineLogo';
import beatsTemplateImg from '../assets/images/studio_template_beats_1798327036595.jpg';
import vocalTemplateImg from '../assets/images/studio_template_vocal_1798327036514.jpg';
import masteringTemplateImg from '../assets/images/studio_template_mastering_1798327036473.jpg';

const HOME_WALLPAPER_IMG = '/assets/aistudio/image_d2451059.png';
const SECTION_STUDIO_IMG = '/assets/aistudio/image_c32f847a.png';
const heroStudioImg = '/assets/aistudio/Neon_Music_Production_Studio_7e293fbe.png';

const TEMPLATE_COVER_IMAGES: Record<string, string> = {
  blank: masteringTemplateImg,
  vocal_rec: vocalTemplateImg,
  afrobeat: beatsTemplateImg,
  trap_banger: beatsTemplateImg,
  rnb_soul: vocalTemplateImg,
  gospel_live: heroStudioImg,
  lofi_chill: masteringTemplateImg,
  import_beat: heroStudioImg,
};

interface ProjectHubProps {
  mode: 'home' | 'projects';
  projects: Project[];
  activeProjectId?: string | null;
  theme?: 'dark' | 'light';
  isRecording?: boolean;
  onToggleTheme?: () => void;
  onOpenProject: (project: Project) => void;
  onQuickStartAction?: (templateId: TemplateId, targetSection: StudioNavSection) => void;
  onOpenNewProjectModal: (initialTemplate?: TemplateId) => void;
  onImportAudioNewProject: (file: File) => void;
  onImportProjectBackup: (file: File) => void;
  onExportProjectBackup: (project: Project) => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onDuplicateProject: (project: Project) => void;
  onToggleFavorite: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onPreviewProject?: (project: Project) => void;
}

function formatDurationEstimate(project: Project): string {
  const maxBeat = project.tracks.reduce((acc, t) => {
    const tMax = t.clips.reduce((m, c) => Math.max(m, c.startBeat + c.durationBeats), 0);
    return Math.max(acc, tMax);
  }, 16);
  const seconds = Math.max(8, Math.round((maxBeat / Math.max(40, project.bpm)) * 60));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const diffMin = Math.floor((now.getTime() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

type PadColorKey = 'crimson' | 'amber' | 'emerald' | 'violet' | 'cobalt' | 'cyan';

interface HomePadItem {
  id: string;
  label: string;
  sub: string;
  tone: 'red' | 'blue';
  colorKey: PadColorKey;
  trigger: () => void;
}

const PAD_3D_STYLES: Record<
  PadColorKey,
  { idle: string; active: string; glowBar: string; led: string }
> = {
  crimson: {
    idle: 'bg-gradient-to-b from-[#FB7185] via-[#EF4444] to-[#B91C1C] border border-[#FCA5A5]/60 border-b-[#7F1D1D] shadow-[inset_0_2px_0_rgba(255,255,255,0.38),inset_0_-2px_0_rgba(0,0,0,0.22),0_5px_0_#7F1D1D,0_10px_18px_rgba(239,68,68,0.34)] hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[inset_0_2px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(0,0,0,0.2),0_7px_0_#7F1D1D,0_14px_24px_rgba(239,68,68,0.46)] active:translate-y-[4px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_#7F1D1D,0_3px_8px_rgba(239,68,68,0.5)]',
    active: 'bg-gradient-to-b from-[#FFE4E6] via-[#FB7185] to-[#EF4444] border border-white/90 translate-y-[4px] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_1px_0_#991B1B,0_0_24px_rgba(239,68,68,0.85)]',
    glowBar: 'bg-[#FECACA]/90',
    led: 'bg-[#FEE2E2] shadow-[0_0_8px_rgba(255,255,255,0.9)]',
  },
  amber: {
    idle: 'bg-gradient-to-b from-[#FCD34D] via-[#F59E0B] to-[#B45309] border border-[#FDE68A]/65 border-b-[#78350F] shadow-[inset_0_2px_0_rgba(255,255,255,0.42),inset_0_-2px_0_rgba(0,0,0,0.22),0_5px_0_#78350F,0_10px_18px_rgba(245,158,11,0.34)] hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[inset_0_2px_0_rgba(255,255,255,0.5),inset_0_-2px_0_rgba(0,0,0,0.2),0_7px_0_#78350F,0_14px_24px_rgba(245,158,11,0.46)] active:translate-y-[4px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_#78350F,0_3px_8px_rgba(245,158,11,0.5)]',
    active: 'bg-gradient-to-b from-[#FEF3C7] via-[#FBBF24] to-[#F59E0B] border border-white/90 translate-y-[4px] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_1px_0_#92400E,0_0_24px_rgba(245,158,11,0.85)]',
    glowBar: 'bg-[#FEF08A]/90',
    led: 'bg-[#FEF3C7] shadow-[0_0_8px_rgba(255,255,255,0.9)]',
  },
  emerald: {
    idle: 'bg-gradient-to-b from-[#34D399] via-[#10B981] to-[#047857] border border-[#A7F3D0]/60 border-b-[#064E3B] shadow-[inset_0_2px_0_rgba(255,255,255,0.38),inset_0_-2px_0_rgba(0,0,0,0.22),0_5px_0_#064E3B,0_10px_18px_rgba(16,185,129,0.34)] hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[inset_0_2px_0_rgba(255,255,255,0.46),inset_0_-2px_0_rgba(0,0,0,0.2),0_7px_0_#064E3B,0_14px_24px_rgba(16,185,129,0.46)] active:translate-y-[4px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_#064E3B,0_3px_8px_rgba(16,185,129,0.5)]',
    active: 'bg-gradient-to-b from-[#D1FAE5] via-[#34D399] to-[#10B981] border border-white/90 translate-y-[4px] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_1px_0_#065F46,0_0_24px_rgba(16,185,129,0.85)]',
    glowBar: 'bg-[#A7F3D0]/90',
    led: 'bg-[#D1FAE5] shadow-[0_0_8px_rgba(255,255,255,0.9)]',
  },
  violet: {
    idle: 'bg-gradient-to-b from-[#C084FC] via-[#A855F7] to-[#7E22CE] border border-[#E9D5FF]/60 border-b-[#581C87] shadow-[inset_0_2px_0_rgba(255,255,255,0.38),inset_0_-2px_0_rgba(0,0,0,0.22),0_5px_0_#581C87,0_10px_18px_rgba(168,85,247,0.36)] hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[inset_0_2px_0_rgba(255,255,255,0.46),inset_0_-2px_0_rgba(0,0,0,0.2),0_7px_0_#581C87,0_14px_24px_rgba(168,85,247,0.48)] active:translate-y-[4px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_#581C87,0_3px_8px_rgba(168,85,247,0.52)]',
    active: 'bg-gradient-to-b from-[#F3E8FF] via-[#C084FC] to-[#A855F7] border border-white/90 translate-y-[4px] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_1px_0_#6B21A8,0_0_24px_rgba(168,85,247,0.85)]',
    glowBar: 'bg-[#E9D5FF]/90',
    led: 'bg-[#F3E8FF] shadow-[0_0_8px_rgba(255,255,255,0.9)]',
  },
  cobalt: {
    idle: 'bg-gradient-to-b from-[#60A5FA] via-[#3B82F6] to-[#1D4ED8] border border-[#BFDBFE]/60 border-b-[#1E3A8A] shadow-[inset_0_2px_0_rgba(255,255,255,0.38),inset_0_-2px_0_rgba(0,0,0,0.22),0_5px_0_#1E3A8A,0_10px_18px_rgba(59,130,246,0.36)] hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[inset_0_2px_0_rgba(255,255,255,0.46),inset_0_-2px_0_rgba(0,0,0,0.2),0_7px_0_#1E3A8A,0_14px_24px_rgba(59,130,246,0.48)] active:translate-y-[4px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_#1E3A8A,0_3px_8px_rgba(59,130,246,0.52)]',
    active: 'bg-gradient-to-b from-[#DBEAFE] via-[#60A5FA] to-[#3B82F6] border border-white/90 translate-y-[4px] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_1px_0_#1E40AF,0_0_24px_rgba(59,130,246,0.85)]',
    glowBar: 'bg-[#BFDBFE]/90',
    led: 'bg-[#DBEAFE] shadow-[0_0_8px_rgba(255,255,255,0.9)]',
  },
  cyan: {
    idle: 'bg-gradient-to-b from-[#22D3EE] via-[#06B6D4] to-[#0E7490] border border-[#A5F3FC]/60 border-b-[#164E63] shadow-[inset_0_2px_0_rgba(255,255,255,0.38),inset_0_-2px_0_rgba(0,0,0,0.22),0_5px_0_#164E63,0_10px_18px_rgba(6,182,212,0.36)] hover:-translate-y-0.5 hover:brightness-110 hover:shadow-[inset_0_2px_0_rgba(255,255,255,0.46),inset_0_-2px_0_rgba(0,0,0,0.2),0_7px_0_#164E63,0_14px_24px_rgba(6,182,212,0.48)] active:translate-y-[4px] active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.28),0_1px_0_#164E63,0_3px_8px_rgba(6,182,212,0.52)]',
    active: 'bg-gradient-to-b from-[#CFFAFE] via-[#22D3EE] to-[#06B6D4] border border-white/90 translate-y-[4px] shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),0_1px_0_#155E75,0_0_24px_rgba(6,182,212,0.85)]',
    glowBar: 'bg-[#A5F3FC]/90',
    led: 'bg-[#CFFAFE] shadow-[0_0_8px_rgba(255,255,255,0.9)]',
  },
};

const ProjectWaveformArtwork: React.FC<{ project: Project; compact?: boolean }> = ({
  project,
  compact = false,
}) => {
  const bars = useMemo(() => {
    const audioClip = project.tracks.flatMap((t) => t.clips).find((c) => c.audio?.peaks?.length);
    if (audioClip?.audio?.peaks?.length) {
      const p = audioClip.audio.peaks;
      const count = compact ? 20 : 32;
      return Array.from({ length: count }, (_, i) => {
        const idx = Math.floor((i / count) * p.length);
        return Math.max(0.18, Math.min(1, p[idx] || 0.3));
      });
    }
    let seed = 0;
    for (let i = 0; i < project.id.length; i++) {
      seed = (seed * 31 + project.id.charCodeAt(i)) % 997;
    }
    const count = compact ? 20 : 32;
    return Array.from({ length: count }, (_, i) => {
      const v = Math.abs(Math.sin((seed + i * 17) * 0.43)) * 0.72 + 0.22;
      return Math.min(1, v);
    });
  }, [compact, project]);

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-lg border border-[#303542] studio-lcd ${
        compact ? 'h-12 w-22 shrink-0 px-1.5 py-1' : 'h-28 w-full px-3 py-2'
      }`}
    >
      {!compact && project.tracks.length > 0 && (
        <div className="flex items-center gap-1" aria-hidden="true">
          {project.tracks.slice(0, 8).map((t) => (
            <span
              key={t.id}
              className="h-1 flex-1 rounded-full opacity-85"
              style={{ backgroundColor: t.color }}
            />
          ))}
        </div>
      )}
      <svg
        className="h-full w-full"
        viewBox={`0 0 ${bars.length * 4} 40`}
        preserveAspectRatio="none"
      >
        <line x1={0} y1={20} x2={bars.length * 4} y2={20} stroke="rgba(148,163,184,0.16)" strokeWidth={0.6} />
        {bars.map((v, idx) => {
          const h = Math.max(4, v * 32);
          const isRed = idx % 2 === 0;
          return (
            <rect
              key={idx}
              x={idx * 4 + 0.6}
              y={20 - h / 2}
              width={2.5}
              height={h}
              rx={1.2}
              fill={isRed ? '#EF4444' : '#3B82F6'}
              fillOpacity={0.9}
            />
          );
        })}
      </svg>
    </div>
  );
};

export const ProjectHub: React.FC<ProjectHubProps> = ({
  mode,
  projects,
  activeProjectId,
  theme = 'dark',
  isRecording = false,
  onToggleTheme,
  onOpenProject,
  onQuickStartAction,
  onOpenNewProjectModal,
  onImportAudioNewProject,
  onImportProjectBackup,
  onExportProjectBackup,
  onRenameProject,
  onDuplicateProject,
  onToggleFavorite,
  onDeleteProject,
  onPreviewProject,
}) => {
  const audioInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterFav, setFilterFav] = useState(false);
  const [search, setSearch] = useState('');
  const [menuProjectId, setMenuProjectId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Interactive Home Soundboard State
  const [groovePlaying, setGroovePlaying] = useState(false);
  const [grooveBpm, setGrooveBpm] = useState(114);
  const [grooveStep, setGrooveStep] = useState<number>(-1);
  const [flashingPadId, setFlashingPadId] = useState<string | null>(null);
  const [barLevels, setBarLevels] = useState<number[]>([
    0.32, 0.56, 0.84, 0.62, 0.92, 0.5, 0.72, 0.44, 0.88, 0.64, 0.4, 0.78, 0.54, 0.68, 0.46, 0.34,
  ]);
  const [auditionTemplateId, setAuditionTemplateId] = useState<TemplateId | null>(null);

  const flashTimerRef = useRef<number | null>(null);
  const auditionTimerRef = useRef<number | null>(null);
  const heroScopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barTargetsRef = useRef<number[]>(barLevels);
  const groovePlayingRef = useRef(groovePlaying);
  groovePlayingRef.current = groovePlaying;

  useEffect(() => {
    barTargetsRef.current = barLevels;
  }, [barLevels]);

  const triggerBarBurst = (accentBias: 'red' | 'blue') => {
    setBarLevels((prev) =>
      prev.map((_, idx) => {
        const match = (accentBias === 'red' && idx % 2 === 0) || (accentBias === 'blue' && idx % 2 === 1);
        return match ? 0.68 + Math.random() * 0.32 : 0.28 + Math.random() * 0.45;
      })
    );
  };

  const flashPad = (id: string, tone: 'red' | 'blue') => {
    setFlashingPadId(id);
    triggerBarBurst(tone);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashingPadId(null), 170);
  };

  const homePads: HomePadItem[] = useMemo(
    () => [
      {
        id: 'kick',
        label: 'Punch Kick',
        sub: 'Drum 01',
        tone: 'red',
        colorKey: 'crimson',
        trigger: () => {
          flashPad('kick', 'red');
          void audioEngine.auditionDrumHit('trap_808', 0, 0.94, 0);
        },
      },
      {
        id: 'snare',
        label: 'Crisp Snare',
        sub: 'Drum 02',
        tone: 'red',
        colorKey: 'amber',
        trigger: () => {
          flashPad('snare', 'red');
          void audioEngine.auditionDrumHit('trap_808', 1, 0.9, 0);
        },
      },
      {
        id: 'hat',
        label: 'Hi-Hat',
        sub: 'Drum 03',
        tone: 'red',
        colorKey: 'emerald',
        trigger: () => {
          flashPad('hat', 'red');
          void audioEngine.auditionDrumHit('trap_808', 2, 0.84, 0);
        },
      },
      {
        id: 'sub808',
        label: '808 Bass',
        sub: 'C2 Sub',
        tone: 'blue',
        colorKey: 'violet',
        trigger: () => {
          flashPad('sub808', 'blue');
          void audioEngine.auditionSynthNote(36, SYNTH_PRESETS.sub_bass.settings, 0.9, 0.6);
        },
      },
      {
        id: 'chord',
        label: 'Studio Chord',
        sub: 'Cm9 EP',
        tone: 'blue',
        colorKey: 'cobalt',
        trigger: () => {
          flashPad('chord', 'blue');
          void audioEngine.previewChord([48, 55, 58, 62, 63], SYNTH_PRESETS.rhodes_ep.settings);
        },
      },
      {
        id: 'lead',
        label: 'Pluck Lead',
        sub: 'G4 Bell',
        tone: 'blue',
        colorKey: 'cyan',
        trigger: () => {
          flashPad('lead', 'blue');
          void audioEngine.auditionSynthNote(67, SYNTH_PRESETS.plucked_bell.settings, 0.85, 0.45);
        },
      },
    ],
    []
  );

  // Real Web Audio 16-step live mini-groove on Studio Home
  useEffect(() => {
    if (!groovePlaying) {
      setGrooveStep(-1);
      return;
    }
    let step = 0;
    const stepMs = Math.max(70, Math.round((60 / grooveBpm / 4) * 1000));
    const runStep = () => {
      const s = step % 16;
      setGrooveStep(s);
      if (s === 0 || s === 6 || s === 10) {
        void audioEngine.auditionDrumHit('trap_808', 0, 0.9, 0);
        triggerBarBurst('red');
      }
      if (s === 4 || s === 12) {
        void audioEngine.auditionDrumHit('trap_808', 1, 0.88, 0);
        triggerBarBurst('red');
      }
      if (s % 2 === 0 || s === 11 || s === 15) {
        void audioEngine.auditionDrumHit('trap_808', 2, 0.56, 0);
      }
      if (s === 0) {
        void audioEngine.previewChord([48, 55, 58, 62], SYNTH_PRESETS.rhodes_ep.settings);
        triggerBarBurst('blue');
      } else if (s === 8) {
        void audioEngine.auditionSynthNote(43, SYNTH_PRESETS.sub_bass.settings, 0.78, 0.35);
        triggerBarBurst('blue');
      }
      step += 1;
    };
    runStep();
    const timer = window.setInterval(runStep, stepMs);
    return () => window.clearInterval(timer);
  }, [groovePlaying, grooveBpm]);

  useEffect(() => {
    let raf = 0;
    const smoothBars = Array.from({ length: 24 }, (_, i) => 0.22 + (i % 5) * 0.08);
    let phase = 0;
    const renderScope = () => {
      const canvas = heroScopeCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Subtle OLED calibration grid
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, Math.round(h / 2) + 0.5);
          ctx.lineTo(w, Math.round(h / 2) + 0.5);
          ctx.stroke();

          phase += groovePlayingRef.current ? 0.11 : 0.03;
          const targets = barTargetsRef.current;
          const count = smoothBars.length;
          const colW = w / count;

          for (let i = 0; i < count; i++) {
            const tVal = targets[i % targets.length] ?? 0.35;
            const ambientWave =
              0.16 +
              0.14 * Math.sin(phase + i * 0.55) +
              (groovePlayingRef.current ? 0.22 * Math.abs(Math.cos(phase * 1.4 - i * 0.3)) : 0);
            const target = Math.max(0.12, Math.min(1, groovePlayingRef.current ? tVal * 0.85 + ambientWave * 0.35 : Math.max(ambientWave, tVal * 0.52)));
            smoothBars[i] += (target - smoothBars[i]) * 0.18;
            if (!groovePlayingRef.current) {
              targets[i % targets.length] = Math.max(0.24, targets[i % targets.length] * 0.992);
            }

            const barH = smoothBars[i] * (h - 8);
            const x = i * colW + 2;
            const bw = Math.max(3, colW - 4);
            const y = h - barH - 2;
            const barPalette: Array<{ top: string; bot: string; cap: string }> = [
              { top: '#FB7185', bot: 'rgba(239, 68, 68, 0.28)', cap: '#FECACA' },
              { top: '#FBBF24', bot: 'rgba(245, 158, 11, 0.28)', cap: '#FEF08A' },
              { top: '#34D399', bot: 'rgba(16, 185, 129, 0.28)', cap: '#A7F3D0' },
              { top: '#C084FC', bot: 'rgba(168, 85, 247, 0.28)', cap: '#E9D5FF' },
              { top: '#60A5FA', bot: 'rgba(59, 130, 246, 0.28)', cap: '#BFDBFE' },
              { top: '#22D3EE', bot: 'rgba(6, 182, 212, 0.28)', cap: '#A5F3FC' },
            ];
            const swatch = barPalette[Math.floor((i / count) * barPalette.length) % barPalette.length];
            const grad = ctx.createLinearGradient(0, y, 0, h);
            grad.addColorStop(0, swatch.top);
            grad.addColorStop(1, swatch.bot);
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, bw, barH);

            // Peak cap diode
            ctx.fillStyle = swatch.cap;
            ctx.fillRect(x, Math.max(2, y - 2), bw, 1.5);
          }
        }
      }
      raf = requestAnimationFrame(renderScope);
    };
    raf = requestAnimationFrame(renderScope);
    return () => {
      cancelAnimationFrame(raf);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (auditionTimerRef.current) window.clearTimeout(auditionTimerRef.current);
    };
  }, []);

  const handleAuditionTemplate = (tpl: (typeof PROJECT_TEMPLATES)[number]) => {
    if (auditionTemplateId === tpl.id) {
      setAuditionTemplateId(null);
      return;
    }
    setAuditionTemplateId(tpl.id);
    const rootMidi = 48 + rootKeyToSemitone(tpl.rootKey);
    const thirdInterval = tpl.scale === 'major' ? 4 : 3;
    const chord = [rootMidi, rootMidi + thirdInterval, rootMidi + 7, rootMidi + 10];
    const kit =
      tpl.id === 'trap_banger'
        ? 'trap_808'
        : tpl.id === 'lofi_chill'
          ? 'lofi_dust'
          : tpl.id === 'afrobeat'
            ? 'house_909'
            : 'acoustic_studio';
    const synth =
      tpl.id === 'trap_banger'
        ? SYNTH_PRESETS.plucked_bell.settings
        : tpl.id === 'afrobeat'
          ? SYNTH_PRESETS.saw_lead.settings
          : SYNTH_PRESETS.rhodes_ep.settings;

    void audioEngine.auditionDrumHit(kit, 0, 0.88, 0);
    void audioEngine.previewChord(chord, synth);
    triggerBarBurst(tpl.id === 'trap_banger' || tpl.id === 'vocal_rec' ? 'red' : 'blue');

    window.setTimeout(() => void audioEngine.auditionDrumHit(kit, 1, 0.82, 0), Math.round((60 / tpl.bpm) * 1000));

    if (auditionTimerRef.current) window.clearTimeout(auditionTimerRef.current);
    auditionTimerRef.current = window.setTimeout(() => {
      setAuditionTemplateId((cur) => (cur === tpl.id ? null : cur));
    }, 1500);
  };

  const lastProject = projects[0] ?? null;

  const visibleProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (filterFav && !p.favorite) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.rootKey.toLowerCase().includes(q)
      );
    });
  }, [projects, filterFav, search]);

  const startRename = (p: Project) => {
    setMenuProjectId(null);
    setRenamingId(p.id);
    setRenameDraft(p.name);
  };

  const commitRename = (projectId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameProject(projectId, trimmed);
    }
    setRenamingId(null);
  };

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroShrink, setHeroShrink] = useState(false);
  const wallpaperImgRef = useRef<HTMLImageElement | null>(null);
  const scrollStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isRecording) {
      setHeroShrink(true);
    }
  }, [isRecording]);

  // Smooth GPU scroll parallax (zoom + gentle glide) without React re-renders
  useEffect(() => {
    const scroller = scrollStageRef.current;
    const img = wallpaperImgRef.current;
    if (!scroller || !img) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      img.style.transform = 'translate3d(0, 0, 0) scale(1.04)';
      return;
    }

    let rafId = 0;
    const updateParallax = () => {
      rafId = 0;
      const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
      const progress = Math.max(0, Math.min(1, scroller.scrollTop / maxScroll));
      const scale = 1.06 + progress * 0.14;
      const translateY = -progress * 44;
      img.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(updateParallax);
      }
    };

    updateParallax();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Morning session ready';
    if (h < 18) return 'Afternoon studio session';
    return 'Late-night studio session';
  })();

  return (
    <div
      className="relative flex-1 min-h-0 overflow-hidden bg-[#02040A] text-[#F1F3F9]"
      onClick={() => setMenuProjectId(null)}
    >
      {/* Full-Page Pinned Home Wallpaper (slightly faded with scroll parallax zoom) */}
      <img
        ref={wallpaperImgRef}
        src={HOME_WALLPAPER_IMG}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{ transform: 'translate3d(0, 0, 0) scale(1.06)' }}
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none will-change-transform ${
          theme === 'light' ? 'opacity-65' : 'opacity-72'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          theme === 'light'
            ? 'bg-gradient-to-b from-white/62 via-white/48 to-white/68'
            : 'bg-gradient-to-b from-[#060812]/42 via-[#060812]/32 to-[#060812]/58'
        }`}
      />

      {/* Scrollable Content Stage over Wallpaper */}
      <div ref={scrollStageRef} className="relative z-10 h-full overflow-y-auto studio-scroll">
        {/* Hidden File Inputs */}
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportAudioNewProject(file);
            e.target.value = '';
          }}
        />
        <input
          ref={backupInputRef}
          type="file"
          accept=".json,.stemline.json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportProjectBackup(file);
            e.target.value = '';
          }}
        />

        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
        {/* Welcome / Interactive Launchpad (Studio Home) */}
        {mode === 'home' ? (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <StemlineLogo size="lg" />
                <div>
                  <div className="text-xs font-medium text-[#3B82F6]">
                    {greeting} <span className="text-[#646D82]">·</span>{' '}
                    <span className="text-[#F87171]">Record. Mix. Master.</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#F1F3F9]">
                      DOVEXIO
                    </h1>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9299AB]">
                      BY D.VORTEXX
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="md:hidden">
                  <PWAInstallButton compact />
                </div>
                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="flex h-10 items-center gap-2 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs font-medium text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9] transition-colors whitespace-nowrap"
                    title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                    aria-label={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                  >
                    {theme === 'light' ? (
                      <Moon className="h-4 w-4 text-[#3B82F6]" />
                    ) : (
                      <Sun className="h-4 w-4 text-[#F59E0B]" />
                    )}
                    <span className="hidden sm:inline">
                      {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenNewProjectModal('blank')}
                  className="studio-brand-gradient flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/20 hover:brightness-110 active:scale-[0.98] transition-all whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create New Project</span>
                </button>
              </div>
            </div>

            {/* Atmospheric Studio Hero Stage + Interactive Pad & Spectrum Console */}
            <div
              className={`relative overflow-hidden rounded-2xl border shadow-xl backdrop-blur-sm ${
                theme === 'light'
                  ? 'border-white/60 bg-white/62'
                  : 'border-white/15 bg-[#060812]/42'
              }`}
            >
              <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHeroShrink((v) => !v)}
                  className="flex h-7 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#151821]/95 px-2.5 text-[11px] font-medium text-[#F1F3F9] hover:border-[#3B82F6] shadow-md transition-all"
                  title={heroShrink ? 'Expand studio console' : 'Shrink studio console'}
                  aria-label={heroShrink ? 'Expand studio console' : 'Shrink studio console'}
                >
                  {heroShrink ? (
                    <>
                      <Maximize2 className="h-3 w-3 text-[#3B82F6]" />
                      <span>Expand Console</span>
                    </>
                  ) : (
                    <>
                      <Minimize2 className="h-3 w-3 text-[#9299AB]" />
                      <span>Shrink</span>
                    </>
                  )}
                </button>
              </div>

              {heroShrink ? (
                <div className="relative flex items-center justify-between gap-4 p-4">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
                    <span className="text-xs font-semibold text-[#F1F3F9] truncate">
                      {lastProject ? `Studio Session: ${lastProject.name}` : 'Studio Console (Shrunk)'}
                    </span>
                    <span className="text-[10px] text-[#9299AB] hidden sm:inline">
                      · {lastProject ? `${lastProject.bpm} BPM` : 'Ready'}
                    </span>
                  </div>
                  {lastProject && (
                    <button
                      type="button"
                      onClick={() => onOpenProject(lastProject)}
                      className="flex h-8 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white shadow-md hover:bg-[#3B82F6]"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Open Studio</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="relative overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-6 items-center p-5 sm:p-7 pt-12 sm:pt-7">
                    <img
                      src={SECTION_STUDIO_IMG}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-80 select-none"
                    />
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 ${
                        theme === 'light'
                          ? 'bg-gradient-to-r from-white/75 via-white/58 to-white/45'
                          : 'bg-gradient-to-r from-[#060812]/65 via-[#060812]/45 to-[#060812]/35'
                      }`}
                    />
                    {/* Left Column: Launch Actions */}
                    <div className="relative z-10 lg:col-span-6 space-y-3.5">
                      <div className="flex items-center gap-2 text-xs font-medium">
                        <span className="h-1.5 w-4 rounded-full bg-[#EF4444]" />
                        <span className="h-1.5 w-4 rounded-full bg-[#3B82F6]" />
                        <span className="text-[#9299AB]">24-Bit Multitrack &amp; Mastering Console</span>
                      </div>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F1F3F9] text-balance leading-snug">
                        {lastProject
                          ? `Continue "${lastProject.name}" or trigger the studio pad console.`
                          : 'Record vocals, program beats, and master tracks in one console.'}
                      </h2>
                      <p className="text-xs sm:text-sm text-[#9299AB] max-w-xl">
                        Low-latency multitrack recording, live AutoPitch vocal processing, tactile step sequencing, and LR4 multiband mastering ready offline.
                      </p>
                      <div className="pt-1 flex flex-wrap items-center gap-2.5">
                        {lastProject && (
                          <button
                            type="button"
                            onClick={() => onOpenProject(lastProject)}
                            className="flex h-11 sm:h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white shadow-md shadow-[#2563EB]/25 hover:bg-[#3B82F6] active:scale-[0.98] transition-all whitespace-nowrap"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>Continue Last Session</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onQuickStartAction
                              ? onQuickStartAction('vocal_rec', 'vocal')
                              : onOpenNewProjectModal('vocal_rec')
                          }
                          className="flex h-11 sm:h-10 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border border-[#EF4444]/55 bg-[#151821]/90 px-4 text-xs font-medium text-[#F1F3F9] hover:bg-[#EF4444]/18 active:scale-[0.98] transition-all whitespace-nowrap backdrop-blur-xs"
                        >
                          <Mic2 className="h-3.5 w-3.5 text-[#EF4444]" />
                          <span>Record Vocals</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onQuickStartAction
                              ? onQuickStartAction('trap_banger', 'beats')
                              : onOpenNewProjectModal('trap_banger')
                          }
                          className="flex h-11 sm:h-10 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border border-[#3B82F6]/55 bg-[#151821]/90 px-4 text-xs font-medium text-[#F1F3F9] hover:bg-[#3B82F6]/18 active:scale-[0.98] transition-all whitespace-nowrap backdrop-blur-xs"
                        >
                          <Grid2x2 className="h-3.5 w-3.5 text-[#3B82F6]" />
                          <span>Beat Maker</span>
                        </button>
                      </div>
                    </div>

                    {/* Right Column: Live Interactive Canvas Spectrum & Hardware Pad Deck */}
                    <div className="relative z-10 lg:col-span-6 rounded-xl border border-[#303542] studio-rack-panel p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setGroovePlaying((p) => !p)}
                            className={`flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-all active:scale-95 whitespace-nowrap ${
                              groovePlaying
                                ? 'bg-[#EF4444] text-white shadow-md shadow-[#EF4444]/30'
                                : 'bg-[#2563EB] text-white hover:bg-[#3B82F6] shadow-md shadow-[#2563EB]/25'
                            }`}
                          >
                            {groovePlaying ? (
                              <>
                                <Square className="h-3 w-3 fill-current" />
                                <span>Stop Groove</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3 fill-current" />
                                <span>Play Groove</span>
                              </>
                            )}
                          </button>

                          <div className="flex items-center rounded-lg border border-[#303542] studio-lcd px-1.5 py-1 font-mono text-[11px] tabular-nums">
                            <button
                              type="button"
                              onClick={() => setGrooveBpm((b) => Math.max(70, b - 4))}
                              className="p-0.5 text-[#9299AB] hover:text-[#F1F3F9]"
                              aria-label="Decrease preview tempo"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="px-2 text-[#F1F3F9]">{grooveBpm} BPM</span>
                            <button
                              type="button"
                              onClick={() => setGrooveBpm((b) => Math.min(170, b + 4))}
                              className="p-0.5 text-[#9299AB] hover:text-[#F1F3F9]"
                              aria-label="Increase preview tempo"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#9299AB] tabular-nums">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              groovePlaying ? 'bg-[#EF4444]' : 'bg-[#3B82F6]'
                            }`}
                          />
                          <span>{groovePlaying ? `STEP ${grooveStep + 1}/16` : 'LIVE PADS'}</span>
                        </div>
                      </div>

                      {/* Recessed OLED Canvas Audio Spectrum Monitor */}
                      <div className="overflow-hidden rounded-lg border border-[#303542] studio-lcd p-1.5">
                        <canvas
                          ref={heroScopeCanvasRef}
                          width={420}
                          height={54}
                          className="block h-13 w-full"
                        />
                      </div>

                      {/* 6 Distinct Multi-Color 3D Tactile Hardware Trigger Pads */}
                      <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-2.5 sm:gap-3 pt-1 pb-1.5 [perspective:900px]">
                        {homePads.map((pad) => {
                          const activeFlash = flashingPadId === pad.id;
                          const palette = PAD_3D_STYLES[pad.colorKey];
                          return (
                            <button
                              key={pad.id}
                              type="button"
                              onPointerDown={(e) => {
                                e.preventDefault();
                                pad.trigger();
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  pad.trigger();
                                }
                              }}
                              className={`group relative flex min-h-[64px] flex-col items-start justify-between overflow-hidden rounded-xl px-2.5 py-2 text-left transition-all duration-100 select-none touch-manipulation ${
                                activeFlash ? palette.active : palette.idle
                              }`}
                            >
                              {/* Specular top glass sheen */}
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent"
                              />
                              <div className="relative z-10 flex w-full items-center justify-between gap-1">
                                <span className="text-[10px] font-mono font-bold tabular-nums text-white/90 drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)]">
                                  {pad.sub}
                                </span>
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    activeFlash ? 'bg-white scale-110' : palette.led
                                  }`}
                                />
                              </div>
                              <span className="relative z-10 mt-1 text-xs font-bold truncate w-full text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                                {pad.label}
                              </span>
                              {/* Tactile backlit light-pipe bottom rim */}
                              <span
                                className={`relative z-10 mt-1.5 block h-0.5 w-full rounded-full ${
                                  activeFlash ? 'bg-white' : palette.glowBar
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Signature Dual-Accent Bottom Console Trim */}
              <div className="relative h-0.5 w-full bg-gradient-to-r from-[#EF4444] via-[#3B82F6] to-[#EF4444] opacity-75" />
            </div>
          </section>
        ) : (
          /* My Projects Header */
          <section className="flex flex-wrap items-center justify-between gap-4 border-b border-[#303542] pb-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#F1F3F9]">My Projects</h1>
              <p className="mt-1 text-xs text-[#9299AB]">
                {projects.length} local {projects.length === 1 ? 'session' : 'sessions'} stored offline on this device.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {/* Mobile Collapsed Options Dropdown */}
              <div className="relative sm:hidden" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs font-medium text-[#F1F3F9] hover:border-[#3B82F6]"
                  aria-label="Studio options menu"
                >
                  <MoreVertical className="h-4 w-4 text-[#3B82F6]" />
                  <span>Options</span>
                </button>
                {mobileMenuOpen && (
                  <div className="absolute right-0 top-10 z-40 w-48 rounded-xl border border-[#303542] bg-[#20242F] p-1.5 shadow-2xl space-y-1">
                    {onToggleTheme && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleTheme();
                          setMobileMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[#F1F3F9] hover:bg-[#303542]/60"
                      >
                        {theme === 'light' ? <Moon className="h-3.5 w-3.5 text-[#3B82F6]" /> : <Sun className="h-3.5 w-3.5 text-[#F59E0B]" />}
                        <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        backupInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[#F1F3F9] hover:bg-[#303542]/60"
                    >
                      <FolderUp className="h-3.5 w-3.5 text-[#9299AB]" />
                      <span>Restore Backup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        audioInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-[#F1F3F9] hover:bg-[#303542]/60"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />
                      <span>Import Audio</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Desktop / Tablet Full Buttons */}
              <div className="hidden sm:flex items-center gap-2">
                {onToggleTheme && (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="flex h-9 items-center gap-2 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs font-medium text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9] transition-colors whitespace-nowrap"
                    title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                    aria-label={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                  >
                    {theme === 'light' ? (
                      <Moon className="h-3.5 w-3.5 text-[#3B82F6]" />
                    ) : (
                      <Sun className="h-3.5 w-3.5 text-[#F59E0B]" />
                    )}
                    <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="flex h-9 items-center gap-2 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs font-medium text-[#9299AB] hover:text-[#F1F3F9] whitespace-nowrap"
                >
                  <FolderUp className="h-3.5 w-3.5" />
                  <span>Restore Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="flex h-9 items-center gap-2 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs font-medium text-[#F1F3F9] hover:border-[#3B82F6] whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />
                  <span>Import Audio</span>
                </button>
              </div>

              {/* Always visible New Project Button */}
              <button
                type="button"
                onClick={() => onOpenNewProjectModal('blank')}
                className="studio-brand-gradient flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-semibold text-white hover:brightness-110 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Project</span>
              </button>
            </div>
          </section>
        )}

        {/* Recent / All Projects */}
        <section
          className={`relative overflow-hidden rounded-2xl border p-4 sm:p-5 shadow-xl ${
            theme === 'light' ? 'border-white/60' : 'border-white/15'
          }`}
        >
          <img
            src={SECTION_STUDIO_IMG}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-78 select-none"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${
              theme === 'light'
                ? 'bg-gradient-to-b from-white/75 via-white/62 to-white/78'
                : 'bg-gradient-to-b from-[#060812]/62 via-[#060812]/48 to-[#060812]/66'
            }`}
          />
          <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-[#9299AB]">
                {mode === 'home' ? 'Recent Projects' : 'All Sessions'}
              </h2>
              <div className="flex items-center gap-1 rounded-lg border border-[#303542] bg-[#151821] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterFav(false)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    !filterFav ? 'bg-[#2563EB] text-white' : 'text-[#9299AB] hover:text-[#F1F3F9]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFilterFav(true)}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    filterFav ? 'bg-[#EF4444] text-white' : 'text-[#9299AB] hover:text-[#F1F3F9]'
                  }`}
                >
                  <Star className={`h-3 w-3 ${filterFav ? 'fill-current text-white' : 'text-[#EF4444]'}`} />
                  <span>Favorites</span>
                </button>
              </div>
            </div>

            <div className="flex w-full sm:w-auto items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#646D82]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search sessions..."
                  className="h-9 sm:h-8 w-full sm:w-56 rounded-lg border border-[#303542] bg-[#151821] pl-8 pr-3 text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <div className="flex shrink-0 items-center rounded-lg border border-[#303542] bg-[#151821] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`rounded-md p-2 sm:p-1.5 transition-colors ${
                    viewMode === 'grid' ? 'bg-[#20242F] text-[#3B82F6]' : 'text-[#9299AB] hover:text-[#F1F3F9]'
                  }`}
                  aria-label="Grid view"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`rounded-md p-2 sm:p-1.5 transition-colors ${
                    viewMode === 'list' ? 'bg-[#20242F] text-[#3B82F6]' : 'text-[#9299AB] hover:text-[#F1F3F9]'
                  }`}
                  aria-label="List view"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {visibleProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#303542] bg-[#151821]/60 py-12 px-4 text-center">
              <Disc3 className="h-8 w-8 text-[#3B82F6]" />
              <p className="mt-3 text-sm font-medium text-[#F1F3F9]">
                {projects.length === 0 ? 'No studio sessions yet' : 'No projects match your filter'}
              </p>
              <p className="mt-1 text-xs text-[#9299AB]">
                Create a session from a genre template or drop an instrumental to begin.
              </p>
              <button
                type="button"
                onClick={() => onOpenNewProjectModal('blank')}
                className="studio-brand-gradient mt-4 flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Project</span>
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleProjects.map((project) => {
                const isOpenMenu = menuProjectId === project.id;
                const isRenaming = renamingId === project.id;
                const isConfirmDelete = confirmDeleteId === project.id;
                const isCurrent = project.id === activeProjectId;
                return (
                  <div
                    key={project.id}
                    className={`group relative flex flex-col justify-between rounded-xl border studio-rack-panel p-4 transition-all duration-150 hover:-translate-y-0.5 ${
                      isCurrent
                        ? 'border-[#3B82F6]'
                        : 'border-[#303542] hover:border-[#3B82F6]/60'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="relative">
                        <ProjectWaveformArtwork project={project} />
                        <div className="absolute right-2 top-2 flex items-center gap-1.5 sm:gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(project.id);
                            }}
                            className={`flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md border border-[#303542] bg-[#151821]/90 transition-colors ${
                              project.favorite
                                ? 'text-[#EF4444]'
                                : 'text-[#9299AB] hover:text-[#EF4444]'
                            }`}
                            aria-label={project.favorite ? 'Remove favorite' : 'Favorite project'}
                          >
                            <Star className={`h-3.5 w-3.5 ${project.favorite ? 'fill-current' : ''}`} />
                          </button>
                          {onPreviewProject && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onPreviewProject(project);
                              }}
                              className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md border border-[#303542] bg-[#151821]/90 text-[#F1F3F9] hover:border-[#3B82F6] hover:bg-[#3B82F6] hover:text-white transition-colors"
                              title="Play preview"
                              aria-label={`Play preview of ${project.name}`}
                            >
                              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {isRenaming ? (
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename(project.id);
                                  if (e.key === 'Escape') setRenamingId(null);
                                }}
                                onBlur={() => commitRename(project.id)}
                                className="h-7 w-full rounded border border-[#3B82F6] bg-[#0B0D12] px-2 text-sm font-semibold text-[#F1F3F9] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitRename(project.id)}
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#3B82F6] text-white"
                                aria-label="Save name"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenProject(project)}
                              className="text-left w-full"
                            >
                              <h3 className="font-display text-sm font-semibold text-[#F1F3F9] group-hover:text-[#60A5FA] transition-colors truncate">
                                {project.name}
                              </h3>
                            </button>
                          )}
                          <div className="mt-1 font-mono text-[11px] text-[#9299AB] tabular-nums truncate">
                            {project.bpm} BPM · {project.rootKey} {project.scale.replace('_', ' ')} ·{' '}
                            {formatDurationEstimate(project)}
                          </div>
                        </div>

                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                              setMenuProjectId(isOpenMenu ? null : project.id);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
                            aria-label={`Project options for ${project.name}`}
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {isOpenMenu && (
                            <div
                              className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-[#303542] bg-[#20242F] py-1 shadow-2xl text-xs"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuProjectId(null);
                                  onOpenProject(project);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#F1F3F9] hover:bg-[#303542]/50"
                              >
                                <Play className="h-3.5 w-3.5 text-[#3B82F6]" />
                                <span>Open Session</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => startRename(project)}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#F1F3F9] hover:bg-[#303542]/50"
                              >
                                <Pencil className="h-3.5 w-3.5 text-[#9299AB]" />
                                <span>Rename</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuProjectId(null);
                                  onDuplicateProject(project);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#F1F3F9] hover:bg-[#303542]/50"
                              >
                                <Copy className="h-3.5 w-3.5 text-[#9299AB]" />
                                <span>Duplicate</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuProjectId(null);
                                  onToggleFavorite(project.id);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#F1F3F9] hover:bg-[#303542]/50"
                              >
                                <Star className="h-3.5 w-3.5 text-[#EF4444]" />
                                <span>{project.favorite ? 'Unfavorite' : 'Favorite'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuProjectId(null);
                                  onExportProjectBackup(project);
                                }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#F1F3F9] hover:bg-[#303542]/50"
                              >
                                <Download className="h-3.5 w-3.5 text-[#3B82F6]" />
                                <span>Export Backup</span>
                              </button>
                              <div className="my-1 border-t border-[#303542]" />
                              {isConfirmDelete ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuProjectId(null);
                                    setConfirmDeleteId(null);
                                    onDeleteProject(project.id);
                                  }}
                                  className="flex w-full items-center gap-2 bg-[#EF4444] px-3 py-2 text-left font-semibold text-white"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Confirm Delete</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(project.id)}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#EF4444] hover:bg-[#EF4444]/12"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-[#303542] pt-2.5 text-[11px] text-[#646D82] tabular-nums">
                      <span>
                        {project.tracks.length} tracks · Updated {formatDate(project.updatedAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project)}
                        className="font-semibold text-[#3B82F6] hover:text-[#60A5FA] whitespace-nowrap"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* List View */
            <div className="overflow-hidden rounded-xl border border-[#303542] studio-rack-panel divide-y divide-[#303542]">
              {visibleProjects.map((project) => {
                const isRenaming = renamingId === project.id;
                return (
                  <div
                    key={project.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#20242F]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <ProjectWaveformArtwork project={project} compact />
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(project.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            onBlur={() => commitRename(project.id)}
                            className="h-7 w-56 rounded border border-[#3B82F6] bg-[#0B0D12] px-2 text-sm font-semibold text-[#F1F3F9] focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenProject(project)}
                            className="text-left font-display text-sm font-semibold text-[#F1F3F9] hover:text-[#60A5FA] truncate block max-w-full"
                          >
                            {project.name}
                          </button>
                        )}
                        <div className="mt-0.5 font-mono text-[11px] text-[#9299AB] tabular-nums truncate">
                          {project.bpm} BPM · {project.rootKey} {project.scale.replace('_', ' ')} ·{' '}
                          {formatDurationEstimate(project)} · {project.tracks.length} tracks ·{' '}
                          {formatDate(project.updatedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(project.id)}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] ${
                          project.favorite ? 'text-[#EF4444]' : 'text-[#9299AB] hover:text-[#EF4444]'
                        }`}
                        aria-label="Favorite"
                      >
                        <Star className={`h-3.5 w-3.5 ${project.favorite ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(project)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]"
                        title="Rename"
                        aria-label="Rename project"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(project)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]"
                        title="Duplicate"
                        aria-label="Duplicate project"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportProjectBackup(project)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#3B82F6]"
                        title="Export backup"
                        aria-label="Export project backup"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirmDeleteId === project.id) {
                            setConfirmDeleteId(null);
                            onDeleteProject(project.id);
                          } else {
                            setConfirmDeleteId(project.id);
                          }
                        }}
                        className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                          confirmDeleteId === project.id
                            ? 'border-[#EF4444] bg-[#EF4444] text-white'
                            : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#EF4444]'
                        }`}
                        title="Delete project"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {confirmDeleteId === project.id && <span>Confirm</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project)}
                        className="flex h-8 items-center gap-1 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#3B82F6] whitespace-nowrap"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span>Open</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>

        {/* Visual Studio Templates Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-[#9299AB]">
              Studio Templates
            </h2>
            <span className="text-xs text-[#646D82]">Audition sound preview or launch template</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PROJECT_TEMPLATES.map((tpl, idx) => {
              const isAuditioning = auditionTemplateId === tpl.id;
              const isRedCard = idx % 2 === 1;
              const coverImg = TEMPLATE_COVER_IMAGES[tpl.id] ?? heroStudioImg;
              return (
                <div
                  key={tpl.id}
                  onClick={() => onOpenNewProjectModal(tpl.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenNewProjectModal(tpl.id);
                    }
                  }}
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[#303542] studio-rack-panel text-left transition-all duration-150 hover:-translate-y-0.5 ${
                    isRedCard
                      ? 'hover:border-[#EF4444]/75'
                      : 'hover:border-[#3B82F6]/75'
                  }`}
                >
                  {/* Visual Hardware Thumbnail Banner */}
                  <div className="relative h-24 w-full overflow-hidden bg-[#0B0D12]">
                    <img
                      src={coverImg}
                      alt={`${tpl.name} studio setup`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent"
                    />
                    <div className="absolute inset-x-3 bottom-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold text-white/90 tabular-nums">
                        {tpl.genre} · {tpl.bpm} BPM
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAuditionTemplate(tpl);
                        }}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                          isAuditioning
                            ? 'border-[#EF4444] bg-[#EF4444] text-white'
                            : 'border-white/25 bg-black/55 text-white hover:border-[#3B82F6] hover:bg-[#3B82F6]'
                        }`}
                        title={`Audition ${tpl.name} chord & groove`}
                        aria-label={`Audition ${tpl.name}`}
                      >
                        {isAuditioning ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#F1F3F9] group-hover:text-[#60A5FA] transition-colors">
                        {tpl.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#9299AB] line-clamp-2">{tpl.description}</p>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-[#303542] flex items-center justify-between text-[11px] font-mono text-[#646D82]">
                      <span>{tpl.key}</span>
                      <span
                        className={`font-sans font-semibold ${
                          isRedCard
                            ? 'text-[#F1F3F9] group-hover:text-[#EF4444]'
                            : 'text-[#F1F3F9] group-hover:text-[#3B82F6]'
                        }`}
                      >
                        Use Template →
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        </div>
      </div>
    </div>
  );
};
