export type BeatStyle = 'lofi' | 'synthwave' | 'focus';

export interface BeatPreset {
  id: BeatStyle;
  label: string;
  bpm: number;
  bars: number;
}

export const BEAT_PRESETS: BeatPreset[] = [
  { id: 'lofi', label: 'Lo-Fi Chill', bpm: 78, bars: 8 },
  { id: 'synthwave', label: 'Synthwave Drive', bpm: 100, bars: 8 },
  { id: 'focus', label: 'Deep Focus', bpm: 112, bars: 8 },
];

function noiseBuffer(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function env(ctx: BaseAudioContext, dest: AudioNode, t: number, peak: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.001), t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  g.connect(dest);
  return g;
}

function kick(ctx: BaseAudioContext, dest: AudioNode, t: number, peak = 0.9): void {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  o.connect(env(ctx, dest, t, peak, 0.3));
  o.start(t);
  o.stop(t + 0.34);
}

function hat(ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, t: number, peak = 0.2): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7500;
  src.connect(hp);
  hp.connect(env(ctx, dest, t, peak, 0.05));
  src.start(t, Math.random());
  src.stop(t + 0.08);
}

function snare(ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, t: number, peak = 0.45): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1900;
  src.connect(bp);
  bp.connect(env(ctx, dest, t, peak, 0.18));
  src.start(t, Math.random());
  src.stop(t + 0.22);
}

function bass(ctx: BaseAudioContext, dest: AudioNode, t: number, freq: number, dur: number, peak = 0.25): void {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = freq;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  o.connect(lp);
  lp.connect(env(ctx, dest, t, peak, dur));
  o.start(t);
  o.stop(t + dur + 0.05);
}

function pluck(ctx: BaseAudioContext, dest: AudioNode, t: number, freq: number, peak = 0.12): void {
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = freq;
  o.connect(env(ctx, dest, t, peak, 0.35));
  o.start(t);
  o.stop(t + 0.4);
}

function chord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  t: number,
  freqs: number[],
  dur: number,
  type: OscillatorType,
  peak = 0.08,
): void {
  for (const f of freqs) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.connect(env(ctx, dest, t, peak, dur));
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

export async function renderBeat(style: BeatStyle, bpm: number, bars: number): Promise<AudioBuffer> {
  const spb = 60 / bpm;
  const sr = 44100;
  const dur = bars * 4 * spb + 1.5;
  const off = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
  const comp = off.createDynamicsCompressor();
  const master = off.createGain();
  master.gain.value = 0.85;
  master.connect(comp);
  comp.connect(off.destination);
  const noise = noiseBuffer(off);
  const step = spb / 2;

  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * spb;
    if (style === 'lofi') {
      kick(off, master, t0, 0.85);
      kick(off, master, t0 + 2.5 * spb, 0.65);
      snare(off, master, noise, t0 + spb, 0.38);
      snare(off, master, noise, t0 + 3 * spb, 0.38);
      for (let i = 0; i < 8; i++) hat(off, master, noise, t0 + i * step, i % 2 ? 0.1 : 0.18);
      const sets = [
        [174.61, 220, 261.63, 329.63],
        [220, 261.63, 329.63, 392],
      ];
      chord(off, master, t0, sets[bar % 2], 3.6 * spb, 'triangle', 0.09);
      bass(off, master, t0, sets[bar % 2][0] / 2, spb * 0.9, 0.24);
      bass(off, master, t0 + 2 * spb, sets[bar % 2][0] / 2, spb * 0.9, 0.2);
    } else if (style === 'synthwave') {
      for (let b = 0; b < 4; b++) kick(off, master, t0 + b * spb, 0.9);
      snare(off, master, noise, t0 + spb, 0.5);
      snare(off, master, noise, t0 + 3 * spb, 0.5);
      for (let i = 0; i < 8; i++) if (i % 2) hat(off, master, noise, t0 + i * step, 0.2);
      const prog = [
        [220, 261.63, 329.63],
        [174.61, 220, 261.63],
        [130.81, 164.81, 196],
        [196, 246.94, 293.66],
      ];
      chord(off, master, t0, prog[bar % 4], 3.8 * spb, 'sawtooth', 0.07);
      const root = prog[bar % 4][0] / 2;
      for (let i = 0; i < 8; i++) bass(off, master, t0 + i * step, root, step * 0.85, 0.2);
    } else {
      kick(off, master, t0, 0.6);
      kick(off, master, t0 + 2 * spb, 0.5);
      hat(off, master, noise, t0 + spb, 0.14);
      hat(off, master, noise, t0 + 3 * spb, 0.14);
      chord(off, master, t0, [220, 261.63, 329.63, 493.88], 3.9 * spb, 'sine', 0.07);
      const pent = [220, 261.63, 293.66, 329.63, 392, 440];
      for (let i = 0; i < 8; i++) pluck(off, master, t0 + i * step, pent[(bar * 3 + i) % pent.length], 0.12);
    }
  }
  return off.startRendering();
}

/** Hand-writes a real 44-byte RIFF header + PCM16 interleaved frames. */
export function encodeWavPcm16(buffer: AudioBuffer): Blob {
  const numCh = Math.min(2, buffer.numberOfChannels);
  const len = buffer.length;
  const sr = buffer.sampleRate;
  const dataBytes = len * numCh * 2;
  const ab = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(ab);
  const wStr = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  wStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  wStr(8, 'WAVE');
  wStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  wStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  const chans: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}
