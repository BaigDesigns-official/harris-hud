export interface DockState {
  open: boolean;
  x: number;
  y: number;
  videoId: string | null;
  iframeSrc: string | null;
  paused: boolean;
}

const DOCK_POS_KEY = 'harris-dock-pos';
const WIDTH = 320;
const HEIGHT = 180;

function loadPos(): { x: number; y: number } {
  try {
    const raw = localStorage.getItem(DOCK_POS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as { x: number; y: number };
      if (typeof p.x === 'number' && typeof p.y === 'number') return p;
    }
  } catch {
    /* default position */
  }
  return { x: window.innerWidth - WIDTH - 24, y: window.innerHeight - HEIGHT - 24 };
}

function savePos(p: { x: number; y: number }): void {
  try {
    localStorage.setItem(DOCK_POS_KEY, JSON.stringify(p));
  } catch {
    /* non-persistent position is fine */
  }
}

/** Parses common YouTube URL shapes and bare IDs down to a video id. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1, 12) || null;
    const v = u.searchParams.get('v');
    if (v && /^[\w-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/\/(shorts|embed)\/([\w-]{11})/);
    if (m) return m[2];
  } catch {
    /* not a URL */
  }
  const bare = s.match(/[\w-]{11}/);
  return bare ? bare[0] : null;
}

/** Search-link fallback: opens YouTube search in a new tab (no API key needed). */
export function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export function embedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1`;
}

/**
 * Instant 0ms pause for NumLock / Ctrl+Alt+Space: removes the embed iframe
 * (the only reliable way to halt cross-origin playback) and restores it on
 * resume so the viewer picks up where they left off.
 */
export function killDockPlayback(dock: DockState): DockState {
  if (dock.iframeSrc) return { ...dock, iframeSrc: null, paused: true };
  return dock;
}

export function resumeDockPlayback(dock: DockState): DockState {
  if (dock.videoId && !dock.iframeSrc) {
    return { ...dock, iframeSrc: embedUrl(dock.videoId), paused: false };
  }
  return dock;
}

export const DOCK_SIZE = { width: WIDTH, height: HEIGHT };

export interface FloatingDockCallbacks {
  onKill: () => void;
  onResume: () => void;
}

/** Global hotkey listeners wired once at app boot. */
export function installDockHotkeys(cb: FloatingDockCallbacks): () => void {
  const onKey = (e: KeyboardEvent): void => {
    const isKillCombo = e.ctrlKey && e.altKey && e.code === 'Space';
    const isNumLock = e.code === 'NumLock';
    if (!isKillCombo && !isNumLock) return;
    cb.onKill();
  };
  const onResume = (): void => cb.onResume();
  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('harris-dock-resume', onResume);
  return () => {
    window.removeEventListener('keydown', onKey, { capture: true });
    window.removeEventListener('harris-dock-resume', onResume);
  };
}

export function loadInitialDock(): DockState {
  const pos = loadPos();
  return { open: false, x: pos.x, y: pos.y, videoId: null, iframeSrc: null, paused: false };
}

export function persistDockPos(dock: DockState): void {
  savePos({ x: dock.x, y: dock.y });
}
