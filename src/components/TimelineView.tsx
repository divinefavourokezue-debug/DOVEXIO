import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Disc3,
  Drum,
  Files,
  Keyboard,
  LocateFixed,
  Maximize2,
  Mic,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Scan,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Upload,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AudioClipData,
  AutomationPoint,
  Clip,
  EngineMeters,
  LoopItem,
  Project,
  TRACK_COLORS,
  Track,
  TrackType,
} from '../types/studio';
import {
  beatsToSeconds,
  computeEffectiveTotalBeats,
  formatClipDuration,
  formatRulerSeconds,
  generateId,
  getBeatsPerBar,
} from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { TRACK_FX_PRESETS } from '../lib/presetLibrary';
import { FX_LIBRARY_PRESETS, pushRecentFxPresetId } from '../lib/fxPresetsCatalog';
import { CustomTrackFxPreset } from '../lib/customPresets';
import { WaveformLines } from './WaveformLines';

interface TimelineViewProps {
  project: Project;
  studioMode?: 'simple' | 'pro';
  selectedTrackId: string | null;
  selectedClipId: string | null;
  currentBeat: number;
  isPlaying: boolean;
  isRecording: boolean;
  recordStartBeat?: number;
  recordTargetTrackId?: string | null;
  followPlayhead?: boolean;
  onChangeFollowPlayhead?: (follow: boolean) => void;
  canPasteClip?: boolean;
  metersRef: React.MutableRefObject<EngineMeters>;
  customPresets?: CustomTrackFxPreset[];
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (trackId: string, clipId: string) => void;
  onDoubleClickClip: (track: Track, clip: Clip) => void;
  onSeekBeat: (beat: number) => void;
  onAddTrack: (type: TrackType) => void;
  onDeleteTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onUpdateClip: (trackId: string, clipId: string, patch: Partial<Clip>) => void;
  onUpdateAudioClip: (trackId: string, clipId: string, patch: Partial<AudioClipData>) => void;
  onUpdateTrackAutomation: (trackId: string, lane: 'volume' | 'pan', points: AutomationPoint[]) => void;
  onOpenTrackFx?: (track: Track) => void;
  onOpenSounds?: () => void;
  onMoveClip: (trackId: string, clipId: string, newStartBeat: number, targetTrackId?: string) => void;
  onResizeClip: (trackId: string, clipId: string, newDurationBeats: number) => void;
  onTrimClipLeft?: (trackId: string, clipId: string, newStartBeat: number) => void;
  onSplitClipAtPlayhead: () => void;
  onCopySelectedClip?: () => void;
  onPasteClip?: () => void;
  onDuplicateSelectedClip: () => void;
  onDeleteSelectedClip: () => void;
  onDropLoopOnTrack: (trackId: string, loop: LoopItem, startBeat: number) => Promise<void>;
  onImportAudioFile: (file: File, trackId?: string, startBeat?: number) => Promise<void>;
  onExtendBars: (barsToAdd?: number) => void;
  onToggleLoopRegion: (startBeat: number, endBeat: number) => void;
}

const TRACK_TYPE_ICONS: Record<TrackType, React.ReactNode> = {
  vocal: <Mic className="h-3.5 w-3.5" />,
  audio: <Waves className="h-3.5 w-3.5" />,
  synth: <Keyboard className="h-3.5 w-3.5" />,
  drum: <Drum className="h-3.5 w-3.5" />,
};

const MIN_PPB = 4;
const MAX_PPB = 180;
const BASE_PPB = 44;

function areTracksCompatibleForClip(srcType: TrackType, destType: TrackType, clipType: Clip['type']): boolean {
  if (srcType === destType) return true;
  if (clipType === 'audio') {
    return (srcType === 'audio' || srcType === 'vocal') && (destType === 'audio' || destType === 'vocal');
  }
  if (clipType === 'midi') return destType === 'synth';
  if (clipType === 'drum') return destType === 'drum';
  return false;
}

