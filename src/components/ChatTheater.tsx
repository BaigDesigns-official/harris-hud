import { useEffect, useRef, useState } from 'react';
import { Languages, Loader2, Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import type { ChatMessage } from '@/types';
import { useStore } from '@/store';
import { speak, stopAllAudio, type SpeechLang } from '@/voice/tts';
import { MicEngine } from '@/voice/mic';

export function ChatTheater(): React.JSX.Element {
  const { threads, activeThreadId, busy, settings, setSettings, soul } = useStore();
  const thread = threads.find((t) => t.id === activeThreadId) ?? null;
  const [input, setInput] = useState('');
  const [micState, setMicState] = useState<'idle' | 'listening' | 'locked'>('idle');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const micRef = useRef<MicEngine | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread?.messages.length, busy]);

  useEffect(() => {
    const mic = new MicEngine(
      (text) => {
        setInput((prev) => (prev ? `${prev} ${text}` : text));
        window.dispatchEvent(new CustomEvent('harris-send'));
      },
      setMicState,
    );
    micRef.current = mic;
    return () => mic.hardStop();
  }, []);

  const messages: ChatMessage[] = thread?.messages ?? [];

  const onSend = (): void => {
    const text = input.trim();
    if (!text || busy) return;
    window.dispatchEvent(new CustomEvent('harris-user-message', { detail: text }));
    setInput('');
  };

  const onMicDown = (): void => {
    micRef.current?.startPush().catch(() => setMicState('idle'));
  };
  const onMicUp = (): void => {
    if (micRef.current?.isLocked()) return;
    micRef.current?.stopPushAndSend();
  };
  const onMicLockToggle = (): void => {
    micRef.current?.toggleLock().catch(() => setMicState('idle'));
  };

  const speakMsg = (m: ChatMessage): void => {
    if (speakingId === m.id) {
      stopAllAudio();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(m.id);
    const lang: SpeechLang = m.language === 'ping' ? 'ping' : m.language === 'ur' ? 'ur' : 'en';
    speak(m.content, lang, settings.rate).finally(() => setSpeakingId(null));
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll px-4 md:px-10 py-6 space-y-5">
        {messages.length === 0 && !busy && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-3">
            <p className="font-display text-lg text-cyan/80 tracking-widest">HARRIS ONLINE</p>
            <p className="font-body text-slate-400 max-w-md">
              {soul.name ? `${soul.name}, ` : ''}system chal raha hai. Bolo kya karna hai — ya
              seedha type kar do.
            </p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-up`}>
            <div
              className={`group max-w-2xl rounded-2xl px-4 py-3 font-body text-[15px] leading-relaxed whitespace-pre-wrap border ${
                m.role === 'user'
                  ? 'bg-cyan/10 border-cyan/30 text-slate-100'
                  : m.error
                    ? 'bg-danger/10 border-danger/40 text-danger'
                    : 'bg-obsidian-800/80 border-cyan/15 text-slate-200'
              }`}
            >
              {m.content}
              {m.role === 'assistant' && !m.error && (
                <span className="ml-3 inline-flex gap-2 align-middle opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => speakMsg(m)}
                    title="Speak"
                    className="text-cyan/70 hover:text-cyan"
                  >
                    {speakingId === m.id ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => window.dispatchEvent(new CustomEvent('harris-translate', { detail: m.id }))}
                    title="Translate to Roman Urdu"
                    className="text-stark/70 hover:text-stark"
                  >
                    <Languages className="w-4 h-4" />
                  </button>
                </span>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-obsidian-800/80 border border-cyan/15 px-4 py-3">
              <Loader2 className="w-4 h-4 animate-spin text-cyan" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-cyan/15 bg-obsidian-900/90 backdrop-blur px-4 md:px-10 py-4">
        <div className="flex items-end gap-3 max-w-4xl mx-auto w-full">
          <div className="relative">
            <button
              onMouseDown={onMicDown}
              onMouseUp={onMicUp}
              onTouchStart={(e) => { e.preventDefault(); onMicDown(); }}
              onTouchEnd={(e) => { e.preventDefault(); onMicUp(); }}
              onDoubleClick={onMicLockToggle}
              title="Hold to talk · double-click to lock dictation"
              className={`p-3 rounded-full border transition-all ${
                micState === 'locked'
                  ? 'border-stark bg-stark/20 text-stark shadow-gold-glow'
                  : micState === 'listening'
                    ? 'border-danger bg-danger/20 text-danger animate-pulse'
                    : 'border-cyan/30 text-cyan/70 hover:border-cyan hover:text-cyan'
              }`}
            >
              {micState === 'locked' ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            rows={1}
            placeholder="Message HARRIS… (Enter to send, Shift+Enter for newline)"
            className="flex-1 resize-none rounded-xl bg-obsidian-800 border border-cyan/20 px-4 py-3 font-body text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/60 focus:shadow-cyan-glow transition-all max-h-40"
          />
          <button
            onClick={onSend}
            disabled={busy || !input.trim()}
            className="p-3 rounded-full bg-cyan text-obsidian font-bold disabled:opacity-40 hover:shadow-cyan-glow transition-all"
            title="Send"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between max-w-4xl mx-auto w-full">
          <p className="font-mono text-[10px] text-slate-500 tracking-wider">
            NUMLOCK / CTRL+ALT+SPACE = KILL SWITCH · HOLD MIC = RECORD ON RELEASE
          </p>
          <button
            onClick={() => setSettings((s) => ({ ...s, autoSpeak: !s.autoSpeak }))}
            className={`font-mono text-[10px] tracking-wider px-2 py-1 rounded border transition-colors ${
              settings.autoSpeak
                ? 'border-cyan/40 text-cyan'
                : 'border-slate-600 text-slate-500'
            }`}
          >
            AUTO-SPEAK {settings.autoSpeak ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}
