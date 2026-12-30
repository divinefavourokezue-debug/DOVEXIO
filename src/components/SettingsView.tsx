import React, { useEffect, useState } from 'react';
import {
  Activity,
  HardDrive,
  Headphones,
  Keyboard,
  Mic,
  Moon,
  RefreshCw,
  Sliders,
  Sun,
} from 'lucide-react';
import { AppSettings, RootKey, ScaleType } from '../types/studio';
import { ROOT_KEYS, SCALE_LABELS } from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ settings, onUpdateSettings }) => {
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [dryLossless, setDryLossless] = useState(() => audioEngine.getRecordDryLossless());
  const [micProfile, setMicProfile] = useState<'clean_voice' | 'headphones_clean' | 'studio_raw'>(() =>
    audioEngine.getMicProfile()
  );
  const [micInputGain, setMicInputGain] = useState(() => audioEngine.getMicInputGain());
  const [latencyMs, setLatencyMs] = useState(() => audioEngine.getMicLatencyOffsetMs());
  const [storageInfo, setStorageInfo] = useState<{ usedMb: string; quotaMb: string } | null>(null);

  const loadDevices = async () => {
    setRefreshing(true);
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const list = await navigator.mediaDevices.enumerateDevices();
        setInputs(list.filter((d) => d.kind === 'audioinput'));
        setOutputs(list.filter((d) => d.kind === 'audiooutput'));
      }
    } catch {
      // Ignore permission constraints until mic is activated
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDevices();
    if (navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          const used = ((est.usage ?? 0) / (1024 * 1024)).toFixed(1);
          const quota = ((est.quota ?? 0) / (1024 * 1024)).toFixed(0);
          setStorageInfo({ usedMb: used, quotaMb: quota });
        })
        .catch(() => {});
    }
  }, []);

  return (
    <div className="flex h-full flex-col bg-[#0B0D12] overflow-y-auto studio-scroll">
      <div className="border-b border-[#303542] bg-[#151821] px-5 py-4">
        <h1 className="font-display text-base font-bold text-[#F1F3F9]">Studio Settings</h1>
        <p className="text-xs text-[#9299AB]">
          Configure audio interfaces, recording calibration, session defaults, performance, and local offline storage.
        </p>
      </div>

      <div className="mx-auto w-full max-w-4xl p-4 sm:p-6 space-y-5">
        {/* Audio Input & Output Devices */}
        <section className="rounded-2xl border border-[#303542] bg-[#151821] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-[#EF4444]" />
              <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">
                Audio Hardware &amp; Recording
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadDevices()}
              className="flex items-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] px-2.5 py-1 text-[11px] text-[#9299AB] hover:text-[#F1F3F9]"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Scan Devices</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#9299AB]">
                <Mic className="h-3.5 w-3.5 text-[#EF4444]" />
                <span>Audio Input (Microphone / Interface)</span>
              </span>
              <select
                value={settings.preferredInputDeviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  onUpdateSettings({ preferredInputDeviceId: id });
                  audioEngine.setSelectedInputDeviceId(id);
                }}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="" className="bg-[#151821]">System Default Input</option>
                {inputs.map((dev, idx) => (
                  <option key={dev.deviceId || idx} value={dev.deviceId} className="bg-[#151821]">
                    {dev.label || `Audio Input ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#9299AB]">
                <Headphones className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>Audio Output (Headphones / Monitors)</span>
              </span>
              <select
                value={settings.preferredOutputDeviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  onUpdateSettings({ preferredOutputDeviceId: id });
                  void audioEngine.setOutputDeviceId(id);
                }}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="" className="bg-[#151821]">System Default Output</option>
                {outputs.map((dev, idx) => (
                  <option key={dev.deviceId || idx} value={dev.deviceId} className="bg-[#151821]">
                    {dev.label || `Audio Output ${idx + 1}`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#303542]/70">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
              <div>
                <div className="text-xs font-semibold text-[#F1F3F9]">
                  Microphone Mode
                </div>
                <div className="text-[11px] text-[#9299AB]">
                  Studio Raw (default) captures your direct, untouched full-bandwidth voice so AutoTune tracks cleanly. Phone adds call echo/noise filtering; Headphones removes hiss.
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMicProfile('clean_voice');
                    void audioEngine.setMicProfile('clean_voice');
                  }}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    micProfile === 'clean_voice'
                      ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/50'
                      : 'bg-[#20242F] text-[#9299AB] border border-[#303542]'
                  }`}
                >
                  Phone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMicProfile('headphones_clean');
                    void audioEngine.setMicProfile('headphones_clean');
                  }}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    micProfile === 'headphones_clean'
                      ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/50'
                      : 'bg-[#20242F] text-[#9299AB] border border-[#303542]'
                  }`}
                >
                  Headphones
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMicProfile('studio_raw');
                    void audioEngine.setMicProfile('studio_raw');
                  }}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    micProfile === 'studio_raw'
                      ? 'bg-[#3B82F6]/20 text-[#60A5FA] border border-[#3B82F6]/50'
                      : 'bg-[#20242F] text-[#9299AB] border border-[#303542]'
                  }`}
                >
                  Studio Raw
                </button>
              </div>
            </div>

            <label className="block space-y-1.5 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#F1F3F9]">Mic Input Level</span>
                <span className="font-mono text-[#22C55E] tabular-nums">
                  {Math.round(micInputGain * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={2.0}
                step={0.05}
                value={micInputGain}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMicInputGain(v);
                  audioEngine.setMicInputGain(v);
                }}
                className="studio-slider w-full"
              />
              <div className="text-[10px] text-[#646D82]">
                Lower if loud singing sounds distorted; raise for quiet phone mics.
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
              <div>
                <div className="text-xs font-semibold text-[#F1F3F9]">
                  24-bit Lossless Dry Vocal Capture
                </div>
                <div className="text-[11px] text-[#9299AB]">
                  Record pure uncompressed PCM while monitoring wet vocal FX.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !dryLossless;
                  setDryLossless(next);
                  audioEngine.setRecordDryLossless(next);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  dryLossless
                    ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/50'
                    : 'bg-[#20242F] text-[#9299AB] border border-[#303542]'
                }`}
              >
                {dryLossless ? '24-bit WAV' : 'Compressed'}
              </button>
            </div>

            <label className="block space-y-1.5 rounded-xl border border-[#303542] bg-[#0B0D12] p-3">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#F1F3F9]">Mic Latency Compensation</span>
                <span className="font-mono text-[#3B82F6] tabular-nums">{latencyMs} ms</span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={2}
                value={latencyMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setLatencyMs(v);
                  audioEngine.setMicLatencyOffsetMs(v);
                }}
                className="studio-slider studio-slider-red w-full"
              />
            </label>
          </div>
        </section>

        {/* Session Defaults */}
        <section className="rounded-2xl border border-[#303542] bg-[#151821] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#3B82F6]" />
            <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">
              New Project Defaults
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs text-[#9299AB]">Default Tempo (BPM)</span>
              <input
                type="number"
                min={40}
                max={220}
                value={settings.defaultBpm}
                onChange={(e) =>
                  onUpdateSettings({
                    defaultBpm: Math.max(40, Math.min(220, Number(e.target.value) || 120)),
                  })
                }
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 font-mono text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#9299AB]">Default Root Key</span>
              <select
                value={settings.defaultRootKey}
                onChange={(e) => onUpdateSettings({ defaultRootKey: e.target.value as RootKey })}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 font-mono text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                {ROOT_KEYS.map((k) => (
                  <option key={k} value={k} className="bg-[#151821]">
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#9299AB]">Default Scale</span>
              <select
                value={settings.defaultScale}
                onChange={(e) => onUpdateSettings({ defaultScale: e.target.value as ScaleType })}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#0B0D12] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                {Object.entries(SCALE_LABELS).map(([id, label]) => (
                  <option key={id} value={id} className="bg-[#151821]">
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {/* Performance & Accessibility */}
        <section className="rounded-2xl border border-[#303542] bg-[#151821] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#EF4444]" />
            <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">
              Performance &amp; Interface
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
              }
              className="flex items-center justify-between rounded-xl border border-[#303542] bg-[#0B0D12] p-3 text-left hover:border-[#3B82F6]/50"
            >
              <div>
                <div className="text-xs font-semibold text-[#F1F3F9]">Studio Theme</div>
                <div className="text-[11px] text-[#9299AB]">
                  Switch between Dark Studio and Daylight Light Mode.
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
                  settings.theme === 'light'
                    ? 'bg-[#3B82F6]/15 text-[#3B82F6]'
                    : 'bg-[#20242F] text-[#F1F3F9]'
                }`}
              >
                {settings.theme === 'light' ? (
                  <>
                    <Sun className="h-3 w-3" />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3 w-3" />
                    <span>Dark</span>
                  </>
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ performanceMode: !settings.performanceMode })}
              className="flex items-center justify-between rounded-xl border border-[#303542] bg-[#0B0D12] p-3 text-left hover:border-[#3B82F6]/50"
            >
              <div>
                <div className="text-xs font-semibold text-[#F1F3F9]">Battery / Performance Mode</div>
                <div className="text-[11px] text-[#9299AB]">
                  Reduces ambient animations on low-power devices.
                </div>
              </div>
              <span
                className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                  settings.performanceMode
                    ? 'bg-[#3B82F6]/20 text-[#3B82F6]'
                    : 'bg-[#20242F] text-[#9299AB]'
                }`}
              >
                {settings.performanceMode ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ reducedMotion: !settings.reducedMotion })}
              className="flex items-center justify-between rounded-xl border border-[#303542] bg-[#0B0D12] p-3 text-left hover:border-[#EF4444]/50"
            >
              <div>
                <div className="text-xs font-semibold text-[#F1F3F9]">Reduce Motion</div>
                <div className="text-[11px] text-[#9299AB]">
                  Disables decorative wave motion across the UI.
                </div>
              </div>
              <span
                className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                  settings.reducedMotion
                    ? 'bg-[#EF4444]/20 text-[#EF4444]'
                    : 'bg-[#20242F] text-[#9299AB]'
                }`}
              >
                {settings.reducedMotion ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </section>

        {/* Storage, Keyboard Shortcuts & PWA Install */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-[#303542] bg-[#151821] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#3B82F6]" />
              <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">
                Offline Storage &amp; App
              </h2>
            </div>
            <p className="text-xs text-[#9299AB]">
              All sessions, recordings, and custom vocal presets are persisted locally in IndexedDB so DOVEXIO works completely offline.
            </p>
            {storageInfo && (
              <div className="rounded-lg border border-[#303542] bg-[#0B0D12] px-3 py-2 font-mono text-xs text-[#F1F3F9] tabular-nums">
                Used: <span className="text-[#3B82F6]">{storageInfo.usedMb} MB</span> · Device Quota:{' '}
                {storageInfo.quotaMb} MB
              </div>
            )}
            <PWAInstallButton />
          </section>

          <section className="rounded-2xl border border-[#303542] bg-[#151821] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-[#EF4444]" />
              <h2 className="font-display text-sm font-semibold text-[#F1F3F9]">
                Keyboard Shortcuts
              </h2>
            </div>
            <div className="space-y-1.5 text-xs">
              {[
                ['Space', 'Play / Pause transport'],
                ['Ctrl / Cmd + K', 'Open quick Command Palette'],
                ['Ctrl / Cmd + Z', 'Undo last edit'],
                ['Ctrl / Cmd + Shift + Z', 'Redo edit'],
                ['Delete / Backspace', 'Delete selected clip'],
                ['A – K keys', 'Play live synth notes in Piano Roll'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between py-0.5">
                  <span className="text-[#9299AB]">{desc}</span>
                  <kbd className="rounded border border-[#303542] bg-[#0B0D12] px-2 py-0.5 font-mono text-[10px] text-[#F1F3F9]">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
