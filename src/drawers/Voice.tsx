import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Ear, MicOff, Radio, Volume2, X } from 'lucide-react';
import type { Capabilities } from '@/types';
import { useStore } from '@/store';
import { detectLang, speak, stopAllAudio, type SpeechLang } from '@/voice/tts';
import { MicEngine, startInterpreter, type InterpreterHandle } from '@/voice/mic';

interface Props {
  caps: Capabilities;
}

export function VoiceDrawer({ caps }: Props): React.JSX.Element {
  const { settings, setSettings, setDrawer } = useStore();
  const [micState, setMicState] = useState<'idle' | 'listening' | 'locked'>('idle');
  const [lastHeard, setLastHeard] = useState('');
  const [interpreterOn, setInterpreterOn] = useState(false);
  const [error, setError] = useState('');
  const micRef = useRef<MicEngine | null>(null);
  const interpRef = useRef<InterpreterHandle | null>(null);

  useEffect(() => {
    const mic = new MicEngine((text) => setLastHeard(text), setMicState);
    micRef.current = mic;
    return () => {
      mic.hardStop();
      interpRef.current?.stop();
    };
  }, []);

  const toggleInterpreter = async (): Promise<void> => {
    setError('');
    if (interpreterOn) {
      interpRef.current?.stop();
      interpRef.current = null;
      setInterpreterOn(false);
      return;
    }
    try {
      interpRef.current = await startInterpreter('en', (text) => {
        setLastHeard(text);
        speak(text, 'ur', settings.rate).catch(() => {});
      });
      setInterpreterOn(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Interpreter failed to start');
    }
  };

  const testVoice = (lang: SpeechLang): void => {
    const sample =
      lang === 'ur'
        ? 'السلام علیکم، میں ہارس ہوں۔ آپ کی کیا مدد کروں؟'
        : 'Yo, HARRIS here. Systems nominal and ready to roll.';
    speak(sample, lang, settings.rate).catch(() => {});
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan">VOICE CONTROL</h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-6">
        <section className="space-y-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Speech Rate</h3>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0.8}
              max={1.6}
              step={0.02}
              value={settings.rate}
              onChange={(e) => setSettings((s) => ({ ...s, rate: Number(e.target.value) }))}
              className="flex-1 accent-cyan"
            />
            <span className="font-mono text-xs text-cyan">{settings.rate.toFixed(2)}x</span>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Voice Test</h3>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => testVoice('en')}
              className="flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-body py-2 hover:bg-cyan/10 transition-colors"
            >
              <Volume2 className="w-4 h-4" /> English
            </button>
            <button
              onClick={() => testVoice('ur')}
              className="flex items-center justify-center gap-2 rounded-lg border border-stark/40 text-stark font-body py-2 hover:bg-stark/10 transition-colors"
              title={caps.urduVoice ? 'Local Urdu voice found' : 'No local Urdu voice — falls back to Puter TTS'}
            >
              <Volume2 className="w-4 h-4" /> اردو
            </button>
          </div>
          <p className="font-body text-xs text-slate-500">
            {caps.speechVoices} voices detected · Urdu voice: {caps.urduVoice ? 'yes' : 'missing (Puter fallback)'}
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Push-to-Talk</h3>
          <div className="flex gap-2">
            <button
              onClick={() => micRef.current?.startPush().catch(() => setMicState('idle'))}
              className="flex-1 flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-body py-2 hover:bg-cyan/10 transition-colors"
            >
              <Radio className="w-4 h-4" /> Start
            </button>
            <button
              onClick={() => micRef.current?.stopPushAndSend()}
              className="flex-1 flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-body py-2 hover:bg-cyan/10 transition-colors"
            >
              <Ear className="w-4 h-4" /> Stop & Send
            </button>
            <button
              onClick={() => micRef.current?.toggleLock().catch(() => setMicState('idle'))}
              className={`flex items-center justify-center gap-2 rounded-lg border font-body px-3 py-2 transition-colors ${
                micState === 'locked'
                  ? 'border-stark bg-stark/20 text-stark'
                  : 'border-cyan/30 text-cyan hover:bg-cyan/10'
              }`}
              title="Lock for long dictation"
            >
              <MicOff className="w-4 h-4" />
            </button>
          </div>
          <p className="font-mono text-[10px] text-slate-500 tracking-wider">
            STATE: {micState.toUpperCase()} · NUMLOCK HOLD = RECORD, RELEASE = SEND · DOUBLE-TAP = LOCK
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
            Live Interpreter (Urdu ↔ English)
          </h3>
          <button
            onClick={toggleInterpreter}
            className={`w-full flex items-center justify-center gap-2 rounded-lg border font-body py-2 transition-colors ${
              interpreterOn
                ? 'border-danger bg-danger/10 text-danger'
                : 'border-cyan/30 text-cyan hover:bg-cyan/10'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
            {interpreterOn ? 'Stop Interpreter' : 'Start Silent Interpreter'}
          </button>
          <p className="font-body text-xs text-slate-500">
            Speaks into the void: you talk English, HARRIS echoes Urdu translation. Fully silent mic loop with
            echo cancellation.
          </p>
        </section>

        {lastHeard && (
          <section className="rounded-lg border border-cyan/20 bg-obsidian-800/60 p-3">
            <p className="font-mono text-[10px] text-slate-500 mb-1">LAST HEARD</p>
            <p className="font-body text-sm text-slate-200">{lastHeard}</p>
          </section>
        )}

        {error && <p className="font-body text-sm text-danger">{error}</p>}

        <button
          onClick={() => {
            stopAllAudio();
            micRef.current?.hardStop();
            interpRef.current?.stop();
            setInterpreterOn(false);
          }}
          className="w-full rounded-lg border border-danger/50 bg-danger/10 text-danger font-display font-bold tracking-widest py-3 hover:bg-danger/20 transition-colors"
        >
          FULL AUDIO KILL
        </button>
      </div>
    </aside>
  );
}

export { detectLang };
