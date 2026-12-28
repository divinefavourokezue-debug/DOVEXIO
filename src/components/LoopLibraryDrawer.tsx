import React, { useMemo, useState } from 'react';
import {
  Clock,
  Loader2,
  Play,
  Plus,
  Search,
  Square,
  Star,
  X,
} from 'lucide-react';
import { LoopItem, RootKey } from '../types/studio';
import { BUILT_IN_LOOPS, renderLoopToBuffer } from '../lib/loopGenerator';
import { audioEngine } from '../lib/audioEngine';

interface LoopLibraryDrawerProps {
  variant?: 'drawer' | 'workspace';
  onClose?: () => void;
  onAddLoopToTimeline: (loop: LoopItem) => Promise<void>;
}

const FAV_STORAGE_KEY = 'stemline.sounds.favorites.v1';
const RECENTS_STORAGE_KEY = 'stemline.sounds.recents.v1';

const CATEGORIES: Array<{ id: 'all' | LoopItem['category']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'drums', label: 'Drums' },
  { id: 'bass', label: 'Bass' },
  { id: 'chords', label: 'Chords' },
  { id: 'melody', label: 'Melody' },
  { id: 'texture', label: 'Texture' },
  { id: 'fx', label: 'Effects' },
];

const GENRES = [
  'All Genres',
  'Afrobeats',
  'Hip-Hop',
  'Trap',
  'R&B',
  'Gospel',
  'Lo-Fi',
  'Pop',
  'House',
] as const;

const KEYS: Array<'all' | RootKey> = ['all', 'C', 'D', 'Eb', 'F', 'G', 'Ab', 'A', 'Bb'];

function loadIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getLoopWaveformBars(loopId: string): number[] {
  let seed = 0;
  for (let i = 0; i < loopId.length; i++) {
    seed = (seed * 31 + loopId.charCodeAt(i)) | 0;
  }
  return Array.from({ length: 18 }, (_, i) => {
    const n = Math.abs(Math.sin(seed * 0.09 + i * 0.72));
    return Math.max(0.2, n);
  });
}

