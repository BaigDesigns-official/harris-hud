import { useState } from 'react';
import { FlaskConical, Plus, Trophy, X } from 'lucide-react';
import { useStore } from '@/store';

interface Option {
  id: number;
  title: string;
  pros: string;
  cons: string;
  score: number;
}

const CRITERIA = ['cost', 'time', 'quality', 'risk', 'effort'];

interface Dossier {
  query: string;
  sections: Array<{ heading: string; body: string }>;
}

function parseOptions(raw: string): Option[] {
  const blocks = raw.split(/###\s*/).filter((b) => b.trim());
  return blocks.map((block, i) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const title = lines[0]?.replace(/^#+\s*/, '') || `Option ${i + 1}`;
    const prosLine = lines.find((l) => l.toLowerCase().startsWith('pros:')) ?? '';
    const consLine = lines.find((l) => l.toLowerCase().startsWith('cons:')) ?? '';
    const scoreLine = lines.find((l) => l.toLowerCase().startsWith('score:')) ?? '';
    return {
      id: i,
      title,
      pros: prosLine.replace(/^pros:\s*/i, ''),
      cons: consLine.replace(/^cons:\s*/i, ''),
      score: Number(scoreLine.replace(/^score:\s*/i, '')) || 0,
    };
  }).filter((o) => o.title);
}

function parseDossier(raw: string): Dossier {
  const blocks = raw.split(/^##\s+/gm).filter((b) => b.trim());
  return {
    query: '',
    sections: blocks.map((b) => {
      const nl = b.indexOf('\n');
      return { heading: (nl > 0 ? b.slice(0, nl) : b).trim(), body: (nl > 0 ? b.slice(nl + 1) : '').trim() };
    }).filter((s) => s.heading && s.body),
  };
}

export function ComparatorDrawer(): React.JSX.Element {
  const { setDrawer, sessionKey, settings, getKey, busy, setBusy } = useStore();
  const [topic, setTopic] = useState('');
  const [optionA, setOptionA] = useState('');
  const [optionB, setOptionB] = useState('');
  const [result, setResult] = useState('');
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');

  const run = async (): Promise<void> => {
    const t = topic.trim();
    if (!t || !optionA.trim() || !optionB.trim() || !sessionKey) return;
    setBusy(true);
    setError('');
    try {
      setStage('Comparing…');
      const prompt = `Compare "${optionA}" vs "${optionB}" for: ${t}. Criteria: ${CRITERIA.join(', ')} (1-10 each, higher=better). Reply EXACTLY in this format, nothing else:\n### <name>\nPros: <one line>\nCons: <one line>\nScore: <total>\n### Verdict\n<2 sentence decisive winner verdict and why>`;
      const { execute } = await import('@/router');
      const text = await execute(
        { provider: 'groq', reason: 'comparator' },
        {
          messages: [{ id: `c-${Date.now()}`, role: 'user', content: prompt, at: Date.now() }],
          needsVision: false,
          settings,
          getKey,
        },
      );
      setResult(text);
      setStage('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Comparison failed');
      setStage('');
    } finally {
      setBusy(false);
    }
  };

  const deepResearch = async (): Promise<void> => {
    const t = topic.trim();
    if (!t || !sessionKey) return;
    setBusy(true);
    setError('');
    try {
      setStage('Dossier: pass 1 — landscape');
      const queries = [
        `Deep research: ${t}. Cover: current landscape (## section).`,
        `Deep research: ${t}. Cover: key players & costs in PKR (## section).`,
        `Deep research: ${t}. Cover: risks & a decisive recommendation (## section).`,
      ];
      const sections: Array<{ heading: string; body: string }> = [];
      for (const q of queries) {
        setStage(`Dossier: ${q.slice(0, 30)}…`);
        const { execute } = await import('@/router');
        const text = await execute(
          { provider: 'groq', reason: 'deep research' },
          {
            messages: [{ id: `d-${Date.now()}`, role: 'user', content: q, at: Date.now() }],
            needsVision: false,
            settings,
            getKey,
          },
        ).catch(() => '');
        const parsed = parseDossier(text);
        sections.push(...parsed.sections);
      }
      setDossier({ query: t, sections });
      setStage('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Research failed');
    } finally {
      setBusy(false);
    }
  };

  const options = parseOptions(result);
  const verdict = options.find((o) => o.title.toLowerCase().includes('verdict'));
  const ranked = options.filter((o) => !o.title.toLowerCase().includes('verdict')).sort((a, b) => b.score - a.score);

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <FlaskConical className="w-4 h-4" /> COMPARATOR
        </h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-4">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Decision topic (e.g. which shop to lease)…"
          className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
        />
        <div className="grid grid-cols-2 gap-2">
          <input value={optionA} onChange={(e) => setOptionA(e.target.value)} placeholder="Option A…" className="rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
          <input value={optionB} onChange={(e) => setOptionB(e.target.value)} placeholder="Option B…" className="rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={run}
            disabled={busy || !topic.trim()}
            className="rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2 hover:shadow-cyan-glow disabled:opacity-40"
          >
            COMPARE
          </button>
          <button
            onClick={deepResearch}
            disabled={busy || !topic.trim()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-stark/40 text-stark font-display font-bold tracking-wider py-2 hover:bg-stark/10 disabled:opacity-40"
          >
            <Plus className="w-4 h-4" /> DEEP DOSSIER
          </button>
        </div>

        {stage && <p className="font-mono text-[10px] tracking-wider text-cyan animate-pulse">{stage.toUpperCase()}</p>}

        {ranked.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Comparison Matrix</h3>
            {ranked.map((o, i) => (
              <div key={o.id} className={`rounded-lg border p-3 space-y-1 ${i === 0 ? 'border-stark/50 bg-stark/5' : 'border-cyan/15 bg-obsidian-800/50'}`}>
                <div className="flex items-center justify-between">
                  <p className="font-body font-semibold text-sm text-slate-200">{o.title}</p>
                  {i === 0 && <Trophy className="w-4 h-4 text-stark" />}
                </div>
                {o.pros && <p className="font-body text-xs text-slate-400">Pros: {o.pros}</p>}
                {o.cons && <p className="font-body text-xs text-slate-400">Cons: {o.cons}</p>}
                {o.score > 0 && <p className="font-mono text-[10px] text-cyan">SCORE {o.score}/50</p>}
              </div>
            ))}
            {verdict && (
              <div className="rounded-lg border border-stark/50 bg-stark/5 p-3">
                <p className="font-body text-sm text-stark">{verdict.pros || verdict.cons || 'Verdict ready.'}</p>
              </div>
            )}
          </section>
        )}

        {dossier && dossier.sections.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
              Deep Research Dossier: {dossier.query}
            </h3>
            {dossier.sections.map((s, i) => (
              <div key={i} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3">
                <p className="font-body font-semibold text-sm text-cyan mb-1">{s.heading}</p>
                <p className="font-body text-xs text-slate-300 whitespace-pre-wrap">{s.body}</p>
              </div>
            ))}
          </section>
        )}

        {error && <p className="font-body text-sm text-danger">{error}</p>}
      </div>
    </aside>
  );
}
