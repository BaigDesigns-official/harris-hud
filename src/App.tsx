import { useCallback, useEffect, useState } from 'react';
import { Brain, History, Lock, Mic, Cpu, BookOpen, Monitor, MapPin, FlaskConical, Puzzle, Code2, Wand2, Briefcase } from 'lucide-react';
import type { Capabilities, Thread } from '@/types';
import { StoreProvider, useStore } from '@/store';
import { VaultGate } from '@/components/VaultGate';
import { Reactor } from '@/components/Reactor';
import { ChatTheater } from '@/components/ChatTheater';
import { AdminVault } from '@/components/AdminVault';
import { ChatDrawer } from '@/drawers/Chat';
import { VoiceDrawer } from '@/drawers/Voice';
import { CoresDrawer } from '@/drawers/Cores';
import { MemoryDrawer } from '@/drawers/Memory';
import { ScholarDrawer } from '@/drawers/Scholar';
import { SkydiveDrawer } from '@/drawers/Skydive';
import { ReconDrawer } from '@/drawers/Recon';
import { ComparatorDrawer } from '@/drawers/Comparator';
import { BridgeDrawer } from '@/drawers/Bridge';
import { CodeForgeDrawer } from '@/drawers/CodeForge';
import { MediaStudioDrawer } from '@/drawers/MediaStudio';
import { LifeSuiteDrawer } from '@/drawers/LifeSuite';
import { MiniPlayer } from '@/components/MiniPlayer';
import { getVaultMeta, unlockVaultKey } from '@/crypto/vault';
import { hasValidTrustedDevice } from '@/crypto/trustedDevice';
import { probeCapabilities, puterReady } from '@/capabilities';
import { initCerebrasRoute, decide, execute, executeWithFailover, needsVision } from '@/router';
import { installHotkeys } from '@/voice/hotkeys';
import { detectLang, initVoices, speak, stopAllAudio } from '@/voice/tts';
import { putThread, putSettings, putMemory, putSoul, loadThreads, loadMemory, loadSoul, loadSettings } from '@/lib/records';
import { randomToken } from '@/crypto/vault';

function randomId(): string {
  return randomToken(12);
}

