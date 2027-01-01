import { useState } from 'react';
import { Download, Puzzle, Terminal, X } from 'lucide-react';
import { useStore } from '@/store';
import { bridgeScript, BRIDGE_REQUIREMENTS, extensionManifest, extensionServiceWorker } from '@/bridge/client';

function download(name: string, content: string, type = 'text/plain'): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const EXT_ID_HOLDER = 'harris-bridge-ext-id';

export function BridgeDrawer(): React.JSX.Element {
  const { setDrawer } = useStore();
  const [extId, setExtId] = useState(() => localStorage.getItem(EXT_ID_HOLDER) ?? 'a'.repeat(32));
  const [showPy, setShowPy] = useState(false);

  const persistExtId = (v: string): void => {
    const clean = v.replace(/[^a-p]/gi, '').toLowerCase().slice(0, 32) || 'a'.repeat(32);
    setExtId(clean);
    localStorage.setItem(EXT_ID_HOLDER, clean);
  };

  const downloadExtension = (): void => {
    download('manifest.json', extensionManifest(extId), 'application/json');
    setTimeout(() => download('sw.js', extensionServiceWorker(), 'text/javascript'), 300);
  };

  const downloadBridge = (): void => {
    download('harris_bridge.py', bridgeScript(), 'text/x-python');
    setTimeout(() => download('requirements.txt', BRIDGE_REQUIREMENTS.join('\n')), 300);
    setShowPy(true);
  };

  const copyRequirements = async (): Promise<void> => {
    await navigator.clipboard.writeText(`pip install ${BRIDGE_REQUIREMENTS.join(' ')}`).catch(() => {});
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <Puzzle className="w-4 h-4" /> BRIDGE
        </h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-5">
        <section className="space-y-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Chrome Extension (Manifest V3)</h3>
          <label className="block">
            <span className="font-body text-xs text-slate-400">Extension ID (32 chars, a-p) — key derives from it</span>
            <input
              value={extId}
              onChange={(e) => persistExtId(e.target.value)}
              className="w-full rounded-lg bg-obsidian-900 border border-cyan/20 px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-cyan/50"
            />
          </label>
          <ul className="font-body text-xs text-slate-400 space-y-1 list-disc pl-4">
            <li>Ctrl+Alt+Space kill-switch bound in the extension commands (90s auto-stop) — NumLock stays with the Python bridge.</li>
            <li>Tab audio muting via chrome.tabs.update muted.</li>
            <li>CORS-free relay: loopback 8765+, Cerebras, canvas image blobs.</li>
            <li>externally_connectable: *.netlify.app, *.bolt.new only.</li>
          </ul>
          <button
            onClick={downloadExtension}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2.5 hover:shadow-cyan-glow transition-all"
          >
            <Download className="w-4 h-4" /> DOWNLOAD manifest.json + sw.js
          </button>
          <p className="font-body text-[11px] text-slate-500">
            Unzip both files into one folder → chrome://extensions → Developer mode → Load unpacked.
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500 flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5" /> Windows Bridge (FastAPI, loopback only)
          </h3>
          <ul className="font-body text-xs text-slate-400 space-y-1 list-disc pl-4">
            <li>Binds strictly to 127.0.0.1, auto-probes ports 8765→8785, writes harris.port.</li>
            <li>Validates exact Origin regex + per-session bearer token + private-network header.</li>
            <li>pynput global NumLock hold/double-tap hooks; pycaw mute with pre-mute state saved to disk for crash restore.</li>
            <li>DPI-scaled mss + pyautogui screen capture (scale = GetDpiForSystem()/96).</li>
          </ul>
          <button
            onClick={downloadBridge}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-stark/40 text-stark font-display font-bold tracking-wider py-2.5 hover:bg-stark/10 transition-colors"
          >
            <Download className="w-4 h-4" /> DOWNLOAD harris_bridge.py
          </button>
          <button
            onClick={copyRequirements}
            className="w-full rounded-lg border border-cyan/25 text-cyan font-mono text-[10px] tracking-wider py-2 hover:bg-cyan/10"
          >
            COPY: pip install {BRIDGE_REQUIREMENTS.join(' ')}
          </button>
          {showPy && (
            <p className="font-body text-[11px] text-slate-500">
              Run: <code className="font-mono text-cyan">python harris_bridge.py</code> — it prints the
              port and token file path; paste the token into HARRIS when prompted.
            </p>
          )}
        </section>

        <p className="rounded-lg border border-cyan/15 bg-obsidian-800/60 px-3 py-2 font-body text-[11px] text-slate-400">
          Security: the bridge never exposes your vault. The extension relays only allow-listed
          origins, the Python side validates origin + token on every request, and all sockets bind
          to the loopback interface exclusively.
        </p>
      </div>
    </aside>
  );
}