function getClipHeaderTextColor(color: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return '#F8FAFC';
  const num = parseInt(match[1], 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68 ? '#090B10' : '#F8FAFC';
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  project,
  studioMode = 'simple',
  selectedTrackId,
  selectedClipId,
  currentBeat,
  isPlaying,
  isRecording,
  recordStartBeat = 0,
  recordTargetTrackId = null,
  followPlayhead: followProp,
  onChangeFollowPlayhead,
  canPasteClip = false,
  metersRef,
  customPresets = [],
  onSelectTrack,
  onSelectClip,
  onDoubleClickClip,
  onSeekBeat,
  onAddTrack,
  onDeleteTrack,
  onUpdateTrack,
  onUpdateClip,
  onUpdateAudioClip,
  onUpdateTrackAutomation,
  onOpenTrackFx,
  onOpenSounds,
  onMoveClip,
  onResizeClip,
  onTrimClipLeft,
  onSplitClipAtPlayhead,
  onCopySelectedClip,
  onPasteClip,
  onDuplicateSelectedClip,
  onDeleteSelectedClip,
  onDropLoopOnTrack,
  onImportAudioFile,
  onExtendBars,
  onToggleLoopRegion,
}) => {
  const [pixelsPerBeat, setPixelsPerBeat] = useState(44);
  const [trackRowHeight, setTrackRowHeight] = useState<number>(92);
  const [collapsedTracks, setCollapsedTracks] = useState<Record<string, boolean>>({});
  const [trackMenuId, setTrackMenuId] = useState<string | null>(null);
  const [openToolbarMenu, setOpenToolbarMenu] = useState<'add' | 'edit' | 'view' | null>(null);
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);
  const [snapBeats, setSnapBeats] = useState<number>(0.5);
  const [automationLane, setAutomationLane] = useState<'off' | 'volume' | 'pan'>('off');
  const [internalFollow, setInternalFollow] = useState(true);
  const [liveRecPeaks, setLiveRecPeaks] = useState<number[]>([]);
  const [headersCollapsed, setHeadersCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('dovexio_track_headers_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleHeadersCollapsed = useCallback(() => {
    setHeadersCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('dovexio_track_headers_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [expandedHeaderWidth, setExpandedHeaderWidth] = useState<number>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth < 430
        ? 132
        : window.innerWidth < 640
          ? 148
          : window.innerWidth < 768
            ? 208
            : 244
      : 244
  );
  const headerWidth = headersCollapsed ? 52 : expandedHeaderWidth;

  const followPlayhead = followProp ?? internalFollow;
  const setFollowPlayhead = useCallback(
    (next: boolean) => {
      if (onChangeFollowPlayhead) onChangeFollowPlayhead(next);
      else setInternalFollow(next);
    },
    [onChangeFollowPlayhead]
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const laneRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const programmaticScrollRef = useRef(false);
  const scrollResetTimerRef = useRef<number | null>(null);
  const isScrubbingRef = useRef(false);
  const liveRecPeaksRef = useRef<number[]>([]);
  const lastRecSampleBeatRef = useRef(-1);
  const lastScrollBeatRef = useRef(0);
  const prevScrollLeftRef = useRef(0);

  const beatsPerBar = getBeatsPerBar(project.timeSignature);

  // Close open toolbar/track menus on Escape
  useEffect(() => {
    if (!openToolbarMenu && !trackMenuId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenToolbarMenu(null);
        setTrackMenuId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openToolbarMenu, trackMenuId]);

  // Track responsive header width so sticky math stays exact
  useEffect(() => {
    const updateWidth = () => {
      const w = window.innerWidth;
      setExpandedHeaderWidth(w < 430 ? 132 : w < 640 ? 148 : w < 768 ? 208 : 244);
    };
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Compute dynamically expanding timeline bounds (never cuts off long imported tracks or active recordings)
  const { totalBeats, totalBarsDisplay, timelineWidth } = useMemo(() => {
    const trailingEmptyBeats = beatsPerBar * 16; // Always leave generous empty recording space
    const recFloor = isRecording ? Math.max(currentBeat, recordStartBeat) + beatsPerBar * 12 : 0;
    const rawContentEnd = computeEffectiveTotalBeats(project, recFloor);
    const total = Math.max(beatsPerBar * 24, rawContentEnd + trailingEmptyBeats);
    const bars = Math.ceil(total / beatsPerBar);
    const alignedBeats = bars * beatsPerBar;
    return {
      totalBeats: alignedBeats,
      totalBarsDisplay: bars,
      timelineWidth: Math.max(960, alignedBeats * pixelsPerBeat),
    };
  }, [beatsPerBar, currentBeat, isRecording, project, recordStartBeat, pixelsPerBeat]);

  // Helper to apply programmatic scroll without triggering manual-scroll follow suspension
  const scrollToLeftProgrammatic = useCallback((left: number, smooth = false) => {
    const container = lanesRef.current;
    if (!container) return;
    const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const target = Math.max(0, Math.min(maxLeft || left, left));
    programmaticScrollRef.current = true;
    prevScrollLeftRef.current = target;
    if (scrollResetTimerRef.current) window.clearTimeout(scrollResetTimerRef.current);
    if (smooth && typeof container.scrollTo === 'function') {
      container.scrollTo({ left: target, behavior: 'smooth' });
    } else {
      container.scrollLeft = target;
    }
    scrollResetTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, smooth ? 420 : 120);
  }, []);

  // Unthrottled native refresh rate (60Hz / 90Hz / 120Hz+) playhead motion driven by Web Audio clock
  useEffect(() => {
    let raf = 0;
    const update = () => {
      const beat = audioEngine.getCurrentBeat();
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translate3d(${(beat * pixelsPerBeat).toFixed(2)}px, 0, 0)`;
      }

      // Auto-scroll smoothly when playing or recording with Follow Playhead enabled
      if ((isPlaying || isRecording) && followPlayhead && !isScrubbingRef.current) {
        const container = lanesRef.current;
        if (container) {
          const visibleLaneWidth = Math.max(120, container.clientWidth - headerWidth);
          const playheadX = Math.max(0, beat) * pixelsPerBeat;
          const scrollLeft = container.scrollLeft;

          if (playheadX > scrollLeft + visibleLaneWidth * 0.78) {
            const target = Math.max(0, playheadX - visibleLaneWidth * 0.25);
            scrollToLeftProgrammatic(target, false);
          } else if (playheadX < scrollLeft) {
            const target = Math.max(0, playheadX - visibleLaneWidth * 0.12);
            scrollToLeftProgrammatic(target, false);
          }
        }
      }

      // Live real-time waveform capture while recording (commit every half-beat so 120Hz playhead never hitches)
      if (isRecording) {
        const recBeats = Math.max(0, beat - recordStartBeat);
        const stepBeat = 0.0625;
        if (recBeats >= lastRecSampleBeatRef.current + stepBeat) {
          const slot = Math.floor(recBeats / stepBeat);
          const level = Math.min(1, Math.max(0.03, metersRef.current.micLevel * 1.45));
          const arr = liveRecPeaksRef.current;
          while (arr.length < slot) arr.push(arr[arr.length - 1] ?? 0.04);
          arr[slot] = level;
          lastRecSampleBeatRef.current = slot * stepBeat;
          if (arr.length % 8 === 0 || arr.length === 1) {
            setLiveRecPeaks([...arr]);
          }
        }
      }

      lastScrollBeatRef.current = beat;
      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, [
    followPlayhead,
    headerWidth,
    isPlaying,
    isRecording,
    metersRef,
    pixelsPerBeat,
    recordStartBeat,
    scrollToLeftProgrammatic,
  ]);

  // Reset live recording peak buffer when recording begins/stops
  useEffect(() => {
    if (isRecording) {
      liveRecPeaksRef.current = [];
      lastRecSampleBeatRef.current = -1;
      setLiveRecPeaks([]);
    } else {
      liveRecPeaksRef.current = [];
      lastRecSampleBeatRef.current = -1;
      setLiveRecPeaks([]);
    }
  }, [isRecording]);

  // Sync playhead position immediately when stopped/paused/zoomed
  useEffect(() => {
    if (!isPlaying && !isRecording && playheadRef.current) {
      playheadRef.current.style.transform = `translate3d(${currentBeat * pixelsPerBeat}px, 0, 0)`;
    }
  }, [currentBeat, isPlaying, isRecording, pixelsPerBeat]);

  // Detect manual horizontal scroll by user and temporarily suspend Follow Playhead
  const handleContainerScroll = useCallback(() => {
    const container = lanesRef.current;
    if (!container) return;
    const nextLeft = container.scrollLeft;
    const dx = Math.abs(nextLeft - prevScrollLeftRef.current);
    prevScrollLeftRef.current = nextLeft;

    if (
      (isPlaying || isRecording) &&
      followPlayhead &&
      !programmaticScrollRef.current &&
      dx > 4
    ) {
      setFollowPlayhead(false);
    }
  }, [followPlayhead, isPlaying, isRecording, setFollowPlayhead]);

  // Playhead-anchored zoom helper
  const applyZoomAnchored = useCallback(
    (nextPpbRaw: number, anchorBeat?: number) => {
      const nextPpb = Math.max(MIN_PPB, Math.min(MAX_PPB, nextPpbRaw));
      const container = lanesRef.current;
      const targetBeat = anchorBeat ?? audioEngine.getCurrentBeat();
      if (container && Math.abs(nextPpb - pixelsPerBeat) > 0.01) {
        const oldX = targetBeat * pixelsPerBeat;
        const viewportOffset = oldX - container.scrollLeft;
        setPixelsPerBeat(nextPpb);
        requestAnimationFrame(() => {
          const c = lanesRef.current;
          if (!c) return;
          const newX = targetBeat * nextPpb;
          const clampedOffset = Math.max(
            0,
            Math.min(c.clientWidth - headerWidth - 20, viewportOffset)
          );
          scrollToLeftProgrammatic(newX - clampedOffset, false);
        });
      } else {
        setPixelsPerBeat(nextPpb);
      }
    },
    [headerWidth, pixelsPerBeat, scrollToLeftProgrammatic]
  );

  // Ctrl + Mouse Wheel zoom & intuitive horizontal wheel navigation
  useEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const mouseXInLanes = Math.max(0, e.clientX - rect.left - headerWidth + el.scrollLeft);
        const anchorBeat = mouseXInLanes / pixelsPerBeat;
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        applyZoomAnchored(pixelsPerBeat * factor, anchorBeat);
        return;
      }
      const isVerticalWheel = Math.abs(e.deltaY) > Math.abs(e.deltaX);
      const target = e.target as HTMLElement | null;
      const overRuler = Boolean(target?.closest('[data-timeline-ruler="true"]'));
      const canScrollVertically = el.scrollHeight > el.clientHeight + 2;
      if (isVerticalWheel && (e.shiftKey || overRuler || !canScrollVertically)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyZoomAnchored, headerWidth, pixelsPerBeat]);

  // Smooth click-and-drag horizontal/vertical panning on empty lane space (mouse only; touch uses native scroll)
  const beginLanePan = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'mouse') return;
      if (e.button !== 0 && e.button !== 1) return;
      if (automationLane !== 'off') return;
      const container = lanesRef.current;
      if (!container) return;
      const startX = e.clientX;
      const startY = e.clientY;
      const startLeft = container.scrollLeft;
      const startTop = container.scrollTop;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        if (followPlayhead && (isPlaying || isRecording) && Math.abs(dx) > 4) {
          setFollowPlayhead(false);
        }
        container.scrollLeft = Math.max(0, startLeft - dx);
        container.scrollTop = Math.max(0, startTop - dy);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [automationLane, followPlayhead, isPlaying, isRecording, setFollowPlayhead]
  );

  const handleFitSong = useCallback(() => {
    const container = lanesRef.current;
    if (!container) return;
    let maxEnd = beatsPerBar * 8;
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        maxEnd = Math.max(maxEnd, clip.startBeat + clip.durationBeats);
      }
    }
    const visibleLaneWidth = Math.max(300, container.clientWidth - headerWidth - 48);
    const fitPpb = Math.max(MIN_PPB, Math.min(MAX_PPB, visibleLaneWidth / Math.max(4, maxEnd)));
    setPixelsPerBeat(fitPpb);
    scrollToLeftProgrammatic(0, true);
  }, [beatsPerBar, headerWidth, project.tracks, scrollToLeftProgrammatic]);

  const handleZoomToClip = useCallback(() => {
    if (!selectedClipId || !lanesRef.current) return;
    for (const track of project.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        const visibleLaneWidth = Math.max(260, lanesRef.current.clientWidth - headerWidth - 48);
        const targetPpb = Math.max(
          MIN_PPB,
          Math.min(MAX_PPB, visibleLaneWidth / Math.max(1, clip.durationBeats * 1.15))
        );
        setPixelsPerBeat(targetPpb);
        requestAnimationFrame(() => {
          scrollToLeftProgrammatic(Math.max(0, clip.startBeat * targetPpb - 24), true);
        });
        return;
      }
    }
  }, [headerWidth, project.tracks, scrollToLeftProgrammatic, selectedClipId]);

  const selectedAudioEntry = (() => {
    if (!selectedClipId) return null;
    for (const track of project.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip && clip.type === 'audio' && clip.audio) {
        return { track, clip, audio: clip.audio };
      }
    }
    return null;
  })();

  const getRowHeight = (trackId: string) => (collapsedTracks[trackId] ? 46 : trackRowHeight);

  const snap = useCallback(
    (b: number) => {
      if (snapBeats <= 0) return Math.max(0, b);
      return Math.max(0, Math.round(b / snapBeats) * snapBeats);
    },
    [snapBeats]
  );

  // Convert pointer clientX relative to lanes content into beat position
  const clientXToBeat = useCallback(
    (clientX: number) => {
      const container = lanesRef.current;
      if (!container) return 0;
      const rect = container.getBoundingClientRect();
      const xInContent = clientX - rect.left - headerWidth + container.scrollLeft;
      return Math.max(0, Math.min(totalBeats, xInContent / pixelsPerBeat));
    },
    [headerWidth, pixelsPerBeat, totalBeats]
  );

  // Click OR drag anywhere on the ruler or playhead cap to reposition/scrub playhead smoothly
  const beginPlayheadScrub = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      isScrubbingRef.current = true;
      const seekAt = (clientX: number, useSnap: boolean) => {
        const raw = clientXToBeat(clientX);
        const target = useSnap ? snap(raw) : Math.max(0, raw);
        onSeekBeat(target);
        if (playheadRef.current) {
          playheadRef.current.style.transform = `translate3d(${target * pixelsPerBeat}px, 0, 0)`;
        }
      };
      seekAt(e.clientX, !e.shiftKey);

      const onMove = (ev: PointerEvent) => seekAt(ev.clientX, !ev.shiftKey);
      const onUp = () => {
        isScrubbingRef.current = false;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [clientXToBeat, onSeekBeat, pixelsPerBeat, snap]
  );

  // Move clip horizontally AND between compatible tracks vertically
  const beginClipMove = (
    e: React.PointerEvent<HTMLDivElement>,
    srcTrack: Track,
    clip: Clip
  ) => {
    e.stopPropagation();
    onSelectClip(srcTrack.id, clip.id);
    const startX = e.clientX;
    const origStart = clip.startBeat;
    let activeTrackId = srcTrack.id;

    const findCompatibleTrackAtY = (clientY: number): string => {
      for (const t of project.tracks) {
        const el = laneRefs.current[t.id];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (clientY >= r.top && clientY <= r.bottom) {
          if (areTracksCompatibleForClip(srcTrack.type, t.type, clip.type)) {
            return t.id;
          }
          break;
        }
      }
      return activeTrackId;
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const nextBeat = snap(origStart + dx / pixelsPerBeat);
      const targetId = findCompatibleTrackAtY(ev.clientY);
      const clampedBeat = Math.max(0, nextBeat);
      if (targetId !== activeTrackId) {
        onMoveClip(activeTrackId, clip.id, clampedBeat, targetId);
        activeTrackId = targetId;
        setDragOverTrackId(targetId);
      } else {
        onMoveClip(activeTrackId, clip.id, clampedBeat);
      }
    };
    const onUp = () => {
      setDragOverTrackId(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Left-edge trim (shifts startBeat, durationBeats, and audio offsetBeats proportionally)
  const beginClipTrimLeft = (
    e: React.PointerEvent<HTMLDivElement>,
    trackId: string,
    clip: Clip
  ) => {
    e.stopPropagation();
    onSelectClip(trackId, clip.id);
    if (!onTrimClipLeft) return;
    const startX = e.clientX;
    const origStart = clip.startBeat;
    const maxStart = clip.startBeat + clip.durationBeats - 0.25;
    const minStart =
      clip.type === 'audio' && clip.audio ? Math.max(0, origStart - clip.audio.offsetBeats) : 0;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const rawNext = snap(origStart + dx / pixelsPerBeat);
      const clamped = Math.max(minStart, Math.min(maxStart, rawNext));
      onTrimClipLeft(trackId, clip.id, clamped);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Right-edge trim (no artificial clamp to old project.totalBars)
  const beginClipResize = (
    e: React.PointerEvent<HTMLDivElement>,
    trackId: string,
    clip: Clip
  ) => {
    e.stopPropagation();
    onSelectClip(trackId, clip.id);
    const startX = e.clientX;
    const origDur = clip.durationBeats;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const next = Math.max(0.25, snap(origDur + dx / pixelsPerBeat));
      onResizeClip(trackId, clip.id, next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleTrackDrop = async (e: React.DragEvent<HTMLDivElement>, trackId: string) => {
    e.preventDefault();
    setDragOverTrackId(null);
    const rect = e.currentTarget.getBoundingClientRect();
    const dropBeat = snap(Math.max(0, (e.clientX - rect.left) / pixelsPerBeat));

    const loopJson = e.dataTransfer.getData('application/x-stemline-loop');
    if (loopJson) {
      try {
        const loop = JSON.parse(loopJson) as LoopItem;
        await onDropLoopOnTrack(trackId, loop, dropBeat);
        return;
      } catch {
        // fall through
      }
    }

    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('audio/')) {
      await onImportAudioFile(file, trackId, dropBeat);
    }
  };

  const getLaneRange = (lane: 'volume' | 'pan') =>
    lane === 'volume' ? { min: -36, max: 6, step: 0.5 } : { min: -1, max: 1, step: 0.02 };

  const valueToLaneY = (value: number, lane: 'volume' | 'pan', height = 88) => {
    const { min, max } = getLaneRange(lane);
    const pad = 6;
    const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
    return height - pad - norm * (height - pad * 2);
  };

  const laneYToValue = (y: number, lane: 'volume' | 'pan', height = 88) => {
    const { min, max, step } = getLaneRange(lane);
    const pad = 6;
    const norm = Math.max(0, Math.min(1, (height - pad - y) / (height - pad * 2)));
    const raw = min + norm * (max - min);
    return Math.max(min, Math.min(max, Math.round(raw / step) * step));
  };

  const handleAutomationLanePointerDown = (
    e: React.PointerEvent<SVGSVGElement>,
    track: Track,
    lane: 'volume' | 'pan',
    height: number
  ) => {
    e.stopPropagation();
    onSelectTrack(track.id);
    const rect = e.currentTarget.getBoundingClientRect();
    const beat = Math.max(0, Math.min(totalBeats, snap((e.clientX - rect.left) / pixelsPerBeat)));
    const value = laneYToValue(e.clientY - rect.top, lane, rect.height || height);
    const existing = track.automation?.[lane] ?? [];
    const newPoint: AutomationPoint = { id: generateId('auto'), beat, value };
    const next = [...existing, newPoint].sort((a, b) => a.beat - b.beat);
    onUpdateTrackAutomation(track.id, lane, next);
  };

  const beginAutomationPointDrag = (
    e: React.PointerEvent<SVGCircleElement>,
    track: Track,
    lane: 'volume' | 'pan',
    point: AutomationPoint,
    svgEl: SVGSVGElement | null,
    height: number
  ) => {
    e.stopPropagation();
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    const basePoints = track.automation?.[lane] ?? [];

    const onMove = (ev: PointerEvent) => {
      const nextBeat = Math.max(
        0,
        Math.min(totalBeats, snap((ev.clientX - rect.left) / pixelsPerBeat))
      );
      const nextVal = laneYToValue(ev.clientY - rect.top, lane, rect.height || height);
      const next = basePoints
        .map((p) => (p.id === point.id ? { ...p, beat: nextBeat, value: nextVal } : p))
        .sort((a, b) => a.beat - b.beat);
      onUpdateTrackAutomation(track.id, lane, next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Real BandLab-style line waveform preview reflecting trims, offsets, and playback rate
  const renderClipPreview = (clip: Clip, clipWidthPx: number) => {
    if (clip.type === 'audio' && clip.audio) {
      const peaks = clip.audio.peaks ?? [];
      const rate = clip.audio.playbackRate || 1;
      const offsetSec = beatsToSeconds(clip.audio.offsetBeats, project.bpm) * rate;
      const totalClipSec = beatsToSeconds(clip.durationBeats, project.bpm) * rate;
      const buf = audioEngine.getAssetBuffer(clip.audio.assetId);
      let slice = peaks;
      if (peaks.length > 0 && buf && buf.duration > 0.01) {
        const startRatio = Math.max(0, Math.min(0.99, offsetSec / buf.duration));
        const endRatio = Math.max(startRatio + 0.01, Math.min(1, startRatio + totalClipSec / buf.duration));
        const sIdx = Math.floor(startRatio * peaks.length);
        const eIdx = Math.max(sIdx + 1, Math.ceil(endRatio * peaks.length));
        slice = peaks.slice(sIdx, eIdx);
      }

      // Fade envelope overlay widths
      const fadeInPct = Math.min(45, (clip.audio.fadeIn / Math.max(0.01, clip.durationBeats)) * 100);
      const fadeOutPct = Math.min(45, (clip.audio.fadeOut / Math.max(0.01, clip.durationBeats)) * 100);

      return (
        <div className="relative h-full w-full overflow-hidden">
          <WaveformLines
            buffer={buf}
            offsetSec={offsetSec}
            durationSec={totalClipSec}
            peaks={slice}
            widthPx={clipWidthPx}
            color={clip.color}
          />
          {fadeInPct > 0.5 && (
            <div
              className="pointer-events-none absolute left-0 top-0 bottom-0 bg-gradient-to-r from-black/55 to-transparent"
              style={{ width: `${fadeInPct}%` }}
            />
          )}
          {fadeOutPct > 0.5 && (
            <div
              className="pointer-events-none absolute right-0 top-0 bottom-0 bg-gradient-to-l from-black/55 to-transparent"
              style={{ width: `${fadeOutPct}%` }}
            />
          )}
        </div>
      );
    }

    if (clip.type === 'drum' && clip.drum) {
      const rows = clip.drum.rows;
      const stepCount = clip.drum.stepCount;
      const reps = Math.max(1, Math.round(clip.durationBeats / (stepCount * 0.25)));
      const totalSteps = stepCount * reps;
      return (
        <svg className="h-full w-full" viewBox={`0 0 ${totalSteps} ${rows.length}`} preserveAspectRatio="none">
          {rows.map((row, rIdx) =>
            Array.from({ length: totalSteps }).map((_, sIdx) => {
              const step = row.steps[sIdx % stepCount];
              if (!step?.active) return null;
              return (
                <rect
                  key={`${rIdx}-${sIdx}`}
                  x={sIdx + 0.12}
                  y={rIdx + 0.18}
                  width={0.72}
                  height={0.64}
                  rx={0.14}
                  fill="#FFFFFF"
                  fillOpacity={0.52 + step.velocity * 0.45}
                />
              );
            })
          )}
        </svg>
      );
    }

    if (clip.type === 'midi' && clip.midi?.notes?.length) {
      const notes = clip.midi.notes;
      let minP = 127;
      let maxP = 0;
      notes.forEach((n) => {
        if (n.pitch < minP) minP = n.pitch;
        if (n.pitch > maxP) maxP = n.pitch;
      });
      const range = Math.max(12, maxP - minP + 4);
      const base = minP - 2;
      return (
        <svg className="h-full w-full" viewBox={`0 0 ${clip.durationBeats} ${range}`} preserveAspectRatio="none">
          {notes.map((n) => (
            <rect
              key={n.id}
              x={n.startBeat}
              y={range - (n.pitch - base) - 1}
              width={Math.max(0.15, n.durationBeats - 0.05)}
              height={0.85}
              rx={0.14}
              fill="#FFFFFF"
              fillOpacity={0.6 + n.velocity * 0.35}
            />
          ))}
        </svg>
      );
    }

    return null;
  };

  // Dynamic ruler density based on zoom level so long 5-min songs stay crisp and readable
  const barWidthPx = pixelsPerBeat * beatsPerBar;
  const barLabelStep =
    barWidthPx < 22 ? 8 : barWidthPx < 44 ? 4 : barWidthPx < 78 ? 2 : 1;
  const showBeatTicks = pixelsPerBeat >= 18;
  const showSubBeatTicks = pixelsPerBeat >= 52;
  const zoomPercent = Math.round((pixelsPerBeat / BASE_PPB) * 100);

  return (
    <section
      className="flex flex-1 min-h-0 min-w-0 w-full flex-col overflow-hidden studio-timeline-stage"
      onClick={() => {
        setOpenToolbarMenu(null);
        setTrackMenuId(null);
      }}
    >
      {/* Sleek Grouped Timeline Toolbar */}
      <div className="relative z-40 flex h-11 sm:h-10 shrink-0 items-center justify-between gap-2 border-b border-[#3B82F6]/20 studio-timeline-ruler backdrop-blur-md px-2.5 sm:px-3 shadow-[0_4px_16px_-8px_rgba(239,68,68,0.18)]">
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportAudioFile(file, selectedTrackId ?? undefined);
              e.target.value = '';
            }}
          />

          {/* + Track & Import Menu */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setOpenToolbarMenu((m) => (m === 'add' ? null : 'add'))}
              aria-expanded={openToolbarMenu === 'add'}
              className={`flex h-8 sm:h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                openToolbarMenu === 'add'
                  ? 'border-[#EF4444] bg-[#EF4444]/15 text-[#F1F3F9]'
                  : 'border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:border-[#EF4444]'
              }`}
            >
              <Plus className="h-3.5 w-3.5 text-[#EF4444]" />
              <span>Add Track</span>
              <ChevronDown
                className={`h-3 w-3 text-[#9299AB] transition-transform duration-150 ${
                  openToolbarMenu === 'add' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openToolbarMenu === 'add' && (
              <div className="absolute left-0 top-9 sm:top-8 z-50 w-56 rounded-2xl border border-[#303542] bg-[#151821] p-1.5 shadow-2xl">
                <div className="px-2.5 pt-1 pb-1 text-[11px] font-medium text-[#646D82]">
                  Add New Track
                </div>
                {(
                  [
                    { type: 'vocal', label: 'Vocal Track', desc: 'Mic + tuning chain' },
                    { type: 'audio', label: 'Audio / Loop', desc: 'WAV, MP3, samples' },
                    { type: 'synth', label: 'Synth Keys', desc: 'MIDI & piano roll' },
                    { type: 'drum', label: 'Drum Machine', desc: 'Step sequencer' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => {
                      onAddTrack(item.type);
                      setOpenToolbarMenu(null);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#20242F] transition-colors"
                  >
                    <span
                      className={
                        item.type === 'vocal' || item.type === 'drum'
                          ? 'text-[#EF4444]'
                          : 'text-[#3B82F6]'
                      }
                    >
                      {TRACK_TYPE_ICONS[item.type]}
                    </span>
                    <div>
                      <div className="text-xs font-medium text-[#F1F3F9]">{item.label}</div>
                      <div className="text-[10px] text-[#9299AB]">{item.desc}</div>
                    </div>
                  </button>
                ))}
                <div className="my-1.5 h-px bg-[#303542]" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenToolbarMenu(null);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#20242F] transition-colors"
                >
                  <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />
                  <div>
                    <div className="text-xs font-medium text-[#F1F3F9]">Import Audio File</div>
                    <div className="text-[10px] text-[#9299AB]">WAV, MP3, M4A, OGG</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Unified Clip Edit Menu */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setOpenToolbarMenu((m) => (m === 'edit' ? null : 'edit'))}
              aria-expanded={openToolbarMenu === 'edit'}
              className={`flex h-8 sm:h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                openToolbarMenu === 'edit'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F1F3F9]'
                  : selectedClipId
                    ? 'border-[#3B82F6]/50 bg-[#0B0D12] text-[#F1F3F9] hover:border-[#3B82F6]'
                    : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
              }`}
              title="Split, copy, paste, duplicate, or delete clip"
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>Edit</span>
              <ChevronDown
                className={`h-3 w-3 text-[#9299AB] transition-transform duration-150 ${
                  openToolbarMenu === 'edit' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openToolbarMenu === 'edit' && (
              <div className="absolute left-0 top-9 sm:top-8 z-50 w-52 rounded-2xl border border-[#303542] bg-[#151821] p-1.5 shadow-2xl">
                <div className="px-2.5 pt-1 pb-1 text-[11px] font-medium text-[#646D82]">
                  Clip Actions
                </div>
                <button
                  type="button"
                  disabled={!selectedClipId}
                  onClick={() => {
                    onSplitClipAtPlayhead();
                    setOpenToolbarMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] disabled:opacity-35 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Scissors className="h-3.5 w-3.5 text-[#3B82F6]" />
                    <span>Split at Playhead</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#646D82]" style={{ fontStyle: 'normal' }}>S</span>
                </button>
                {onCopySelectedClip && (
                  <button
                    type="button"
                    disabled={!selectedClipId}
                    onClick={() => {
                      onCopySelectedClip();
                      setOpenToolbarMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] disabled:opacity-35 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Copy className="h-3.5 w-3.5 text-[#9299AB]" />
                      <span>Copy Clip</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#646D82]" style={{ fontStyle: 'normal' }}>Ctrl+C</span>
                  </button>
                )}
                {onPasteClip && (
                  <button
                    type="button"
                    disabled={!canPasteClip}
                    onClick={() => {
                      onPasteClip();
                      setOpenToolbarMenu(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] disabled:opacity-35 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <ClipboardPaste className="h-3.5 w-3.5 text-[#9299AB]" />
                      <span>Paste at Playhead</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#646D82]" style={{ fontStyle: 'normal' }}>Ctrl+V</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!selectedClipId}
                  onClick={() => {
                    onDuplicateSelectedClip();
                    setOpenToolbarMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#F1F3F9] hover:bg-[#20242F] disabled:opacity-35 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Files className="h-3.5 w-3.5 text-[#9299AB]" />
                    <span>Duplicate Clip</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#646D82]" style={{ fontStyle: 'normal' }}>Ctrl+D</span>
                </button>
                <div className="my-1 h-px bg-[#303542]" />
                <button
                  type="button"
                  disabled={!selectedClipId}
                  onClick={() => {
                    onDeleteSelectedClip();
                    setOpenToolbarMenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[#FF4057] hover:bg-[#FF4057]/15 disabled:opacity-35 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Clip</span>
                  </span>
                  <span className="font-mono text-[10px] opacity-70" style={{ fontStyle: 'normal' }}>Del</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 text-xs text-[#9299AB]">
          {/* Unified View, Grid & Automation Menu */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setOpenToolbarMenu((m) => (m === 'view' ? null : 'view'))}
              aria-expanded={openToolbarMenu === 'view'}
              className={`flex h-8 sm:h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                openToolbarMenu === 'view' || automationLane !== 'off'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F1F3F9]'
                  : 'border-[#303542] bg-[#0B0D12] text-[#9299AB] hover:text-[#F1F3F9]'
              }`}
              title="Grid snap, automation lane, follow playhead, track height, and timeline length"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>View</span>
              <ChevronDown
                className={`h-3 w-3 text-[#9299AB] transition-transform duration-150 ${
                  openToolbarMenu === 'view' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openToolbarMenu === 'view' && (
              <div className="absolute right-0 top-9 sm:top-8 z-50 w-[min(16rem,calc(100vw-1.25rem))] rounded-2xl border border-[#303542] bg-[#151821] p-2.5 shadow-2xl space-y-2.5">
                {/* Follow Playhead */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !followPlayhead;
                    setFollowPlayhead(next);
                    if (next && lanesRef.current) {
                      const visibleW = Math.max(200, lanesRef.current.clientWidth - headerWidth);
                      scrollToLeftProgrammatic(
                        Math.max(0, audioEngine.getCurrentBeat() * pixelsPerBeat - visibleW * 0.28),
                        true
                      );
                    }
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                >
                  <span className="flex items-center gap-2">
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

                {/* Compact / Shrunk Track Headers */}
                <button
                  type="button"
                  onClick={toggleHeadersCollapsed}
                  className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                >
                  <span className="flex items-center gap-2">
                    {headersCollapsed ? (
                      <PanelLeftOpen className="h-3.5 w-3.5 text-[#3B82F6]" />
                    ) : (
                      <PanelLeftClose className="h-3.5 w-3.5 text-[#9299AB]" />
                    )}
                    <span>Compact Track Panel</span>
                  </span>
                  <span
                    className={`flex items-center gap-1 text-[11px] font-medium ${
                      headersCollapsed ? 'text-[#3B82F6]' : 'text-[#646D82]'
                    }`}
                  >
                    {headersCollapsed && <Check className="h-3 w-3" />}
                    {headersCollapsed ? 'On' : 'Off'}
                  </span>
                </button>

                <div className="h-px bg-[#303542]" />

                {studioMode === 'pro' && (
                  <>
                    {/* Automation Lane */}
                    <div>
                      <div className="px-1 pb-1 text-[11px] font-medium text-[#646D82]">
                        Automation Lane
                      </div>
                      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#303542] bg-[#0B0D12] p-0.5">
                        {(['off', 'volume', 'pan'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setAutomationLane(mode)}
                            className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
                              automationLane === mode
                                ? mode === 'pan'
                                  ? 'bg-[#EF4444]/20 text-[#F87171]'
                                  : 'bg-[#3B82F6]/20 text-[#60A5FA]'
                                : 'text-[#646D82] hover:text-[#F1F3F9]'
                            }`}
                          >
                            {mode === 'off' ? 'Off' : mode === 'volume' ? 'Volume' : 'Pan'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Snap to Grid */}
                <div>
                  <div className="px-1 pb-1 text-[11px] font-medium text-[#646D82]">
                    Snap to Grid
                  </div>
                  <div
                    className={`grid gap-0.5 rounded-xl border border-[#303542] bg-[#0B0D12] p-0.5 ${
                      studioMode === 'pro' ? 'grid-cols-5' : 'grid-cols-3'
                    }`}
                  >
                    {(studioMode === 'pro'
                      ? [
                          { label: 'Off', val: 0 },
                          { label: '1/16', val: 0.25 },
                          { label: '1/8', val: 0.5 },
                          { label: '1/4', val: 1 },
                          { label: 'Bar', val: beatsPerBar },
                        ]
                      : [
                          { label: 'Off', val: 0 },
                          { label: 'Beat', val: 1 },
                          { label: 'Bar', val: beatsPerBar },
                        ]
                    ).map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setSnapBeats(opt.val)}
                        className={`rounded-lg py-1 text-[10px] font-medium transition-colors ${
                          snapBeats === opt.val
                            ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                            : 'text-[#646D82] hover:text-[#F1F3F9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {studioMode === 'pro' && (
                  /* Track Height */
                  <div>
                    <div className="px-1 pb-1 text-[11px] font-medium text-[#646D82]">
                      Track Height
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#303542] bg-[#0B0D12] p-0.5">
                      {[
                        { label: 'Compact', h: 74 },
                        { label: 'Standard', h: 92 },
                        { label: 'Tall', h: 120 },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setTrackRowHeight(opt.h)}
                          className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
                            trackRowHeight === opt.h
                              ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                              : 'text-[#646D82] hover:text-[#F1F3F9]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="h-px bg-[#303542]" />

                {/* Quick View & Length Actions */}
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleFitSong();
                      setOpenToolbarMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                  >
                    <Maximize2 className="h-3.5 w-3.5 text-[#9299AB]" />
                    <span>Fit Entire Song</span>
                  </button>
                  {studioMode === 'pro' && (
                    <button
                      type="button"
                      disabled={!selectedClipId}
                      onClick={() => {
                        handleZoomToClip();
                        setOpenToolbarMenu(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-xs text-[#F1F3F9] hover:bg-[#20242F] disabled:opacity-35 transition-colors"
                    >
                      <Scan className="h-3.5 w-3.5 text-[#9299AB]" />
                      <span>Zoom to Selected Clip</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onExtendBars(8);
                      setOpenToolbarMenu(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-xs text-[#F1F3F9] hover:bg-[#20242F] transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#3B82F6]" />
                    <span>Extend Timeline (+8 Bars)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Minimal Zoom Control */}
          <div className="flex items-center gap-0.5 rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5">
            <button
              type="button"
              onClick={() => applyZoomAnchored(pixelsPerBeat / 1.25)}
              className="rounded p-1 hover:bg-[#20242F] text-[#9299AB]"
              title="Zoom out (Ctrl + Wheel)"
              aria-label="Zoom out timeline"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitSong}
              className="hidden sm:inline w-10 text-center font-mono text-[10px] text-[#60A5FA] hover:text-[#F1F3F9] tabular-nums"
              style={{ fontStyle: 'normal' }}
              title="Click to fit entire song"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => applyZoomAnchored(pixelsPerBeat * 1.25)}
              className="rounded p-1 hover:bg-[#20242F] text-[#9299AB]"
              title="Zoom in (Ctrl + Wheel)"
              aria-label="Zoom in timeline"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Compact Audio Clip Inspector Bar */}
      {selectedAudioEntry && (
        <div className="flex h-9 shrink-0 items-center gap-4 border-b border-[#303542] bg-[#0B0D12] px-3 overflow-x-auto studio-scroll text-[11px]">
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/40"
              style={{ backgroundColor: selectedAudioEntry.clip.color }}
            />
            <span className="text-[10px] font-semibold text-[#646D82] uppercase tracking-wider">
              Clip
            </span>
            <span className="max-w-[140px] truncate font-medium text-[#F1F3F9]">
              {selectedAudioEntry.clip.name}
            </span>
            <span className="font-mono text-[10px] text-[#60A5FA]" style={{ fontStyle: 'normal' }}>
              {formatClipDuration(
                beatsToSeconds(selectedAudioEntry.clip.durationBeats, project.bpm)
              )}
            </span>
            {selectedAudioEntry.audio.tunedApplied && (
              <span className="text-[10px] font-medium text-[#22C55E]">Tuned</span>
            )}
            {selectedAudioEntry.audio.reversed && (
              <span className="text-[10px] font-medium text-[#F87171]">Rev</span>
            )}
          </div>

          <div className="h-4 w-px bg-[#303542] shrink-0" />

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[#9299AB]">Voice Color</span>
            <div className="flex items-center gap-1">
              {TRACK_COLORS.slice(0, 8).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                      color: col,
                    })
                  }
                  className={`h-3.5 w-3.5 rounded-full transition-transform ${
                    selectedAudioEntry.clip.color.toLowerCase() === col.toLowerCase()
                      ? 'ring-2 ring-white scale-115'
                      : 'opacity-80 hover:opacity-100 hover:scale-110'
                  }`}
                  style={{ backgroundColor: col }}
                  title={`Change recorded voice color to ${col}`}
                  aria-label={`Change recorded voice color ${col}`}
                />
              ))}
              <label
                className="relative flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full border border-white/50 bg-[conic-gradient(#EF4444,#F59E0B,#10B981,#3B82F6,#A855F7,#EF4444)] hover:scale-110 transition-transform"
                title="Pick any custom color for this recorded voice"
              >
                <input
                  type="color"
                  value={selectedAudioEntry.clip.color}
                  onChange={(e) =>
                    onUpdateClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                      color: e.target.value,
                    })
                  }
                  className="sr-only"
                  aria-label="Pick custom recorded voice color"
                />
              </label>
            </div>
          </div>

          <div className="h-4 w-px bg-[#303542] shrink-0" />

          <label className="flex items-center gap-2 shrink-0 text-[#9299AB]">
            <span>Pitch</span>
            <input
              type="range"
              min={-12}
              max={12}
              step={1}
              value={selectedAudioEntry.audio.pitchSemitones ?? 0}
              onChange={(e) =>
                onUpdateAudioClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                  pitchSemitones: Number(e.target.value),
                })
              }
              className="studio-slider w-20"
            />
            <span className="w-9 font-mono text-[#F1F3F9] tabular-nums text-right" style={{ fontStyle: 'normal' }}>
              {(selectedAudioEntry.audio.pitchSemitones ?? 0) > 0 ? '+' : ''}
              {selectedAudioEntry.audio.pitchSemitones ?? 0} st
            </span>
          </label>

          <label className="flex items-center gap-2 shrink-0 text-[#9299AB]">
            <span>Fade In</span>
            <input
              type="range"
              min={0}
              max={4}
              step={0.05}
              value={selectedAudioEntry.audio.fadeIn}
              onChange={(e) =>
                onUpdateAudioClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                  fadeIn: Number(e.target.value),
                })
              }
              className="studio-slider studio-slider-red w-16"
            />
            <span className="w-9 font-mono text-[#F1F3F9] tabular-nums text-right" style={{ fontStyle: 'normal' }}>
              {selectedAudioEntry.audio.fadeIn.toFixed(2)}b
            </span>
          </label>

          <label className="flex items-center gap-2 shrink-0 text-[#9299AB]">
            <span>Fade Out</span>
            <input
              type="range"
              min={0}
              max={4}
              step={0.05}
              value={selectedAudioEntry.audio.fadeOut}
              onChange={(e) =>
                onUpdateAudioClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                  fadeOut: Number(e.target.value),
                })
              }
              className="studio-slider studio-slider-red w-16"
            />
            <span className="w-9 font-mono text-[#F1F3F9] tabular-nums text-right" style={{ fontStyle: 'normal' }}>
              {selectedAudioEntry.audio.fadeOut.toFixed(2)}b
            </span>
          </label>

          <label className="flex items-center gap-2 shrink-0 text-[#9299AB]">
            <span>Gain</span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={selectedAudioEntry.audio.gain}
              onChange={(e) =>
                onUpdateAudioClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                  gain: Number(e.target.value),
                })
              }
              className="studio-slider w-16"
            />
            <span className="w-9 font-mono text-[#F1F3F9] tabular-nums text-right" style={{ fontStyle: 'normal' }}>
              {Math.round(selectedAudioEntry.audio.gain * 100)}%
            </span>
          </label>

          <button
            type="button"
            onClick={() =>
              onUpdateAudioClip(selectedAudioEntry.track.id, selectedAudioEntry.clip.id, {
                pitchSemitones: 0,
                fadeIn: 0,
                fadeOut: 0,
                gain: 1,
              })
            }
            className="ml-auto flex shrink-0 items-center gap-1 rounded-md border border-[#303542] bg-[#151821] px-2 py-0.5 text-[10px] text-[#9299AB] hover:border-[#3B82F6] hover:text-[#F1F3F9]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      )}

      {/* Unified Scrollable DAW Arrangement: Fixed Left Track Headers + Sticky Ruler + Horizontally Scrolling Lanes */}
      <div
        ref={lanesRef}
        onScroll={handleContainerScroll}
        className="relative isolate z-0 flex-1 min-h-0 min-w-0 w-full overflow-x-scroll overflow-y-auto overscroll-contain touch-pan-x touch-pan-y studio-scroll timeline-scroll studio-timeline-stage"
      >
        <div
          style={{ width: headerWidth + timelineWidth, minWidth: headerWidth + timelineWidth }}
          className="relative min-h-full flex flex-col"
        >
          {/* Sticky Top Row: Top-Left Header Corner + Musical Ruler */}
          <div
            data-timeline-ruler="true"
            className="sticky top-0 z-30 flex h-10 shrink-0 border-b border-[#3B82F6]/20 studio-timeline-ruler backdrop-blur-md shadow-[0_2px_12px_-4px_rgba(239,68,68,0.16)]"
          >
            {/* Fixed Top-Left Corner with 1-tap Shrink / Expand (Sleek Black Rail) */}
            <div
              style={{ width: headerWidth }}
              className={`studio-black-corner sticky left-0 z-40 flex h-full shrink-0 items-center border-r text-[10px] ${
                headersCollapsed ? 'justify-center px-1' : 'justify-between px-2 sm:px-2.5'
              }`}
            >
              {headersCollapsed ? (
                <button
                  type="button"
                  onClick={toggleHeadersCollapsed}
                  className="studio-black-control flex h-7 w-7 items-center justify-center rounded-lg border text-[#F8FAFC] hover:border-[#EF4444] transition-colors"
                  title="Expand track headers"
                  aria-label="Expand track headers"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                </button>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-[#F1F3F9] truncate">
                      Tracks <span className="text-[#646D82]">({project.tracks.length})</span>
                    </span>
                    <span
                      className="hidden sm:inline font-mono text-[#9CA6BA] tabular-nums shrink-0"
                      style={{ fontStyle: 'normal' }}
                    >
                      {project.bpm} · {project.timeSignature || '4/4'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleHeadersCollapsed}
                    className="studio-black-control flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors"
                    title="Shrink track headers"
                    aria-label="Shrink track headers"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* Musical Timeline Ruler: Bars, Beats, Seconds, Loop Region, Click/Drag Scrub */}
            <div
              onPointerDown={beginPlayheadScrub}
              style={{ width: timelineWidth }}
              className="relative flex h-full shrink-0 cursor-ew-resize select-none studio-timeline-ruler"
              title="Click or drag to reposition playhead (hold Shift for free scrub)"
            >
              {project.loopEnabled && (
                <div
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onToggleLoopRegion(0, Math.min(totalBeats, beatsPerBar * 8));
                  }}
                  className="pointer-events-none absolute top-0 h-1.5 rounded-full studio-trim-line shadow-[0_0_12px_rgba(59,130,246,0.75)]"
                  style={{
                    left: project.loopStartBeat * pixelsPerBeat,
                    width: Math.max(8, (project.loopEndBeat - project.loopStartBeat) * pixelsPerBeat),
                  }}
                />
              )}

              {Array.from({ length: totalBarsDisplay }).map((_, barIdx) => {
                const startBeat = barIdx * beatsPerBar;
                const barSec = beatsToSeconds(startBeat, project.bpm);
                const showLabel = barIdx % barLabelStep === 0;
                return (
                  <div
                    key={barIdx}
                    style={{ width: barWidthPx }}
                    className="relative flex h-full shrink-0 flex-col justify-between border-r border-[#303542]/80"
                  >
                    {showLabel && (
                      <div
                        className="flex items-center justify-between px-1.5 pt-1 font-mono leading-none tabular-nums whitespace-nowrap"
                        style={{ fontStyle: 'normal' }}
                      >
                        <span className="text-[10px] font-bold text-[#F1F3F9]">
                          {barIdx + 1}
                        </span>
                        <span className="text-[9px] text-[#646D82] ml-1.5">
                          {formatRulerSeconds(barSec)}
                        </span>
                      </div>
                    )}
                    {/* Beat & subdivision ticks */}
                    <div className="flex h-2.5 w-full items-end">
                      {Array.from({ length: beatsPerBar }).map((__, bIdx) => (
                        <div
                          key={bIdx}
                          className={`relative flex-1 h-full border-r ${
                            bIdx === beatsPerBar - 1
                              ? 'border-r-0'
                              : showBeatTicks
                                ? 'border-[#303542]/80'
                                : 'border-transparent'
                          }`}
                        >
                          {showSubBeatTicks && (
                            <div className="absolute left-1/2 bottom-0 h-1.5 w-px bg-[#262B38]" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Track Rows: Fixed Left Header + Horizontally Scrolling Clip Lane */}
          <div className="relative flex-1 pb-4">
            {project.tracks.length === 0 && (
              <div className="sticky left-0 flex w-[min(calc(100vw-1rem),32rem)] flex-col items-start px-3 py-8 sm:px-6 sm:py-12">
                <div className="w-full rounded-2xl border border-[#3B82F6]/35 studio-glass-surface p-5 sm:p-6 text-center shadow-[0_20px_48px_-14px_rgba(37,99,235,0.4)]">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#EF4444]/40 bg-gradient-to-br from-[#EF4444]/28 to-[#3B82F6]/22 text-[#F87171] shadow-[0_8px_20px_-6px_rgba(239,68,68,0.5)]">
                    <Mic className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold tracking-tight text-[#F1F3F9]">
                    Start Creating
                  </h3>
                  <p className="mt-1 text-xs text-[#9299AB]">
                    Choose what you want to do first — record vocals, drop a beat, or import audio.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => onAddTrack('vocal')}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#303542] bg-[#0B0D12] px-3 py-2.5 text-xs font-semibold text-[#F1F3F9] hover:border-[#EF4444] transition-colors"
                    >
                      <Mic className="h-4 w-4 text-[#EF4444]" />
                      <span>Record Voice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#303542] bg-[#0B0D12] px-3 py-2.5 text-xs font-semibold text-[#F1F3F9] hover:border-[#3B82F6] transition-colors"
                    >
                      <Upload className="h-4 w-4 text-[#3B82F6]" />
                      <span>Import Beat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddTrack('drum')}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#303542] bg-[#0B0D12] px-3 py-2.5 text-xs font-semibold text-[#F1F3F9] hover:border-[#EF4444] transition-colors"
                    >
                      <Drum className="h-4 w-4 text-[#F87171]" />
                      <span>Make Drums</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddTrack('synth')}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#303542] bg-[#0B0D12] px-3 py-2.5 text-xs font-semibold text-[#F1F3F9] hover:border-[#3B82F6] transition-colors"
                    >
                      <Keyboard className="h-4 w-4 text-[#60A5FA]" />
                      <span>Play Keys</span>
                    </button>
                  </div>
                  {onOpenSounds && (
                    <button
                      type="button"
                      onClick={onOpenSounds}
                      className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl studio-brand-gradient px-3 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all"
                    >
                      <Disc3 className="h-4 w-4" />
                      <span>Browse Free Beats &amp; Loops</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            {project.tracks.map((track, trackIdx) => {
              const isSelected = track.id === selectedTrackId;
              const isCollapsed = Boolean(collapsedTracks[track.id]);
              const isDropTarget = dragOverTrackId === track.id;
              const peak = metersRef.current.tracks[track.id]?.peak ?? 0;
              const h = getRowHeight(track.id);
              const isLiveRecTarget = isRecording && recordTargetTrackId === track.id;

              return (
                <div
                  key={track.id}
                  style={{ height: h }}
                  className={`flex border-b border-[#93C5FD]/10 ${
                    isSelected
                      ? 'bg-[#3B82F6]/[0.055]'
                      : trackIdx % 2 === 1
                        ? 'bg-[#EF4444]/[0.02]'
                        : 'bg-[#60A5FA]/[0.015]'
                  }`}
                >
                  {/* Sticky Left Track Header (Full or Compact 52px Sleek Black Rail) */}
                  <div
                    onClick={() => onSelectTrack(track.id)}
                    style={{ width: headerWidth, height: h }}
                    title={headersCollapsed ? track.name : undefined}
                    className={`sticky left-0 z-20 flex shrink-0 flex-col border-r cursor-pointer transition-colors ${
                      headersCollapsed
                        ? 'items-center justify-center gap-1.5 px-1 py-1.5'
                        : 'justify-between px-2.5 py-1.5'
                    } ${isSelected ? 'studio-black-rail studio-black-rail-selected' : 'studio-black-rail'}`}
                  >
                    {headersCollapsed ? (
                      <>
                        <span
                          className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#050608] ${
                            isSelected ? 'ring-2 ring-white ring-offset-1 ring-offset-[#050608]' : ''
                          }`}
                          style={{ backgroundColor: track.color }}
                        >
                          {TRACK_TYPE_ICONS[track.type]}
                        </span>
                        {!isCollapsed && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateTrack(track.id, { muted: !track.muted });
                              }}
                              className={`h-4 w-4 rounded text-[8px] font-bold leading-none transition-colors ${
                                track.muted
                                  ? 'bg-[#F59E0B] text-[#050608]'
                                  : 'studio-black-control border'
                              }`}
                              title={`Mute ${track.name}`}
                              aria-label={`Mute ${track.name}`}
                            >
                              M
                            </button>
                            {(track.type === 'vocal' || track.type === 'audio') && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(track.id, { armed: !track.armed });
                                }}
                                className={`h-4 w-4 rounded text-[8px] font-bold leading-none transition-colors ${
                                  track.armed
                                    ? 'bg-[#FF4057] text-white'
                                    : 'studio-black-control border'
                                }`}
                                title={`Arm ${track.name}`}
                                aria-label={`Arm ${track.name}`}
                              >
                                R
                              </button>
                            )}
                          </div>
                        )}
                        {!isCollapsed && (
                          <div className="studio-black-meter h-1 w-8 overflow-hidden rounded-full">
                            <div
                              className="h-full transition-all duration-75"
                              style={{
                                width: `${Math.min(100, peak * 100)}%`,
                                backgroundColor:
                                  peak > 0.95 ? '#FF4057' : peak > 0.72 ? '#F59E0B' : '#22C55E',
                              }}
                            />
                          </div>
                        )}
                      </>
                    ) : studioMode === 'simple' ? (
                      <>
                    {/* Beginner-Friendly Clean Header: 1) Name + Menu, 2) One Clear FX Button, 3) M/S/R + Volume */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#0B0D12]"
                          style={{ backgroundColor: track.color }}
                        >
                          {TRACK_TYPE_ICONS[track.type]}
                        </span>
                        <input
                          type="text"
                          value={track.name}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
                          className="w-full min-w-0 bg-transparent text-xs font-semibold text-[#F1F3F9] focus:outline-none truncate"
                          aria-label={`Track name ${track.name}`}
                        />
                      </div>

                      <div className="relative flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTrackMenuId(trackMenuId === track.id ? null : track.id);
                          }}
                          className="rounded-md p-1 text-[#646D82] hover:bg-[#0B0D12] hover:text-[#F1F3F9]"
                          aria-label={`More actions for ${track.name}`}
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>

                        {trackMenuId === track.id && (
                          <div
                            className="absolute right-0 top-7 z-50 w-48 rounded-xl border border-white/15 bg-[#0C0E14] p-2 shadow-2xl text-xs space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="px-1 text-[10px] font-medium text-[#9CA6BA]">
                              Voice &amp; Track Color
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1">
                              {TRACK_COLORS.map((col) => (
                                <button
                                  key={col}
                                  type="button"
                                  onClick={() => {
                                    onUpdateTrack(track.id, { color: col });
                                    setTrackMenuId(null);
                                  }}
                                  className={`h-4 w-4 rounded-full border border-black/40 transition-transform ${
                                    track.color.toLowerCase() === col.toLowerCase()
                                      ? 'ring-2 ring-white scale-110'
                                      : 'hover:scale-110'
                                  }`}
                                  style={{ backgroundColor: col }}
                                  aria-label={`Color ${col}`}
                                />
                              ))}
                              <label
                                className="relative flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[conic-gradient(#EF4444,#F59E0B,#10B981,#3B82F6,#A855F7,#EF4444)] hover:scale-110 transition-transform"
                                title="Custom color"
                              >
                                <input
                                  type="color"
                                  value={track.color}
                                  onChange={(e) => onUpdateTrack(track.id, { color: e.target.value })}
                                  className="sr-only"
                                  aria-label={`Custom color for ${track.name}`}
                                />
                              </label>
                            </div>
                            {onOpenTrackFx && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTrackMenuId(null);
                                  onOpenTrackFx(track);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[#F1F3F9] hover:bg-[#303542]/60"
                              >
                                <span>Choose Effects &amp; Presets</span>
                              </button>
                            )}
                            {project.tracks.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTrackMenuId(null);
                                  onDeleteTrack(track.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[#FF4057] hover:bg-[#FF4057]/15"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete Track</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Single clean Raw Voice / Effects & Preset trigger */}
                    {(track.type === 'vocal' || track.type === 'audio') && onOpenTrackFx && (() => {
                      const isRaw =
                        Boolean(track.fxAllBypassed) ||
                        track.fxPresetId === 'vox_raw_clean' ||
                        (!track.fxPresetName && !track.fxChain?.length);
                      const cleanName = track.fxPresetName
                        ? track.fxPresetName.replace(/\s*\*$/, '')
                        : '';
                      return (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTrack(track.id);
                              onOpenTrackFx(track);
                            }}
                            className={`flex h-6 min-w-0 flex-1 items-center justify-between gap-1 rounded-md border px-2 text-[10px] font-medium transition-colors ${
                              isRaw
                                ? 'studio-black-control hover:border-[#3B82F6] hover:text-white'
                                : 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#60A5FA] hover:border-[#3B82F6] hover:text-white'
                            }`}
                          >
                            <span className="truncate">
                              {isRaw ? 'Raw Voice · + Preset' : cleanName || 'Preset Active'}
                            </span>
                            <span className="shrink-0 font-semibold text-[#9CA6BA]">
                              {isRaw ? 'FX' : 'Edit'}
                            </span>
                          </button>
                          {!isRaw && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTrack(track.id, {
                                  fxAllBypassed: true,
                                  fxPresetId: 'vox_raw_clean',
                                  fxPresetName: 'Raw Voice',
                                })
                              }
                              className="studio-black-control flex h-6 shrink-0 items-center rounded-md border px-1.5 text-[9px] font-semibold hover:border-[#22C55E]/60 hover:text-[#22C55E] transition-colors"
                              title="Switch back to pure Raw Voice (No FX)"
                            >
                              Raw
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {/* Bottom Controls: Tactile M / S / R + Clean Volume */}
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { muted: !track.muted });
                          }}
                          className={`h-5.5 w-5.5 rounded text-[9px] font-bold transition-colors shrink-0 ${
                            track.muted
                              ? 'bg-[#F59E0B] text-[#050608]'
                              : 'studio-black-control border hover:text-white'
                          }`}
                          title="Mute track"
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { solo: !track.solo });
                          }}
                          className={`h-5.5 w-5.5 rounded text-[9px] font-bold transition-colors shrink-0 ${
                            track.solo
                              ? 'bg-[#22C55E] text-[#050608]'
                              : 'studio-black-control border hover:text-white'
                          }`}
                          title="Solo track"
                        >
                          S
                        </button>
                        {(track.type === 'vocal' || track.type === 'audio') && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { armed: !track.armed });
                            }}
                            className={`h-5.5 w-5.5 rounded text-[9px] font-bold transition-colors shrink-0 ${
                              track.armed
                                ? 'bg-[#FF4057] text-white'
                                : 'studio-black-control border hover:text-[#FF4057]'
                            }`}
                            title="Ready to record on this track"
                          >
                            R
                          </button>
                        )}
                        <input
                          type="range"
                          min={-36}
                          max={6}
                          step={0.5}
                          value={track.volumeDb}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { volumeDb: 0 });
                          }}
                          onChange={(e) =>
                            onUpdateTrack(track.id, { volumeDb: Number(e.target.value) })
                          }
                          className="studio-slider flex-1 min-w-[36px]"
                          aria-label={`${track.name} volume`}
                          title={`Volume: ${track.volumeDb.toFixed(1)} dB`}
                        />
                      </div>

                      <div className="studio-black-meter h-1 w-full overflow-hidden rounded-full">
                        <div
                          className="h-full transition-all duration-75"
                          style={{
                            width: `${Math.min(100, peak * 100)}%`,
                            backgroundColor: peak > 0.95 ? '#FF4057' : peak > 0.72 ? '#F59E0B' : '#22C55E',
                          }}
                        />
                      </div>
                    </div>
                      </>
                    ) : (
                      <>
                    {/* Top Row: Collapse + Color + Name + Menu */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCollapsedTracks((prev) => ({
                              ...prev,
                              [track.id]: !prev[track.id],
                            }));
                          }}
                          className="text-[#646D82] hover:text-[#F1F3F9]"
                          aria-label={isCollapsed ? 'Expand track' : 'Collapse track'}
                        >
                          {isCollapsed ? (
                            <ChevronRight className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                        <span
                          className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded text-[#0B0D12]"
                          style={{ backgroundColor: track.color }}
                        >
                          {TRACK_TYPE_ICONS[track.type]}
                        </span>
                        <input
                          type="text"
                          value={track.name}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
                          className="w-full min-w-0 bg-transparent text-[11px] font-semibold text-[#F1F3F9] focus:outline-none truncate"
                          aria-label={`Track name ${track.name}`}
                        />
                      </div>

                      <div className="relative flex items-center gap-0.5 shrink-0">
                        {automationLane !== 'off' && (track.automation?.[automationLane]?.length ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrackAutomation(track.id, automationLane, []);
                            }}
                            className="rounded px-1.5 py-0.5 text-[9px] font-medium text-[#60A5FA] hover:bg-[#3B82F6]/15"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTrackMenuId(trackMenuId === track.id ? null : track.id);
                          }}
                          className="rounded p-0.5 text-[#646D82] hover:text-[#F1F3F9]"
                          aria-label={`More actions for ${track.name}`}
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>

                        {trackMenuId === track.id && (
                          <div
                            className="absolute right-0 top-6 z-50 w-44 rounded-xl border border-white/15 bg-[#0C0E14] p-2 shadow-2xl text-xs space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="px-1 text-[10px] font-medium text-[#9CA6BA]">
                              Voice &amp; Track Color
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1">
                              {TRACK_COLORS.map((col) => (
                                <button
                                  key={col}
                                  type="button"
                                  onClick={() => {
                                    onUpdateTrack(track.id, { color: col });
                                    setTrackMenuId(null);
                                  }}
                                  className={`h-4 w-4 rounded-full border border-black/40 transition-transform ${
                                    track.color.toLowerCase() === col.toLowerCase()
                                      ? 'ring-2 ring-white scale-110'
                                      : 'hover:scale-110'
                                  }`}
                                  style={{ backgroundColor: col }}
                                  aria-label={`Color ${col}`}
                                />
                              ))}
                              <label
                                className="relative flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[conic-gradient(#EF4444,#F59E0B,#10B981,#3B82F6,#A855F7,#EF4444)] hover:scale-110 transition-transform"
                                title="Custom color"
                              >
                                <input
                                  type="color"
                                  value={track.color}
                                  onChange={(e) => onUpdateTrack(track.id, { color: e.target.value })}
                                  className="sr-only"
                                  aria-label={`Custom color for ${track.name}`}
                                />
                              </label>
                            </div>
                            {onOpenTrackFx && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTrackMenuId(null);
                                  onOpenTrackFx(track);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[#F1F3F9] hover:bg-[#303542]/60"
                              >
                                <span>Open FX Rack</span>
                              </button>
                            )}
                            {project.tracks.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTrackMenuId(null);
                                  onDeleteTrack(track.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[#FF4057] hover:bg-[#FF4057]/15"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete Track</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* FX Preset Selector */}
                    {!isCollapsed && (track.type === 'vocal' || track.type === 'audio') && (() => {
                      const builtInOptions =
                        track.type === 'vocal'
                          ? TRACK_FX_PRESETS.filter((p) => p.category === 'vocals')
                          : TRACK_FX_PRESETS;
                      const suiteOptions =
                        track.type === 'vocal'
                          ? FX_LIBRARY_PRESETS.filter(
                              (p) => p.category === 'vocals' || p.category === 'creative'
                            )
                          : FX_LIBRARY_PRESETS;
                      const myOptions =
                        track.type === 'vocal'
                          ? customPresets.filter(
                              (p) => p.category === 'vocals' || p.id === track.fxPresetId
                            )
                          : customPresets;
                      const allOptions = [...myOptions, ...suiteOptions, ...builtInOptions];
                      const activeId =
                        track.fxPresetId ??
                        (track.vocal ? `vox_${track.vocal.presetId}` : '');
                      return (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={allOptions.some((p) => p.id === activeId) ? activeId : ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const customPreset = customPresets.find((p) => p.id === val);
                              const preset = customPreset ?? allOptions.find((p) => p.id === val);
                              if (!preset) return;
                              const presetChain =
                                'fxChain' in preset && Array.isArray(preset.fxChain)
                                  ? preset.fxChain.map((s) => ({ ...s, params: { ...s.params } }))
                                  : undefined;
                              const presetMix =
                                'fxMix' in preset && typeof preset.fxMix === 'number'
                                  ? preset.fxMix
                                  : undefined;
                              const isRawPreset = preset.id === 'vox_raw_clean';
                              onSelectTrack(track.id);
                              onUpdateTrack(track.id, {
                                eq: { ...preset.eq },
                                comp: { ...preset.comp },
                                fx: { ...preset.fx },
                                fxBypass: (customPreset?.fxBypass ?? ('fxBypass' in preset && preset.fxBypass ? preset.fxBypass : undefined)) ?? {
                                  denoise: false,
                                  gate: false,
                                  eq: false,
                                  comp: false,
                                  color: false,
                                  space: false,
                                },
                                ...(customPreset?.gate ? { gate: { ...customPreset.gate } } : {}),
                                ...(customPreset?.sidechain ? { sidechain: { ...customPreset.sidechain } } : {}),
                                ...('denoiser' in preset && preset.denoiser ? { denoiser: { ...preset.denoiser } } : {}),
                                fxChain: isRawPreset ? [] : (presetChain ?? []),
                                fxMix: presetMix ?? 1,
                                fxAllBypassed: isRawPreset,
                                reverbSend: preset.reverbSend,
                                delaySend: preset.delaySend,
                                fxPresetId: preset.id,
                                fxPresetName: isRawPreset ? 'Raw Voice' : preset.name,
                                ...(track.type === 'vocal' && preset.vocal
                                  ? {
                                      vocal: {
                                        ...preset.vocal,
                                        ...(preset.vocal.autoPitch
                                          ? { autoPitch: { ...preset.vocal.autoPitch } }
                                          : {}),
                                      },
                                    }
                                  : {}),
                              });
                              pushRecentFxPresetId(preset.id);
                            }}
                            className="studio-black-control h-5 min-w-0 flex-1 rounded-md border px-1.5 text-[10px] text-[#60A5FA] focus:border-[#3B82F6] focus:outline-none truncate"
                            aria-label={`FX preset for ${track.name}`}
                          >
                            <option value="" disabled>
                              {track.fxPresetName || 'Select FX preset'}
                            </option>
                            {myOptions.length > 0 && (
                              <optgroup label="My Presets" className="bg-[#0B0D12] text-[#60A5FA]">
                                {myOptions.map((p) => (
                                  <option key={p.id} value={p.id} className="bg-[#0B0D12] text-[#F1F3F9]">
                                    {p.name}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label="FX Suite Presets" className="bg-[#0B0D12] text-[#F87171]">
                              {suiteOptions.map((p) => (
                                <option key={p.id} value={p.id} className="bg-[#0B0D12] text-[#F1F3F9]">
                                  {p.name}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Classic Presets" className="bg-[#0B0D12] text-[#9299AB]">
                              {builtInOptions.map((p) => (
                                <option key={p.id} value={p.id} className="bg-[#0B0D12] text-[#F1F3F9]">
                                  {p.name}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                          {onOpenTrackFx && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectTrack(track.id);
                                onOpenTrackFx(track);
                              }}
                              className="studio-black-control h-5 shrink-0 rounded-md border px-1.5 text-[9px] font-semibold hover:border-[#3B82F6] hover:text-[#60A5FA]"
                            >
                              FX
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {/* Bottom Controls: M / S / R + Volume + Pan */}
                    {!isCollapsed && (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { muted: !track.muted });
                            }}
                            className={`h-5 w-5 rounded text-[9px] font-bold transition-colors shrink-0 ${
                              track.muted
                                ? 'bg-[#F59E0B] text-[#050608]'
                                : 'studio-black-control border hover:text-white'
                            }`}
                            title="Mute track"
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { solo: !track.solo });
                            }}
                            className={`h-5 w-5 rounded text-[9px] font-bold transition-colors shrink-0 ${
                              track.solo
                                ? 'bg-[#22C55E] text-[#050608]'
                                : 'studio-black-control border hover:text-white'
                            }`}
                            title="Solo track"
                          >
                            S
                          </button>
                          {(track.type === 'vocal' || track.type === 'audio') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateTrack(track.id, { armed: !track.armed });
                              }}
                              className={`h-5 w-5 rounded text-[9px] font-bold transition-colors shrink-0 ${
                                track.armed
                                  ? 'bg-[#FF4057] text-white'
                                  : 'studio-black-control border hover:text-[#FF4057]'
                              }`}
                              title="Arm track for recording"
                            >
                              R
                            </button>
                          )}

                          <input
                            type="range"
                            min={-36}
                            max={6}
                            step={0.5}
                            value={track.volumeDb}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { volumeDb: 0 });
                            }}
                            onChange={(e) =>
                              onUpdateTrack(track.id, { volumeDb: Number(e.target.value) })
                            }
                            className="studio-slider flex-1 min-w-[32px]"
                            aria-label={`${track.name} volume`}
                            title={`Volume: ${track.volumeDb.toFixed(1)} dB (double-click to reset)`}
                          />

                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.05}
                            value={track.pan}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { pan: 0 });
                            }}
                            onChange={(e) =>
                              onUpdateTrack(track.id, { pan: Number(e.target.value) })
                            }
                            className="hidden sm:block studio-slider studio-slider-cyan w-11 shrink-0"
                            aria-label={`${track.name} pan`}
                            title={`Pan: ${
                              track.pan === 0
                                ? 'Center'
                                : track.pan < 0
                                  ? `${Math.round(Math.abs(track.pan) * 100)}% L`
                                  : `${Math.round(track.pan * 100)}% R`
                            } (double-click to center)`}
                          />
                        </div>

                        <div className="studio-black-meter h-1 w-full overflow-hidden rounded-full">
                          <div
                            className="h-full transition-all duration-75"
                            style={{
                              width: `${Math.min(100, peak * 100)}%`,
                              backgroundColor: peak > 0.95 ? '#FF4057' : peak > 0.72 ? '#F59E0B' : '#22C55E',
                            }}
                          />
                        </div>
                      </div>
                    )}
                      </>
                    )}
                  </div>

                  {/* Scrolling Track Clip Lane */}
                  <div
                    ref={(el) => {
                      laneRefs.current[track.id] = el;
                    }}
                    style={{ width: timelineWidth, height: h }}
                    onPointerDown={beginLanePan}
                    onClick={() => onSelectTrack(track.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverTrackId(track.id);
                    }}
                    onDragLeave={() => setDragOverTrackId(null)}
                    onDrop={(e) => void handleTrackDrop(e, track.id)}
                    className={`relative shrink-0 transition-colors ${
                      automationLane === 'off' ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${isDropTarget ? 'bg-[#3B82F6]/12' : ''}`}
                  >
                    {/* Musical Grid Lines */}
                    <div className="pointer-events-none absolute inset-0 flex">
                      {Array.from({ length: totalBarsDisplay }).map((_, barIdx) => (
                        <div
                          key={barIdx}
                          style={{ width: barWidthPx }}
                          className="h-full shrink-0 border-r border-[#93C5FD]/12 flex"
                        >
                          {showBeatTicks &&
                            Array.from({ length: beatsPerBar }).map((__, beatIdx) => (
                              <div
                                key={beatIdx}
                                className="flex-1 border-r border-[#93C5FD]/[0.05] last:border-r-0"
                              />
                            ))}
                        </div>
                      ))}
                    </div>

                    {/* Empty Track Cue */}
                    {track.clips.length === 0 && !isLiveRecTarget && !isCollapsed && (
                      <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center gap-1.5 text-[11px] text-[#646D82]">
                        <Disc3 className="h-3.5 w-3.5" />
                        <span>
                          {track.type === 'vocal'
                            ? 'Arm R and press Record to capture vocals'
                            : track.type === 'audio'
                              ? 'Drop a loop or audio file here'
                              : track.type === 'drum'
                                ? 'Open Beat Maker to program a drum groove'
                                : 'Open Instruments or Chords to add notes'}
                        </span>
                      </div>
                    )}

                    {/* Real Clips */}
                    {track.clips.map((clip) => {
                      const isClipSelected = clip.id === selectedClipId;
                      const clipDurSec = beatsToSeconds(clip.durationBeats, project.bpm);
                      const clipWidthPx = Math.max(22, clip.durationBeats * pixelsPerBeat);
                      const headerTextColor = getClipHeaderTextColor(clip.color);
                      return (
                        <div
                          key={clip.id}
                          onPointerDown={(e) => beginClipMove(e, track, clip)}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onDoubleClickClip(track, clip);
                          }}
                          style={{
                            left: clip.startBeat * pixelsPerBeat,
                            width: clipWidthPx,
                            background: `linear-gradient(180deg, ${clip.color}30 0%, rgba(5, 8, 18, 0.58) 100%)`,
                            borderColor: isClipSelected ? '#FFFFFF' : `${clip.color}CC`,
                            boxShadow: isClipSelected
                              ? `0 0 0 1.5px ${clip.color}, 0 8px 22px -6px ${clip.color}88`
                              : 'inset 0 1px 0 rgba(255,255,255,0.16), 0 4px 12px -4px rgba(4,10,28,0.45)',
                          }}
                          className="group absolute top-1 bottom-1 flex flex-col overflow-hidden rounded-xl border select-none cursor-grab active:cursor-grabbing"
                        >
                          <div
                            className="flex h-4.5 shrink-0 items-center justify-between gap-1.5 px-2 text-[10px] font-semibold"
                            style={{
                              backgroundColor: `${clip.color}B8`,
                              color: headerTextColor,
                            }}
                          >
                            <span className="truncate">{clip.name}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {clipWidthPx >= 56 && (
                                <label
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  className="relative flex h-3 w-3 cursor-pointer items-center justify-center rounded-full border border-white/70 shadow-xs opacity-80 group-hover:opacity-100 hover:scale-125 transition-transform"
                                  style={{ backgroundColor: clip.color }}
                                  title="Change recorded voice color"
                                >
                                  <input
                                    type="color"
                                    value={clip.color}
                                    onChange={(e) =>
                                      onUpdateClip(track.id, clip.id, { color: e.target.value })
                                    }
                                    className="sr-only"
                                    aria-label={`Change color of ${clip.name}`}
                                  />
                                </label>
                              )}
                              {clipWidthPx >= 92 && (
                                <span
                                  className="shrink-0 font-mono text-[9px] opacity-85 tabular-nums"
                                  style={{ fontStyle: 'normal' }}
                                >
                                  {formatClipDuration(clipDurSec)}
                                </span>
                              )}
                            </div>
                          </div>
                          {!isCollapsed && (
                            <div className="flex-1 min-h-0 px-0.5 py-0.5">
                              {renderClipPreview(clip, clipWidthPx)}
                            </div>
                          )}
                          {/* Left Trim Handle */}
                          <div
                            onPointerDown={(e) => beginClipTrimLeft(e, track.id, clip)}
                            className="absolute left-0 top-0 bottom-0 w-3 sm:w-2 cursor-ew-resize touch-none hover:bg-[#3B82F6]/70"
                            title="Drag to trim clip start"
                          />
                          {/* Right Trim Handle */}
                          <div
                            onPointerDown={(e) => beginClipResize(e, track.id, clip)}
                            className="absolute right-0 top-0 bottom-0 w-3.5 sm:w-2.5 cursor-ew-resize touch-none hover:bg-[#EF4444]/70"
                            title="Drag to trim clip end"
                          />
                        </div>
                      );
                    })}

                    {/* Live Real-Time Recording Waveform Clip */}
                    {isLiveRecTarget && currentBeat >= recordStartBeat && (() => {
                      const recDurBeats = Math.max(0.25, currentBeat - recordStartBeat);
                      const recSec = beatsToSeconds(recDurBeats, project.bpm);
                      const recWidthPx = Math.max(12, recDurBeats * pixelsPerBeat);
                      return (
                        <div
                          style={{
                            left: recordStartBeat * pixelsPerBeat,
                            width: recWidthPx,
                          }}
                          className="pointer-events-none absolute top-1 bottom-1 flex flex-col overflow-hidden rounded-lg border border-[#EF4444] bg-[#EF4444]/25 shadow-[0_0_16px_rgba(239,68,68,0.35)]"
                        >
                          <div className="flex h-4.5 shrink-0 items-center justify-between bg-[#EF4444]/75 px-2 text-[9px] font-bold text-white">
                            <span className="truncate">● Recording…</span>
                            <span className="font-mono tabular-nums" style={{ fontStyle: 'normal' }}>
                              {formatClipDuration(recSec)}
                            </span>
                          </div>
                          {!isCollapsed && (
                            <div className="flex-1 min-h-0 px-0.5 py-0.5 overflow-hidden">
                              <WaveformLines
                                peaks={liveRecPeaks}
                                widthPx={recWidthPx}
                                color={track.color}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Automation Curve Overlay */}
                    {automationLane !== 'off' && !isCollapsed && (() => {
                      const lane = automationLane;
                      const points = [...(track.automation?.[lane] ?? [])].sort((a, b) => a.beat - b.beat);
                      const strokeColor = lane === 'pan' ? '#EF4444' : '#3B82F6';
                      const defaultVal = lane === 'pan' ? track.pan : track.volumeDb;
                      const defaultY = valueToLaneY(defaultVal, lane, h);
                      const linePath =
                        points.length > 0
                          ? [
                              `0,${valueToLaneY(points[0].value, lane, h)}`,
                              ...points.map((p) => `${p.beat * pixelsPerBeat},${valueToLaneY(p.value, lane, h)}`),
                              `${timelineWidth},${valueToLaneY(points[points.length - 1].value, lane, h)}`,
                            ].join(' ')
                          : `0,${defaultY} ${timelineWidth},${defaultY}`;

                      return (
                        <svg
                          width={timelineWidth}
                          height={h}
                          onPointerDown={(e) => handleAutomationLanePointerDown(e, track, lane, h)}
                          className="absolute inset-0 z-10 cursor-crosshair select-none"
                          style={{ backgroundColor: 'var(--eq-scrim)' }}
                        >
                          <line
                            x1={0}
                            x2={timelineWidth}
                            y1={valueToLaneY(0, lane, h)}
                            y2={valueToLaneY(0, lane, h)}
                            stroke="var(--border-subtle)"
                            strokeWidth={1}
                            strokeDasharray="4 4"
                          />
                          <polyline
                            points={linePath}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={points.length > 0 ? 2 : 1.25}
                            strokeOpacity={points.length > 0 ? 0.95 : 0.45}
                          />
                          {points.map((pt) => {
                            const cx = pt.beat * pixelsPerBeat;
                            const cy = valueToLaneY(pt.value, lane, h);
                            return (
                              <circle
                                key={pt.id}
                                cx={cx}
                                cy={cy}
                                r={4.5}
                                fill="var(--bg-app)"
                                stroke={strokeColor}
                                strokeWidth={2}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) =>
                                  beginAutomationPointDrag(
                                    e,
                                    track,
                                    lane,
                                    pt,
                                    e.currentTarget.ownerSVGElement,
                                    h
                                  )
                                }
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrackAutomation(
                                    track.id,
                                    lane,
                                    points.filter((p) => p.id !== pt.id)
                                  );
                                }}
                              >
                                <title>
                                  {lane === 'volume'
                                    ? `${pt.value > 0 ? '+' : ''}${pt.value.toFixed(1)} dB`
                                    : pt.value === 0
                                      ? 'Center'
                                      : pt.value < 0
                                        ? `${Math.round(Math.abs(pt.value) * 100)}% L`
                                        : `${Math.round(pt.value * 100)}% R`}{' '}
                                  @ Beat {pt.beat.toFixed(1)} (double-click to remove)
                                </title>
                              </circle>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Continuous Moving Vertical Red Playhead (spans ruler + all tracks, draggable cap) */}
          <div
            ref={playheadRef}
            style={{
              left: headerWidth,
              transform: `translate3d(${currentBeat * pixelsPerBeat}px, 0, 0)`,
            }}
            className="pointer-events-none absolute top-0 bottom-0 z-35 w-[1.5px] bg-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.65)] will-change-transform"
          >
            <div
              onPointerDown={beginPlayheadScrub}
              className="pointer-events-auto absolute -left-[6px] top-0 h-3.5 w-[13px] cursor-ew-resize bg-[#EF4444] [clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)] shadow-md"
              title="Drag to scrub playhead"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