export const LoopLibraryDrawer: React.FC<LoopLibraryDrawerProps> = ({
  variant = 'drawer',
  onClose,
  onAddLoopToTimeline,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | LoopItem['category']>('all');
  const [genreFilter, setGenreFilter] = useState<string>('All Genres');
  const [bpmFilter, setBpmFilter] = useState<'all' | 'slow' | 'mid' | 'fast'>('all');
  const [keyFilter, setKeyFilter] = useState<'all' | RootKey>('all');
  const [collectionTab, setCollectionTab] = useState<'all' | 'favorites' | 'recent'>('all');

  const [favorites, setFavorites] = useState<string[]>(() => loadIds(FAV_STORAGE_KEY));
  const [recents, setRecents] = useState<string[]>(() => loadIds(RECENTS_STORAGE_KEY));

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
  };

  const recordRecent = (id: string) => {
    setRecents((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 12);
      try {
        localStorage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const filteredLoops = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BUILT_IN_LOOPS.filter((loop) => {
      if (collectionTab === 'favorites' && !favorites.includes(loop.id)) return false;
      if (collectionTab === 'recent' && !recents.includes(loop.id)) return false;
      if (category !== 'all' && loop.category !== category) return false;
      if (genreFilter !== 'All Genres') {
        const g = loop.genre.toLowerCase();
        const gf = genreFilter.toLowerCase();
        if (gf === 'hip-hop' && g !== 'trap' && g !== 'hip-hop') return false;
        if (gf !== 'hip-hop' && g !== gf) return false;
      }
      if (bpmFilter === 'slow' && loop.bpm >= 100) return false;
      if (bpmFilter === 'mid' && (loop.bpm < 100 || loop.bpm > 124)) return false;
      if (bpmFilter === 'fast' && loop.bpm <= 124) return false;
      if (keyFilter !== 'all' && loop.key !== keyFilter) return false;
      if (!q) return true;
      return (
        loop.name.toLowerCase().includes(q) ||
        loop.genre.toLowerCase().includes(q) ||
        loop.category.toLowerCase().includes(q) ||
        loop.description.toLowerCase().includes(q)
      );
    });
  }, [bpmFilter, category, collectionTab, favorites, genreFilter, keyFilter, query, recents]);

  const handlePreview = async (loop: LoopItem) => {
    if (previewingId === loop.id) {
      audioEngine.stopPreview();
      setPreviewingId(null);
      return;
    }
    try {
      setLoadingId(loop.id);
      recordRecent(loop.id);
      const buf = await renderLoopToBuffer(loop);
      await audioEngine.previewBuffer(buf);
      setPreviewingId(loop.id);
    } finally {
      setLoadingId(null);
    }
  };

  const handleAdd = async (loop: LoopItem) => {
    try {
      setAddingId(loop.id);
      recordRecent(loop.id);
      await onAddLoopToTimeline(loop);
    } finally {
      setAddingId(null);
    }
  };

  const isWorkspace = variant === 'workspace';

  return (
    <aside
      className={
        isWorkspace
          ? 'flex h-full w-full flex-col bg-[#0B0D12]'
          : 'flex h-full w-full md:w-84 shrink-0 flex-col border-l border-[#303542] bg-[#151821]'
      }
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[#303542] bg-[#151821] px-4 py-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">Sound Library</h2>
          <p className="text-[11px] text-[#9299AB]">
            {BUILT_IN_LOOPS.length} offline royalty-free loops · drag onto any track
          </p>
        </div>
        {onClose && !isWorkspace && (
          <button
            type="button"
            onClick={() => {
              audioEngine.stopPreview();
              onClose();
            }}
            className="flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
            aria-label="Close sound library"
          >
            <X className="h-4.5 w-4.5 sm:h-4 sm:w-4" />
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <div className="shrink-0 border-b border-[#303542] bg-[#151821]/70 p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <div className="relative flex-1 min-w-0 sm:min-w-[180px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 sm:left-2.5 sm:h-3.5 sm:w-3.5 -translate-y-1/2 text-[#646D82]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Afrobeat, 808, Rhodes, drums..."
              className="h-10 sm:h-8 w-full rounded-lg border border-[#303542] bg-[#0B0D12] pl-9 sm:pl-8 pr-3 text-base sm:text-xs text-[#F1F3F9] placeholder:text-[#646D82] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 sm:flex items-center rounded-lg border border-[#303542] bg-[#0B0D12] p-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'favorites', label: 'Starred', icon: Star },
                { id: 'recent', label: 'Recent', icon: Clock },
              ] as const
            ).map((tab) => {
              const Icon = 'icon' in tab ? tab.icon : null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCollectionTab(tab.id)}
                  className={`flex min-h-[34px] sm:min-h-0 items-center justify-center gap-1 rounded-md px-2 py-1 text-xs sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
                    collectionTab === tab.id
                      ? tab.id === 'favorites'
                        ? 'bg-[#EF4444] text-white'
                        : 'bg-[#2563EB] text-white'
                      : 'text-[#9299AB] hover:text-[#F1F3F9]'
                  }`}
                >
                  {Icon && <Icon className="h-3.5 w-3.5 sm:h-3 sm:w-3" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto pb-0.5 studio-scroll snap-x">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`min-h-[34px] sm:min-h-0 snap-start rounded-lg px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === cat.id
                  ? 'bg-[#EF4444] text-white font-semibold'
                  : 'bg-[#20242F] text-[#9299AB] hover:text-[#F1F3F9]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Genre / BPM / Key Filter Row */}
        <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-1.5">
          <select
            value={genreFilter}
            onChange={(e) => setGenreFilter(e.target.value)}
            className="h-9 sm:h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs sm:text-[11px] text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Filter by genre"
          >
            {GENRES.map((g) => (
              <option key={g} value={g} className="bg-[#151821]">
                {g}
              </option>
            ))}
          </select>

          <select
            value={bpmFilter}
            onChange={(e) => setBpmFilter(e.target.value as typeof bpmFilter)}
            className="h-9 sm:h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 text-xs sm:text-[11px] text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Filter by tempo"
          >
            <option value="all" className="bg-[#151821]">All BPM</option>
            <option value="slow" className="bg-[#151821]">&lt; 100 BPM</option>
            <option value="mid" className="bg-[#151821]">100–124 BPM</option>
            <option value="fast" className="bg-[#151821]">125+ BPM</option>
          </select>

          <select
            value={keyFilter}
            onChange={(e) => setKeyFilter(e.target.value as typeof keyFilter)}
            className="h-9 sm:h-7 rounded-lg border border-[#303542] bg-[#0B0D12] px-2 font-mono text-xs sm:text-[11px] text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
            aria-label="Filter by key"
          >
            {KEYS.map((k) => (
              <option key={k} value={k} className="bg-[#151821]">
                {k === 'all' ? 'All Keys' : `Key: ${k}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sound Results */}
      <div className="flex-1 overflow-y-auto overscroll-contain studio-scroll p-3 pb-6 sm:pb-3">
        {filteredLoops.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#646D82]">
            No sounds match your active filters.
          </div>
        ) : (
          <div
            className={
              isWorkspace
                ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5'
                : 'space-y-1.5'
            }
          >
            {filteredLoops.map((loop) => {
              const isPreviewing = previewingId === loop.id;
              const isLoading = loadingId === loop.id;
              const isAdding = addingId === loop.id;
              const isFav = favorites.includes(loop.id);
              const bars = getLoopWaveformBars(loop.id);

              return (
                <div
                  key={loop.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-stemline-loop', JSON.stringify(loop));
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  className="group flex items-center gap-2.5 rounded-xl border border-[#303542] bg-[#151821] px-3 py-2.5 hover:border-[#3B82F6]/65 hover:bg-[#20242F]/70 transition-colors cursor-grab active:cursor-grabbing"
                >
                  <button
                    type="button"
                    onClick={() => void handlePreview(loop)}
                    className={`flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      isPreviewing
                        ? 'border-[#EF4444] bg-[#EF4444] text-white'
                        : 'border-[#303542] bg-[#0B0D12] text-[#F1F3F9] hover:border-[#3B82F6] hover:text-[#3B82F6]'
                    }`}
                    aria-label={isPreviewing ? `Stop ${loop.name}` : `Preview ${loop.name}`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isPreviewing ? (
                      <Square className="h-3 w-3 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#F1F3F9]">
                        {loop.name}
                      </span>
                      <svg
                        width="44"
                        height="14"
                        viewBox="0 0 44 14"
                        className="shrink-0 opacity-85"
                        aria-hidden="true"
                      >
                        {bars.map((v, i) => (
                          <rect
                            key={i}
                            x={i * 2.4}
                            y={7 - v * 6}
                            width={1.6}
                            height={Math.max(2, v * 12)}
                            rx={0.5}
                            fill={i % 2 === 0 ? '#EF4444' : '#3B82F6'}
                          />
                        ))}
                      </svg>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#9299AB] tabular-nums">
                      <span>{loop.genre}</span>
                      <span aria-hidden="true">·</span>
                      <span>{loop.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{loop.key}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleFavorite(loop.id)}
                    className={`flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-md transition-colors ${
                      isFav ? 'text-[#EF4444]' : 'text-[#646D82] hover:text-[#EF4444]'
                    }`}
                    aria-label={isFav ? `Unfavorite ${loop.name}` : `Favorite ${loop.name}`}
                  >
                    <Star className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${isFav ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleAdd(loop)}
                    disabled={isAdding}
                    className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border border-[#303542] bg-[#0B0D12] text-[#F1F3F9] hover:border-[#3B82F6] hover:bg-[#3B82F6] hover:text-white disabled:opacity-50 transition-colors"
                    title="Add loop to timeline"
                    aria-label={`Add ${loop.name} to timeline`}
                  >
                    {isAdding ? (
                      <Loader2 className="h-4 w-4 sm:h-3.5 sm:w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
