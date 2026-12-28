import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Command,
  Disc3,
  Download,
  Drum,
  FolderOpen,
  GripHorizontal,
  Home,
  Keyboard,
  Menu,
  Mic,
  Mic2,
  Moon,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import {
  AppSettings,
  AudioClipData,
  AutomationPoint,
  BottomDockTab,
  ChordSuggestionProgression,
  Clip,
  DrumClipData,
  EngineMeters,
  LoopItem,
  MasterSettings,
  MidiNote,
  Project,
  RootKey,
  SYNTH_PRESETS,
  ScaleType,
  StudioNavSection,
  SynthSettings,
  Track,
  TrackType,
} from './types/studio';
import {
  computeWaveformPeaks,
  deleteProject,
  downloadProjectJson,
  getAsset,
  listProjects,
  saveAsset,
  saveProject,
} from './lib/storage';
import {
  NewProjectConfig,
  TemplateId,
  buildPresetDrumClip,
  createProjectWithConfig,
  createTrack,
} from './lib/projectTemplates';
import { renderLoopToBuffer } from './lib/loopGenerator';
import { encodeAudioBufferToWav } from './lib/wavExporter';
import { applyOfflinePitchCorrection, reverseAudioBuffer } from './lib/pitchCorrector';
import { generateId, getBeatsPerBar, secondsToBeats } from './lib/musicTheory';
import { audioEngine } from './lib/audioEngine';
import {
  MasterLibraryPreset,
  PresetDrawerCategory,
  SynthTonePreset,
  TrackFxPreset,
} from './lib/presetLibrary';
import { EnhancedFxPreset } from './types/fx';
import { pushRecentFxPresetId } from './lib/fxPresetsCatalog';
import {
  CustomTrackFxPreset,
  addCustomPreset,
  createCustomPresetFromTrack,
  duplicateCustomPreset,
  exportCustomPresetsFile,
  importCustomPresetsFile,
  loadCustomPresets,
  removeCustomPreset,
  updateCustomPreset,
} from './lib/customPresets';
import { AppSidebar } from './components/AppSidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { FloatingTransport } from './components/FloatingTransport';
import { CommandPalette, PaletteAction } from './components/CommandPalette';
import { NewProjectModal } from './components/NewProjectModal';
import { ProjectHub } from './components/ProjectHub';
import { TransportBar } from './components/TransportBar';
import { TimelineView } from './components/TimelineView';
import { TrackInspector } from './components/TrackInspector';
import { LoopLibraryDrawer } from './components/LoopLibraryDrawer';
import { PresetLibraryDrawer } from './components/PresetLibraryDrawer';
import { MixerConsole } from './components/MixerConsole';
import { DrumSequencer } from './components/DrumSequencer';
import { PianoRollSynth } from './components/PianoRollSynth';
import { VocalChainPanel } from './components/VocalChainPanel';
import { MasteringWorkspace } from './components/MasteringWorkspace';
import { SettingsView } from './components/SettingsView';
import { SavePresetModal } from './components/SavePresetModal';
import { SmartMasterModal } from './components/SmartMasterModal';
import { ChordSuggesterModal } from './components/ChordSuggesterModal';
import { ExportModal } from './components/ExportModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StemlineLogo } from './components/StemlineLogo';
import { SplashIntro } from './components/SplashIntro';
import { SectionIntro } from './components/SectionIntro';
import { LyricsPad } from './components/LyricsPad';

const SETTINGS_STORAGE_KEY = 'stemline.settings.v1';
const SIDEBAR_COLLAPSED_KEY = 'stemline.sidebar.collapsed.v1';

