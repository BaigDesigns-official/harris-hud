import { useState } from 'react';
import { BookOpen, Play, RefreshCw, Square, X } from 'lucide-react';
import { useStore } from '@/store';
import { fetchAyah, fetchHadith, HADITH_COLLECTIONS, citeHadith, type AyahResult, type HadithResult } from '@/grounding/religion';

function stopAudio(): void {
  document.querySelectorAll('audio').forEach((el) => el.pause());
}

export function ScholarDrawer(): React.JSX.Element {
  const { setDrawer } = useStore();
  const [surah, setSurah] = useState(1);
  const [ayah, setAyah] = useState(1);
  const [ayahResult, setAyahResult] = useState<AyahResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [collection, setCollection] = useState<string>('bukhari');
  const [hadithNum, setHadithNum] = useState(1);
  const [hadith, setHadith] = useState<HadithResult | null>(null);

  const loadAyah = async (): Promise<void> => {
    setBusy(true);
    setError('');
    stopAudio();
    try {
      setAyahResult(await fetchAyah(surah, ayah));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fetch failed');
    } finally {
      setBusy(false);
    }
  };

  const loadHadith = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      setHadith(await fetchHadith(collection, hadithNum));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fetch failed');
    } finally {
      setBusy(false);
    }
  };

  const playRecitation = (url: string): void => {
    stopAudio();
    const el = new Audio(url);
    setAudio(el);
    el.play().catch(() => setError('Audio unavailable for this ayah.'));
  };

  const inputCls = 'w-24 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-mono text-sm text-slate-100 outline-none focus:border-cyan/50';

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <BookOpen className="w-4 h-4" /> SCHOLAR MODE
        </h2>
        <button onClick={() => { stopAudio(); setDrawer(null); }} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-5">
        <p className="rounded-lg border border-stark/30 bg-stark/5 px-3 py-2 font-body text-xs text-stark">
          Verified sources only — verses are fetched live, never generated from memory.
        </p>

        <section className="space-y-3">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Qur'an</h3>
          <div className="flex items-center gap-2">
            <input type="number" min={1} max={114} value={surah} onChange={(e) => setSurah(Math.min(114, Math.max(1, Number(e.target.value))))} className={inputCls} title="Surah 1-114" />
            <span className="font-body text-slate-500">:</span>
            <input type="number" min={1} max={286} value={ayah} onChange={(e) => setAyah(Math.max(1, Number(e.target.value)))} className={inputCls} title="Ayah" />
            <button onClick={loadAyah} disabled={busy} className="p-2 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 disabled:opacity-40">
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {ayahResult && (
            <div className="rounded-xl border border-cyan/20 bg-obsidian-800/60 p-4 space-y-3">
              {ayahResult.textDiffersFromLive && (
                <p className="rounded border border-danger/40 bg-danger/10 px-3 py-2 font-mono text-[10px] text-danger tracking-wider">
                  TEXT DIFFERS FROM LIVE SOURCE
                </p>
              )}
              <p dir="rtl" className="font-body text-xl leading-loose text-slate-100 text-right">{ayahResult.arabic}</p>
              <p className="font-body text-sm text-slate-300">{ayahResult.english}</p>
              <p dir="rtl" className="font-body text-sm leading-relaxed text-slate-400 text-right">{ayahResult.urdu}</p>
              <div className="flex gap-2">
                <button
                  onClick={() => audio ? (stopAudio(), setAudio(null)) : playRecitation(ayahResult.audioUrl)}
                  className="flex items-center gap-1.5 rounded-lg border border-cyan/30 px-3 py-1.5 font-body text-xs text-cyan hover:bg-cyan/10"
                >
                  {audio ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {audio ? 'Stop' : 'Recitation (Alafasy)'}
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Hadith</h3>
          <div className="flex items-center gap-2">
            <select value={collection} onChange={(e) => setCollection(e.target.value)} className="flex-1 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 outline-none focus:border-cyan/50">
              {HADITH_COLLECTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" min={1} value={hadithNum} onChange={(e) => setHadithNum(Math.max(1, Number(e.target.value)))} className={inputCls} />
            <button onClick={loadHadith} disabled={busy} className="p-2 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 disabled:opacity-40">
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {hadith && (
            <div className="rounded-xl border border-cyan/20 bg-obsidian-800/60 p-4 space-y-2">
              {hadith.arabic && <p dir="rtl" className="font-body text-base leading-loose text-slate-100 text-right">{hadith.arabic}</p>}
              <p className="font-body text-sm text-slate-300">{hadith.english || '(English edition unavailable for this number)'}</p>
              {hadith.urdu && <p dir="rtl" className="font-body text-sm text-slate-400 text-right">{hadith.urdu}</p>}
              <p className="font-mono text-[10px] tracking-wider text-stark">{citeHadith(hadith)}</p>
            </div>
          )}
        </section>

        {error && <p className="font-body text-sm text-danger">{error}</p>}
      </div>
    </aside>
  );
}
