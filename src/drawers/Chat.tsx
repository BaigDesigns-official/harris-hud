import { useMemo, useState } from 'react';
import { MessageSquare, Plus, Search, Trash2, X } from 'lucide-react';
import type { Thread } from '@/types';
import { useStore } from '@/store';
import { deleteThread } from '@/lib/records';

function dayBucket(ts: number): 'Today' | 'Yesterday' | 'Older' {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date): boolean =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(d, today)) return 'Today';
  if (same(d, yest)) return 'Yesterday';
  return 'Older';
}

const BUCKETS: Array<'Today' | 'Yesterday' | 'Older'> = ['Today', 'Yesterday', 'Older'];

export function ChatDrawer(): React.JSX.Element {
  const { threads, activeThreadId, setActiveThreadId, setDrawer, sessionKey, upsertThread, removeThread, setThreads } =
    useStore();
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = threads.filter((t) => {
      if (!q) return true;
      if (t.title.toLowerCase().includes(q)) return true;
      return t.messages.some((m) => m.content.toLowerCase().includes(q));
    });
    const out: Record<string, Thread[]> = { Today: [], Yesterday: [], Older: [] };
    for (const t of filtered) out[dayBucket(t.updatedAt)].push(t);
    return out;
  }, [threads, query]);

  const newThread = (): void => {
    if (!sessionKey) return;
    const t: Thread = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: 'New Thread',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    };
    upsertThread(t);
    setActiveThreadId(t.id);
    setDrawer(null);
  };

  const onDelete = async (id: string): Promise<void> => {
    await deleteThread(id);
    removeThread(id);
    if (activeThreadId === id) setActiveThreadId(null);
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan">CHAT HISTORY</h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        <button
          onClick={newThread}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-body font-semibold py-2 hover:bg-cyan/10 transition-colors"
        >
          <Plus className="w-4 h-4" /> New Thread
        </button>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations…"
            className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 pl-9 pr-3 py-2 font-body text-sm text-slate-200 placeholder-slate-500 outline-none focus:border-cyan/50 transition-colors"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll px-2 pb-4">
        {threads.length === 0 && (
          <p className="text-center font-body text-sm text-slate-500 mt-8">
            No threads yet. Start talking to HARRIS.
          </p>
        )}
        {BUCKETS.map((bucket) => {
          const items = grouped[bucket];
          if (!items.length) return null;
          return (
            <div key={bucket} className="mb-4">
              <p className="px-4 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">{bucket}</p>
              {items.map((t) => (
                <div
                  key={t.id}
                  onClick={() => {
                    setActiveThreadId(t.id);
                    setDrawer(null);
                  }}
                  className={`group flex items-center gap-2 mx-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                    activeThreadId === t.id
                      ? 'bg-cyan/10 border border-cyan/30'
                      : 'border border-transparent hover:bg-obsidian-700/60'
                  }`}
                >
                  <MessageSquare className={`w-4 h-4 shrink-0 ${activeThreadId === t.id ? 'text-cyan' : 'text-slate-500'}`} />
                  <span className="flex-1 truncate font-body text-sm text-slate-300">{t.title}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(t.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-danger transition-all"
                    title="Delete thread"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-cyan/10">
        <button
          onClick={() => {
            if (confirm('Clear ALL threads? This cannot be undone.')) setThreads([]);
          }}
          className="w-full font-mono text-[10px] tracking-widest text-slate-500 hover:text-danger transition-colors"
        >
          WIPE ALL HISTORY
        </button>
      </div>
    </aside>
  );
}