const DEFAULT_SETTINGS: AppSettings = {
  preferredInputDeviceId: '',
  preferredOutputDeviceId: '',
  defaultBpm: 120,
  defaultRootKey: 'C',
  defaultScale: 'minor',
  performanceMode: false,
  reducedMotion: false,
  highContrast: false,
  theme: 'dark',
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const INITIAL_METERS: EngineMeters = {
  tracks: {},
  masterLeft: 0,
  masterRight: 0,
  masterPeakDb: -60,
  masterRmsDb: -60,
  estimatedLufs: -60,
  spectrum: null,
  micLevel: 0,
  detectedFreq: null,
  detectedNote: null,
  targetNote: null,
  centsOff: 0,
};

interface ToastMessage {
  id: string;
  text: string;
  kind: 'info' | 'error';
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [activeSection, setActiveSection] = useState<StudioNavSection>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');

  const [historyPast, setHistoryPast] = useState<Project[]>([]);
  const [historyFuture, setHistoryFuture] = useState<Project[]>([]);

  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [dockTab, setDockTab] = useState<BottomDockTab>('mixer');
  const [dockExpanded, setDockExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [dockHeight, setDockHeight] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 250 : 320
  );

  const [showInspector, setShowInspector] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showLoopDrawer, setShowLoopDrawer] = useState(false);
  const [showPresetDrawer, setShowPresetDrawer] = useState(false);
  const [presetCategory, setPresetCategory] = useState<PresetDrawerCategory>('all');
  const [customPresets, setCustomPresets] = useState<CustomTrackFxPreset[]>(() =>
    loadCustomPresets()
  );
  const [savePresetModal, setSavePresetModal] = useState<{
    track: Track;
    editing: CustomTrackFxPreset | null;
  } | null>(null);

  const [newProjectModal, setNewProjectModal] = useState<{
    open: boolean;
    initialTemplate: TemplateId;
    targetSection: StudioNavSection;
  }>({ open: false, initialTemplate: 'blank', targetSection: 'studio' });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [showSmartMaster, setShowSmartMaster] = useState(false);
  const [showChordSuggester, setShowChordSuggester] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showLyricsModal, setShowLyricsModal] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [clipClipboard, setClipClipboard] = useState<{ clip: Clip; sourceTrackType: TrackType } | null>(null);
  const [recordStartBeatState, setRecordStartBeatState] = useState(0);
  const [recordTargetTrackIdState, setRecordTargetTrackIdState] = useState<string | null>(null);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [sectionIntro, setSectionIntro] = useState<StudioNavSection | null>(null);
  const prevSectionRef = useRef<StudioNavSection>('home');

  // Trigger a 5-second section opening animation on every real section switch
  useEffect(() => {
    if (prevSectionRef.current === activeSection) return;
    prevSectionRef.current = activeSection;
    if (!showSplash) {
      setSectionIntro(activeSection);
    }
  }, [activeSection, showSplash]);

  const metersRef = useRef<EngineMeters>(INITIAL_METERS);
  const recordStartBeatRef = useRef<number>(0);
  const recordTargetTrackIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ id: generateId('toast'), text, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), kind === 'error' ? 4500 : 2800);
  }, []);

  // Apply reduced motion / performance mode & persist settings
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
    const root = document.documentElement;
    const isLight = settings.theme === 'light';
    root.classList.toggle('light', isLight);
    root.classList.toggle('dark', !isLight);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isLight ? '#F3F5FA' : '#0B0D12');
    }
    if (settings.performanceMode || settings.reducedMotion) {
      root.classList.add('perf-reduced');
    } else {
      root.classList.remove('perf-reduced');
    }
    if (settings.preferredInputDeviceId) {
      audioEngine.setSelectedInputDeviceId(settings.preferredInputDeviceId);
    }
    if (settings.preferredOutputDeviceId) {
      void audioEngine.setOutputDeviceId(settings.preferredOutputDeviceId);
    }
  }, [settings]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const currentTheme: 'dark' | 'light' = settings.theme === 'light' ? 'light' : 'dark';

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  }, []);

  const handleToggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  // Load saved local sessions from IndexedDB on boot
  useEffect(() => {
    listProjects()
      .then((list) => setProjects(list))
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Local storage unavailable.', 'error');
      });
  }, [showToast]);

  // Sync project audio graph & debounced IndexedDB persistence
  useEffect(() => {
    if (!activeProject) return;
    audioEngine.syncProject(activeProject);
    setSaveStatus('saving');

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveProject(activeProject).then(() => {
        setSaveStatus('saved');
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === activeProject.id);
          const next = exists
            ? prev.map((p) => (p.id === activeProject.id ? activeProject : p))
            : [activeProject, ...prev];
          return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
        });
      });
    }, 450);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [activeProject]);

  // Subscribe to transport beat clock
  useEffect(() => {
    return audioEngine.onBeatChange((b) => setCurrentBeat(b));
  }, []);

  // High-frequency metering loop (outside React state)
  useEffect(() => {
    let raf = 0;
    const poll = () => {
      metersRef.current = audioEngine.getMeters(
        activeProject?.rootKey ?? 'C',
        activeProject?.scale ?? 'minor'
      );
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [activeProject?.rootKey, activeProject?.scale]);

  const mutateProject = useCallback((updater: (prev: Project) => Project, recordUndo = true) => {
    setActiveProject((prev) => {
      if (!prev) return prev;
      const next = { ...updater(prev), updatedAt: Date.now() };
      if (recordUndo) {
        setHistoryPast((past) => [...past.slice(-24), prev]);
        setHistoryFuture([]);
      }
      return next;
    });
  }, []);

  const hydrateProjectAssets = useCallback(async (project: Project) => {
    const assetIds = new Set<string>();
    project.tracks.forEach((t) =>
      t.clips.forEach((c) => {
        if (c.type === 'audio' && c.audio?.assetId) assetIds.add(c.audio.assetId);
        if (c.type === 'audio' && c.audio?.originalAssetId) assetIds.add(c.audio.originalAssetId);
      })
    );
    for (const id of assetIds) {
      if (audioEngine.getAssetBuffer(id)) continue;
      try {
        const record = await getAsset(id);
        if (record?.blob) {
          const decoded = await audioEngine.decodeBlob(record.blob);
          audioEngine.setAssetBuffer(id, decoded);
        }
      } catch {
        // Skip unreadable asset gracefully
      }
    }
  }, []);

  const openProject = useCallback(
    async (project: Project, targetSection: StudioNavSection = 'studio') => {
      audioEngine.stop();
      setIsPlaying(false);
      setIsRecording(false);
      setCurrentBeat(0);
      setHistoryPast([]);
      setHistoryFuture([]);
      setActiveProject(project);
      setSelectedTrackId(project.tracks[0]?.id ?? null);
      const firstClip = project.tracks.flatMap((t) => t.clips)[0];
      setSelectedClipId(firstClip?.id ?? null);
      setActiveSection(targetSection);
      await hydrateProjectAssets(project);
    },
    [hydrateProjectAssets]
  );

  const importAudioIntoProject = useCallback(
    async (project: Project, file: File, trackId?: string, startBeat = 0): Promise<Project> => {
      const buffer = await audioEngine.decodeBlob(file);
      const assetId = generateId('imp');
      const peakCount = Math.min(640, Math.max(160, Math.round(buffer.duration * 2.5)));
      const peaks = computeWaveformPeaks(buffer, peakCount);
      await saveAsset({
        id: assetId,
        name: file.name,
        source: 'import',
        mimeType: file.type || 'audio/wav',
        blob: file,
        duration: buffer.duration,
        sampleRate: buffer.sampleRate,
        peaks,
        createdAt: Date.now(),
      });
      audioEngine.setAssetBuffer(assetId, buffer);

      const bpb = getBeatsPerBar(project.timeSignature);
      const durationBeats = Math.max(1, secondsToBeats(buffer.duration, project.bpm));
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const clip: Clip = {
        id: generateId('clip'),
        name: cleanName,
        type: 'audio',
        startBeat,
        durationBeats,
        color: '#3B82F6',
        audio: {
          assetId,
          offsetBeats: 0,
          gain: 1,
          playbackRate: 1,
          fadeIn: 0,
          fadeOut: 0,
          peaks,
        },
      };

      const targetTrack =
        project.tracks.find((t) => t.id === trackId && (t.type === 'audio' || t.type === 'vocal')) ??
        project.tracks.find((t) => t.type === 'audio');
      const requiredBars = Math.ceil((startBeat + durationBeats) / bpb) + 8;

      let updated: Project;
      if (targetTrack) {
        updated = {
          ...project,
          totalBars: Math.max(project.totalBars, requiredBars),
          tracks: project.tracks.map((t) =>
            t.id === targetTrack.id ? { ...t, clips: [...t.clips, clip] } : t
          ),
          updatedAt: Date.now(),
        };
        setSelectedTrackId(targetTrack.id);
      } else {
        const newTrack = { ...createTrack('audio', cleanName, project.tracks.length), clips: [clip] };
        updated = {
          ...project,
          totalBars: Math.max(project.totalBars, requiredBars),
          tracks: [...project.tracks, newTrack],
          updatedAt: Date.now(),
        };
        setSelectedTrackId(newTrack.id);
      }
      setSelectedClipId(clip.id);
      return updated;
    },
    []
  );

  const handleCreateProjectWithConfig = useCallback(
    async (
      templateId: TemplateId,
      config: NewProjectConfig,
      instrumentalFile?: File,
      targetSection: StudioNavSection = 'studio'
    ) => {
      let prj = createProjectWithConfig(templateId, config);
      if (instrumentalFile) {
        try {
          prj = await importAudioIntoProject(prj, instrumentalFile);
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Unable to decode selected audio file.',
            'error'
          );
        }
      }
      await saveProject(prj);
      setProjects((prev) => [prj, ...prev]);
      setNewProjectModal((m) => ({ ...m, open: false }));
      await openProject(prj, targetSection);
      showToast(`Created "${prj.name}"`);
    },
    [importAudioIntoProject, openProject, showToast]
  );

  const handleQuickStartAction = useCallback(
    (templateId: TemplateId, targetSection: StudioNavSection) => {
      void handleCreateProjectWithConfig(
        templateId,
        {
          bpm: templateId === 'blank' ? settings.defaultBpm : undefined,
          rootKey: templateId === 'blank' ? settings.defaultRootKey : undefined,
          scale: templateId === 'blank' ? settings.defaultScale : undefined,
        },
        undefined,
        targetSection
      );
    },
    [handleCreateProjectWithConfig, settings.defaultBpm, settings.defaultRootKey, settings.defaultScale]
  );

  const handleImportAudioNewProject = useCallback(
    async (file: File) => {
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Instrumental Session';
      await handleCreateProjectWithConfig(
        'import_instrumental',
        {
          name: cleanName,
          bpm: settings.defaultBpm,
          rootKey: settings.defaultRootKey,
          scale: settings.defaultScale,
        },
        file,
        'studio'
      );
    },
    [handleCreateProjectWithConfig, settings.defaultBpm, settings.defaultRootKey, settings.defaultScale]
  );

  const handleDeleteProject = useCallback(
    async (id: string) => {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeProject?.id === id) {
        audioEngine.stop();
        setIsPlaying(false);
        setActiveProject(null);
        setActiveSection('home');
      }
      showToast('Session deleted from this device.');
    },
    [activeProject?.id, showToast]
  );

  const handleRenameProjectById = useCallback(
    async (projectId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      if (activeProject?.id === projectId) {
        mutateProject((p) => ({ ...p, name: trimmed }), false);
      }
      const target = projects.find((p) => p.id === projectId);
      if (target) {
        const updated = { ...target, name: trimmed, updatedAt: Date.now() };
        await saveProject(updated);
        setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
        showToast(`Renamed to "${trimmed}".`);
      }
    },
    [activeProject?.id, mutateProject, projects, showToast]
  );

  const handleDuplicateProject = useCallback(
    async (project: Project) => {
      const copy: Project = {
        ...project,
        id: generateId('prj'),
        name: `${project.name} (Copy)`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tracks: project.tracks.map((t) => ({
          ...t,
          id: generateId('trk'),
          clips: t.clips.map((c) => ({ ...c, id: generateId('clip') })),
        })),
      };
      await saveProject(copy);
      setProjects((prev) => [copy, ...prev]);
      showToast(`Duplicated "${project.name}".`);
    },
    [showToast]
  );

  const handleToggleFavoriteProject = useCallback(
    async (projectId: string) => {
      const target = projects.find((p) => p.id === projectId);
      if (!target) return;
      const nextFav = !target.favorite;
      const updated = { ...target, favorite: nextFav };
      await saveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
      if (activeProject?.id === projectId) {
        setActiveProject((prev) => (prev ? { ...prev, favorite: nextFav } : prev));
      }
    },
    [activeProject?.id, projects]
  );

  const handlePreviewProject = useCallback(
    async (project: Project) => {
      if (activeProject?.id === project.id && isPlaying) {
        audioEngine.stop();
        setIsPlaying(false);
        return;
      }
      audioEngine.stop();
      setActiveProject(project);
      await hydrateProjectAssets(project);
      audioEngine.syncProject(project);
      audioEngine.seekToBeat(0);
      await audioEngine.play(0);
      setIsPlaying(true);
    },
    [activeProject?.id, hydrateProjectAssets, isPlaying]
  );

  const handleImportProjectFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as Project;
        if (!parsed?.id || !Array.isArray(parsed.tracks)) {
          throw new Error('This file is not a valid DOVEXIO project backup.');
        }
        const imported: Project = { ...parsed, id: generateId('prj'), updatedAt: Date.now() };
        await saveProject(imported);
        setProjects((prev) => [imported, ...prev]);
        await openProject(imported);
        showToast(`Imported "${imported.name}"`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to import backup file.', 'error');
      }
    },
    [openProject, showToast]
  );

  const handleTogglePlay = useCallback(async () => {
    if (!activeProject) return;
    if (audioEngine.getIsPlaying()) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      await audioEngine.play();
      setIsPlaying(true);
    }
  }, [activeProject]);

  const handleStop = useCallback(() => {
    audioEngine.stop();
    setIsPlaying(false);
    setCountInBeat(null);
  }, []);

  const handleToggleRecord = useCallback(async () => {
    if (!activeProject) return;

    if (isRecording) {
      try {
        const res = await audioEngine.stopRecording();
        audioEngine.pause();
        setIsPlaying(false);
        setIsRecording(false);
        if (!res) return;

        const targetId = recordTargetTrackIdRef.current ?? activeProject.tracks[0]?.id;
        if (!targetId) return;

        const assetId = generateId('rec');
        const peakCount = Math.min(640, Math.max(140, Math.round(res.buffer.duration * 3.5)));
        const peaks = computeWaveformPeaks(res.buffer, peakCount);
        await saveAsset({
          id: assetId,
          name: 'Vocal Take',
          source: 'recording',
          mimeType: res.blob.type || 'audio/wav',
          blob: res.blob,
          duration: res.buffer.duration,
          sampleRate: res.buffer.sampleRate,
          peaks,
          createdAt: Date.now(),
        });
        audioEngine.setAssetBuffer(assetId, res.buffer);

        const bpb = getBeatsPerBar(activeProject.timeSignature);
        const durBeats = Math.max(0.5, secondsToBeats(res.buffer.duration, activeProject.bpm));
        mutateProject((prev) => ({
          ...prev,
          totalBars: Math.max(
            prev.totalBars,
            Math.ceil((recordStartBeatRef.current + durBeats) / bpb) + 8
          ),
          tracks: prev.tracks.map((t) =>
            t.id !== targetId
              ? t
              : {
                  ...t,
                  clips: [
                    ...t.clips,
                    {
                      id: generateId('clip'),
                      name: `Take ${t.clips.length + 1}`,
                      type: 'audio',
                      startBeat: recordStartBeatRef.current,
                      durationBeats: durBeats,
                      color: t.color,
                      audio: {
                        assetId,
                        offsetBeats: 0,
                        gain: 1,
                        playbackRate: 1,
                        fadeIn: 0.05,
                        fadeOut: 0.05,
                        peaks,
                      },
                    },
                  ],
                }
          ),
        }));
        setRecordTargetTrackIdState(null);
        showToast('Recording saved to timeline.');
      } catch (err) {
        setIsRecording(false);
        setRecordTargetTrackIdState(null);
        showToast(err instanceof Error ? err.message : 'Recording stopped with an error.', 'error');
      }
      return;
    }

    let targetTrack =
      activeProject.tracks.find((t) => t.armed && (t.type === 'vocal' || t.type === 'audio')) ??
      activeProject.tracks.find(
        (t) => t.id === selectedTrackId && (t.type === 'vocal' || t.type === 'audio')
      ) ??
      activeProject.tracks.find((t) => t.type === 'vocal' || t.type === 'audio');

    if (!targetTrack) {
      const created = createTrack('vocal', 'Lead Vocal', 1);
      mutateProject((prev) => ({ ...prev, tracks: [created, ...prev.tracks] }));
      targetTrack = created;
      setSelectedTrackId(created.id);
    }

    try {
      await audioEngine.enableMicrophone(
        targetTrack.id,
        settings.preferredInputDeviceId || undefined
      );
      recordTargetTrackIdRef.current = targetTrack.id;
      setRecordTargetTrackIdState(targetTrack.id);

      if (activeProject.countInEnabled) {
        const beatMs = (60 / activeProject.bpm) * 1000;
        for (let i = 4; i >= 1; i--) {
          setCountInBeat(i);
          await new Promise((r) => window.setTimeout(r, beatMs));
        }
        setCountInBeat(null);
      }

      const startBeat = audioEngine.getCurrentBeat();
      recordStartBeatRef.current = startBeat;
      setRecordStartBeatState(startBeat);
      setFollowPlayhead(true);
      await audioEngine.startRecording(targetTrack.id);
      await audioEngine.play();
      setIsPlaying(true);
      setIsRecording(true);
      setShowInspector(false);
      showToast(`Recording on "${targetTrack.name}"`);
    } catch (err) {
      setCountInBeat(null);
      showToast(
        err instanceof Error
          ? err.message
          : 'Microphone access denied. Allow mic permissions to record.',
        'error'
      );
    }
  }, [
    activeProject,
    isRecording,
    mutateProject,
    selectedTrackId,
    settings.preferredInputDeviceId,
    showToast,
  ]);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0 || !activeProject) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((f) => [activeProject, ...f.slice(0, 24)]);
      setActiveProject(previous);
      return past.slice(0, -1);
    });
  }, [activeProject]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0 || !activeProject) return future;
      const next = future[0];
      setHistoryPast((p) => [...p.slice(-24), activeProject]);
      setActiveProject(next);
      return future.slice(1);
    });
  }, [activeProject]);

  const clipShortcutsRef = useRef<{
    split: () => void;
    copy: () => void;
    paste: () => void;
    duplicate: () => void;
  }>({ split: () => {}, copy: () => {}, paste: () => {}, duplicate: () => {} });

  // Global keyboard shortcuts (Ctrl+K Command Palette, Space Play, Home, S Split, Ctrl+C/V/D/Z, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      if (!activeProject) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      } else if (e.key === 'Home') {
        e.preventDefault();
        audioEngine.seekToBeat(0);
      } else if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && key === 'c' && selectedClipId) {
        e.preventDefault();
        clipShortcutsRef.current.copy();
      } else if (mod && key === 'v') {
        e.preventDefault();
        clipShortcutsRef.current.paste();
      } else if (mod && key === 'd' && selectedClipId) {
        e.preventDefault();
        clipShortcutsRef.current.duplicate();
      } else if (!mod && key === 's' && selectedClipId) {
        e.preventDefault();
        clipShortcutsRef.current.split();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId) {
        e.preventDefault();
        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => ({
            ...t,
            clips: t.clips.filter((c) => c.id !== selectedClipId),
          })),
        }));
        setSelectedClipId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProject, handleRedo, handleTogglePlay, handleUndo, mutateProject, selectedClipId]);

  const handleAddTrack = useCallback(
    (type: TrackType) => {
      if (!activeProject) return;
      const names: Record<TrackType, string> = {
        vocal: 'Vocal Track',
        audio: 'Audio Track',
        synth: 'Synth Keys',
        drum: 'Drum Kit',
      };
      const newTrack = createTrack(
        type,
        `${names[type]} ${activeProject.tracks.length + 1}`,
        activeProject.tracks.length
      );
      mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
      setSelectedTrackId(newTrack.id);
      if (type === 'drum') {
        setSelectedClipId(newTrack.clips[0]?.id ?? null);
        setDockTab('drums');
      } else if (type === 'vocal') {
        setDockTab('vocal');
      } else if (type === 'synth') {
        setDockTab('piano');
      }
    },
    [activeProject, mutateProject]
  );

  const handleUpdateTrack = useCallback(
    (trackId: string, patch: Partial<Track>) => {
      mutateProject(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
        }),
        false
      );
    },
    [mutateProject]
  );

  const handleUpdateAudioClip = useCallback(
    (trackId: string, clipId: string, patch: Partial<AudioClipData>) => {
      mutateProject(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== trackId
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === clipId && c.audio ? { ...c, audio: { ...c.audio, ...patch } } : c
                  ),
                }
          ),
        }),
        false
      );
    },
    [mutateProject]
  );

  const handleUpdateTrackAutomation = useCallback(
    (trackId: string, lane: 'volume' | 'pan', points: AutomationPoint[]) => {
      mutateProject(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== trackId
              ? t
              : {
                  ...t,
                  automation: {
                    ...t.automation,
                    [lane]: points,
                  },
                }
          ),
        }),
        false
      );
    },
    [mutateProject]
  );

  const resolveClipBuffer = useCallback(async (assetId: string): Promise<AudioBuffer> => {
    const cached = audioEngine.getAssetBuffer(assetId);
    if (cached) return cached;
    const record = await getAsset(assetId);
    if (!record?.blob) {
      throw new Error('Original audio asset could not be found on this device.');
    }
    const decoded = await audioEngine.decodeBlob(record.blob);
    audioEngine.setAssetBuffer(assetId, decoded);
    return decoded;
  }, []);

  const findTrackAndClip = useCallback(
    (preferredTrackId: string, clipId: string) => {
      if (!activeProject) return null;
      const preferred = activeProject.tracks.find((t) => t.id === preferredTrackId);
      const preferredClip = preferred?.clips.find((c) => c.id === clipId && c.type === 'audio');
      if (preferred && preferredClip) return { track: preferred, clip: preferredClip };
      for (const track of activeProject.tracks) {
        const clip = track.clips.find((c) => c.id === clipId && c.type === 'audio');
        if (clip) return { track, clip };
      }
      return null;
    },
    [activeProject]
  );

  const handleTuneClip = useCallback(
    async (trackId: string, clipId: string, retuneSpeed: number, mix: number) => {
      if (!activeProject) return;
      const found = findTrackAndClip(trackId, clipId);
      if (!found || !found.clip.audio) return;

      try {
        const sourceAudio = found.clip.audio;
        const srcBuffer = await resolveClipBuffer(sourceAudio.assetId);
        const { buffer, stats } = applyOfflinePitchCorrection(
          srcBuffer,
          activeProject.rootKey,
          activeProject.scale,
          { retuneSpeed, mix }
        );
        const wavBlob = encodeAudioBufferToWav(buffer, 16);
        const newAssetId = generateId('tuned');
        const peaks = computeWaveformPeaks(buffer, Math.max(120, sourceAudio.peaks.length || 140));

        await saveAsset({
          id: newAssetId,
          name: `${found.clip.name} (Tuned)`,
          source: 'import',
          mimeType: 'audio/wav',
          blob: wavBlob,
          duration: buffer.duration,
          sampleRate: buffer.sampleRate,
          peaks,
          createdAt: Date.now(),
        });
        audioEngine.setAssetBuffer(newAssetId, buffer);

        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== found.track.id
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === clipId && c.audio
                      ? {
                          ...c,
                          audio: {
                            ...c.audio,
                            originalAssetId: c.audio.originalAssetId ?? c.audio.assetId,
                            assetId: newAssetId,
                            peaks,
                            tunedApplied: true,
                          },
                        }
                      : c
                  ),
                }
          ),
        }));

        if (stats.correctedFrames > 0) {
          showToast(
            `Tuned "${found.clip.name}" to ${activeProject.rootKey} ${activeProject.scale.replace('_', ' ')} (${stats.correctedFrames} frames, avg ${stats.avgCentsFixed} ct).`
          );
        } else {
          showToast(`"${found.clip.name}" is already in key.`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to pitch-correct clip.', 'error');
      }
    },
    [activeProject, findTrackAndClip, mutateProject, resolveClipBuffer, showToast]
  );

  const handleReverseClip = useCallback(
    async (trackId: string, clipId: string) => {
      const found = findTrackAndClip(trackId, clipId);
      if (!found || !found.clip.audio) return;

      try {
        const sourceAudio = found.clip.audio;
        const srcBuffer = await resolveClipBuffer(sourceAudio.assetId);
        const reversedBuffer = reverseAudioBuffer(srcBuffer);
        const wavBlob = encodeAudioBufferToWav(reversedBuffer, 16);
        const newAssetId = generateId('rev');
        const peaks = computeWaveformPeaks(
          reversedBuffer,
          Math.max(120, sourceAudio.peaks.length || 140)
        );

        await saveAsset({
          id: newAssetId,
          name: `${found.clip.name} (Reversed)`,
          source: 'import',
          mimeType: 'audio/wav',
          blob: wavBlob,
          duration: reversedBuffer.duration,
          sampleRate: reversedBuffer.sampleRate,
          peaks,
          createdAt: Date.now(),
        });
        audioEngine.setAssetBuffer(newAssetId, reversedBuffer);

        const nextReversed = !sourceAudio.reversed;
        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== found.track.id
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === clipId && c.audio
                      ? {
                          ...c,
                          audio: {
                            ...c.audio,
                            originalAssetId: c.audio.originalAssetId ?? c.audio.assetId,
                            assetId: newAssetId,
                            peaks,
                            reversed: nextReversed,
                          },
                        }
                      : c
                  ),
                }
          ),
        }));

        showToast(
          nextReversed
            ? `Reversed "${found.clip.name}".`
            : `Flipped "${found.clip.name}" forward.`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to reverse clip.', 'error');
      }
    },
    [findTrackAndClip, mutateProject, resolveClipBuffer, showToast]
  );

  const handleRestoreOriginalClip = useCallback(
    async (trackId: string, clipId: string) => {
      const found = findTrackAndClip(trackId, clipId);
      if (!found || !found.clip.audio?.originalAssetId) return;

      try {
        const originalId = found.clip.audio.originalAssetId;
        const origBuffer = await resolveClipBuffer(originalId);
        const peaks = computeWaveformPeaks(
          origBuffer,
          Math.max(120, found.clip.audio.peaks.length || 140)
        );

        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== found.track.id
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === clipId && c.audio
                      ? {
                          ...c,
                          audio: {
                            ...c.audio,
                            assetId: originalId,
                            originalAssetId: undefined,
                            tunedApplied: false,
                            reversed: false,
                            peaks,
                          },
                        }
                      : c
                  ),
                }
          ),
        }));

        showToast(`Restored original audio for "${found.clip.name}".`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to restore original clip.', 'error');
      }
    },
    [findTrackAndClip, mutateProject, resolveClipBuffer, showToast]
  );

  const handleUpdateMaster = useCallback(
    (patch: Partial<MasterSettings>) => {
      mutateProject(
        (prev) => ({
          ...prev,
          master: { ...prev.master, ...patch },
        }),
        false
      );
    },
    [mutateProject]
  );

  const handleAddLoopToTrack = useCallback(
    async (trackId: string | null, loop: LoopItem, startBeat = 0) => {
      try {
        const buffer = await renderLoopToBuffer(loop);
        const assetId = `loop_asset_${loop.id}`;
        const wavBlob = encodeAudioBufferToWav(buffer, 16);
        const peaks = computeWaveformPeaks(buffer, 120);

        await saveAsset({
          id: assetId,
          name: loop.name,
          source: 'loop',
          mimeType: 'audio/wav',
          blob: wavBlob,
          duration: buffer.duration,
          sampleRate: buffer.sampleRate,
          peaks,
          createdAt: Date.now(),
        });
        audioEngine.setAssetBuffer(assetId, buffer);

        const durationBeats = loop.bars * 4;

        if (!activeProject) {
          const baseProject = createProjectWithConfig('blank', {
            name: `${loop.name} Session`,
            bpm: loop.bpm,
            rootKey: loop.key,
          });
          const loopClip: Clip = {
            id: generateId('clip'),
            name: loop.name,
            type: 'audio',
            startBeat,
            durationBeats,
            color: loop.color,
            audio: {
              assetId,
              offsetBeats: 0,
              gain: 0.9,
              playbackRate: 1,
              fadeIn: 0.02,
              fadeOut: 0.02,
              peaks,
            },
          };
          const audioTrack =
            baseProject.tracks.find((t) => t.type === 'audio') ??
            createTrack('audio', loop.name, baseProject.tracks.length);
          const nextProject: Project = {
            ...baseProject,
            totalBars: Math.max(baseProject.totalBars, Math.ceil((startBeat + durationBeats) / 4)),
            tracks: baseProject.tracks.some((t) => t.id === audioTrack.id)
              ? baseProject.tracks.map((t) =>
                  t.id === audioTrack.id ? { ...t, color: loop.color, clips: [loopClip] } : t
                )
              : [...baseProject.tracks, { ...audioTrack, color: loop.color, clips: [loopClip] }],
            updatedAt: Date.now(),
          };
          await saveProject(nextProject);
          setProjects((prev) => [nextProject, ...prev]);
          await openProject(nextProject, 'studio');
          setSelectedTrackId(audioTrack.id);
          setSelectedClipId(loopClip.id);
          showToast(`Created session with "${loop.name}".`);
          return;
        }

        const targetTrack =
          activeProject.tracks.find((t) => t.id === trackId && t.type === 'audio') ??
          activeProject.tracks.find((t) => t.id === trackId && t.type === 'vocal') ??
          null;

        const playbackRate = activeProject.bpm / loop.bpm;
        const newClip: Clip = {
          id: generateId('clip'),
          name: loop.name,
          type: 'audio',
          startBeat,
          durationBeats,
          color: loop.color,
          audio: {
            assetId,
            offsetBeats: 0,
            gain: 0.9,
            playbackRate,
            fadeIn: 0.02,
            fadeOut: 0.02,
            peaks,
          },
        };

        if (targetTrack) {
          mutateProject((prev) => ({
            ...prev,
            totalBars: Math.max(prev.totalBars, Math.ceil((startBeat + durationBeats) / 4)),
            tracks: prev.tracks.map((t) =>
              t.id === targetTrack.id ? { ...t, clips: [...t.clips, newClip] } : t
            ),
          }));
          setSelectedTrackId(targetTrack.id);
        } else {
          const newTrack = {
            ...createTrack('audio', loop.name, activeProject.tracks.length),
            color: loop.color,
            clips: [newClip],
          };
          mutateProject((prev) => ({
            ...prev,
            totalBars: Math.max(prev.totalBars, Math.ceil((startBeat + durationBeats) / 4)),
            tracks: [...prev.tracks, newTrack],
          }));
          setSelectedTrackId(newTrack.id);
        }
        setSelectedClipId(newClip.id);
        showToast(`Added "${loop.name}" to timeline.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to add loop.', 'error');
      }
    },
    [activeProject, mutateProject, openProject, showToast]
  );

  const handleImportAudioFile = useCallback(
    async (file: File, trackId?: string, startBeat = 0) => {
      if (!activeProject) return;
      try {
        const updated = await importAudioIntoProject(activeProject, file, trackId, startBeat);
        mutateProject(() => updated, true);
        showToast(`Imported "${file.name.replace(/\.[^.]+$/, '')}".`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unsupported audio file format.', 'error');
      }
    },
    [activeProject, importAudioIntoProject, mutateProject, showToast]
  );

  const handleSplitClip = useCallback(() => {
    if (!activeProject || !selectedClipId) return;
    const splitBeat = audioEngine.getCurrentBeat();
    mutateProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        const idx = t.clips.findIndex((c) => c.id === selectedClipId);
        if (idx < 0) return t;
        const clip = t.clips[idx];
        if (
          splitBeat <= clip.startBeat + 0.125 ||
          splitBeat >= clip.startBeat + clip.durationBeats - 0.125
        ) {
          return t;
        }
        const leftDur = splitBeat - clip.startBeat;
        const rightDur = clip.durationBeats - leftDur;
        let leftAudio = clip.audio;
        let rightAudio = clip.audio;
        if (clip.audio) {
          const buf = audioEngine.getAssetBuffer(clip.audio.assetId);
          const rate = clip.audio.playbackRate || 1;
          const allPeaks = clip.audio.peaks;
          let leftPeaks = allPeaks;
          let rightPeaks = allPeaks;
          if (!buf && allPeaks.length > 1) {
            const ratio = leftDur / Math.max(0.01, clip.durationBeats);
            const cut = Math.max(1, Math.min(allPeaks.length - 1, Math.round(allPeaks.length * ratio)));
            leftPeaks = allPeaks.slice(0, cut);
            rightPeaks = allPeaks.slice(cut);
          }
          leftAudio = { ...clip.audio, fadeOut: Math.min(clip.audio.fadeOut, 0.05), peaks: leftPeaks };
          rightAudio = {
            ...clip.audio,
            offsetBeats: clip.audio.offsetBeats + leftDur,
            fadeIn: Math.min(clip.audio.fadeIn, 0.05),
            peaks: buf && buf.duration > 0 ? allPeaks : rightPeaks,
            ...(rate ? { playbackRate: rate } : {}),
          };
        }
        const left: Clip = { ...clip, durationBeats: leftDur, audio: leftAudio };
        const right: Clip = {
          ...clip,
          id: generateId('clip'),
          name: `${clip.name} (2)`,
          startBeat: splitBeat,
          durationBeats: rightDur,
          audio: rightAudio,
        };
        const nextClips = [...t.clips];
        nextClips.splice(idx, 1, left, right);
        return { ...t, clips: nextClips };
      }),
    }));
  }, [activeProject, mutateProject, selectedClipId]);

  const handleCopyClip = useCallback(() => {
    if (!activeProject || !selectedClipId) return;
    for (const track of activeProject.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) {
        setClipClipboard({ clip: { ...clip }, sourceTrackType: track.type });
        showToast(`Copied "${clip.name}".`);
        return;
      }
    }
  }, [activeProject, selectedClipId, showToast]);

  const handlePasteClip = useCallback(() => {
    if (!activeProject || !clipClipboard) return;
    const pasteBeat = Math.max(0, audioEngine.getCurrentBeat());
    const src = clipClipboard.clip;
    const compat = (t: Track) => {
      if (src.type === 'audio') return t.type === 'audio' || t.type === 'vocal';
      if (src.type === 'midi') return t.type === 'synth';
      return t.type === 'drum';
    };
    const targetTrack =
      activeProject.tracks.find((t) => t.id === selectedTrackId && compat(t)) ??
      activeProject.tracks.find(compat);
    if (!targetTrack) return;
    const pasted: Clip = {
      ...src,
      id: generateId('clip'),
      startBeat: pasteBeat,
      midi: src.midi
        ? { notes: src.midi.notes.map((n) => ({ ...n, id: generateId('note') })) }
        : undefined,
    };
    mutateProject((prev) => ({
      ...prev,
      totalBars: Math.max(
        prev.totalBars,
        Math.ceil((pasteBeat + pasted.durationBeats) / getBeatsPerBar(prev.timeSignature)) + 4
      ),
      tracks: prev.tracks.map((t) =>
        t.id === targetTrack.id ? { ...t, clips: [...t.clips, pasted] } : t
      ),
    }));
    setSelectedTrackId(targetTrack.id);
    setSelectedClipId(pasted.id);
    showToast(`Pasted "${pasted.name}" at playhead.`);
  }, [activeProject, clipClipboard, mutateProject, selectedTrackId, showToast]);

  const handleTrimClipLeft = useCallback(
    (trackId: string, clipId: string, newStartBeat: number) => {
      mutateProject(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== trackId
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) => {
                    if (c.id !== clipId) return c;
                    const delta = newStartBeat - c.startBeat;
                    const nextDur = Math.max(0.25, c.durationBeats - delta);
                    const actualDelta = c.durationBeats - nextDur;
                    const nextStart = c.startBeat + actualDelta;
                    return {
                      ...c,
                      startBeat: nextStart,
                      durationBeats: nextDur,
                      ...(c.audio
                        ? {
                            audio: {
                              ...c.audio,
                              offsetBeats: Math.max(0, c.audio.offsetBeats + actualDelta),
                            },
                          }
                        : {}),
                    };
                  }),
                }
          ),
        }),
        false
      );
    },
    [mutateProject]
  );

  const handleDuplicateClip = useCallback(() => {
    if (!activeProject || !selectedClipId) return;
    mutateProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        const clip = t.clips.find((c) => c.id === selectedClipId);
        if (!clip) return t;
        const dup: Clip = {
          ...clip,
          id: generateId('clip'),
          startBeat: clip.startBeat + clip.durationBeats,
          midi: clip.midi
            ? { notes: clip.midi.notes.map((n) => ({ ...n, id: generateId('note') })) }
            : undefined,
        };
        return { ...t, clips: [...t.clips, dup] };
      }),
    }));
  }, [activeProject, mutateProject, selectedClipId]);

  const handleDeleteSelectedClip = useCallback(() => {
    if (!selectedClipId) return;
    mutateProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => ({
        ...t,
        clips: t.clips.filter((c) => c.id !== selectedClipId),
      })),
    }));
    setSelectedClipId(null);
  }, [mutateProject, selectedClipId]);

  useEffect(() => {
    clipShortcutsRef.current = {
      split: handleSplitClip,
      copy: handleCopyClip,
      paste: handlePasteClip,
      duplicate: handleDuplicateClip,
    };
  }, [handleCopyClip, handleDuplicateClip, handlePasteClip, handleSplitClip]);

  const handleInsertChordProgression = useCallback(
    (prog: ChordSuggestionProgression) => {
      if (!activeProject) return;
      const notes: MidiNote[] = [];
      let maxEnd = 16;
      prog.chords.forEach((c) => {
        const end = c.startBeat + c.durationBeats;
        if (end > maxEnd) maxEnd = end;
        c.midiNotes.forEach((pitch, idx) => {
          notes.push({
            id: generateId('note'),
            pitch,
            startBeat: c.startBeat + idx * 0.03,
            durationBeats: Math.max(0.5, c.durationBeats - 0.12),
            velocity: 0.72,
          });
        });
      });

      const clip: Clip = {
        id: generateId('clip'),
        name: prog.title,
        type: 'midi',
        startBeat: 0,
        durationBeats: maxEnd,
        color: '#EF4444',
        midi: { notes },
      };

      const targetSynth =
        activeProject.tracks.find((t) => t.id === selectedTrackId && t.type === 'synth') ??
        activeProject.tracks.find((t) => t.type === 'synth');

      if (targetSynth) {
        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === targetSynth.id ? { ...t, clips: [...t.clips, clip] } : t
          ),
        }));
        setSelectedTrackId(targetSynth.id);
      } else {
        const newSynth = {
          ...createTrack('synth', 'Chords EP', activeProject.tracks.length),
          synth: { ...SYNTH_PRESETS.rhodes_ep.settings },
          clips: [clip],
        };
        mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newSynth] }));
        setSelectedTrackId(newSynth.id);
      }
      setSelectedClipId(clip.id);
      setDockTab('piano');
      setDockExpanded(true);
      showToast(`Inserted "${prog.title}" chords.`);
    },
    [activeProject, mutateProject, selectedTrackId, showToast]
  );

  // Derived active tracks/clips
  const activeDrumTrack = useMemo(
    () =>
      activeProject?.tracks.find((t) => t.id === selectedTrackId && t.type === 'drum') ??
      activeProject?.tracks.find((t) => t.type === 'drum'),
    [activeProject, selectedTrackId]
  );
  const activeDrumClip = useMemo(
    () =>
      activeDrumTrack?.clips.find((c) => c.id === selectedClipId && c.type === 'drum') ??
      activeDrumTrack?.clips.find((c) => c.type === 'drum'),
    [activeDrumTrack, selectedClipId]
  );

  const activeSynthTrack = useMemo(
    () =>
      activeProject?.tracks.find((t) => t.id === selectedTrackId && t.type === 'synth') ??
      activeProject?.tracks.find((t) => t.type === 'synth'),
    [activeProject, selectedTrackId]
  );
  const activeSynthClip = useMemo(
    () =>
      activeSynthTrack?.clips.find((c) => c.id === selectedClipId && c.type === 'midi') ??
      activeSynthTrack?.clips.find((c) => c.type === 'midi'),
    [activeSynthTrack, selectedClipId]
  );

  const activeVocalTrack = useMemo(
    () =>
      activeProject?.tracks.find((t) => t.id === selectedTrackId && t.type === 'vocal') ??
      activeProject?.tracks.find((t) => t.type === 'vocal'),
    [activeProject, selectedTrackId]
  );

  const selectedClip = useMemo(() => {
    if (!activeProject || !selectedClipId) return undefined;
    for (const track of activeProject.tracks) {
      const clip = track.clips.find((c) => c.id === selectedClipId);
      if (clip) return clip;
    }
    return undefined;
  }, [activeProject, selectedClipId]);

  const selectedTrack = useMemo(
    () => activeProject?.tracks.find((t) => t.id === selectedTrackId) ?? activeProject?.tracks[0],
    [activeProject, selectedTrackId]
  );

  const openPresetsAt = useCallback((cat: PresetDrawerCategory) => {
    setPresetCategory(cat);
    setShowLoopDrawer(false);
    setShowPresetDrawer(true);
  }, []);

  const handleApplyTrackFx = useCallback(
    (preset: TrackFxPreset | CustomTrackFxPreset | EnhancedFxPreset) => {
      if (!selectedTrack) return;
      const presetBypass =
        'fxBypass' in preset && preset.fxBypass ? { ...preset.fxBypass } : undefined;
      const presetGate = 'gate' in preset && preset.gate ? { ...preset.gate } : undefined;
      const presetSc =
        'sidechain' in preset && preset.sidechain ? { ...preset.sidechain } : undefined;
      const presetChain =
        'fxChain' in preset && preset.fxChain
          ? preset.fxChain.map((slot) => ({ ...slot, params: { ...slot.params } }))
          : undefined;
      const presetMix =
        'fxMix' in preset && typeof preset.fxMix === 'number' ? preset.fxMix : undefined;
      handleUpdateTrack(selectedTrack.id, {
        eq: { ...preset.eq },
        comp: { ...preset.comp },
        fx: { ...preset.fx },
        fxBypass: presetBypass,
        ...(presetGate ? { gate: presetGate } : {}),
        ...(presetSc ? { sidechain: presetSc } : {}),
        ...(presetChain ? { fxChain: presetChain } : {}),
        ...(presetMix !== undefined ? { fxMix: presetMix } : {}),
        fxAllBypassed: false,
        reverbSend: preset.reverbSend,
        delaySend: preset.delaySend,
        fxPresetId: preset.id,
        fxPresetName: preset.name,
        ...(selectedTrack.type === 'vocal' && preset.vocal
          ? {
              vocal: {
                ...preset.vocal,
                ...(preset.vocal.autoPitch ? { autoPitch: { ...preset.vocal.autoPitch } } : {}),
              },
            }
          : {}),
      });
      pushRecentFxPresetId(preset.id);
      showToast(`Applied "${preset.name}" to ${selectedTrack.name}.`);
    },
    [handleUpdateTrack, selectedTrack, showToast]
  );

  const handleOpenSavePresetModal = useCallback(
    (track: Track | undefined, editing: CustomTrackFxPreset | null = null) => {
      const target = track ?? selectedTrack;
      if (!target) return;
      setSavePresetModal({ track: target, editing });
    },
    [selectedTrack]
  );

  const handleSubmitSavePreset = useCallback(
    (meta: {
      name: string;
      category: CustomTrackFxPreset['category'];
      genre: string;
      description: string;
    }) => {
      if (!savePresetModal) return;
      const { track, editing } = savePresetModal;
      if (editing) {
        setCustomPresets((prev) => updateCustomPreset(prev, editing.id, meta));
        mutateProject(
          (prev) => ({
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.fxPresetId === editing.id
                ? {
                    ...t,
                    fxPresetName: t.fxPresetName?.endsWith('*') ? `${meta.name} *` : meta.name,
                  }
                : t
            ),
          }),
          false
        );
        showToast(`Updated preset "${meta.name}".`);
      } else {
        const created = createCustomPresetFromTrack(track, meta);
        setCustomPresets((prev) => addCustomPreset(prev, created));
        handleUpdateTrack(track.id, {
          fxPresetId: created.id,
          fxPresetName: created.name,
        });
        showToast(`Saved "${created.name}" to My Presets.`);
      }
      setSavePresetModal(null);
    },
    [handleUpdateTrack, mutateProject, savePresetModal, showToast]
  );

  const handleUpdateCustomPresetFromTrack = useCallback(
    (track: Track, id: string) => {
      const target = customPresets.find((p) => p.id === id);
      if (!target) return;
      setCustomPresets((prev) =>
        updateCustomPreset(prev, id, {
          eq: { ...track.eq },
          comp: { ...track.comp },
          fx: {
            saturation: track.fx?.saturation ?? 0,
            chorus: track.fx?.chorus ?? 0,
            lofiTone: track.fx?.lofiTone ?? 0,
          },
          fxBypass: track.fxBypass ? { ...track.fxBypass } : undefined,
          gate: track.gate ? { ...track.gate } : undefined,
          sidechain: track.sidechain ? { ...track.sidechain } : undefined,
          fxChain: track.fxChain
            ? track.fxChain.map((slot) => ({ ...slot, params: { ...slot.params } }))
            : undefined,
          fxMix: track.fxMix,
          reverbSend: track.reverbSend,
          delaySend: track.delaySend,
          vocal: track.vocal
            ? {
                ...track.vocal,
                ...(track.vocal.autoPitch ? { autoPitch: { ...track.vocal.autoPitch } } : {}),
              }
            : undefined,
        })
      );
      handleUpdateTrack(track.id, { fxPresetName: target.name });
      showToast(`Updated "${target.name}" with current FX settings.`);
    },
    [customPresets, handleUpdateTrack, showToast]
  );

  const handleDuplicateCustomPreset = useCallback(
    (id: string) => {
      setCustomPresets((prev) => {
        const { list, copy } = duplicateCustomPreset(prev, id);
        if (copy) showToast(`Duplicated as "${copy.name}".`);
        return list;
      });
    },
    [showToast]
  );

  const handleDeleteCustomPreset = useCallback(
    (id: string) => {
      const target = customPresets.find((p) => p.id === id);
      setCustomPresets((prev) => removeCustomPreset(prev, id));
      if (target) {
        mutateProject(
          (prev) => ({
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.fxPresetId === id
                ? { ...t, fxPresetId: undefined, fxPresetName: `${target.name} *` }
                : t
            ),
          }),
          false
        );
        showToast(`Deleted "${target.name}" from My Presets.`);
      }
    },
    [customPresets, mutateProject, showToast]
  );

  const handleExportCustomPresets = useCallback(() => {
    if (customPresets.length === 0) return;
    exportCustomPresetsFile(customPresets);
    showToast(
      `Exported ${customPresets.length} custom preset${customPresets.length === 1 ? '' : 's'}.`
    );
  }, [customPresets, showToast]);

  const handleImportCustomPresets = useCallback(
    (file: File) => {
      void importCustomPresetsFile(file, customPresets)
        .then(({ list, importedCount }) => {
          setCustomPresets(list);
          showToast(`Imported ${importedCount} custom preset${importedCount === 1 ? '' : 's'}.`);
        })
        .catch((err) => {
          showToast(
            err instanceof Error ? err.message : 'Unable to import presets file.',
            'error'
          );
        });
    },
    [customPresets, showToast]
  );

  const handleApplySynthTone = useCallback(
    (preset: SynthTonePreset) => {
      if (!activeProject) return;
      const target =
        activeProject.tracks.find((t) => t.id === selectedTrackId && t.type === 'synth') ??
        activeProject.tracks.find((t) => t.type === 'synth');
      if (target) {
        handleUpdateTrack(target.id, { synth: { ...preset.settings } });
        setSelectedTrackId(target.id);
        setDockTab('piano');
        setDockExpanded(true);
        showToast(`Loaded "${preset.name}" on ${target.name}.`);
      } else {
        const created = createTrack('synth', preset.name, activeProject.tracks.length);
        created.synth = { ...preset.settings };
        mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, created] }));
        setSelectedTrackId(created.id);
        setDockTab('piano');
        setDockExpanded(true);
        showToast(`Created synth track with "${preset.name}".`);
      }
    },
    [activeProject, handleUpdateTrack, mutateProject, selectedTrackId, showToast]
  );

  const handleApplyMasterPreset = useCallback(
    (preset: MasterLibraryPreset) => {
      handleUpdateMaster(preset.settings);
      showToast(`Applied "${preset.name}" to Master Bus.`);
    },
    [handleUpdateMaster, showToast]
  );

  const handleSelectNavSection = useCallback(
    (section: StudioNavSection) => {
      setMobileMenuOpen(false);
      const standalone =
        section === 'home' ||
        section === 'projects' ||
        section === 'settings' ||
        section === 'library';
      if (!standalone && !activeProject) {
        const templateBySection: Partial<Record<StudioNavSection, TemplateId>> = {
          vocal: 'vocal_rec',
          beats: 'trap_banger',
          instruments: 'rnb_session',
        };
        setNewProjectModal({
          open: true,
          initialTemplate: templateBySection[section] ?? 'blank',
          targetSection: section,
        });
        return;
      }
      setActiveSection(section);
    },
    [activeProject]
  );

  const handleDockResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = dockHeight;

    const onMove = (ev: PointerEvent) => {
      const nextH = Math.max(200, Math.min(480, startH + (startY - ev.clientY)));
      setDockHeight(nextH);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Command Palette Actions
  const paletteActions: PaletteAction[] = useMemo(() => {
    const hasPrj = Boolean(activeProject);
    return [
      {
        id: 'new_prj',
        label: 'Create New Project',
        group: 'Workspace',
        onRun: () =>
          setNewProjectModal({ open: true, initialTemplate: 'blank', targetSection: 'studio' }),
      },
      {
        id: 'nav_home',
        label: 'Go to Studio Home',
        group: 'Navigate',
        onRun: () => handleSelectNavSection('home'),
      },
      {
        id: 'nav_projects',
        label: 'Go to My Projects',
        group: 'Navigate',
        onRun: () => handleSelectNavSection('projects'),
      },
      {
        id: 'nav_studio',
        label: 'Open Multitrack Studio',
        group: 'Navigate',
        onRun: () => handleSelectNavSection('studio'),
      },
      {
        id: 'nav_vocal',
        label: 'Open Vocal Studio',
        group: 'Produce',
        onRun: () => handleSelectNavSection('vocal'),
      },
      {
        id: 'nav_beats',
        label: 'Open Beat Maker',
        group: 'Produce',
        onRun: () => handleSelectNavSection('beats'),
      },
      {
        id: 'nav_inst',
        label: 'Open Instruments & Piano Roll',
        group: 'Produce',
        onRun: () => handleSelectNavSection('instruments'),
      },
      {
        id: 'nav_lib',
        label: 'Open Sound Library',
        group: 'Produce',
        onRun: () => handleSelectNavSection('library'),
      },
      {
        id: 'nav_mixer',
        label: 'Open Mixer Console',
        group: 'Mix & Ship',
        onRun: () => handleSelectNavSection('mixer'),
      },
      {
        id: 'nav_mastering',
        label: 'Open Mastering Console',
        group: 'Mix & Ship',
        onRun: () => handleSelectNavSection('mastering'),
      },
      {
        id: 'nav_exports',
        label: 'Open Exports & Backup',
        group: 'Mix & Ship',
        onRun: () => handleSelectNavSection('exports'),
      },
      {
        id: 'nav_settings',
        label: 'Open Studio Settings',
        group: 'System',
        onRun: () => handleSelectNavSection('settings'),
      },
      {
        id: 'toggle_theme',
        label: currentTheme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
        group: 'System',
        onRun: handleToggleTheme,
      },
      {
        id: 'act_play',
        label: isPlaying ? 'Pause Playback' : 'Play Session',
        group: 'Transport',
        shortcut: 'Space',
        disabled: !hasPrj,
        onRun: () => void handleTogglePlay(),
      },
      {
        id: 'act_rec',
        label: isRecording ? 'Stop Recording' : 'Start Vocal Recording',
        group: 'Transport',
        disabled: !hasPrj,
        onRun: () => void handleToggleRecord(),
      },
      {
        id: 'act_chords',
        label: 'Open Chord Suggester',
        group: 'Compose',
        disabled: !hasPrj,
        onRun: () => setShowChordSuggester(true),
      },
      {
        id: 'act_export',
        label: 'Open Export Audio Modal',
        group: 'Export',
        disabled: !hasPrj,
        onRun: () => setShowExport(true),
      },
    ];
  }, [
    activeProject,
    currentTheme,
    handleSelectNavSection,
    handleTogglePlay,
    handleToggleRecord,
    handleToggleTheme,
    isPlaying,
    isRecording,
  ]);

  const showFloatingTransport =
    Boolean(activeProject) &&
    activeSection !== 'studio' &&
    activeSection !== 'exports' &&
    activeSection !== 'settings';

  // Helper to render current central workspace content
  const renderMainWorkspace = () => {
    if (activeSection === 'settings') {
      return <SettingsView settings={settings} onUpdateSettings={handleUpdateSettings} />;
    }

    if (activeSection === 'library') {
      return (
        <LoopLibraryDrawer
          variant="workspace"
          onAddLoopToTimeline={(loop) => handleAddLoopToTrack(selectedTrackId, loop, 0)}
        />
      );
    }

    if (activeSection === 'home' || activeSection === 'projects' || !activeProject) {
      return (
        <ProjectHub
          mode={activeSection === 'projects' ? 'projects' : 'home'}
          projects={projects}
          activeProjectId={activeProject?.id ?? null}
          theme={currentTheme}
          isRecording={isRecording}
          onToggleTheme={handleToggleTheme}
          onOpenProject={(p) => void openProject(p, 'studio')}
          onQuickStartAction={handleQuickStartAction}
          onOpenNewProjectModal={(tpl) =>
            setNewProjectModal({
              open: true,
              initialTemplate: tpl ?? 'blank',
              targetSection: 'studio',
            })
          }
          onImportAudioNewProject={(f) => void handleImportAudioNewProject(f)}
          onImportProjectBackup={(f) => void handleImportProjectFile(f)}
          onExportProjectBackup={(p) => downloadProjectJson(p)}
          onRenameProject={(id, name) => void handleRenameProjectById(id, name)}
          onDuplicateProject={(p) => void handleDuplicateProject(p)}
          onToggleFavorite={(id) => void handleToggleFavoriteProject(id)}
          onDeleteProject={(id) => void handleDeleteProject(id)}
          onPreviewProject={(p) => void handlePreviewProject(p)}
        />
      );
    }

    if (activeSection === 'vocal') {
      return (
        <VocalChainPanel
          vocalTrack={activeVocalTrack}
          selectedClip={selectedClip}
          rootKey={activeProject.rootKey}
          scale={activeProject.scale}
          metersRef={metersRef}
          customPresets={customPresets}
          onUpdateTrack={handleUpdateTrack}
          onCreateVocalTrack={() => handleAddTrack('vocal')}
          onTuneClip={handleTuneClip}
          onReverseClip={handleReverseClip}
          onRestoreOriginalClip={handleRestoreOriginalClip}
          onOpenVocalPresets={() => {
            setActiveSection('studio');
            openPresetsAt('vocals');
          }}
          onOpenSavePresetModal={(editing) => handleOpenSavePresetModal(activeVocalTrack, editing)}
          onUpdateCustomPresetFromTrack={(id) => {
            if (activeVocalTrack) handleUpdateCustomPresetFromTrack(activeVocalTrack, id);
          }}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onError={(msg) => showToast(msg, 'error')}
        />
      );
    }

    if (activeSection === 'beats') {
      return (
        <DrumSequencer
          variant="workspace"
          drumTrack={activeDrumTrack}
          activeClip={activeDrumClip}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          onUpdateDrumClip={(tid, cid, nextDrum: DrumClipData) => {
            mutateProject(
              (prev) => ({
                ...prev,
                tracks: prev.tracks.map((t) =>
                  t.id !== tid
                    ? t
                    : {
                        ...t,
                        drumKitId: nextDrum.kitId,
                        clips: t.clips.map((c) => (c.id === cid ? { ...c, drum: nextDrum } : c)),
                      }
                ),
              }),
              false
            );
          }}
          onCreateDrumTrackAndClip={() => {
            const newTrack = createTrack('drum', 'Drum Kit', activeProject.tracks.length);
            newTrack.clips = [
              {
                id: generateId('clip'),
                name: 'Drum Pattern',
                type: 'drum',
                startBeat: 0,
                durationBeats: 16,
                color: newTrack.color,
                drum: buildPresetDrumClip('trap_808', 'trap'),
              },
            ];
            mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
            setSelectedTrackId(newTrack.id);
            setSelectedClipId(newTrack.clips[0].id);
          }}
        />
      );
    }

    if (activeSection === 'instruments') {
      return (
        <PianoRollSynth
          variant="workspace"
          synthTrack={activeSynthTrack}
          activeClip={activeSynthClip}
          rootKey={activeProject.rootKey}
          scale={activeProject.scale}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          onUpdateSynth={(tid, synth: SynthSettings) => handleUpdateTrack(tid, { synth })}
          onUpdateMidiNotes={(tid, cid, notes) => {
            mutateProject(
              (prev) => ({
                ...prev,
                tracks: prev.tracks.map((t) =>
                  t.id !== tid
                    ? t
                    : {
                        ...t,
                        clips: t.clips.map((c) => (c.id === cid ? { ...c, midi: { notes } } : c)),
                      }
                ),
              }),
              false
            );
          }}
          onCreateSynthTrackAndClip={() => {
            const newTrack = createTrack('synth', 'Analog Keys', activeProject.tracks.length);
            const clip: Clip = {
              id: generateId('clip'),
              name: 'Synth Melody',
              type: 'midi',
              startBeat: 0,
              durationBeats: 16,
              color: newTrack.color,
              midi: { notes: [] },
            };
            newTrack.clips = [clip];
            mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
            setSelectedTrackId(newTrack.id);
            setSelectedClipId(clip.id);
          }}
          onOpenChordSuggester={() => setShowChordSuggester(true)}
        />
      );
    }

    if (activeSection === 'mixer') {
      return (
        <MixerConsole
          project={activeProject}
          selectedTrackId={selectedTrackId}
          metersRef={metersRef}
          onSelectTrack={setSelectedTrackId}
          onUpdateTrack={handleUpdateTrack}
          onUpdateMaster={handleUpdateMaster}
          onOpenSmartMaster={() => setShowSmartMaster(true)}
          onOpenPresets={(cat) => {
            setActiveSection('studio');
            openPresetsAt(cat);
          }}
        />
      );
    }

    if (activeSection === 'mastering') {
      return (
        <MasteringWorkspace
          project={activeProject}
          metersRef={metersRef}
          onUpdateMaster={handleUpdateMaster}
          onOpenExport={() => setShowExport(true)}
        />
      );
    }

    if (activeSection === 'exports') {
      return <ExportModal project={activeProject} variant="workspace" />;
    }

    // Main Multitrack Studio Workspace
    return (
      <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
        <TransportBar
          project={activeProject}
          isPlaying={isPlaying}
          isRecording={isRecording}
          currentBeat={currentBeat}
          countInBeat={countInBeat}
          canUndo={historyPast.length > 0}
          canRedo={historyFuture.length > 0}
          showLoopDrawer={showLoopDrawer}
          showPresetDrawer={showPresetDrawer}
          showInspector={showInspector}
          saveStatus={saveStatus}
          theme={currentTheme}
          onToggleTheme={handleToggleTheme}
          onBackToHub={() => {
            handleStop();
            audioEngine.disableMicrophone();
            setActiveSection('home');
          }}
          onRenameProject={(name) => mutateProject((p) => ({ ...p, name }), false)}
          onTogglePlay={() => void handleTogglePlay()}
          onStop={handleStop}
          onReturnZero={() => audioEngine.seekToBeat(0)}
          onToggleRecord={() => void handleToggleRecord()}
          onToggleLoop={() =>
            mutateProject((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
          }
          onToggleMetronome={() =>
            mutateProject((p) => ({ ...p, metronomeEnabled: !p.metronomeEnabled }), false)
          }
          onToggleCountIn={() =>
            mutateProject((p) => ({ ...p, countInEnabled: !p.countInEnabled }), false)
          }
          onChangeBpm={(bpm) => mutateProject((p) => ({ ...p, bpm }), false)}
          onChangeTimeSignature={(timeSignature) =>
            mutateProject((p) => ({ ...p, timeSignature }), false)
          }
          onChangeKey={(rootKey: RootKey) => mutateProject((p) => ({ ...p, rootKey }), false)}
          onChangeScale={(scale: ScaleType) => mutateProject((p) => ({ ...p, scale }), false)}
          followPlayhead={followPlayhead}
          onToggleFollowPlayhead={() => setFollowPlayhead((v) => !v)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onToggleLoopDrawer={() => {
            setShowPresetDrawer(false);
            setShowLoopDrawer((v) => !v);
          }}
          onTogglePresetDrawer={() => {
            setShowLoopDrawer(false);
            setShowPresetDrawer((v) => !v);
          }}
          onToggleInspector={() => setShowInspector((v) => !v)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenChordSuggester={() => setShowChordSuggester(true)}
          onOpenSmartMaster={() => setShowSmartMaster(true)}
          onOpenInstruments={() => handleSelectNavSection('instruments')}
          onOpenExport={() => setShowExport(true)}
          onOpenLyrics={() => setShowLyricsModal(true)}
        />

        {/* Center Arrangement + Contextual Right Inspector / Drawers */}
        <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
          <TimelineView
            project={activeProject}
            selectedTrackId={selectedTrackId}
            selectedClipId={selectedClipId}
            currentBeat={currentBeat}
            isPlaying={isPlaying}
            isRecording={isRecording}
            recordStartBeat={recordStartBeatState}
            recordTargetTrackId={recordTargetTrackIdState}
            followPlayhead={followPlayhead}
            onChangeFollowPlayhead={setFollowPlayhead}
            canPasteClip={Boolean(clipClipboard)}
            metersRef={metersRef}
            customPresets={customPresets}
            onSelectTrack={setSelectedTrackId}
            onSelectClip={(tid, cid) => {
              setSelectedTrackId(tid);
              setSelectedClipId(cid);
            }}
            onDoubleClickClip={(track, clip) => {
              setSelectedTrackId(track.id);
              setSelectedClipId(clip.id);
              setDockExpanded(true);
              if (clip.type === 'drum') setDockTab('drums');
              else if (clip.type === 'midi') setDockTab('piano');
              else if (track.type === 'vocal') setDockTab('vocal');
              else setDockTab('mixer');
            }}
            onSeekBeat={(b) => audioEngine.seekToBeat(b)}
            onAddTrack={handleAddTrack}
            onDeleteTrack={(tid) => {
              mutateProject((prev) => ({
                ...prev,
                tracks: prev.tracks.filter((t) => t.id !== tid),
              }));
            }}
            onUpdateTrack={handleUpdateTrack}
            onUpdateAudioClip={handleUpdateAudioClip}
            onUpdateTrackAutomation={handleUpdateTrackAutomation}
            onOpenTrackFx={(track) => {
              setSelectedTrackId(track.id);
              setDockExpanded(true);
              setDockTab(track.type === 'vocal' ? 'vocal' : 'mixer');
            }}
            onMoveClip={(tid, cid, newStart, targetTrackId) => {
              mutateProject(
                (prev) => {
                  const destId = targetTrackId && targetTrackId !== tid ? targetTrackId : tid;
                  if (destId === tid) {
                    return {
                      ...prev,
                      tracks: prev.tracks.map((t) =>
                        t.id !== tid
                          ? t
                          : {
                              ...t,
                              clips: t.clips.map((c) =>
                                c.id === cid ? { ...c, startBeat: newStart } : c
                              ),
                            }
                      ),
                    };
                  }
                  const srcTrack = prev.tracks.find((t) => t.id === tid);
                  const moving = srcTrack?.clips.find((c) => c.id === cid);
                  if (!moving) return prev;
                  return {
                    ...prev,
                    tracks: prev.tracks.map((t) => {
                      if (t.id === tid) {
                        return { ...t, clips: t.clips.filter((c) => c.id !== cid) };
                      }
                      if (t.id === destId) {
                        return {
                          ...t,
                          clips: [...t.clips, { ...moving, startBeat: newStart }],
                        };
                      }
                      return t;
                    }),
                  };
                },
                false
              );
              if (targetTrackId && targetTrackId !== tid) {
                setSelectedTrackId(targetTrackId);
              }
            }}
            onResizeClip={(tid, cid, newDur) => {
              mutateProject(
                (prev) => ({
                  ...prev,
                  tracks: prev.tracks.map((t) =>
                    t.id !== tid
                      ? t
                      : {
                          ...t,
                          clips: t.clips.map((c) =>
                            c.id === cid ? { ...c, durationBeats: newDur } : c
                          ),
                        }
                  ),
                }),
                false
              );
            }}
            onTrimClipLeft={handleTrimClipLeft}
            onSplitClipAtPlayhead={handleSplitClip}
            onCopySelectedClip={handleCopyClip}
            onPasteClip={handlePasteClip}
            onDuplicateSelectedClip={handleDuplicateClip}
            onDeleteSelectedClip={handleDeleteSelectedClip}
            onDropLoopOnTrack={(tid, loop, beat) => handleAddLoopToTrack(tid, loop, beat)}
            onImportAudioFile={handleImportAudioFile}
            onExtendBars={(barsToAdd = 8) =>
              mutateProject((p) => ({ ...p, totalBars: p.totalBars + barsToAdd }))
            }
            onToggleLoopRegion={(startBeat, endBeat) =>
              mutateProject((p) => ({ ...p, loopStartBeat: startBeat, loopEndBeat: endBeat }))
            }
          />

          {showLoopDrawer && (
            <div className="fixed inset-0 z-40 md:static md:inset-auto md:z-auto flex">
              <LoopLibraryDrawer
                onClose={() => setShowLoopDrawer(false)}
                onAddLoopToTimeline={(loop) => handleAddLoopToTrack(selectedTrackId, loop, 0)}
              />
            </div>
          )}

          {showPresetDrawer && (
            <div className="fixed inset-0 z-40 md:static md:inset-auto md:z-auto flex">
              <PresetLibraryDrawer
                key={presetCategory}
                selectedTrack={selectedTrack}
                activeMasterPresetName={activeProject.master.presetName}
                masterSettings={activeProject.master}
                projectRootKey={activeProject.rootKey}
                customPresets={customPresets}
                initialCategory={presetCategory}
                onClose={() => setShowPresetDrawer(false)}
                onUpdateTrack={handleUpdateTrack}
                onApplyTrackFx={handleApplyTrackFx}
                onApplySynthTone={handleApplySynthTone}
                onApplyMasterPreset={handleApplyMasterPreset}
                onUpdateMaster={handleUpdateMaster}
                onOpenSavePresetModal={(editing) => handleOpenSavePresetModal(selectedTrack, editing)}
                onDuplicateCustomPreset={handleDuplicateCustomPreset}
                onDeleteCustomPreset={handleDeleteCustomPreset}
                onExportCustomPresets={handleExportCustomPresets}
                onImportCustomPresets={handleImportCustomPresets}
              />
            </div>
          )}

          {showInspector && !showLoopDrawer && !showPresetDrawer && (
            <>
              {/* Desktop Docked Inspector */}
              <div className="hidden lg:flex">
                <TrackInspector
                  track={selectedTrack}
                  selectedClip={selectedClip}
                  customPresets={customPresets}
                  onClose={() => setShowInspector(false)}
                  onUpdateTrack={handleUpdateTrack}
                  onUpdateAudioClip={handleUpdateAudioClip}
                  onOpenFxEditor={(t) => {
                    setSelectedTrackId(t.id);
                    openPresetsAt(t.type === 'vocal' ? 'vocals' : 'all');
                  }}
                  onOpenVocalStudio={() => setActiveSection('vocal')}
                  onSplitClip={handleSplitClip}
                  onDuplicateClip={handleDuplicateClip}
                  onDeleteClip={handleDeleteSelectedClip}
                />
              </div>

              {/* Mobile / Tablet Bottom Sheet Inspector */}
              <div
                className="fixed inset-0 z-50 flex items-end lg:hidden bg-black/65 backdrop-blur-xs"
                onClick={() => setShowInspector(false)}
              >
                <div
                  className="flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[#303542] bg-[#151821] pb-[env(safe-area-inset-bottom)] shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex justify-center py-2 shrink-0">
                    <span className="h-1 w-10 rounded-full bg-[#303542]" />
                  </div>
                  <TrackInspector
                    variant="sheet"
                    track={selectedTrack}
                    selectedClip={selectedClip}
                    customPresets={customPresets}
                    onClose={() => setShowInspector(false)}
                    onUpdateTrack={handleUpdateTrack}
                    onUpdateAudioClip={handleUpdateAudioClip}
                    onOpenFxEditor={(t) => {
                      setShowInspector(false);
                      setSelectedTrackId(t.id);
                      openPresetsAt(t.type === 'vocal' ? 'vocals' : 'all');
                    }}
                    onOpenVocalStudio={() => {
                      setShowInspector(false);
                      setActiveSection('vocal');
                    }}
                    onSplitClip={handleSplitClip}
                    onDuplicateClip={handleDuplicateClip}
                    onDeleteClip={handleDeleteSelectedClip}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Resizable Bottom Studio Dock (Desktop always; Mobile only when actively opened to avoid duplicate bottom nav bars) */}
        <div
          style={{ height: dockExpanded ? dockHeight : 44 }}
          className={`${
            dockExpanded ? 'flex max-h-[48dvh] md:max-h-none' : 'hidden md:flex'
          } shrink-0 flex-col border-t border-[#303542] bg-[#151821]`}
        >
          {/* Pointer Drag Resize Handle (Desktop) */}
          {dockExpanded && (
            <div
              onPointerDown={handleDockResizePointerDown}
              className="hidden sm:flex h-1.5 w-full cursor-ns-resize items-center justify-center bg-[#151821] hover:bg-[#3B82F6]/30 transition-colors"
              title="Drag to resize studio dock"
            >
              <GripHorizontal className="h-3 w-3 text-[#646D82]" />
            </div>
          )}

          <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#303542] bg-[#151821] px-2 sm:px-3 overflow-x-auto studio-scroll">
            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  { id: 'mixer', label: 'Mixer', icon: Sliders, red: false },
                  { id: 'drums', label: 'Beat Maker', icon: Drum, red: true },
                  { id: 'piano', label: 'Instruments', icon: Keyboard, red: false },
                  { id: 'vocal', label: 'Vocal Studio', icon: Mic, red: true },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = dockTab === tab.id && dockExpanded;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setDockTab(tab.id);
                      setDockExpanded(true);
                    }}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? tab.red
                          ? 'bg-[#EF4444]/16 text-[#F1F3F9] border border-[#EF4444]/45'
                          : 'bg-[#3B82F6]/18 text-[#F1F3F9] border border-[#3B82F6]/45'
                        : 'text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        active ? (tab.red ? 'text-[#EF4444]' : 'text-[#3B82F6]') : ''
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setDockExpanded((v) => !v)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
                aria-label={dockExpanded ? 'Collapse studio panel' : 'Expand studio panel'}
              >
                {dockExpanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronUp className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {dockExpanded && (
            <div className="flex-1 min-h-0 overflow-hidden">
              {dockTab === 'mixer' && (
                <MixerConsole
                  project={activeProject}
                  selectedTrackId={selectedTrackId}
                  metersRef={metersRef}
                  onSelectTrack={setSelectedTrackId}
                  onUpdateTrack={handleUpdateTrack}
                  onUpdateMaster={handleUpdateMaster}
                  onOpenSmartMaster={() => setShowSmartMaster(true)}
                  onOpenPresets={openPresetsAt}
                />
              )}
              {dockTab === 'drums' && (
                <DrumSequencer
                  drumTrack={activeDrumTrack}
                  activeClip={activeDrumClip}
                  currentBeat={currentBeat}
                  isPlaying={isPlaying}
                  onUpdateDrumClip={(tid, cid, nextDrum: DrumClipData) => {
                    mutateProject(
                      (prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) =>
                          t.id !== tid
                            ? t
                            : {
                                ...t,
                                drumKitId: nextDrum.kitId,
                                clips: t.clips.map((c) =>
                                  c.id === cid ? { ...c, drum: nextDrum } : c
                                ),
                              }
                        ),
                      }),
                      false
                    );
                  }}
                  onCreateDrumTrackAndClip={() => {
                    const newTrack = createTrack('drum', 'Drum Kit', activeProject.tracks.length);
                    newTrack.clips = [
                      {
                        id: generateId('clip'),
                        name: 'Drum Pattern',
                        type: 'drum',
                        startBeat: 0,
                        durationBeats: 16,
                        color: newTrack.color,
                        drum: buildPresetDrumClip('trap_808', 'trap'),
                      },
                    ];
                    mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
                    setSelectedTrackId(newTrack.id);
                    setSelectedClipId(newTrack.clips[0].id);
                  }}
                />
              )}
              {dockTab === 'piano' && (
                <PianoRollSynth
                  synthTrack={activeSynthTrack}
                  activeClip={activeSynthClip}
                  rootKey={activeProject.rootKey}
                  scale={activeProject.scale}
                  currentBeat={currentBeat}
                  isPlaying={isPlaying}
                  onUpdateSynth={(tid, synth: SynthSettings) => handleUpdateTrack(tid, { synth })}
                  onUpdateMidiNotes={(tid, cid, notes) => {
                    mutateProject(
                      (prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) =>
                          t.id !== tid
                            ? t
                            : {
                                ...t,
                                clips: t.clips.map((c) =>
                                  c.id === cid ? { ...c, midi: { notes } } : c
                                ),
                              }
                        ),
                      }),
                      false
                    );
                  }}
                  onCreateSynthTrackAndClip={() => {
                    const newTrack = createTrack(
                      'synth',
                      'Analog Keys',
                      activeProject.tracks.length
                    );
                    const clip: Clip = {
                      id: generateId('clip'),
                      name: 'Synth Melody',
                      type: 'midi',
                      startBeat: 0,
                      durationBeats: 16,
                      color: newTrack.color,
                      midi: { notes: [] },
                    };
                    newTrack.clips = [clip];
                    mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
                    setSelectedTrackId(newTrack.id);
                    setSelectedClipId(clip.id);
                  }}
                  onOpenChordSuggester={() => setShowChordSuggester(true)}
                />
              )}
              {dockTab === 'vocal' && (
                <VocalChainPanel
                  vocalTrack={activeVocalTrack}
                  selectedClip={selectedClip}
                  rootKey={activeProject.rootKey}
                  scale={activeProject.scale}
                  metersRef={metersRef}
                  customPresets={customPresets}
                  onUpdateTrack={handleUpdateTrack}
                  onCreateVocalTrack={() => handleAddTrack('vocal')}
                  onTuneClip={handleTuneClip}
                  onReverseClip={handleReverseClip}
                  onRestoreOriginalClip={handleRestoreOriginalClip}
                  onOpenVocalPresets={() => openPresetsAt('vocals')}
                  onOpenSavePresetModal={(editing) =>
                    handleOpenSavePresetModal(activeVocalTrack, editing)
                  }
                  onUpdateCustomPresetFromTrack={(id) => {
                    if (activeVocalTrack) handleUpdateCustomPresetFromTrack(activeVocalTrack, id);
                  }}
                  onDeleteCustomPreset={handleDeleteCustomPreset}
                  onError={(msg) => showToast(msg, 'error')}
                />
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#0B0D12] text-[#F1F3F9]">
      {showSplash && <SplashIntro onComplete={() => setShowSplash(false)} />}
      {!showSplash && sectionIntro && (
        <SectionIntro
          key={sectionIntro}
          section={sectionIntro}
          onComplete={() => setSectionIntro(null)}
        />
      )}
      {showLyricsModal && activeProject && (
        <LyricsPad
          lyrics={activeProject.lyrics ?? ''}
          onUpdateLyrics={(next) => mutateProject((p) => ({ ...p, lyrics: next }), false)}
          onClose={() => setShowLyricsModal(false)}
        />
      )}
      {/* Desktop Collapsible Left Sidebar */}
      <AppSidebar
        activeSection={activeSection}
        hasProject={Boolean(activeProject)}
        collapsed={sidebarCollapsed}
        theme={currentTheme}
        onToggleTheme={handleToggleTheme}
        onToggleCollapse={handleToggleSidebarCollapse}
        onSelectSection={handleSelectNavSection}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      />

      {/* Right Column: Slim Mobile Header + Dynamic Central Workspace + Mobile Bottom Nav */}
      <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
        {/* Slim Mobile Top Header (shown on <md screens when not inside TransportBar) */}
        {activeSection !== 'studio' && (
          <header className="flex md:hidden h-13 shrink-0 items-center justify-between border-b border-[#303542] bg-[#151821] px-2.5 pt-[env(safe-area-inset-top)]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex min-h-[44px] items-center gap-2 pr-2 text-sm font-bold text-[#F1F3F9]"
              aria-label="Open navigation menu"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg active:bg-[#20242F]">
                <Menu className="h-5 w-5 text-[#9299AB]" />
              </span>
              <StemlineLogo size="sm" />
              <div className="flex flex-col leading-none text-left">
                <span className="font-display text-sm font-bold tracking-wider text-[#F1F3F9]">
                  DOVEXIO
                </span>
                <span className="text-[8px] font-semibold tracking-[0.14em] text-[#9299AB]">
                  BY D.VORTEXX
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB]"
                title={currentTheme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                aria-label={currentTheme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              >
                {currentTheme === 'light' ? (
                  <Moon className="h-4 w-4 text-[#3B82F6]" />
                ) : (
                  <Sun className="h-4 w-4 text-[#F59E0B]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#9299AB]"
                aria-label="Quick search"
              >
                <Command className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setNewProjectModal({
                    open: true,
                    initialTemplate: 'blank',
                    targetSection: 'studio',
                  })
                }
                className="studio-brand-gradient flex h-9 items-center rounded-lg px-3 text-xs font-semibold text-white"
              >
                New
              </button>
            </div>
          </header>
        )}

        {/* Dynamic Central Workspace */}
        <main className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
          {renderMainWorkspace()}
        </main>

        {/* Mobile Bottom Thumb-Zone Nav & Docked Mini-Transport */}
        <MobileBottomNav
          activeSection={activeSection}
          hasProject={Boolean(activeProject)}
          project={activeProject}
          isPlaying={isPlaying}
          isRecording={isRecording}
          currentBeat={currentBeat}
          showMiniTransport={showFloatingTransport}
          onSelectSection={handleSelectNavSection}
          onTogglePlay={() => void handleTogglePlay()}
          onStop={handleStop}
          onToggleRecord={() => void handleToggleRecord()}
          onToggleLoop={() =>
            mutateProject((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
          }
          onExpandStudio={() => setActiveSection('studio')}
        />
      </div>

      {/* Mobile Full Drawer Menu for all remaining sections */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden bg-black/70 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-68 flex-col border-r border-[#303542] bg-[#151821] p-3 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#303542] pb-3">
              <div className="flex items-center gap-2.5">
                <StemlineLogo size="sm" />
                <div className="leading-tight">
                  <div className="font-display text-sm font-bold tracking-wider text-[#F1F3F9]">
                    DOVEXIO
                  </div>
                  <div className="text-[9px] font-semibold tracking-[0.14em] text-[#9299AB]">
                    BY D.VORTEXX · Record. Mix. Master.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-[#9299AB]"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {(
                [
                  { id: 'home', label: 'Studio Home', icon: Home },
                  { id: 'projects', label: 'My Projects', icon: FolderOpen },
                  { id: 'studio', label: 'Studio Timeline', icon: Activity },
                  { id: 'library', label: 'Sound Library', icon: Disc3 },
                  { id: 'vocal', label: 'Vocal Studio', icon: Mic2 },
                  { id: 'beats', label: 'Beat Maker', icon: Drum },
                  { id: 'instruments', label: 'Instruments', icon: Keyboard },
                  { id: 'mixer', label: 'Mixer', icon: Sliders },
                  { id: 'mastering', label: 'Mastering', icon: Sparkles },
                  { id: 'exports', label: 'Exports', icon: Download },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNavSection(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium ${
                      activeSection === item.id
                        ? 'bg-[#3B82F6]/20 text-[#F1F3F9]'
                        : 'text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[#303542] pt-2">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
              >
                <span className="flex items-center gap-2.5">
                  {currentTheme === 'light' ? (
                    <Moon className="h-4 w-4 text-[#3B82F6]" />
                  ) : (
                    <Sun className="h-4 w-4 text-[#F59E0B]" />
                  )}
                  <span>{currentTheme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                </span>
                <span className="rounded bg-[#20242F] px-2 py-0.5 text-[10px] font-semibold">
                  {currentTheme === 'light' ? 'Light' : 'Dark'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Floating Transport Bar outside Studio Timeline */}
      {showFloatingTransport && activeProject && (
        <FloatingTransport
          project={activeProject}
          isPlaying={isPlaying}
          isRecording={isRecording}
          currentBeat={currentBeat}
          onTogglePlay={() => void handleTogglePlay()}
          onStop={handleStop}
          onToggleRecord={() => void handleToggleRecord()}
          onToggleLoop={() =>
            mutateProject((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
          }
          onExpandStudio={() => setActiveSection('studio')}
        />
      )}

      {/* New Project Experience Modal */}
      {newProjectModal.open && (
        <NewProjectModal
          defaultBpm={settings.defaultBpm}
          defaultRootKey={settings.defaultRootKey}
          defaultScale={settings.defaultScale}
          initialTemplate={newProjectModal.initialTemplate}
          targetSectionLabel={
            newProjectModal.targetSection !== 'studio'
              ? (
                  {
                    vocal: 'Vocal Studio',
                    beats: 'Beat Maker',
                    instruments: 'Instruments',
                    mixer: 'Mixer',
                    mastering: 'Mastering',
                    exports: 'Exports',
                  } as Partial<Record<StudioNavSection, string>>
                )[newProjectModal.targetSection]
              : undefined
          }
          lastProject={projects[0] ?? null}
          onOpenLastProject={(p) => {
            const target = newProjectModal.targetSection;
            setNewProjectModal((m) => ({ ...m, open: false }));
            void openProject(p, target);
          }}
          onClose={() => setNewProjectModal((m) => ({ ...m, open: false }))}
          onCreate={(tplId, cfg, file) =>
            void handleCreateProjectWithConfig(tplId, cfg, file, newProjectModal.targetSection)
          }
        />
      )}

      {/* Quick Command Palette */}
      <CommandPalette
        open={commandPaletteOpen}
        actions={paletteActions}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* Studio Modals */}
      {showSmartMaster && activeProject && (
        <SmartMasterModal
          project={activeProject}
          onClose={() => setShowSmartMaster(false)}
          onApplyMaster={handleUpdateMaster}
        />
      )}
      {showChordSuggester && activeProject && (
        <ChordSuggesterModal
          project={activeProject}
          activeSynthSettings={activeSynthTrack?.synth}
          onClose={() => setShowChordSuggester(false)}
          onInsertProgression={handleInsertChordProgression}
        />
      )}
      {showExport && activeProject && (
        <ExportModal project={activeProject} onClose={() => setShowExport(false)} />
      )}
      {savePresetModal && (
        <SavePresetModal
          track={savePresetModal.track}
          editingPreset={savePresetModal.editing}
          onClose={() => setSavePresetModal(null)}
          onSave={handleSubmitSavePreset}
        />
      )}

      {/* Toast Feedback (Top-aligned on mobile so thumb nav stays clear) */}
      {toast && (
        <div
          className={`fixed top-14 inset-x-3 md:inset-x-auto md:top-auto md:bottom-14 md:right-4 z-50 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-2xl ${
            toast.kind === 'error'
              ? 'border-[#FF4057]/60 bg-[#1B1216] text-[#F1F3F9]'
              : 'border-[#303542] bg-[#151821] text-[#F1F3F9]'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#9299AB] hover:text-[#F1F3F9]"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
