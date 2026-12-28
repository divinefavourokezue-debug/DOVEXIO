import React, { useRef, useState } from 'react';
import { AudioLines, Check, Play, Plus, Upload, X } from 'lucide-react';
import { PROJECT_TEMPLATES, NewProjectConfig, TemplateId } from '../lib/projectTemplates';
import { Project, RootKey, ScaleType } from '../types/studio';

interface NewProjectModalProps {
  defaultBpm?: number;
  defaultRootKey?: RootKey;
  defaultScale?: ScaleType;
  initialTemplate?: TemplateId;
  targetSectionLabel?: string;
  lastProject?: Project | null;
  onOpenLastProject?: (project: Project) => void;
  onClose: () => void;
  onCreate: (templateId: TemplateId, config: NewProjectConfig, instrumentalFile?: File) => void;
}

const ROOT_KEYS: RootKey[] = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SCALES: Array<{ id: ScaleType; label: string }> = [
  { id: 'minor', label: 'Minor' },
  { id: 'major', label: 'Major' },
  { id: 'dorian', label: 'Dorian' },
  { id: 'phrygian', label: 'Phrygian' },
  { id: 'lydian', label: 'Lydian' },
  { id: 'mixolydian', label: 'Mixolydian' },
  { id: 'pentatonic_minor', label: 'Pentatonic Minor' },
  { id: 'harmonic_minor', label: 'Harmonic Minor' },
];

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  defaultBpm = 120,
  defaultRootKey = 'C',
  defaultScale = 'minor',
  initialTemplate = 'blank',
  targetSectionLabel,
  lastProject,
  onOpenLastProject,
  onClose,
  onCreate,
}) => {
  const initialMeta =
    PROJECT_TEMPLATES.find((t) => t.id === initialTemplate) ?? PROJECT_TEMPLATES[0];

  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>(initialMeta.id);
  const [name, setName] = useState(
    initialMeta.id === 'blank' ? 'Untitled Session' : `${initialMeta.name} Session`
  );
  const [bpm, setBpm] = useState<number>(initialMeta.id === 'blank' ? defaultBpm : initialMeta.bpm);
  const [rootKey, setRootKey] = useState<RootKey>(
    initialMeta.id === 'blank' ? defaultRootKey : initialMeta.rootKey
  );
  const [scale, setScale] = useState<ScaleType>(
    initialMeta.id === 'blank' ? defaultScale : initialMeta.scale
  );
  const [timeSignature, setTimeSignature] = useState<Project['timeSignature']>('4/4');
  const [instrumentalFile, setInstrumentalFile] = useState<File | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectTemplate = (tpl: (typeof PROJECT_TEMPLATES)[number]) => {
    setSelectedTemplate(tpl.id);
    setBpm(tpl.bpm);
    setRootKey(tpl.rootKey);
    setScale(tpl.scale);
    setName(tpl.id === 'blank' ? 'Untitled Session' : `${tpl.name}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreate(
      selectedTemplate,
      {
        name: name.trim() || 'Untitled Session',
        bpm,
        rootKey,
        scale,
        timeSignature,
      },
      instrumentalFile
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create new project"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-[#303542] bg-[#151821] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-[#3E4556]" />
        </div>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#303542] px-5 py-3.5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#3B82F6]/15 text-[#3B82F6]">
              <AudioLines className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F3F9]">
                {targetSectionLabel ? `Open ${targetSectionLabel}` : 'New Studio Project'}
              </h2>
              <p className="text-xs text-[#9299AB]">
                {targetSectionLabel
                  ? `Start a new session or continue an existing one inside ${targetSectionLabel}.`
                  : 'Pick a template and dial in tempo, musical key, and time signature.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9] transition-colors"
            aria-label="Close new project modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 min-h-0 flex-col overflow-y-auto studio-scroll p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5">
          {targetSectionLabel && lastProject && onOpenLastProject && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3B82F6]/45 bg-[#3B82F6]/10 px-4 py-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F1F3F9] truncate">
                  Resume &ldquo;{lastProject.name}&rdquo; in {targetSectionLabel}
                </div>
                <div className="font-mono text-[11px] text-[#9299AB]">
                  {lastProject.bpm} BPM · {lastProject.rootKey} {lastProject.scale.replace('_', ' ')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenLastProject(lastProject)}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#3B82F6] transition-colors whitespace-nowrap"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Open in {targetSectionLabel}</span>
              </button>
            </div>
          )}

          {/* Template Grid (8 templates) */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#9299AB]">
              Session Template
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PROJECT_TEMPLATES.map((tpl) => {
                const active = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => selectTemplate(tpl)}
                    className={`relative flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-[#3B82F6] bg-[#3B82F6]/12'
                        : 'border-[#303542] bg-[#0B0D12] hover:border-[#3E4556] hover:bg-[#20242F]/60'
                    }`}
                  >
                    {/* Minimal generated mini waveform motif */}
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <svg width="42" height="14" viewBox="0 0 42 14" className="shrink-0 opacity-85">
                        {[4, 9, 12, 7, 13, 10, 6, 11, 8, 5].map((h, i) => (
                          <rect
                            key={i}
                            x={i * 4.2}
                            y={(14 - h) / 2}
                            width={2.4}
                            height={h}
                            rx={1}
                            fill={i % 2 === 0 ? '#EF4444' : '#3B82F6'}
                          />
                        ))}
                      </svg>
                      {active && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#3B82F6] text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#F1F3F9] leading-snug">
                        {tpl.name}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#9299AB] tabular-nums">
                        {tpl.bpm} BPM · {tpl.key}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[#9299AB]">
              {PROJECT_TEMPLATES.find((t) => t.id === selectedTemplate)?.description}
            </p>
          </div>

          {/* Optional Instrumental Audio Picker when Import Instrumental selected */}
          {selectedTemplate === 'import_instrumental' && (
            <div className="rounded-xl border border-[#3B82F6]/45 bg-[#3B82F6]/8 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F1F3F9]">
                  {instrumentalFile ? instrumentalFile.name : 'Select Instrumental / Beat Audio'}
                </div>
                <div className="text-[11px] text-[#9299AB]">
                  WAV, MP3, M4A, OGG — placed directly onto your Instrumental Stem track.
                </div>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setInstrumentalFile(file);
                    setName(file.name.replace(/\.[^/.]+$/, ''));
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-1.5 rounded-lg border border-[#3B82F6]/50 bg-[#0B0D12] px-3 py-2 text-xs font-medium text-[#3B82F6] hover:bg-[#3B82F6]/15 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{instrumentalFile ? 'Change File' : 'Browse Audio'}</span>
              </button>
            </div>
          )}

          {/* Session Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-[#303542] bg-[#0B0D12] p-4">
            <label className="sm:col-span-2 block space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Project Name</span>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#151821] px-3 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Tempo (BPM)</span>
              <input
                type="number"
                min={40}
                max={220}
                value={bpm}
                onChange={(e) => setBpm(Math.max(40, Math.min(220, Number(e.target.value) || 120)))}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#151821] px-2.5 font-mono text-xs text-[#F1F3F9] tabular-nums focus:border-[#3B82F6] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Musical Key</span>
              <div className="flex gap-1.5">
                <select
                  value={rootKey}
                  onChange={(e) => setRootKey(e.target.value as RootKey)}
                  className="h-9 w-16 rounded-lg border border-[#303542] bg-[#151821] px-2 font-mono text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
                >
                  {ROOT_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <select
                  value={scale}
                  onChange={(e) => setScale(e.target.value as ScaleType)}
                  className="h-9 flex-1 min-w-0 rounded-lg border border-[#303542] bg-[#151821] px-2 text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
                >
                  {SCALES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#9299AB]">Meter</span>
              <select
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value as Project['timeSignature'])}
                className="h-9 w-full rounded-lg border border-[#303542] bg-[#151821] px-2.5 font-mono text-xs text-[#F1F3F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4</option>
                <option value="6/8">6/8</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-[#303542] bg-[#20242F] px-4 text-xs font-medium text-[#9299AB] hover:text-[#F1F3F9] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="studio-brand-gradient flex h-10 items-center gap-1.5 rounded-lg px-5 text-xs font-semibold text-white hover:brightness-110 transition-all whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Create Studio Session</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
