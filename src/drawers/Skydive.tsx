import { useEffect, useRef, useState } from 'react';
import { Monitor, Square, X } from 'lucide-react';
import { useStore } from '@/store';

const MAX_EDGE = 768;
const JPEG_QUALITY = 0.6;
const MIN_INTERVAL_MS = 3000;

interface AnalyzeRequest {
  type: 'harris-vision-frame';
  dataUrl: string;
}

async function hashFrame(dataUrl: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl));
  return Array.from(new Uint8Array(buf)).slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function SkydiveDrawer(): React.JSX.Element {
  const { setDrawer, busy, setBusy } = useStore();
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const [framesSent, setFramesSent] = useState(0);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef<number | null>(null);
  const lastHashRef = useRef('');
  const lastSendRef = useRef(0);

  const stop = (): void => {
    if (loopRef.current) cancelAnimationFrame(loopRef.current);
    loopRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    lastHashRef.current = '';
    lastSendRef.current = 0;
    setLive(false);
    setBusy(false);
  };

  useEffect(() => stop, []);

  const onFrame = async (): Promise<void> => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (video && canvas && video.videoWidth > 0) {
      const scale = Math.min(1, MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const hash = await hashFrame(dataUrl);
        const now = Date.now();
        if (hash !== lastHashRef.current && now - lastSendRef.current >= MIN_INTERVAL_MS) {
          lastHashRef.current = hash;
          lastSendRef.current = now;
          setFramesSent((n) => n + 1);
          setLastAt(now);
          window.dispatchEvent(new CustomEvent<AnalyzeRequest>('harris-vision-frame', { detail: { type: 'harris-vision-frame', dataUrl } }));
        }
      }
    }
    loopRef.current = requestAnimationFrame(() => void onFrame());
  };

  const start = async (): Promise<void> => {
    setError('');
    try {
      const md = navigator.mediaDevices as MediaDevices & {
        getDisplayMedia?: (c: MediaStreamConstraints) => Promise<MediaStream>;
      };
      if (!md?.getDisplayMedia) throw new Error('Screen capture not supported here');
      const stream = await md.getDisplayMedia({ video: { frameRate: 5 } });
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => {});
      }
      stream.getVideoTracks()[0].addEventListener('ended', () => stop());
      setLive(true);
      setBusy(true);
      void onFrame();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Capture failed');
      stop();
    }
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <Monitor className="w-4 h-4" /> SKYDIVE VISION
        </h2>
        <button onClick={() => { stop(); setDrawer(null); }} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-4">
        <p className="font-body text-sm text-slate-400">
          Shares your screen with HARRIS: frames are downscaled to 768px, hashed locally, and only
          transmitted when the screen actually changes (max 1 frame / 3s).
        </p>

        {!live ? (
          <button
            onClick={start}
            disabled={busy}
            className="w-full rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2.5 hover:shadow-cyan-glow transition-all disabled:opacity-40"
          >
            START SCREEN SHARE
          </button>
        ) : (
          <button
            onClick={stop}
            className="w-full rounded-lg border border-danger/50 bg-danger/10 text-danger font-display font-bold tracking-widest py-2.5 hover:bg-danger/20 transition-colors"
          >
            STOP &amp; DISCONNECT
          </button>
        )}

        <video ref={videoRef} muted playsInline className="w-full rounded-lg border border-cyan/20 bg-black" />
        <canvas ref={canvasRef} className="hidden" />

        {live && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-cyan/15 bg-obsidian-800/60 p-3">
              <p className="font-mono text-[10px] text-slate-500">FRAMES SENT</p>
              <p className="font-display text-lg text-cyan">{framesSent}</p>
            </div>
            <div className="rounded-lg border border-cyan/15 bg-obsidian-800/60 p-3">
              <p className="font-mono text-[10px] text-slate-500">LAST CHANGE</p>
              <p className="font-display text-lg text-cyan">
                {lastAt ? `${Math.round((Date.now() - lastAt) / 1000)}s ago` : '—'}
              </p>
            </div>
          </div>
        )}

        {error && <p className="font-body text-sm text-danger">{error}</p>}
      </div>
    </aside>
  );
}
