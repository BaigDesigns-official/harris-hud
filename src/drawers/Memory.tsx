import { useState } from 'react';
import { Brain, Plus, Tag, User, X } from 'lucide-react';
import { useStore } from '@/store';
import type { MemoryFact, SoulProfile } from '@/types';
import { randomToken } from '@/crypto/vault';

export function MemoryDrawer(): React.JSX.Element {
  const { memory, setMemory, soul, setSoul, setDrawer } = useStore();
  const [fact, setFact] = useState('');
  const [tag, setTag] = useState('');
  const [name, setName] = useState(soul.name);
  const [about, setAbout] = useState(soul.about);

  const addFact = (): void => {
    const text = fact.trim();
    if (!text) return;
    setMemory((prev: MemoryFact[]) => [
      { id: randomToken(12), text, tag: tag.trim() || 'general', at: Date.now() },
      ...prev,
    ]);
    setFact('');
    setTag('');
  };

  const saveSoul = (): void => {
    setSoul({ name: name.trim(), about: about.trim(), updatedAt: Date.now() });
  };

  const tags = Array.from(new Set(memory.map((m) => m.tag)));

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan">SOUL &amp; MEMORY BANK</h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-6">
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
            <User className="w-3.5 h-3.5" /> User Soul
          </h3>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="What should HARRIS call you?"
            className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-200 placeholder-slate-500 outline-none focus:border-cyan/50 transition-colors"
          />
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            rows={3}
            placeholder="Who you are, what you're building, how you like HARRIS to talk…"
            className="w-full resize-none rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-200 placeholder-slate-500 outline-none focus:border-cyan/50 transition-colors"
          />
          <button
            onClick={saveSoul}
            className="w-full rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2 hover:shadow-cyan-glow transition-all"
          >
            SAVE SOUL
          </button>
        </section>

        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
            <Brain className="w-3.5 h-3.5" /> Core Memory ({memory.length})
          </h3>
          <div className="flex gap-2">
            <input
              value={fact}
              onChange={(e) => setFact(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addFact()}
              placeholder="Remember: I prefer short answers…"
              className="flex-1 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-200 placeholder-slate-500 outline-none focus:border-cyan/50 transition-colors"
            />
            <button
              onClick={addFact}
              className="px-3 rounded-lg border border-cyan/30 text-cyan hover:bg-cyan/10 transition-colors"
              title="Add memory"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <input
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="Tag (optional) — work, family, style…"
            className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-200 placeholder-slate-500 outline-none focus:border-cyan/50 transition-colors"
          />
        </section>

        {tags.length > 0 && (
          <section className="space-y-2">
            {tags.map((t) => (
              <div key={t} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3">
                <p className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-stark mb-1">
                  <Tag className="w-3 h-3" /> {t}
                </p>
                {memory
                  .filter((m) => m.tag === t)
                  .map((m) => (
                    <div key={m.id} className="group flex items-start gap-2 py-1">
                      <p className="flex-1 font-body text-sm text-slate-300">{m.text}</p>
                      <button
                        onClick={() => setMemory((prev: MemoryFact[]) => prev.filter((x) => x.id !== m.id))}
                        className="opacity-0 group-hover:opacity-100 font-mono text-[10px] text-slate-500 hover:text-danger transition-all"
                      >
                        FORGET
                      </button>
                    </div>
                  ))}
              </div>
            ))}
          </section>
        )}

        {memory.length === 0 && (
          <p className="font-body text-sm text-slate-500 text-center">
            No memories yet. Tell HARRIS what to remember and it persists across every thread.
          </p>
        )}
      </div>
    </aside>
  );
}