function HUD(): React.JSX.Element {
  const store = useStore();
  const {
    sessionKey, threads, activeThreadId, setActiveThreadId, upsertThread,
    settings, setSettings, memory, setMemory, soul, setSoul,
    drawer, setDrawer, busy, setBusy, setVaultStage, setSessionKey,
  } = store;
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);

  const persistThread = useCallback(
    (t: Thread) => {
      if (sessionKey) putThread(sessionKey, t).catch(() => {});
    },
    [sessionKey],
  );

  const getOrCreateThread = useCallback((): Thread => {
    const existing = threads.find((t) => t.id === activeThreadId);
    if (existing) return existing;
    const t: Thread = {
      id: `t-${Date.now()}-${randomId()}`,
      title: 'New Thread',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    };
    return t;
  }, [threads, activeThreadId]);

  const send = useCallback(
    async (text: string) => {
      if (!text.trim() || busy) return;
      setBusy(true);
      const thread = getOrCreateThread();
      const userMsg = { id: randomId(), role: 'user' as const, content: text, at: Date.now() };
      let working: Thread = {
        ...thread,
        title: thread.messages.length === 0 ? text.slice(0, 42) : thread.title,
        messages: [...thread.messages, userMsg],
        updatedAt: Date.now(),
      };
      upsertThread(working);
      setActiveThreadId(working.id);
      try {
        const contextMsgs = working.messages.slice(-12).map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          at: m.at,
        }));
        const soulLine = soul.name ? `The user's name is ${soul.name}. About them: ${soul.about}` : '';
        const memLine = memory.length
          ? `Remembered facts: ${memory.slice(0, 12).map((m) => m.text).join(' | ')}`
          : '';
        if (soulLine || memLine) {
          contextMsgs.unshift({ id: randomId(), role: 'system', content: `${soulLine} ${memLine}`.trim(), at: Date.now() });
        }
        const needsV = needsVision(contextMsgs);
        const decision = await decide({
          messages: contextMsgs,
          needsVision: needsV,
          settings,
          getKey: store.getKey,
        });
        const { text: answer, provider: usedProvider } = await executeWithFailover(decision, {
          messages: contextMsgs,
          needsVision: needsV,
          settings,
          getKey: store.getKey,
        });
        const lang = detectLang(text);
        const aiMsg = {
          id: randomId(),
          role: 'assistant' as const,
          content: answer,
          at: Date.now(),
          provider: usedProvider,
          language: lang === 'ping' ? ('ping' as const) : lang === 'ur' ? ('ur' as const) : undefined,
        };
        working = { ...working, messages: [...working.messages, aiMsg], updatedAt: Date.now() };
        upsertThread(working);
        persistThread(working);
        if (settings.autoSpeak) speak(answer, lang === 'ping' ? 'ping' : lang === 'ur' ? 'ur' : 'en').catch(() => {});
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Routing failed';
        const errMsg = {
          id: randomId(),
          role: 'assistant' as const,
          content: `Core fault: ${msg}`,
          at: Date.now(),
          error: true,
        };
        working = { ...working, messages: [...working.messages, errMsg], updatedAt: Date.now() };
        upsertThread(working);
        persistThread(working);
      } finally {
        setBusy(false);
      }
    },
    [busy, getOrCreateThread, upsertThread, setActiveThreadId, soul, memory, settings, store, persistThread, setBusy],
  );

  const translate = useCallback(
    async (msgId: string) => {
      const thread = threads.find((t) => t.messages.some((m) => m.id === msgId));
      if (!thread || busy) return;
      const msg = thread.messages.find((m) => m.id === msgId);
      if (!msg) return;
      setBusy(true);
      try {
        const answer = await execute(
          { provider: 'puter', reason: 'translate' },
          {
            messages: [
              ...thread.messages.slice(-6),
              { id: randomId(), role: 'user', content: `Translate this to Roman Urdu (Pakistani texting style), reply ONLY with the translation:\n\n${msg.content}`, at: Date.now() },
            ],
            needsVision: false,
            settings,
            getKey: store.getKey,
          },
        );
        const up: Thread = {
          ...thread,
          messages: thread.messages.map((m) => (m.id === msgId ? { ...m, content: `${m.content}\n---\n${answer}`, language: 'ping' as const } : m)),
          updatedAt: Date.now(),
        };
        upsertThread(up);
        persistThread(up);
      } catch {
        // translation is best-effort; original message stays intact
      } finally {
        setBusy(false);
      }
    },
    [threads, busy, settings, store, upsertThread, persistThread, setBusy],
  );

  // boot: caps + router + voices
  useEffect(() => {
    probeCapabilities().then(setCaps);
    initVoices();
    initCerebrasRoute();
  }, []);

  // event wiring
  useEffect(() => {
    const onUser = (e: Event): void => {
      const text = (e as CustomEvent<string>).detail;
      void send(text);
    };
    const onTranslate = (e: Event): void => {
      void translate((e as CustomEvent<string>).detail);
    };
    const onAutoSend = (): void => {
      // mic release fills the input then fires this; ChatTheater sends via its own button,
      // but for hands-free we re-dispatch with the current input value captured globally
    };
    window.addEventListener('harris-user-message', onUser);
    window.addEventListener('harris-translate', onTranslate);
    window.addEventListener('harris-send', onAutoSend);
    return () => {
      window.removeEventListener('harris-user-message', onUser);
      window.removeEventListener('harris-translate', onTranslate);
      window.removeEventListener('harris-send', onAutoSend);
    };
  }, [send, translate]);

  // hotkeys: Ctrl+Alt+Space kill switch; NumLock push-to-talk bridged via mic events
  useEffect(() => {
    return installHotkeys({
      killAll: () => stopAllAudio(),
      micDown: () => window.dispatchEvent(new CustomEvent('harris-mic-down')),
      micUpSend: () => window.dispatchEvent(new CustomEvent('harris-mic-up')),
      micDoubleTapLock: () => window.dispatchEvent(new CustomEvent('harris-mic-lock')),
    });
  }, []);

  // mic events from hotkeys: NumLock press/release/lock relay to ChatTheater
  useEffect(() => {
    const down = (): void => {
      const micBtn = document.querySelector('[title^="Hold to talk"]') as HTMLButtonElement | null;
      micBtn?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    };
    const up = (): void => {
      const micBtn = document.querySelector('[title^="Hold to talk"]') as HTMLButtonElement | null;
      micBtn?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    };
    const lock = (): void => {
      const micBtn = document.querySelector('[title^="Hold to talk"]') as HTMLButtonElement | null;
      micBtn?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    };
    window.addEventListener('harris-mic-down', down);
    window.addEventListener('harris-mic-up', up);
    window.addEventListener('harris-mic-lock', lock);
    return () => {
      window.removeEventListener('harris-mic-down', down);
      window.removeEventListener('harris-mic-up', up);
      window.removeEventListener('harris-mic-lock', lock);
    };
  }, []);

  // persistence: settings, memory, soul sync to encrypted store whenever they change
  useEffect(() => {
    if (!sessionKey) return;
    putSettings(sessionKey, settings).catch(() => {});
  }, [sessionKey, settings]);
  useEffect(() => {
    if (!sessionKey) return;
    putMemory(sessionKey, memory).catch(() => {});
  }, [sessionKey, memory]);
  useEffect(() => {
    if (!sessionKey) return;
    if (soul.updatedAt > 0) putSoul(sessionKey, soul).catch(() => {});
  }, [sessionKey, soul]);

  const lockVault = (): void => {
    stopAllAudio();
    setSessionKey(null);
    setVaultStage('locked');
  };

  if (!caps) {
    return (
      <div className="min-h-screen bg-obsidian flex items-center justify-center">
        <p className="font-display text-cyan tracking-[0.3em] animate-pulse">BOOTING HARRIS…</p>
      </div>
    );
  }

  const drawerContent =
    drawer === 'chat' ? <ChatDrawer />
    : drawer === 'voice' ? <VoiceDrawer caps={caps} />
    : drawer === 'cores' ? <CoresDrawer caps={caps} onAdminAction={() => setAdminOpen(true)} />
    : drawer === 'memory' ? <MemoryDrawer />
    : drawer === 'scholar' ? <ScholarDrawer />
    : drawer === 'skydive' ? <SkydiveDrawer />
    : drawer === 'recon' ? <ReconDrawer />
    : drawer === 'comparator' ? <ComparatorDrawer />
    : drawer === 'bridge' ? <BridgeDrawer />
    : drawer === 'forge' ? <CodeForgeDrawer />
    : drawer === 'media' ? <MediaStudioDrawer />
    : drawer === 'life' ? <LifeSuiteDrawer />
    : null;

  return (
    <div className="h-screen w-screen bg-obsidian relative overflow-hidden flex flex-col">
      <div className="absolute inset-0 pointer-events-none opacity-60">
        <Reactor />
      </div>
      <div className="animate-scan absolute left-0 right-0 h-24 bg-gradient-to-b from-transparent via-cyan/[0.04] to-transparent pointer-events-none" />

      <header className="relative z-20 flex items-center justify-between px-4 md:px-8 py-3 border-b border-cyan/15 bg-obsidian-900/70 backdrop-blur">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setDrawer(drawer === 'chat' ? null : 'chat')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Chat history"
          >
            <History className="w-5 h-5" />
          </button>
          <h1 className="font-display font-bold tracking-[0.35em] text-cyan text-lg select-none">HARRIS</h1>
          <span className={`hidden sm:inline-flex items-center gap-1.5 font-mono text-[10px] tracking-wider px-2 py-0.5 rounded border ${puterReady() ? 'border-cyan/40 text-cyan' : 'border-slate-600 text-slate-500'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${puterReady() ? 'bg-cyan' : 'bg-slate-500'}`} />
            PUTER {puterReady() ? 'READY' : 'WAITING'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDrawer(drawer === 'voice' ? null : 'voice')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Voice control"
          >
            <Mic className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'cores' ? null : 'cores')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Neural cores"
          >
            <Cpu className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'memory' ? null : 'memory')}
            className="p-2 rounded-lg border border-stark/30 text-stark/90 hover:border-stark hover:text-stark transition-colors"
            title="Soul & memory bank"
          >
            <Brain className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'scholar' ? null : 'scholar')}
            className="p-2 rounded-lg border border-stark/30 text-stark/90 hover:border-stark hover:text-stark transition-colors"
            title="Scholar mode (Quran & Hadith)"
          >
            <BookOpen className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'skydive' ? null : 'skydive')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Skydive screen vision"
          >
            <Monitor className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'recon' ? null : 'recon')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Maps recon"
          >
            <MapPin className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'comparator' ? null : 'comparator')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Comparator & deep research"
          >
            <FlaskConical className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'bridge' ? null : 'bridge')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Extension & Windows bridge"
          >
            <Puzzle className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'forge' ? null : 'forge')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Code forge"
          >
            <Code2 className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'media' ? null : 'media')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Media studio"
          >
            <Wand2 className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawer(drawer === 'life' ? null : 'life')}
            className="p-2 rounded-lg border border-cyan/25 text-cyan/80 hover:border-cyan hover:text-cyan transition-colors"
            title="Life suite"
          >
            <Briefcase className="w-5 h-5" />
          </button>
          <button
            onClick={lockVault}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-danger/40 text-danger font-mono text-[10px] tracking-widest hover:bg-danger/10 transition-colors"
            title="Wipe key reference & lock"
          >
            <Lock className="w-3.5 h-3.5" /> LOCK
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 min-h-0">
        <ChatTheater key={activeThreadId ?? 'new'} />
      </main>

      {drawerContent && (
        <div className="fixed inset-0 z-30 flex" onClick={() => setDrawer(null)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative w-full max-w-sm h-full animate-fade-up" onClick={(e) => e.stopPropagation()}>
            {drawerContent}
          </div>
        </div>
      )}

      <MiniPlayer />

      {adminOpen && <AdminVault />}
    </div>
  );
}

