import { b64ToBuf, bufToB64 } from '@/crypto/vault';
import { idbDelete, idbGet, idbGetAll, idbGetAllKeys, idbPut } from '@/lib/idb';

const SOUND_STORE = 'lifeSounds';

let ctx: AudioContext | null = null;
let keepAlive: OscillatorNode | null = null;
let activeStops: Array<() => void> = [];

export function audioCtx(): AudioContext {
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio not supported');
    ctx = new Ctor();
  }
  return ctx;
}

/** Resumes the context on a user gesture and starts a silent keep-alive
 *  oscillator so background tabs are never throttle-killed mid-alarm. */
export function ensureAudioRunning(): void {
  const c = audioCtx();
  if (c.state === 'suspended') void c.resume();
  if (!keepAlive) {
    keepAlive = c.createOscillator();
    const g = c.createGain();
    g.gain.value = 0.00001;
    keepAlive.connect(g);
    g.connect(c.destination);
    keepAlive.start();
  }
}

export function stopAlarmAudio(): void {
  for (const stop of activeStops) stop();
  activeStops = [];
}

function registerStop(stop: () => void): void {
  activeStops.push(stop);
}

function beep(c: AudioContext, t: number, freq: number, peak = 0.4): OscillatorNode {
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  o.connect(g);
  g.connect(c.destination);
  o.start(t);
  o.stop(t + 0.45);
  return o;
}

/** Scheduled against AudioContext.currentTime for sub-frame accuracy. */
export function chime(times = 3): void {
  ensureAudioRunning();
  const c = audioCtx();
  const t0 = c.currentTime + 0.03;
  const oscs: OscillatorNode[] = [];
  for (let i = 0; i < times; i++) {
    oscs.push(beep(c, t0 + i * 0.45, 880));
    oscs.push(beep(c, t0 + i * 0.45 + 0.08, 1174.66, 0.3));
  }
  registerStop(() => {
    for (const o of oscs) {
      try {
        o.stop();
      } catch {
        /* already stopped */
      }
    }
  });
}

export function playBufferLoop(buf: AudioBuffer): void {
  ensureAudioRunning();
  const src = audioCtx().createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(audioCtx().destination);
  src.start();
  registerStop(() => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  });
}

export function playBufferOnce(buf: AudioBuffer): void {
  ensureAudioRunning();
  const src = audioCtx().createBufferSource();
  src.buffer = buf;
  src.connect(audioCtx().destination);
  src.start();
  registerStop(() => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  });
}

export function decodeSound(data: ArrayBuffer): Promise<AudioBuffer> {
  return audioCtx().decodeAudioData(data.slice(0));
}

export interface SavedSound {
  key: string;
  name: string;
}

export async function saveSound(name: string, data: ArrayBuffer): Promise<void> {
  await idbPut(SOUND_STORE, `snd-${Date.now()}`, { name, b64: bufToB64(new Uint8Array(data)) });
}

export async function listSounds(): Promise<SavedSound[]> {
  const [keys, vals] = await Promise.all([
    idbGetAllKeys(SOUND_STORE),
    idbGetAll<{ name: string }>(SOUND_STORE),
  ]);
  return keys
    .map((k, i) => ({ key: k, name: vals[i]?.name ?? k }))
    .filter((s) => s.key.startsWith('snd-'));
}

export async function deleteSound(key: string): Promise<void> {
  await idbDelete(SOUND_STORE, key);
}

export async function loadSoundBuffer(key: string): Promise<AudioBuffer | null> {
  const rec = await idbGet<{ name: string; b64: string }>(SOUND_STORE, key);
  if (!rec) return null;
  try {
    return await decodeSound(b64ToBuf(rec.b64).buffer as ArrayBuffer);
  } catch {
    return null;
  }
}

function isKillCombo(e: KeyboardEvent): boolean {
  return (e.ctrlKey && e.altKey && e.code === 'Space') || e.code === 'NumLock';
}

// 0ms kill: any NumLock / Ctrl+Alt+Space press silences every alarm sound instantly.
window.addEventListener(
  'keydown',
  (e) => {
    if (isKillCombo(e)) stopAlarmAudio();
  },
  { capture: true },
);
