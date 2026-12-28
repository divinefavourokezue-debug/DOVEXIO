import React, { useState } from 'react';
import { Check, Loader2, Wand2, X } from 'lucide-react';
import {
  MASTER_PRESETS,
  MasterSettings,
  MixMetrics,
  Project,
  SmartMasterResult,
} from '../types/studio';
import { audioEngine } from '../lib/audioEngine';
import { analyzeAudioBufferMetrics, renderProjectOffline } from '../lib/wavExporter';

interface SmartMasterModalProps {
  project: Project;
  onClose: () => void;
  onApplyMaster: (patch: Partial<MasterSettings>) => void;
}

const TARGET_OPTIONS = [
  { id: 'streaming', label: 'Streaming (-14 LUFS)' },
  { id: 'club', label: 'Club / Loud (-9 LUFS)' },
  { id: 'youtube', label: 'Video / YouTube (-13 LUFS)' },
  { id: 'dynamic', label: 'Dynamic / Acoustic (-16 LUFS)' },
] as const;

export const SmartMasterModal: React.FC<SmartMasterModalProps> = ({
  project,
  onClose,
  onApplyMaster,
}) => {
  const [targetPlatform, setTargetPlatform] = useState<'streaming' | 'club' | 'youtube' | 'dynamic'>('streaming');
  const [genre, setGenre] = useState(project.genre || 'pop');
  const [analyzing, setAnalyzing] = useState(false);
  const [metrics, setMetrics] = useState<MixMetrics | null>(null);
  const [result, setResult] = useState<SmartMasterResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const runAnalysis = async () => {
    setError(null);
    setApplied(false);
    setAnalyzing(true);
    try {
      const rendered = await renderProjectOffline(project, audioEngine.getAllAssetBuffers(), {
        sampleRate: 44100,
        bypassMasterFx: true,
        tailSeconds: 0.4,
      });
      const measured = analyzeAudioBufferMetrics(rendered);
      setMetrics(measured);

      const res = await fetch('/api/studio/master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...measured,
          genre,
          targetPlatform,
          trackCount: project.tracks.length,
          bpm: project.bpm,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Smart Mastering request failed.');
      }
      setResult(data as SmartMasterResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete Smart Mastering analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const applyResult = () => {
    if (!result) return;
    onApplyMaster({
      ...result.settings,
      bypassMasterFx: false,
      presetName: result.presetName,
    });
    setApplied(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Smart Mastering"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#303542] bg-[#151821] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#303542] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EF4444]/15 text-[#EF4444]">
              <Wand2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">Smart Mastering</h2>
              <p className="text-[11px] text-[#9299AB]">
                Measures real mix dynamics and frequency balance to calibrate your master bus.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
            aria-label="Close Smart Mastering"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Genre Profile</span>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="pop" className="bg-[#151821]">Pop</option>
                <option value="rnb" className="bg-[#151821]">R&amp;B</option>
                <option value="hip_hop" className="bg-[#151821]">Hip-Hop</option>
                <option value="trap" className="bg-[#151821]">Trap</option>
                <option value="house" className="bg-[#151821]">House</option>
                <option value="lofi" className="bg-[#151821]">Lo-Fi</option>
                <option value="afrobeats" className="bg-[#151821]">Afrobeats</option>
                <option value="gospel" className="bg-[#151821]">Gospel</option>
                <option value="rock" className="bg-[#151821]">Rock</option>
                <option value="jazz" className="bg-[#151821]">Jazz</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Loudness Target</span>
              <select
                value={targetPlatform}
                onChange={(e) => setTargetPlatform(e.target.value as typeof targetPlatform)}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                {TARGET_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#151821]">
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void runAnalysis()}
            disabled={analyzing}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg studio-brand-gradient px-4 text-xs font-semibold text-white shadow-lg shadow-[#2563EB]/25 hover:brightness-110 disabled:opacity-60 transition-all"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analyzing mix &amp; crafting master chain...</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>Analyze Mix &amp; Suggest Master</span>
              </>
            )}
          </button>

          {error && (
            <div className="rounded-lg border border-[#FF4057]/40 bg-[#FF4057]/10 px-3.5 py-2.5 text-xs text-[#F1F3F9]">
              {error}
            </div>
          )}

          {metrics && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold text-[#9299AB]">
                Measured Pre-Master Acoustics
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-xs">
                <div className="rounded-lg border border-[#303542] bg-[#0B0D12] p-2.5">
                  <div className="font-sans text-[10px] text-[#646D82]">Peak</div>
                  <div className="mt-0.5 font-semibold text-[#F1F3F9]">{metrics.peakDb} dBFS</div>
                </div>
                <div className="rounded-lg border border-[#303542] bg-[#0B0D12] p-2.5">
                  <div className="font-sans text-[10px] text-[#646D82]">Est. LUFS</div>
                  <div className="mt-0.5 font-semibold text-[#60A5FA]">{metrics.estimatedLufs}</div>
                </div>
                <div className="rounded-lg border border-[#303542] bg-[#0B0D12] p-2.5">
                  <div className="font-sans text-[10px] text-[#646D82]">Dynamic Crest</div>
                  <div className="mt-0.5 font-semibold text-[#F1F3F9]">{metrics.crestDb} dB</div>
                </div>
                <div className="rounded-lg border border-[#303542] bg-[#0B0D12] p-2.5">
                  <div className="font-sans text-[10px] text-[#646D82]">L / M / H dB</div>
                  <div className="mt-0.5 text-[11px] font-semibold text-[#9299AB]">
                    {Math.round(metrics.lowEnergyDb)}/{Math.round(metrics.midEnergyDb)}/
                    {Math.round(metrics.highEnergyDb)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-[#303542] bg-[#0B0D12] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#60A5FA]">
                    {result.presetName}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#9299AB]">{result.summary}</p>
                </div>
                <span className="font-mono text-xs text-[#22C55E] tabular-nums whitespace-nowrap">
                  Target {result.targetLufs} LUFS
                </span>
              </div>

              {result.notes.length > 0 && (
                <ul className="space-y-1 text-xs text-[#9299AB]">
                  {result.notes.map((n, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[#EF4444]">·</span>
                      <span>{n}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid grid-cols-3 gap-2 border-t border-[#303542] pt-3 font-mono text-[11px] tabular-nums">
                <div>
                  <span className="font-sans text-[10px] text-[#646D82]">Low / Mid / High</span>
                  <div className="text-[#F1F3F9]">
                    {result.settings.eqLowGain.toFixed(1)} / {result.settings.eqMidGain.toFixed(1)} /{' '}
                    {result.settings.eqHighGain.toFixed(1)} dB
                  </div>
                </div>
                <div>
                  <span className="font-sans text-[10px] text-[#646D82]">Comp Ratio</span>
                  <div className="text-[#F1F3F9]">
                    {result.settings.compRatio.toFixed(1)}:1 @ {result.settings.compThreshold} dB
                  </div>
                </div>
                <div>
                  <span className="font-sans text-[10px] text-[#646D82]">Ceiling / Gain</span>
                  <div className="text-[#F1F3F9]">
                    {result.settings.limiterCeiling.toFixed(1)} / +
                    {result.settings.makeupGain.toFixed(1)} dB
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={applyResult}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#22C55E] px-4 text-xs font-semibold text-[#0B0D12] hover:brightness-110 transition-all"
              >
                {applied ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Applied to Master Bus</span>
                  </>
                ) : (
                  <span>Apply Master Chain</span>
                )}
              </button>
            </div>
          )}

          <div className="border-t border-[#303542] pt-4 space-y-2">
            <h3 className="text-[11px] font-semibold text-[#646D82]">
              Quick offline master presets
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {Object.entries(MASTER_PRESETS).map(([id, preset]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onApplyMaster({ ...preset.settings, bypassMasterFx: false });
                    onClose();
                  }}
                  className="rounded-lg border border-[#303542] bg-[#20242F] px-2.5 py-2 text-xs font-medium text-[#F1F3F9] hover:border-[#3B82F6] transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
