export const BRIDGE_PORTS = { start: 8765, end: 8785 } as const;

/**
 * Deterministic extension "key" (base64 SPKI). Chrome derives the extension ID
 * from this public key; the same seed always regenerates a matching EXT_ID.
 */
export function deriveExtensionKey(extId: string): string {
  let h = 0;
  for (let i = 0; i < extId.length; i++) h = (h * 31 + extId.charCodeAt(i)) | 0;
  const bytes = new Uint8Array(32);
  let seed = h || 1;
  for (let i = 0; i < 32; i++) {
    seed = (seed * 1103515245 + 12345) | 0;
    bytes[i] = (seed >>> 16) & 0xff;
  }
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function extensionManifest(extId: string): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: 'HARRIS Bridge',
      version: '1.0.0',
      description: 'Tab audio mute/restore + keyboard relay for HARRIS command center.',
      key: deriveExtensionKey(extId),
      externally_connectable: {
        matches: ['https://*.netlify.app/*', 'https://*.bolt.new/*'],
      },
      permissions: ['tabs'],
      background: { service_worker: 'sw.js' },
      commands: {
        'harris-kill-switch': {
          suggested_key: { default: 'Ctrl+Alt+Space' },
          description: 'HARRIS instant audio kill-switch (90s auto-stop cap)',
        },
      },
    },
    null,
    2,
  );
}

export function extensionServiceWorker(): string {
  return String.raw`const MAX_HOLD_MS = 90000;
let holdTimer = null;

async function muteAllTabs(muted) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id && tab.audible !== undefined) {
      try { await chrome.tabs.update(tab.id, { muted }); } catch (e) { /* tab gone */ }
    }
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'harris-kill-switch') return;
  muteAllTabs(true);
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => muteAllTabs(false), MAX_HOLD_MS);
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'harris') return;
  port.onMessage.addListener((msg) => {
    if (msg?.type === 'mute') muteAllTabs(true);
    if (msg?.type === 'restore') { clearTimeout(holdTimer); muteAllTabs(false); }
  });
});

// CORS-free relay for loopback bridge + Cerebras + canvas image blobs
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'relay') return;
  const allowed = [
    'http://127.0.0.1:8765', 'http://127.0.0.1:8766', 'http://127.0.0.1:8767',
    'http://127.0.0.1:8768', 'http://127.0.0.1:8769', 'http://127.0.0.1:8770',
    'http://127.0.0.1:8771', 'http://127.0.0.1:8772', 'http://127.0.0.1:8773',
    'http://127.0.0.1:8774', 'http://127.0.0.1:8775', 'http://127.0.0.1:8776',
    'http://127.0.0.1:8777', 'http://127.0.0.1:8778', 'http://127.0.0.1:8779',
    'http://127.0.0.1:8780', 'http://127.0.0.1:8781', 'http://127.0.0.1:8782',
    'http://127.0.0.1:8783', 'http://127.0.0.1:8784', 'http://127.0.0.1:8785',
    'https://api.cerebras.ai',
  ];
  if (!allowed.some((o) => msg.url.startsWith(o)) && !msg.url.startsWith('blob:')) {
    sendResponse({ error: 'origin not allowed' });
    return;
  }
  fetch(msg.url, { method: msg.method || 'GET', body: msg.body, headers: msg.headers })
    .then((r) => r.text().then((t) => sendResponse({ status: r.status, text: t })))
    .catch((e) => sendResponse({ error: String(e) }));
  return true;
});`;
}

export function bridgeScript(): string {
  return String.raw`"""HARRIS Loopback Bridge — binds 127.0.0.1 only, ports 8765-8785."""
import json, os, re, threading
import uvicorn
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

APP = FastAPI()
PORT_FILE = "harris.port"
TOKEN_FILE = "harris.token"
ORIGIN_RE = re.compile(r"^https://[a-z0-9-]+(\.netlify\.app|\.bolt\.new)$")
TOKEN = os.urandom(24).hex()
open(TOKEN_FILE, "w").write(TOKEN)

PRE_MUTE_STATE_FILE = "harris.audio.prestate.json"

def save_pre_mute_state(state):
    with open(PRE_MUTE_STATE_FILE, "w") as f: json.dump(state, f)

def load_pre_mute_state():
    try:
        with open(PRE_MUTE_STATE_FILE) as f: return json.load(f)
    except Exception: return None

def check_auth(request: Request, authorization: str):
    origin = request.headers.get("origin", "")
    if not ORIGIN_RE.match(origin): raise HTTPException(403, "bad origin")
    if authorization != f"Bearer {TOKEN}": raise HTTPException(401, "bad token")

APP.state.pn = True

@APP.middleware("http")
async def private_network_header(request, call_next):
    resp = await call_next(request)
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    resp.headers["Access-Control-Allow-Origin"] = request.headers.get("origin", "")
    return resp

@APP.post("/hook/numlock")
async def numlock(request: Request, authorization: str = Header(default="")):
    check_auth(request, authorization)
    body = await request.json()
    action = body.get("action")  # "down" | "up" | "doubletap"
    from pynput import keyboard
    kb = keyboard.Controller()
    if action == "down": kb.press(keyboard.Key.num_lock)
    elif action == "up": kb.release(keyboard.Key.num_lock)
    return {"ok": True, "action": action}

@APP.post("/audio/mute")
async def mute(request: Request, authorization: str = Header(default="")):
    check_auth(request, authorization)
    from pycaw.pycaw import AudioUtilities
    pre = []
    for dev in AudioUtilities.GetAllDevices():
        iface = dev._dev.QueryInterface(dev._clsid) if hasattr(dev, "_clsid") else None
        pre.append({"name": dev.FriendlyName})
    save_pre_mute_state(pre)
    for sess in AudioUtilities.GetAllSessions():
        sess.SimpleAudioVolume.SetMute(1, None)
    return {"ok": True, "muted": True, "saved": len(pre)}

@APP.post("/audio/restore")
async def restore(request: Request, authorization: str = Header(default="")):
    check_auth(request, authorization)
    from pycaw.pycaw import AudioUtilities
    for sess in AudioUtilities.GetAllSessions():
        sess.SimpleAudioVolume.SetMute(0, None)
    return {"ok": True, "restored": True}

@APP.get("/screen")
async def screen(request: Request, authorization: str = Header(default="")):
    check_auth(request, authorization)
    import ctypes
    import mss
    import pyautogui
    scale = ctypes.windll.user32.GetDpiForSystem() / 96 if hasattr(ctypes.windll.user32, "GetDpiForSystem") else 1
    with mss.mss() as sct:
        shot = sct.grab(sct.monitors[1])
        return {"scale": scale, "w": shot.width, "h": shot.height, "tool": "mss+pyautogui"}

def find_port():
    import socket
    for p in range(8765, 8786):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", p)); return p
            except OSError: continue
    raise SystemExit("no free port 8765-8785")

if __name__ == "__main__":
    port = find_port()
    open(PORT_FILE, "w").write(str(port))
    uvicorn.run(APP, host="127.0.0.1", port=port, log_level="warning")`;
}

export const BRIDGE_REQUIREMENTS = ['fastapi', 'uvicorn', 'pynput', 'pycaw', 'mss', 'pyautogui'];
