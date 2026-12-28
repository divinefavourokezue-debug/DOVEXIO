import React, { useState } from 'react';
import { BookOpen, Copy, Download, FileText, Plus, Trash2, X } from 'lucide-react';

interface LyricsPadProps {
  lyrics: string;
  onUpdateLyrics: (nextLyrics: string) => void;
  onClose: () => void;
}

interface SavedSongNote {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

const LYRICS_STORAGE_KEY = 'stemline.saved.songs.v1';

function loadSavedSongs(): SavedSongNote[] {
  try {
    const raw = localStorage.getItem(LYRICS_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SavedSongNote[];
  } catch {
    return [];
  }
}

function persistSavedSongs(songs: SavedSongNote[]) {
  try {
    localStorage.setItem(LYRICS_STORAGE_KEY, JSON.stringify(songs));
  } catch {
    // Ignore
  }
}

export const LyricsPad: React.FC<LyricsPadProps> = ({ lyrics, onUpdateLyrics, onClose }) => {
  const [activeTab, setActiveTab] = useState<'current' | 'saved'>('current');
  const [songTitle, setSongTitle] = useState('Session Lyrics');
  const [savedSongs, setSavedSongs] = useState<SavedSongNote[]>(() => loadSavedSongs());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const handleSaveToLibrary = () => {
    const title = songTitle.trim() || 'Untitled Lyrics';
    const existingIdx = savedSongs.findIndex((s) => s.title === title);
    let next: SavedSongNote[];
    if (existingIdx >= 0) {
      next = [...savedSongs];
      next[existingIdx] = { ...next[existingIdx], content: lyrics, updatedAt: Date.now() };
    } else {
      next = [{ id: `song_${Date.now()}`, title, content: lyrics, updatedAt: Date.now() }, ...savedSongs];
    }
    setSavedSongs(next);
    persistSavedSongs(next);
    showToast(`Saved "${title}" to your lyrics library.`);
  };

  const handleLoadSong = (song: SavedSongNote) => {
    setSongTitle(song.title);
    onUpdateLyrics(song.content);
    setActiveTab('current');
    showToast(`Loaded "${song.title}".`);
  };

  const handleDeleteSavedSong = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = savedSongs.filter((s) => s.id !== id);
    setSavedSongs(next);
    persistSavedSongs(next);
    showToast('Deleted lyric sheet.');
  };

  const handleExportTxt = () => {
    const blob = new Blob([`${songTitle}\n${'='.repeat(songTitle.length)}\n\n${lyrics}`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${songTitle.toLowerCase().replace(/\s+/g, '_')}_lyrics.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported lyrics as .txt file.');
  };

  const handleCopyClipboard = async () => {
    try {
      await navigator.clipboard.writeText(lyrics);
      showToast('Copied lyrics to clipboard.');
    } catch {
      showToast('Unable to copy to clipboard.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] sm:h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-none sm:rounded-2xl border-0 sm:border border-[#303542] bg-[#151821] pb-[env(safe-area-inset-bottom)] sm:pb-0 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex h-13 sm:h-12 shrink-0 items-center justify-between border-b border-[#303542] bg-[#0B0D12] px-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EF4444]/18 text-[#EF4444]">
              <FileText className="h-4 w-4" />
            </div>
            <span className="font-display text-sm font-bold tracking-wider text-[#F1F3F9] truncate">
              Lyrics Pad
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {toast && (
              <span className="hidden sm:inline font-mono text-[10px] text-[#22D3EE] animate-pulse">
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
              aria-label="Close lyrics pad"
            >
              <X className="h-4.5 w-4.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>

        {/* Tab Switcher & Song Title */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 border-b border-[#303542] bg-[#151821] px-3 sm:px-4 py-2.5">
          <div className="grid grid-cols-2 sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('current')}
              className={`flex min-h-[38px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'current'
                  ? 'bg-[#EF4444]/16 text-[#F1F3F9] border border-[#EF4444]/45'
                  : 'text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]'
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-[#EF4444]" />
              <span>Lyric Sheet</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`flex min-h-[38px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'saved'
                  ? 'bg-[#3B82F6]/16 text-[#F1F3F9] border border-[#3B82F6]/45'
                  : 'text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span>Saved ({savedSongs.length})</span>
            </button>
          </div>

          {activeTab === 'current' && (
            <div className="flex w-full sm:w-auto items-center gap-2">
              <input
                type="text"
                value={songTitle}
                onChange={(e) => setSongTitle(e.target.value)}
                placeholder="Song Title..."
                className="h-10 sm:h-8 flex-1 min-w-0 sm:w-44 rounded-lg border border-[#303542] bg-[#0B0D12] px-3 sm:px-2.5 font-display text-base sm:text-xs text-[#F1F3F9] focus:border-[#EF4444] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveToLibrary}
                className="flex h-10 sm:h-8 shrink-0 items-center gap-1 rounded-lg bg-[#EF4444] px-4 sm:px-3 font-mono text-xs sm:text-[10px] font-semibold uppercase tracking-wider text-white shadow-md hover:bg-[#DC2626]"
              >
                <span>Save</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab Contents */}
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden p-4 bg-[#0B0D12]">
          {activeTab === 'current' ? (
            <div className="flex flex-1 flex-col space-y-3">
              <textarea
                value={lyrics}
                onChange={(e) => onUpdateLyrics(e.target.value)}
                placeholder="Write your verses, chorus, and bridge here... (Autosaved instantly)"
                className="flex-1 w-full resize-none rounded-xl border border-[#303542] bg-[#151821] p-4 font-mono text-sm leading-relaxed text-[#F1F3F9] placeholder-[#646D82] focus:border-[#EF4444] focus:outline-none studio-scroll"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 text-[11px] text-[#9299AB]">
                  <span>{lyrics.split(/\s+/).filter(Boolean).length} words</span>
                  <span>·</span>
                  <span>{lyrics.split('\n').filter(Boolean).length} lines</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyClipboard}
                    className="flex h-9 sm:h-8 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs text-[#F1F3F9] hover:border-[#3B82F6]"
                  >
                    <Copy className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#3B82F6]" />
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTxt}
                    className="flex h-9 sm:h-8 items-center gap-1.5 rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs text-[#F1F3F9] hover:border-[#22D3EE]"
                  >
                    <Download className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#22D3EE]" />
                    <span>Export .txt</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col overflow-y-auto studio-scroll space-y-2 pr-1">
              {savedSongs.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <BookOpen className="h-10 w-10 text-[#646D82] mb-3 opacity-60" />
                  <p className="text-sm font-medium text-[#F1F3F9]">No Saved Lyrics Yet</p>
                  <p className="mt-1 text-xs text-[#9299AB]">
                    Type your lyrics in the Lyric Sheet tab and click Save to store them here safely on this device.
                  </p>
                </div>
              ) : (
                savedSongs.map((song) => (
                  <div
                    key={song.id}
                    onClick={() => handleLoadSong(song)}
                    className="flex items-center justify-between rounded-xl border border-[#303542] bg-[#151821] p-3.5 transition-colors cursor-pointer hover:border-[#3B82F6]"
                  >
                    <div className="flex flex-col min-w-0 pr-3">
                      <span className="font-display text-sm font-bold text-[#F1F3F9] truncate">
                        {song.title}
                      </span>
                      <span className="mt-0.5 text-xs text-[#9299AB] truncate font-mono">
                        {song.content.slice(0, 72) || 'Empty lyrics...'}
                      </span>
                      <span className="mt-1 font-mono text-[9px] text-[#646D82]">
                        Updated {new Date(song.updatedAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSavedSong(song.id, e)}
                        className="rounded-lg p-2 text-[#9299AB] hover:bg-[#EF4444]/18 hover:text-[#EF4444]"
                        title="Delete saved song"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
