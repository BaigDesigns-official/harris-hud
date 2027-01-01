import { useEffect, useRef, useState } from 'react';
import { Pause, Play, X, Youtube } from 'lucide-react';
import { useStore } from '@/store';
import {
  DOCK_SIZE,
  embedUrl,
  installDockHotkeys,
  killDockPlayback,
  parseYouTubeId,
  persistDockPos,
  resumeDockPlayback,
  youtubeSearchUrl,
  type DockState,
} from '@/audio/mediaPlayer';
import { stopAllAudio } from '@/voice/tts';

export function MiniPlayer(): React.JSX.Element | null {
  const { sessionKey } = useStore();
  const [dock, setDock] = useState<DockState>(() => ({ open: false, x: 40, y: 40, videoId: null, iframeSrc: null, paused: false }));
  const [query, setQuery] = useState('');
  const [failedEmbed, setFailedEmbed] = useState(false);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    return installDockHotkeys({
      onKill: () => {
        setDock((d) => (d.iframeSrc ? killDockPlayback(d) : d));
      },
      onResume: () => setDock((d) => resumeDockPlayback(d)),
    });
  }, []);

  // 0ms guarantee: the global audio kill also removes the embed frame.
  useEffect(() => {
    const kill = (): void => setDock((d) => (d.iframeSrc ? killDockPlayback(d) : d));
    window.addEventListener('harris-kill-media', kill);
    return () => window.removeEventListener('harris-kill-media', kill);
  }, []);

  if (!dock.open || !sessionKey) return null;

  const open = (input: string): void => {
    const id = parseYouTubeId(input);
    if (!id) {
      window.open(youtubeSearchUrl(input), '_blank', 'noopener');
      return;
    }
    setFailedEmbed(false);
    setDock((d) => ({ ...d, open: true, videoId: id, iframeSrc: embedUrl(id), paused: false }));
  };

  const onMouseDown = (e: React.MouseEvent): void => {
    dragRef.current = { dx: e.clientX - dock.x, dy: e.clientY - dock.y };
    const move = (ev: MouseEvent): void => {
      if (!dragRef.current) return;
      const nx = Math.max(0, Math.min(window.innerWidth - DOCK_SIZE.width, ev.clientX - dragRef.current.dx));
      const ny = Math.max(0, Math.min(window.innerHeight - 44, ev.clientY - dragRef.current.dy));
      setDock((d) => ({ ...d, x: nx, y: ny }));
    };
    const up = (): void => {
      dragRef.current = null;
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setDock((d) => {
        persistDockPos(d);
        return d;
      });
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  return (
    <div
      data-testid="mini-player"
      className="fixed z-40 rounded-xl border border-cyan/30 bg-obsidian-900/95 shadow-cyan-glow overflow-hidden"
      style={{ left: dock.x, top: dock.y, width: DOCK_SIZE.width }}
    >
      <div
        onMouseDown={onMouseDown}
        className="flex items-center justify-between px-2 py-1.5 cursor-move bg-cyan/10 border-b border-cyan/20"
      >
        <span className="font-mono text-[10px] tracking-widest text-cyan flex items-center gap-1">
          <Youtube className="w-3.5 h-3.5" /> MINI PLAYER
        </span>
        <div className="flex items-center gap-1.5">
          <button
            title="Play / resume"
            onClick={() => setDock((d) => resumeDockPlayback(d))}
            className="text-cyan/80 hover:text-cyan"
          >
            <Play className="w-3.5 h-3.5" />
          </button>
          <button
            title="Pause (also NumLock / Ctrl+Alt+Space)"
            onClick={() => setDock((d) => killDockPlayback(d))}
            className="text-cyan/80 hover:text-cyan"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
          <button
            title="Close"
            onClick={() => setDock((d) => ({ ...d, open: false, iframeSrc: null }))}
            className="text-slate-400 hover:text-danger"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {dock.iframeSrc ? (
        <iframe
          title="Mini player"
          src={dock.iframeSrc}
          width={DOCK_SIZE.width}
          height={DOCK_SIZE.height}
          allow="autoplay; encrypted-media"
          onError={() => setFailedEmbed(true)}
          className="block"
        />
      ) : (
        <div className="h-[180px] flex items-center justify-center bg-obsidian-800">
          {failedEmbed || dock.paused ? (
            <p className="font-mono text-[10px] text-slate-500 px-4 text-center">
              {failedEmbed ? 'Embed blocked by the video owner.' : 'Paused (0ms kill active).'} Press PLAY to resume.
            </p>
          ) : (
            <p className="font-mono text-[10px] text-slate-500">PASTED VIDEO READY</p>
          )}
        </div>
      )}

      <form
        className="flex gap-1 p-1.5 border-t border-cyan/15"
        onSubmit={(e) => {
          e.preventDefault();
          open(query);
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='e.g. "Starboy The Weeknd" or paste a link…'
          className="flex-1 min-w-0 rounded bg-obsidian-800 border border-cyan/20 px-2 py-1 font-body text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
        />
        <button type="submit" className="rounded bg-cyan text-obsidian px-2 font-mono text-[10px] font-bold">PLAY</button>
      </form>
    </div>
  );
}
