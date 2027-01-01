import type { CoreSettings, ProviderId } from '@/types';

export interface HotkeyActions {
  killAll: () => void;
  micDown: () => void;
  micUpSend: () => void;
  micDoubleTapLock: () => void;
}

interface HotkeyState {
  lastNumLockTap: number;
  numLockDown: boolean;
}

const DOUBLE_TAP_MS = 350;

export function installHotkeys(actions: HotkeyActions): () => void {
  const state: HotkeyState = { lastNumLockTap: 0, numLockDown: false };

  const isNumLock = (e: KeyboardEvent): boolean => e.code === 'NumLock';

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey && e.altKey && e.code === 'Space') {
      e.preventDefault();
      actions.killAll();
      return;
    }
    if (isNumLock(e)) {
      e.preventDefault();
      if (state.numLockDown) return;
      state.numLockDown = true;
      const now = Date.now();
      if (now - state.lastNumLockTap < DOUBLE_TAP_MS) {
        actions.micDoubleTapLock();
        state.lastNumLockTap = 0;
      } else {
        state.lastNumLockTap = now;
        actions.micDown();
      }
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (isNumLock(e)) {
      e.preventDefault();
      state.numLockDown = false;
      actions.micUpSend();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}

export function defaultSettings(): CoreSettings {
  return {
    cores: [],
    customUrl: '',
    customModel: '',
    autoSpeak: true,
    rate: 1.18,
    interpreter: false,
  };
}

export function coreKey(settings: CoreSettings, id: ProviderId): string | null {
  return settings.cores.find((c) => c.id === id)?.key ?? null;
}
