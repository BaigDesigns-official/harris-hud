import type { Capabilities } from '@/types';
import { openDB } from '@/lib/idb';

interface PuterRuntime {
  ai?: {
    chat: (...args: unknown[]) => Promise<unknown>;
    txt2speech?: (...args: unknown[]) => Promise<unknown>;
  };
  auth?: { signIn: () => Promise<unknown>; getUser: () => Promise<unknown> };
}

declare global {
  interface Window {
    puter?: PuterRuntime;
    chrome?: { runtime?: unknown };
  }
}

export function puterRuntime(): PuterRuntime | undefined {
  return typeof window !== 'undefined' ? window.puter : undefined;
}

export function puterReady(): boolean {
  const rt = puterRuntime();
  return Boolean(rt?.ai?.chat);
}

export async function probeCapabilities(): Promise<Capabilities> {
  const caps: Capabilities = {
    screenCapture: false,
    camera: false,
    mic: false,
    speechVoices: 0,
    urduVoice: false,
    puterReady: puterReady(),
    chromeRuntime: Boolean(window.chrome?.runtime),
  };

  if (navigator.mediaDevices?.getUserMedia) {
    try {
      const probe = navigator.mediaDevices.getUserMedia({ audio: true });
      const probeWithTimeout = Promise.race([
        probe,
        new Promise<null>((res) => setTimeout(() => res(null), 1500)),
      ]);
      const stream = await probeWithTimeout;
      caps.mic = Boolean(stream);
      caps.camera = Boolean(navigator.mediaDevices.getDisplayMedia) && Boolean(stream);
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      caps.mic = false;
    }
  }
  if (typeof navigator.mediaDevices?.getDisplayMedia === 'function') caps.screenCapture = true;

  const voices = speechSynthesis.getVoices();
  caps.speechVoices = voices.length;
  caps.urduVoice = voices.some((v) => v.lang.toLowerCase().startsWith('ur'));
  if (!caps.urduVoice) {
    speechSynthesis.addEventListener(
      'voiceschanged',
      () => {
        caps.speechVoices = speechSynthesis.getVoices().length;
        caps.urduVoice = speechSynthesis
          .getVoices()
          .some((v) => v.lang.toLowerCase().startsWith('ur'));
      },
      { once: true },
    );
  }

  try {
    await openDB();
  } catch {
    // storage unavailable is surfaced by vault boot itself
  }
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {
    // persistence is best-effort
  }
  return caps;
}
