import React, { useState } from 'react';
import { Download, FileJson, Loader2, Package, X } from 'lucide-react';
import { Project } from '../types/studio';
import { audioEngine } from '../lib/audioEngine';
import {
  analyzeAudioBufferMetrics,
  encodeAudioBufferToWav,
  normalizeBufferToTargetLufs,
  renderProjectOffline,
  triggerDownload,
} from '../lib/wavExporter';
import { blobToUint8, createZipBlob } from '../lib/zipBuilder';
import { downloadProjectJson } from '../lib/storage';

interface ExportModalProps {
  project: Project;
  variant?: 'modal' | 'workspace';
  onClose?: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  variant = 'modal',
  onClose,
}) => {
  const defaultSlug =
    project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stemline-mix';
  const [fileSlug, setFileSlug] = useState(defaultSlug);
  const [bitDepth, setBitDepth] = useState<16 | 24>(24);
  const [sampleRate, setSampleRate] = useState<44100 | 48000>(44100);
  const [normalizeTarget, setNormalizeTarget] = useState<string>('off');
  const [rendering, setRendering] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const safeSlug =
    fileSlug.toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-|-$/g, '') || 'stemline-mix';

  const bounceMasterWav = async () => {
    setError(null);
    setLastSummary(null);
    setRendering('master');
    try {
      const rendered = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate,
        tailSeconds: 1.5,
      });
      if (normalizeTarget !== 'off') {
        normalizeBufferToTargetLufs(rendered, Number(normalizeTarget), project.master.limiterCeiling);
      }
      const metrics = analyzeAudioBufferMetrics(rendered);
      const wavBlob = encodeAudioBufferToWav(rendered, bitDepth);
      const normTag = normalizeTarget !== 'off' ? `-${Math.abs(Number(normalizeTarget))}lufs` : '';
      triggerDownload(
        wavBlob,
        `${safeSlug}-master${normTag}-${bitDepth}bit-${sampleRate / 1000}k.wav`
      );
      setLastSummary(
        `Exported ${(wavBlob.size / (1024 * 1024)).toFixed(1)} MB WAV · ${metrics.estimatedLufs.toFixed(1)} LUFS (BS.1770) · ${metrics.peakDb.toFixed(1)} dBTP`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'WAV export failed.');
    } finally {
      setRendering(null);
    }
  };

  const bounceStem = async (trackId: string, trackName: string) => {
    setError(null);
    setRendering(trackId);
    try {
      const rendered = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate,
        soloTrackId: trackId,
        tailSeconds: 1.2,
      });
      const wavBlob = encodeAudioBufferToWav(rendered, bitDepth);
      const trackSlug = trackName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'stem';
      triggerDownload(wavBlob, `${safeSlug}-${trackSlug}.wav`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stem export failed.');
    } finally {
      setRendering(null);
    }
  };

  const bounceReleasePackZip = async () => {
    setError(null);
    setLastSummary(null);
    setRendering('zip');
    try {
      const entries: Array<{ name: string; data: Uint8Array }> = [];

      const masterBuf = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate,
        tailSeconds: 1.5,
      });
      if (normalizeTarget !== 'off') {
        normalizeBufferToTargetLufs(
          masterBuf,
          Number(normalizeTarget),
          project.master.limiterCeiling
        );
      }
      const metrics = analyzeAudioBufferMetrics(masterBuf);
      const masterBlob = encodeAudioBufferToWav(masterBuf, bitDepth);
      const normTag = normalizeTarget !== 'off' ? `-${Math.abs(Number(normalizeTarget))}lufs` : '';
      entries.push({
        name: `${safeSlug}-MASTER${normTag}-${bitDepth}bit-${sampleRate / 1000}k.wav`,
        data: await blobToUint8(masterBlob),
      });

      for (const track of project.tracks) {
        const stemBuf = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
          sampleRate,
          soloTrackId: track.id,
          tailSeconds: 1.2,
        });
        const stemSlug =
          track.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stem';
        entries.push({
          name: `stems/${safeSlug}-${stemSlug}.wav`,
          data: await blobToUint8(encodeAudioBufferToWav(stemBuf, bitDepth)),
        });
      }

      const reportLines = [
        '==================================================',
        '  STEMLINE STUDIO — MASTERING QC REPORT',
        '==================================================',
        `Project:          ${project.name}`,
        `Tempo / Key:      ${project.bpm} BPM · ${project.rootKey} ${project.scale}`,
        `Format:           ${bitDepth}-bit PCM WAV · ${sampleRate} Hz Stereo`,
        `Loudness Norm:    ${normalizeTarget === 'off' ? 'Raw Master Dynamics' : `${normalizeTarget}.0 LUFS Target`}`,
        '--------------------------------------------------',
        `Integrated LUFS:  ${metrics.estimatedLufs.toFixed(1)} LUFS (ITU-R BS.1770-4)`,
        `True Peak:        ${metrics.peakDb.toFixed(1)} dBTP (4x Oversampled)`,
        `RMS Loudness:     ${metrics.rmsDb.toFixed(1)} dBFS`,
        `Dynamic Crest:    ${metrics.crestDb.toFixed(1)} dB`,
        `Spectral L/M/H:   ${metrics.lowEnergyDb.toFixed(1)} / ${metrics.midEnergyDb.toFixed(1)} / ${metrics.highEnergyDb.toFixed(1)} dB`,
        `Duration:         ${metrics.durationSeconds.toFixed(2)} s`,
        `Limiter Ceiling:  ${project.master.limiterCeiling.toFixed(1)} dBTP`,
        `Stereo Width:     ${Math.round(project.master.stereoWidth * 100)}% (Sub Mono <120Hz: ${project.master.subMonoEnabled !== false ? 'ON' : 'OFF'})`,
        `Reverb Space:     ${(project.master.reverbSpace ?? 'plate').toUpperCase()}`,
        '--------------------------------------------------',
        `Exported Tracks:  ${project.tracks.length} individual stems in /stems/`,
        `Timestamp:        ${new Date().toISOString()}`,
        '==================================================',
      ].join('\n');

      entries.push({
        name: 'MASTER_QC_REPORT.txt',
        data: new TextEncoder().encode(reportLines),
      });

      const zipBlob = await createZipBlob(entries);
      triggerDownload(zipBlob, `${safeSlug}-release-pack.zip`);
      setLastSummary(
        `Packaged ${(zipBlob.size / (1024 * 1024)).toFixed(1)} MB ZIP · Master + ${project.tracks.length} Stems + QC Report (${metrics.estimatedLufs.toFixed(1)} LUFS)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Release pack export failed.');
    } finally {
      setRendering(null);
    }
  };

  const innerContent = (
    <div className="space-y-5">
      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-[#9299AB]">Output File Prefix</span>
        <input
          type="text"
          value={fileSlug}
          onChange={(e) => setFileSlug(e.target.value)}
          className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 font-mono text-base sm:text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
          placeholder="my-track-mix"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-[#9299AB]">Bit Depth</span>
          <select
            value={bitDepth}
            onChange={(e) => setBitDepth(Number(e.target.value) as 16 | 24)}
            className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-sm sm:text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value={24} className="bg-[#151821]">24-bit PCM (Studio Master)</option>
            <option value={16} className="bg-[#151821]">16-bit PCM (Dithered CD)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-[#9299AB]">Sample Rate</span>
          <select
            value={sampleRate}
            onChange={(e) => setSampleRate(Number(e.target.value) as 44100 | 48000)}
            className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-sm sm:text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value={44100} className="bg-[#151821]">44.1 kHz (Streaming)</option>
            <option value={48000} className="bg-[#151821]">48 kHz (Video / Pro)</option>
          </select>
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-[#9299AB]">
          Loudness Normalization (ITU-R BS.1770-4 True-Peak)
        </span>
        <select
          value={normalizeTarget}
          onChange={(e) => setNormalizeTarget(e.target.value)}
          className="h-10 sm:h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-sm sm:text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
        >
          <option value="off" className="bg-[#151821]">Off — Keep Raw Master Dynamics</option>
          <option value="-14" className="bg-[#151821]">-14.0 LUFS (Spotify / Tidal / Streaming)</option>
          <option value="-13" className="bg-[#151821]">-13.0 LUFS (YouTube / Video)</option>
          <option value="-16" className="bg-[#151821]">-16.0 LUFS (Apple Music / Dynamic)</option>
          <option value="-9" className="bg-[#151821]">-9.0 LUFS (Club / Maximum Loudness)</option>
        </select>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => void bounceMasterWav()}
          disabled={rendering !== null}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 disabled:opacity-60 transition-all"
        >
          {rendering === 'master' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Rendering master...</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              <span>Master WAV ({bitDepth}-bit)</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => void bounceReleasePackZip()}
          disabled={rendering !== null}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#22C55E]/60 bg-[#22C55E]/15 px-4 text-xs font-semibold text-[#22C55E] hover:bg-[#22C55E]/25 disabled:opacity-60 transition-colors"
          title="Downloads 1 ZIP with Master WAV + every isolated stem WAV + Mastering QC Report"
        >
          {rendering === 'zip' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Bundling ZIP...</span>
            </>
          ) : (
            <>
              <Package className="h-4 w-4" />
              <span>Release Pack (.zip)</span>
            </>
          )}
        </button>
      </div>

      {lastSummary && (
        <div className="rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-3.5 py-2.5 text-xs text-[#F1F3F9] font-mono tabular-nums">
          {lastSummary}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-[#FF4057]/40 bg-[#FF4057]/10 px-3.5 py-2.5 text-xs text-[#F1F3F9]">
          {error}
        </div>
      )}

      {/* Individual Track Stems */}
      <div className="space-y-2 border-t border-[#303542] pt-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9299AB]">
          Bounce Individual Stems
        </h3>
        <div className="divide-y divide-[#303542] rounded-xl border border-[#303542] bg-[#0B0D12]">
          {project.tracks.map((t) => (
            <div key={t.id} className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                <span className="truncate text-xs font-medium text-[#F1F3F9]">{t.name}</span>
              </div>
              <button
                type="button"
                disabled={rendering !== null}
                onClick={() => void bounceStem(t.id, t.name)}
                className="flex items-center gap-1 rounded-lg border border-[#303542] bg-[#151821] px-2.5 py-1 text-[11px] text-[#F1F3F9] hover:border-[#3B82F6] hover:text-[#60A5FA] disabled:opacity-50"
              >
                {rendering === t.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Download className="h-3 w-3" />
                )}
                <span>WAV</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-[#303542] pt-4">
        <button
          type="button"
          onClick={() => downloadProjectJson(project)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#303542] bg-[#20242F] px-4 text-xs font-medium text-[#F1F3F9] hover:border-[#EF4444] transition-colors"
        >
          <FileJson className="h-4 w-4 text-[#EF4444]" />
          <span>Download Project Backup (.stemline.json)</span>
        </button>
      </div>
    </div>
  );

  if (variant === 'workspace') {
    return (
      <div className="flex h-full flex-col bg-[#0B0D12] overflow-y-auto studio-scroll">
        <div className="border-b border-[#303542] bg-[#151821] px-5 py-4">
          <h1 className="font-display text-base font-bold text-[#F1F3F9]">
            Exports · {project.name}
          </h1>
          <p className="text-xs text-[#9299AB]">
            Render lossless 16/24-bit stereo WAV masters, multi-track stems, or project backups locally.
          </p>
        </div>
        <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
          <div className="rounded-2xl border border-[#303542] bg-[#151821] p-5">{innerContent}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export and backup"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-[#303542] bg-[#151821] pb-[env(safe-area-inset-bottom)] sm:pb-0 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-[#303542]" />
        </div>
        <div className="flex items-center justify-between border-b border-[#303542] px-4 sm:px-5 py-3.5 sm:py-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">Export &amp; Backup</h2>
            <p className="text-[11px] text-[#9299AB]">
              Render lossless stereo PCM WAV masters locally on your device.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
              aria-label="Close export modal"
            >
              <X className="h-4.5 w-4.5 sm:h-4 sm:w-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain studio-scroll p-4 sm:p-5">{innerContent}</div>
      </div>
    </div>
  );
};