function Boot(): React.JSX.Element {
  const store = useStore();
  const { vaultStage, setVaultStage, setSessionKey, sessionKey, setThreads, setMemory, setSoul, setSettings } = store;
  const [mode, setMode] = useState<'setup' | 'locked'>('loading' as 'locked');

  useEffect(() => {
    getVaultMeta().then((meta) => {
      setMode(meta ? 'locked' : 'setup');
      setVaultStage(meta ? 'locked' : 'setup');
    }).catch(() => {
      setMode('setup');
      setVaultStage('setup');
    });
  }, [setVaultStage]);

  const onUnlock = useCallback(
    async (key: CryptoKey) => {
      setSessionKey(key);
      const [threads, memory, soul, settings] = await Promise.all([
        loadThreads(key),
        loadMemory(key),
        loadSoul(key),
        loadSettings(key),
      ]);
      setThreads(threads);
      setMemory(memory);
      setSoul(soul);
      setSettings((prev) => ({ ...prev, ...settings, cores: settings.cores.length ? settings.cores : prev.cores }));
      if (await hasValidTrustedDevice()) {
        // trusted device confirmed: session key already bound via P1+P2 unlock
      }
      setVaultStage('unlocked');
    },
    [setSessionKey, setThreads, setMemory, setSoul, setSettings, setVaultStage],
  );

  if (vaultStage === 'loading' || mode === ('loading' as 'locked')) {
    return (
      <div className="min-h-screen bg-obsidian flex items-center justify-center">
        <p className="font-display text-cyan tracking-[0.3em] animate-pulse">HARRIS VAULT INIT…</p>
      </div>
    );
  }
  if (vaultStage !== 'unlocked' && !sessionKey) {
    return <VaultGate mode={mode} onUnlock={onUnlock} />;
  }
  return <HUD />;
}

export default function App(): React.JSX.Element {
  return (
    <StoreProvider>
      <Boot />
    </StoreProvider>
  );
}
