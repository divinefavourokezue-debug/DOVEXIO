import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const VALID_KEYS = new Set([
  'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
]);
const VALID_SCALES = new Set([
  'major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'pentatonic_minor', 'harmonic_minor',
]);
const VALID_MOODS = new Set([
  'uplifting', 'melancholic', 'dark', 'dreamy', 'soulful', 'energetic', 'cinematic', 'chill',
]);
const VALID_GENRES = new Set([
  'pop', 'hip_hop', 'rnb', 'trap', 'house', 'lofi', 'afrobeats', 'rock', 'edm', 'jazz', 'acoustic',
]);

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasGemini: Boolean(createGeminiClient()) });
  });

  // Smart Chord Progression Suggestions
  app.post('/api/studio/chords', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Chord suggestion service is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const rootKey = typeof req.body?.rootKey === 'string' && VALID_KEYS.has(req.body.rootKey) ? req.body.rootKey : 'C';
    const scale = typeof req.body?.scale === 'string' && VALID_SCALES.has(req.body.scale) ? req.body.scale : 'minor';
    const mood = typeof req.body?.mood === 'string' && VALID_MOODS.has(req.body.mood) ? req.body.mood : 'soulful';
    const genre = typeof req.body?.genre === 'string' && VALID_GENRES.has(req.body.genre) ? req.body.genre : 'rnb';
    const bars = Math.round(clamp(req.body?.bars, 4, 8, 4));
    const bpm = Math.round(clamp(req.body?.bpm, 50, 200, 120));

    try {
      const prompt = [
        `Design 3 distinct, musical, industry-standard ${bars}-bar chord progressions.`,
        `Key: ${rootKey} ${scale.replace('_', ' ')}. Genre: ${genre.replace('_', ' ')}. Mood: ${mood}. Tempo: ${bpm} BPM.`,
        `Provide smooth voice-led MIDI note numbers between 48 (C3) and 76 (E5) with 3 to 5 notes per chord.`,
        `Each progression must have ${bars} chords where each chord lasts 4 beats (except if 8 bars, 8 chords of 4 beats or 4 chords of 8 beats totaling ${bars * 4} beats).`,
        `Use real harmonic tension (7ths, 9ths, sus2, sus4, inversions, borrowed chords when tasteful for the genre).`,
      ].join(' ');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a grammy-level session keyboardist and music theorist. Return concise, musically accurate chord progressions with smooth voice leading. Always match total durationBeats to the requested bar count (bars * 4 beats). Keep notes strictly within MIDI range 45-79.',
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              progressions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    vibe: { type: 'string' },
                    romanNumerals: { type: 'string' },
                    chords: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          symbol: { type: 'string' },
                          startBeat: { type: 'number' },
                          durationBeats: { type: 'number' },
                          midiNotes: {
                            type: 'array',
                            items: { type: 'integer' },
                          },
                          role: { type: 'string' },
                        },
                        required: ['symbol', 'startBeat', 'durationBeats', 'midiNotes', 'role'],
                      },
                    },
                  },
                  required: ['title', 'vibe', 'romanNumerals', 'chords'],
                },
              },
            },
            required: ['progressions'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'The chord suggestion model returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate chord suggestions.';
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({ error: message });
    }
  });

  // Smart Mastering Analysis & Chain Preset Generator
  app.post('/api/studio/master', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Smart Mastering is not configured. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const peakDb = clamp(req.body?.peakDb, -60, 6, -6);
    const rmsDb = clamp(req.body?.rmsDb, -60, 0, -18);
    const crestDb = clamp(req.body?.crestDb, 0, 30, Math.max(0, peakDb - rmsDb));
    const lowEnergyDb = clamp(req.body?.lowEnergyDb, -60, 6, -20);
    const midEnergyDb = clamp(req.body?.midEnergyDb, -60, 6, -18);
    const highEnergyDb = clamp(req.body?.highEnergyDb, -60, 6, -24);
    const estimatedLufs = clamp(req.body?.estimatedLufs, -60, 0, rmsDb);
    const genre = typeof req.body?.genre === 'string' && VALID_GENRES.has(req.body.genre) ? req.body.genre : 'pop';
    const targetPlatform =
      typeof req.body?.targetPlatform === 'string' &&
      ['streaming', 'club', 'youtube', 'dynamic'].includes(req.body.targetPlatform)
        ? req.body.targetPlatform
        : 'streaming';
    const trackCount = Math.round(clamp(req.body?.trackCount, 1, 32, 4));
    const bpm = Math.round(clamp(req.body?.bpm, 40, 240, 120));

    try {
      const prompt = [
        `Analyze this mix measurement and output a precise mastering chain preset.`,
        `Genre: ${genre.replace('_', ' ')}. Target: ${targetPlatform}. Track count: ${trackCount}. Tempo: ${bpm} BPM.`,
        `Measured metrics: Peak ${peakDb.toFixed(1)} dBFS, RMS ${rmsDb.toFixed(1)} dBFS, Crest factor ${crestDb.toFixed(1)} dB, Estimated loudness ${estimatedLufs.toFixed(1)} LUFS.`,
        `Spectral band averages: Low (20-250 Hz) ${lowEnergyDb.toFixed(1)} dB, Mid (250-4000 Hz) ${midEnergyDb.toFixed(1)} dB, High (4000-18000 Hz) ${highEnergyDb.toFixed(1)} dB.`,
        `Return balanced, restrained mastering moves (never harsh clipping boosts) tailored to hit modern loudness cleanly.`,
        `Valid parameter ranges: eqLowGain (-6 to +6 dB), eqMidGain (-6 to +6 dB), eqMidFreq (400 to 4000 Hz), eqHighGain (-6 to +6 dB), compThreshold (-30 to -4 dB), compRatio (1.2 to 6), compAttack (5 to 80 ms), compRelease (60 to 400 ms), warmth (0 to 1), stereoWidth (0.7 to 1.4), makeupGain (-3 to +12 dB), limiterCeiling (-3 to -0.1 dB).`,
      ].join(' ');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a senior mastering engineer. Translate real measured mix acoustics into tasteful, transparent mastering processor values and short practical rationale notes.',
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              presetName: { type: 'string' },
              summary: { type: 'string' },
              targetLufs: { type: 'number' },
              notes: {
                type: 'array',
                items: { type: 'string' },
              },
              settings: {
                type: 'object',
                properties: {
                  eqLowGain: { type: 'number' },
                  eqMidGain: { type: 'number' },
                  eqMidFreq: { type: 'number' },
                  eqHighGain: { type: 'number' },
                  compThreshold: { type: 'number' },
                  compRatio: { type: 'number' },
                  compAttack: { type: 'number' },
                  compRelease: { type: 'number' },
                  warmth: { type: 'number' },
                  stereoWidth: { type: 'number' },
                  makeupGain: { type: 'number' },
                  limiterCeiling: { type: 'number' },
                },
                required: [
                  'eqLowGain',
                  'eqMidGain',
                  'eqMidFreq',
                  'eqHighGain',
                  'compThreshold',
                  'compRatio',
                  'compAttack',
                  'compRelease',
                  'warmth',
                  'stereoWidth',
                  'makeupGain',
                  'limiterCeiling',
                ],
              },
            },
            required: ['presetName', 'summary', 'targetLufs', 'notes', 'settings'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Smart Mastering returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(raw);
      const s = parsed.settings ?? {};
      res.json({
        presetName: String(parsed.presetName || 'Balanced Master'),
        summary: String(parsed.summary || 'Master bus chain optimized from mix measurements.'),
        targetLufs: clamp(parsed.targetLufs, -18, -6, -14),
        notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, 4).map(String) : [],
        settings: {
          eqLowGain: clamp(s.eqLowGain, -6, 6, 0),
          eqMidGain: clamp(s.eqMidGain, -6, 6, 0),
          eqMidFreq: Math.round(clamp(s.eqMidFreq, 400, 4000, 1200)),
          eqHighGain: clamp(s.eqHighGain, -6, 6, 0),
          compThreshold: clamp(s.compThreshold, -30, -4, -14),
          compRatio: clamp(s.compRatio, 1.2, 6, 2),
          compAttack: Math.round(clamp(s.compAttack, 5, 80, 20)),
          compRelease: Math.round(clamp(s.compRelease, 60, 400, 160)),
          warmth: clamp(s.warmth, 0, 1, 0.15),
          stereoWidth: clamp(s.stereoWidth, 0.7, 1.4, 1.05),
          makeupGain: clamp(s.makeupGain, -3, 12, 2),
          limiterCeiling: clamp(s.limiterCeiling, -3, -0.1, -1.0),
        },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to run Smart Mastering analysis.';
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    // Vite 8 in middlewareMode with ws: false still serves /@vite/client with
    // hmrPort = 24678, which attempts a failing WebSocket connection in proxied
    // environments where HMR is disabled. Serve a minimal WS-free client shim.
    const noopViteClient = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends (typeof HTMLElement !== "undefined" ? HTMLElement : Object) {
  close() {}
}
`;

    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(noopViteClient);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Stemline server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
