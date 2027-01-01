import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store';
import type { CoreSettings, ProviderId } from '@/types';
import { loadLife, putLife } from '@/lib/lifeStore';
import { chime, ensureAudioRunning } from '@/audio/alarm';

async function askLLM(
  prompt: string,
  settings: CoreSettings,
  getKey: (id: ProviderId) => string | null,
): Promise<string> {
  const { execute } = await import('@/router');
  return execute(
    { provider: 'groq', reason: 'life suite' },
    {
      messages: [{ id: `lx-${Date.now()}`, role: 'user', content: prompt, at: Date.now() }],
      needsVision: false,
      settings,
      getKey,
    },
  );
}

interface QuizQ { q: string; options: string[]; answer: number }
interface StudyState { quiz: QuizQ[]; picked: Record<number, number>; log: string[] }

export function StudyTab(): React.JSX.Element {
  const { sessionKey, settings, getKey, busy, setBusy } = useStore();
  const [topic, setTopic] = useState('');
  const [explain, setExplain] = useState('');
  const [st, setSt] = useState<StudyState>({ quiz: [], picked: {}, log: [] });
  const loaded = useRef(false);

  useEffect(() => {
    if (!sessionKey || loaded.current) return;
    loaded.current = true;
    void loadLife<StudyState>(sessionKey, 'life:study', { quiz: [], picked: {}, log: [] }).then(setSt);
  }, [sessionKey]);

  const save = (next: StudyState): void => {
    setSt(next);
    if (sessionKey) void putLife(sessionKey, 'life:study', next);
  };

  const teach = async (): Promise<void> => {
    if (!topic.trim() || busy || !sessionKey) return;
    setBusy(true);
    try {
      const raw = await askLLM(`Explain "${topic.trim()}" with the Feynman technique: plain words, one real-life analogy, then a 2-line summary. Under 180 words.`, settings, getKey);
      setExplain(raw);
      save({ ...st, log: [`${new Date().toLocaleDateString()} — studied ${topic.trim()}`, ...st.log].slice(0, 30) });
    } catch (e) {
      setExplain(e instanceof Error ? e.message : 'Explanation failed');
    } finally {
      setBusy(false);
    }
  };

  const makeQuiz = async (): Promise<void> => {
    if (!topic.trim() || busy || !sessionKey) return;
    setBusy(true);
    try {
      const raw = await askLLM(`Make a 4-question multiple-choice quiz about "${topic.trim()}". Reply with ONLY a JSON array like [{"q":"...","options":["a","b","c","d"],"answer":0}] where answer is the 0-based index.`, settings, getKey);
      const parsed = JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1)) as QuizQ[];
      save({ quiz: parsed, picked: {}, log: st.log });
    } catch {
      setExplain('Quiz generation failed — try rephrasing the topic.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic to learn (photosynthesis, SQL joins…)…" className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
      <div className="grid grid-cols-2 gap-2">
        <button onClick={teach} disabled={busy || !topic.trim()} className="rounded-lg bg-cyan text-obsidian font-display font-bold text-xs tracking-wider py-2 disabled:opacity-40">EXPLAIN SIMPLE</button>
        <button onClick={makeQuiz} disabled={busy || !topic.trim()} className="rounded-lg border border-stark/40 text-stark font-display font-bold text-xs tracking-wider py-2 hover:bg-stark/10 disabled:opacity-40">QUIZ ME</button>
      </div>
      {explain && <div className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3 font-body text-xs text-slate-300 whitespace-pre-wrap">{explain}</div>}
      {st.quiz.map((q, qi) => (
        <div key={qi} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3 space-y-2">
          <p className="font-body text-sm text-slate-200">{qi + 1}. {q.q}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {q.options.map((o, oi) => {
              const picked = st.picked[qi] === oi;
              const reveal = st.picked[qi] !== undefined;
              const correct = oi === q.answer;
              return (
                <button key={oi} onClick={() => save({ ...st, picked: { ...st.picked, [qi]: oi } })} className={`rounded border px-2 py-1.5 font-body text-xs text-left ${reveal && correct ? 'border-stark text-stark' : picked ? 'border-danger text-danger' : 'border-cyan/20 text-slate-300 hover:border-cyan/50'}`}>
                  {o}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {st.log.length > 0 && (
        <div className="rounded-lg border border-cyan/10 p-2">
          <p className="font-mono text-[10px] tracking-widest text-slate-500 mb-1">STUDY LOG</p>
          {st.log.slice(0, 8).map((l, i) => <p key={i} className="font-body text-xs text-slate-400">{l}</p>)}
        </div>
      )}
    </div>
  );
}

const DISCLAIMER = 'General wellness info only — not medical advice, diagnosis, or treatment. See a qualified doctor for anything serious or persistent.';

interface HealthEntry { at: number; symptoms: string; advice: string }

export function HealthTab(): React.JSX.Element {
  const { sessionKey, settings, getKey, busy, setBusy } = useStore();
  const [symptoms, setSymptoms] = useState('');
  const [entries, setEntries] = useState<HealthEntry[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    if (!sessionKey || loaded.current) return;
    loaded.current = true;
    void loadLife<HealthEntry[]>(sessionKey, 'life:health', []).then(setEntries);
  }, [sessionKey]);

  const save = (next: HealthEntry[]): void => {
    setEntries(next);
    if (sessionKey) void putLife(sessionKey, 'life:health', next);
  };

  const log = async (): Promise<void> => {
    if (!symptoms.trim() || busy || !sessionKey) return;
    setBusy(true);
    try {
      const advice = await askLLM(`A user logs these symptoms: "${symptoms.trim()}". Give gentle general wellness guidance (sleep, hydration, when to see a doctor). Never diagnose. Under 100 words.`, settings, getKey);
      save([{ at: Date.now(), symptoms: symptoms.trim(), advice }, ...entries].slice(0, 40));
      setSymptoms('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-danger/40 bg-danger/10 p-2.5 font-body text-xs text-danger">{DISCLAIMER}</p>
      <textarea value={symptoms} onChange={(e) => setSymptoms(e.target.value)} rows={2} placeholder="How are you feeling today? (headache since morning, low energy…)…" className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
      <button onClick={log} disabled={busy || !symptoms.trim()} className="w-full rounded-lg bg-cyan text-obsidian font-display font-bold text-xs tracking-wider py-2 disabled:opacity-40">LOG & GET WELLNESS TIPS</button>
      {entries.map((e) => (
        <div key={e.at} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3 space-y-1">
          <p className="font-mono text-[10px] text-slate-500">{new Date(e.at).toLocaleString()}</p>
          <p className="font-body text-sm text-slate-200">{e.symptoms}</p>
          <p className="font-body text-xs text-slate-400 whitespace-pre-wrap">{e.advice}</p>
        </div>
      ))}
    </div>
  );
}

interface GymSet { weight: number; reps: number }
interface GymState { exercise: string; targetReps: number; sets: GymSet[]; history: string[] }

export function GymTab(): React.JSX.Element {
  const { sessionKey, busy, setBusy, settings, getKey } = useStore();
  const [exercise, setExercise] = useState('');
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [targetReps, setTargetReps] = useState(8);
  const [restLeft, setRestLeft] = useState(0);
  const [coach, setCoach] = useState('');
  const [st, setSt] = useState<GymState>({ exercise: '', targetReps: 8, sets: [], history: [] });
  const loaded = useRef(false);

  useEffect(() => {
    if (!sessionKey || loaded.current) return;
    loaded.current = true;
    void loadLife<GymState>(sessionKey, 'life:gym', { exercise: '', targetReps: 8, sets: [], history: [] }).then((s) => {
      setSt(s);
      setExercise(s.exercise);
      setTargetReps(s.targetReps);
    });
  }, [sessionKey]);

  useEffect(() => {
    if (restLeft <= 0) return;
    const t = window.setInterval(() => {
      setRestLeft((s) => {
        if (s <= 1) {
          ensureAudioRunning();
          chime(2);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [restLeft > 0]);

  const save = (next: GymState): void => {
    setSt(next);
    if (sessionKey) void putLife(sessionKey, 'life:gym', next);
  };

  const addSet = (): void => {
    const w = Number(weight);
    const r = Number(reps);
    if (!w || !r) return;
    const sets = [...st.sets, { weight: w, reps: r }];
    const hitTarget = r >= targetReps;
    const history = hitTarget ? [`${new Date().toLocaleDateString()} — ${exercise || 'lift'}: ${w}kg x${r} (target hit)`, ...st.history].slice(0, 30) : st.history;
    save({ ...st, exercise: exercise || st.exercise, targetReps, sets, history });
    setReps('');
  };

  const overload = st.sets.length >= 2 && st.sets.slice(-2).every((s) => s.reps >= targetReps)
    ? `Progressive overload: add 2.5kg → ${Math.max(...st.sets.map((s) => s.weight)) + 2.5}kg next session.`
    : st.sets.length > 0
      ? `Stay at ${Math.max(...st.sets.map((s) => s.weight))}kg until every set hits ${targetReps} reps.`
      : '';

  const askCoach = async (): Promise<void> => {
    if (busy || !sessionKey) return;
    setBusy(true);
    try {
      const raw = await askLLM(`Gym coach: ${st.sets.length} sets of ${exercise || 'a lift'} at ${st.sets.map((s) => `${s.weight}kg x${s.reps}`).join(', ') || 'no sets yet'}. Give one concrete progressive-overload cue for next session. Under 60 words.`, settings, getKey);
      setCoach(raw);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <input value={exercise} onChange={(e) => setExercise(e.target.value)} placeholder="Exercise (bench, squat…)…" className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
      <div className="flex gap-2">
        <input type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="kg" className="w-20 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 outline-none focus:border-cyan/50" />
        <input type="number" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="reps" className="w-20 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 outline-none focus:border-cyan/50" />
        <button onClick={addSet} disabled={!weight || !reps} className="flex-1 rounded-lg bg-cyan text-obsidian font-display font-bold text-xs tracking-wider disabled:opacity-40">LOG SET</button>
      </div>
      <label className="flex items-center gap-2 font-mono text-[10px] tracking-wider text-slate-500">
        TARGET REPS: {targetReps}
        <input type="range" min={4} max={15} value={targetReps} onChange={(e) => setTargetReps(Number(e.target.value))} className="flex-1 accent-cyan" />
      </label>
      {overload && <p className="rounded-lg border border-stark/40 bg-stark/10 p-2.5 font-body text-xs text-stark">{overload}</p>}
      {st.sets.map((s, i) => (
        <div key={i} className="flex items-center justify-between rounded-lg border border-cyan/15 bg-obsidian-800/50 px-3 py-2">
          <p className="font-body text-sm text-slate-200">Set {i + 1} — {s.weight}kg × {s.reps}{s.reps >= targetReps ? ' ✓' : ''}</p>
          <button onClick={() => save({ ...st, sets: st.sets.filter((_, j) => j !== i) })} className="font-mono text-[10px] text-slate-500 hover:text-danger">DEL</button>
        </div>
      ))}
      <div className="flex gap-2">
        {[90, 180, 300].map((sec) => (
          <button key={sec} onClick={() => setRestLeft(sec)} className="flex-1 rounded-lg border border-cyan/30 text-cyan font-mono text-[10px] tracking-widest py-2 hover:bg-cyan/10">REST {sec / 60}M</button>
        ))}
      </div>
      {restLeft > 0 && <p className="text-center font-display text-lg text-cyan animate-pulse">{Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')}</p>}
      <button onClick={askCoach} disabled={busy} className="w-full rounded-lg border border-stark/40 text-stark font-display font-bold text-xs tracking-wider py-2 hover:bg-stark/10 disabled:opacity-40">ASK COACH</button>
      {coach && <p className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3 font-body text-xs text-slate-300 whitespace-pre-wrap">{coach}</p>}
    </div>
  );
}

interface AutoEntry { at: number; issue: string; advice: string }

export function AutoTab(): React.JSX.Element {
  const { sessionKey, settings, getKey, busy, setBusy } = useStore();
  const [issue, setIssue] = useState('');
  const [entries, setEntries] = useState<AutoEntry[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    if (!sessionKey || loaded.current) return;
    loaded.current = true;
    void loadLife<AutoEntry[]>(sessionKey, 'life:auto', []).then(setEntries);
  }, [sessionKey]);

  const save = (next: AutoEntry[]): void => {
    setEntries(next);
    if (sessionKey) void putLife(sessionKey, 'life:auto', next);
  };

  const diagnose = async (): Promise<void> => {
    if (!issue.trim() || busy || !sessionKey) return;
    setBusy(true);
    try {
      const advice = await askLLM(`Vehicle/tech issue: "${issue.trim()}". Give a short diagnostic checklist (most likely causes first, safety flags if any) and when to see a mechanic/technician. Under 120 words.`, settings, getKey);
      save([{ at: Date.now(), issue: issue.trim(), advice }, ...entries].slice(0, 30));
      setIssue('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <textarea value={issue} onChange={(e) => setIssue(e.target.value)} rows={2} placeholder="Issue (car AC blowing warm, laptop overheating, bike chain noise…)…" className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
      <button onClick={diagnose} disabled={busy || !issue.trim()} className="w-full rounded-lg bg-cyan text-obsidian font-display font-bold text-xs tracking-wider py-2 disabled:opacity-40">RUN DIAGNOSTIC</button>
      {entries.map((e) => (
        <div key={e.at} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3 space-y-1">
          <p className="font-mono text-[10px] text-slate-500">{new Date(e.at).toLocaleString()}</p>
          <p className="font-body text-sm text-slate-200">{e.issue}</p>
          <p className="font-body text-xs text-slate-400 whitespace-pre-wrap">{e.advice}</p>
        </div>
      ))}
    </div>
  );
}
