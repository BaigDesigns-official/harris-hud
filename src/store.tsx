import type { CoreSettings, MemoryFact, ProviderId, SoulProfile, Thread, VaultStage } from '@/types';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type DrawerId = 'chat' | 'voice' | 'cores' | 'memory' | 'scholar' | 'skydive' | 'recon' | 'comparator' | 'bridge' | 'forge' | 'media' | 'life' | null;

interface VaultState {
  stage: VaultStage;
  sessionKey: CryptoKey | null;
}

export interface HarrisStore {
  vaultStage: VaultStage;
  sessionKey: CryptoKey | null;
  setVaultStage: (s: VaultStage) => void;
  setSessionKey: (k: CryptoKey | null) => void;

  threads: Thread[];
  activeThreadId: string | null;
  setActiveThreadId: (id: string | null) => void;
  upsertThread: (t: Thread) => void;
  removeThread: (id: string) => void;
  setThreads: (t: Thread[]) => void;

  settings: CoreSettings;
  setSettings: React.Dispatch<React.SetStateAction<CoreSettings>>;

  memory: MemoryFact[];
  setMemory: React.Dispatch<React.SetStateAction<MemoryFact[]>>;
  soul: SoulProfile;
  setSoul: React.Dispatch<React.SetStateAction<SoulProfile>>;

  drawer: DrawerId;
  setDrawer: (d: DrawerId) => void;

  busy: boolean;
  setBusy: (b: boolean) => void;

  getKey: (id: ProviderId) => string | null;
}

const StoreContext = createContext<HarrisStore | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [vault, setVault] = useState<VaultState>({ stage: 'loading', sessionKey: null });
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [settings, setSettings] = useState<CoreSettings>(() => ({
    cores: [],
    customUrl: '',
    customModel: '',
    autoSpeak: true,
    rate: 1.18,
    interpreter: false,
  }));
  const [memory, setMemory] = useState<MemoryFact[]>([]);
  const [soul, setSoul] = useState<SoulProfile>({ name: '', about: '', updatedAt: 0 });
  const [drawer, setDrawer] = useState<DrawerId>(null);
  const [busy, setBusy] = useState(false);

  const setSessionKey = useCallback((k: CryptoKey | null) => {
    setVault((prev) => ({ ...prev, sessionKey: k }));
  }, []);

  const setVaultStage = useCallback((s: VaultStage) => {
    setVault((prev) => ({ ...prev, stage: s }));
  }, []);

  const upsertThread = useCallback((t: Thread) => {
    setThreads((prev) => {
      const next = prev.filter((x) => x.id !== t.id);
      next.unshift(t);
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const removeThread = useCallback((id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const getKey = useCallback(
    (id: ProviderId): string | null => settings.cores.find((c) => c.id === id)?.key ?? null,
    [settings],
  );

  const value = useMemo<HarrisStore>(
    () => ({
      vaultStage: vault.stage,
      sessionKey: vault.sessionKey,
      setVaultStage,
      setSessionKey,
      threads,
      activeThreadId,
      setActiveThreadId,
      upsertThread,
      removeThread,
      setThreads,
      settings,
      setSettings,
      memory,
      setMemory,
      soul,
      setSoul,
      drawer,
      setDrawer,
      busy,
      setBusy,
      getKey,
    }),
    [vault, threads, activeThreadId, settings, memory, soul, drawer, busy, setVaultStage, setSessionKey, upsertThread, removeThread, getKey],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): HarrisStore {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore outside StoreProvider');
  return ctx;
}

export function activeThread(store: HarrisStore): Thread | null {
  return store.threads.find((t) => t.id === store.activeThreadId) ?? null;
}
