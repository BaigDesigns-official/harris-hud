import { useEffect, useRef, useState } from 'react';
import { AlarmClock, Briefcase, Calendar, Flame, Upload, X, GraduationCap, HeartPulse, Dumbbell, Wrench } from 'lucide-react';
import { useStore } from '@/store';
import { StudyTab, HealthTab, GymTab, AutoTab } from '@/drawers/LifeExtras';
import {
  chime, decodeSound, deleteSound, ensureAudioRunning, listSounds,
  loadSoundBuffer, playBufferLoop, playBufferOnce, saveSound, stopAlarmAudio,
  type SavedSound,
} from '@/audio/alarm';
import { putLife, loadLife } from '@/lib/lifeStore';

type Tab = 'alarms' | 'soundboard' | 'desk' | 'study' | 'health' | 'gym' | 'auto';

interface Alarm {
  id: string;
  at: number;
  label: string;
  sound: 'chime' | string;
  fired: boolean;
}

interface Block {
  id: string;
  start: string;
  title: string;
  done: boolean;
}

function icsFor(blocks: Block[], dayIso: string): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HARRIS//Desk//EN'];
  for (const b of blocks) {
    const dt = `${dayIso.replace(/-/g, '')}T${b.start.replace(':', '')}00`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${b.id}@harris`,
      `DTSTAMP:${dt}Z`,
      `DTSTART:${dt}`,
      `SUMMARY:${b.title.replace(/\n/g, ' ')}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function LifeSuiteDrawer(): React.JSX.Element {
  const { setDrawer, sessionKey, busy, setBusy, settings, getKey } = useStore();
  const [tab, setTab] = useState<Tab>('alarms');
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [label, setLabel] = useState('');
  const [at, setAt] = useState('');
  const [sounds, setSounds] = useState<SavedSound[]>([]);
  const [sndMsg, setSndMsg] = useState('');
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockStart, setBlockStart] = useState('09:00');
  const fileRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (!sessionKey || loaded.current) return;
    loaded.current = true;
    void (async () => {
      setAlarms(await loadLife<Alarm[]>(sessionKey, 'life:alarms', []));
      setBlocks(await loadLife<Block[]>(sessionKey, 'life:blocks', []));
      setSounds(await listSounds().catch(() => []));
    })();
  }, [sessionKey]);

  useEffect(() => {
    if (!sessionKey || !loaded.current) return;
    void putLife(sessionKey, 'life:alarms', alarms);
  }, [sessionKey, alarms]);
  useEffect(() => {
    if (!sessionKey || !loaded.current) return;
    void putLife(sessionKey, 'life:blocks', blocks);
  }, [sessionKey, blocks]);

  useEffect(() => {
    const t = window.setInterval(() => {
      const now = Date.now();
      setAlarms((prev) => {
        let changed = false;
        for (const a of prev) {
          if (!a.fired && a.at <= now) {
            changed = true;
            a.fired = true;
            if (a.sound === 'chime') chime(5);
            else void loadSoundBuffer(a.sound).then((b) => b && playBufferLoop(b));
          }
        }
        return changed ? [...prev] : prev;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const addAlarm = (): void => {
    if (!at) return;
    const ts = new Date(at).getTime();
    if (Number.isNaN(ts)) return;
    setAlarms((p) => [...p, { id: `al-${Date.now()}`, at: ts, label: label.trim() || 'Alarm', sound: 'chime', fired: false }]);
    setLabel('');
    setAt('');
    ensureAudioRunning();
  };

  const addBlock = (): void => {
    if (!blockTitle.trim()) return;
    setBlocks((p) => [...p, { id: `bk-${Date.now()}`, start: blockStart, title: blockTitle.trim(), done: false }]);
    setBlockTitle('');
  };

  const onUpload = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      await decodeSound(buf);
      await saveSound(f.name, buf);
      setSounds(await listSounds());
      setSndMsg(`Saved ${f.name}`);
    } catch {
      setSndMsg('Could not decode that audio file (use .WAV/.MP3)');
    }
  };

  const testSound = async (key: string): Promise<void> => {
    ensureAudioRunning();
    if (key === 'chime') chime(2);
    else {
      const b = await loadSoundBuffer(key);
      if (b) playBufferOnce(b);
    }
  };

  const sfx = (kind: 'applaud' | 'drum' | 'coin'): void => {
    ensureAudioRunning();
    const c = new AudioContext();
    const t0 = c.currentTime;
    if (kind === 'coin') {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(988, t0);
      o.frequency.setValueAtTime(1319, t0 + 0.08);
      const g = c.createGain();
      g.gain.setValueAtTime(0.25, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.55);
      return;
    }
    const n = c.createBufferSource();
    const buf = c.createBuffer(1, c.sampleRate * (kind === 'drum' ? 1.6 : 2.4), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (kind === 'drum' ? 1 - i / d.length : 0.35 + Math.random() * 0.3);
    n.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = kind === 'drum' ? 'bandpass' : 'highpass';
    f.frequency.value = kind === 'drum' ? 220 : 3200;
    const g = c.createGain();
    g.gain.value = kind === 'drum' ? 0.5 : 0.3;
    n.connect(f);
    f.connect(g);
    g.connect(c.destination);
    n.start();
  };

  const ask = async (prompt: string): Promise<void> => {
    if (busy || !sessionKey) return;
    setBusy(true);
    try {
      const { execute } = await import('@/router');
      await execute(
        { provider: 'groq', reason: 'life suite' },
        {
          messages: [{ id: `l-${Date.now()}`, role: 'user', content: prompt, at: Date.now() }],
          needsVision: false,
          settings,
          getKey,
        },
      );
      sfx('applaud');
    } catch {
      /* reply is delivered in chat via main UI; soundboard is local-only */
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <Briefcase className="w-4 h-4" /> LIFE SUITE
        </h2>
        <div className="flex items-center gap-2">
          <button title="Silence all alarms (0ms)" onClick={stopAlarmAudio} className="font-mono text-[10px] text-danger border border-danger/40 rounded px-2 py-1 hover:bg-danger/10">SILENCE</button>
          <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan"><X className="w-5 h-5" /></button>
        </div>
      </div>

      <div className="flex border-b border-cyan/10">
        {([['alarms', 'ALARMS', AlarmClock], ['soundboard', 'SFX', Flame], ['desk', 'DESK', Calendar], ['study', 'STUDY', GraduationCap], ['health', 'HEALTH', HeartPulse], ['gym', 'GYM', Dumbbell], ['auto', 'DIAG', Wrench]] as const).map(([id, lbl, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 font-mono text-[10px] tracking-widest ${tab === id ? 'text-cyan border-b-2 border-cyan' : 'text-slate-500 hover:text-slate-300'}`}>
            <Icon className="w-3.5 h-3.5" /> {lbl}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-3">
        {tab === 'alarms' && (
          <>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (Fajr, Standup…)…" className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
            <div className="flex gap-2">
              <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="flex-1 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 outline-none focus:border-cyan/50" />
              <button onClick={addAlarm} disabled={!at} className="rounded-lg bg-cyan text-obsidian font-display font-bold text-xs tracking-wider px-4 disabled:opacity-40">SET</button>
            </div>
            {alarms.length === 0 && <p className="font-body text-xs text-slate-500">No alarms yet. Pick a date/time above — HARRIS chimes even with the tab in the background.</p>}
            {alarms.sort((a, b) => a.at - b.at).map((a) => (
              <div key={a.id} className={`rounded-lg border p-2.5 flex items-center justify-between ${a.fired ? 'border-stark/50 bg-stark/10' : 'border-cyan/15 bg-obsidian-800/50'}`}>
                <div>
                  <p className="font-body text-sm text-slate-200">{a.label}</p>
                  <p className="font-mono text-[10px] text-slate-500">{new Date(a.at).toLocaleString()}{a.fired ? ' · FIRED' : ''}</p>
                </div>
                <button onClick={() => setAlarms((p) => p.filter((x) => x.id !== a.id))} className="text-slate-500 hover:text-danger text-xs">DEL</button>
              </div>
            ))}
          </>
        )}

        {tab === 'soundboard' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => sfx('applaud')} className="rounded-lg border border-cyan/30 text-cyan font-body text-sm py-3 hover:bg-cyan/10">Applaud</button>
              <button onClick={() => sfx('drum')} className="rounded-lg border border-cyan/30 text-cyan font-body text-sm py-3 hover:bg-cyan/10">Drumroll</button>
              <button onClick={() => sfx('coin')} className="rounded-lg border border-cyan/30 text-cyan font-body text-sm py-3 hover:bg-cyan/10">Flip a coin</button>
              <button onClick={() => void ask('Roast me in 2 punchy lines, street-smart HARRIS style.')} disabled={busy} className="rounded-lg border border-stark/40 text-stark font-body text-sm py-3 hover:bg-stark/10 disabled:opacity-40">Roast me</button>
              <button onClick={() => void ask('Hype me up in 2 electric lines before I get back to work.')} disabled={busy} className="col-span-2 rounded-lg border border-stark/40 text-stark font-body text-sm py-3 hover:bg-stark/10 disabled:opacity-40">Hype me up</button>
            </div>
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500 pt-2">Custom alarm sounds</h3>
            <input ref={fileRef} type="file" accept=".mp3,.wav,audio/*" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0])} />
            <button onClick={() => fileRef.current?.click()} className="w-full flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-mono text-[10px] tracking-widest py-2 hover:bg-cyan/10">
              <Upload className="w-3.5 h-3.5" /> UPLOAD .MP3 / .WAV
            </button>
            {sndMsg && <p className="font-body text-xs text-slate-400">{sndMsg}</p>}
            {sounds.map((s) => (
              <div key={s.key} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-2 flex items-center justify-between">
                <button onClick={() => void testSound(s.key)} className="font-body text-xs text-slate-200 hover:text-cyan truncate max-w-[60%] text-left">{s.name}</button>
                <div className="flex gap-2">
                  <button onClick={() => void testSound(s.key)} className="font-mono text-[10px] text-cyan">TEST</button>
                  <button onClick={() => void deleteSound(s.key).then(() => listSounds()).then(setSounds)} className="font-mono text-[10px] text-slate-500 hover:text-danger">DEL</button>
                </div>
              </div>
            ))}
            <p className="font-body text-xs text-slate-500">Pick one as an alarm sound from the alarm list — upload once, reuse forever. NumLock / Ctrl+Alt+Space silences everything at 0ms.</p>
          </>
        )}

        {tab === 'desk' && (
          <>
            <p className="font-body text-xs text-slate-500">PKT time-blocked day plan. Times are Asia/Karachi; export the finished plan as a calendar file.</p>
            <div className="flex gap-2">
              <input type="time" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} className="w-24 rounded-lg bg-obsidian-800 border border-cyan/20 px-2 py-2 font-body text-sm text-slate-100 outline-none focus:border-cyan/50" />
              <input value={blockTitle} onChange={(e) => setBlockTitle(e.target.value)} placeholder="Block (Deep work, Gym…)…" className="flex-1 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
              <button onClick={addBlock} disabled={!blockTitle.trim()} className="rounded-lg bg-cyan text-obsidian font-display font-bold text-xs tracking-wider px-4 disabled:opacity-40">ADD</button>
            </div>
            {blocks.map((b) => (
              <div key={b.id} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-2.5 flex items-center gap-3">
                <span className="font-mono text-[11px] text-cyan">{b.start}</span>
                <button onClick={() => setBlocks((p) => p.map((x) => (x.id === b.id ? { ...x, done: !x.done } : x)))} className={`flex-1 text-left font-body text-sm ${b.done ? 'text-slate-500 line-through' : 'text-slate-200'}`}>{b.title}</button>
                <button onClick={() => setBlocks((p) => p.filter((x) => x.id !== b.id))} className="text-slate-500 hover:text-danger text-xs">DEL</button>
              </div>
            ))}
            {blocks.length > 0 && (
              <button
                onClick={() => {
                  const dayIso = new Date().toISOString().slice(0, 10);
                  const blob = new Blob([icsFor(blocks, dayIso)], { type: 'text/calendar' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'harris-day.ics';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="w-full rounded-lg border border-stark/40 text-stark font-display font-bold tracking-wider py-2 hover:bg-stark/10"
              >
                EXPORT .ICS
              </button>
            )}
          </>
        )}
        {tab === 'study' && <StudyTab />}
        {tab === 'health' && <HealthTab />}
        {tab === 'gym' && <GymTab />}
        {tab === 'auto' && <AutoTab />}
      </div>
    </aside>
  );
}
