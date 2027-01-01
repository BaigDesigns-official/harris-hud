import { useEffect, useState } from 'react';
import { BadgeCheck, Cpu, ExternalLink, Eye, EyeOff, Lock, X } from 'lucide-react';
import type { Capabilities, CoreSlot, ProviderId } from '@/types';
import { PROVIDERS } from '@/router/providers';
import { allUsage } from '@/router/counters';
import { useStore } from '@/store';

interface Props {
  caps: Capabilities;
  onAdminAction: () => void;
}

export function CoresDrawer({ caps, onAdminAction }: Props): React.JSX.Element {
  const { settings, setSettings, setDrawer } = useStore();
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    allUsage().then(setUsage).catch(() => {});
  }, []);

  const setKey = (id: ProviderId, key: string): void => {
    setSettings((s) => {
      const others = s.cores.filter((c) => c.id !== id);
      const slot: CoreSlot | null = key ? { id, label: id, color: 'cyan', key } : null;
      return { ...s, cores: slot ? [...others, slot] : others };
    });
  };

  const keyFor = (id: ProviderId): string => drafts[id] ?? settings.cores.find((c) => c.id === id)?.key ?? '';

  /** Saves on EVERY keystroke: local draft keeps typing smooth, store write is immediate. */
  const onKeyInput = (id: ProviderId, value: string): void => {
    setDrafts((d) => ({ ...d, [id]: value }));
    setKey(id, value);
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan">NEURAL CORES</h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-5">
        <div className="rounded-xl border border-stark/30 bg-stark/5 p-4">
          <div className="flex items-center gap-2 mb-2">
            <Cpu className="w-4 h-4 text-stark" />
            <p className="font-body font-semibold text-stark">Start with zero keys</p>
          </div>
          <p className="font-body text-sm text-slate-300 mb-3">
            HARRIS works out of the box via Puter. Click below, sign in, and you're live.
          </p>
          <button
            onClick={async () => {
              try {
                await (window as unknown as { puter?: { auth?: { signIn?: () => Promise<unknown> } } }).puter?.auth?.signIn?.();
              } catch {
                // user dismissed the Puter popup — stay on the drawer
              }
            }}
            className="w-full rounded-lg bg-stark text-obsidian font-display font-bold tracking-wider py-2.5 hover:shadow-gold-glow transition-all"
          >
            SIGN IN TO PUTER
          </button>
        </div>

        <div className="space-y-3">
          {PROVIDERS.filter((p) => p.id !== 'puter').map((p) => {
            const hasKey = Boolean(keyFor(p.id));
            const shown = visible[p.id];
            const pct = usage[p.id] ?? 0;
            return (
              <div key={p.id} className="rounded-xl border border-cyan/15 bg-obsidian-800/60 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {hasKey && <BadgeCheck className="w-4 h-4 text-cyan" />}
                    <span className="font-body font-semibold text-slate-200">{p.label}</span>
                  </div>
                  <a
                    href={p.keysUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-stark hover:text-stark/80"
                  >
                    Get key <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="font-body text-xs text-slate-500">{p.keyHint} · model {p.model}</p>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type={shown ? 'text' : 'password'}
                      value={keyFor(p.id)}
                      onChange={(e) => onKeyInput(p.id, e.target.value)}
                      placeholder="Paste API key…"
                      className="w-full rounded-lg bg-obsidian-900 border border-cyan/20 px-3 py-2 pr-10 font-mono text-xs text-slate-200 placeholder-slate-600 outline-none focus:border-cyan/50 transition-colors"
                    />
                    <button
                      onClick={() => setVisible((v) => ({ ...v, [p.id]: !v[p.id] }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-cyan"
                      title={shown ? 'Hide key' : 'Show key (admin vault log required to export)'}
                    >
                      {shown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {p.id === 'custom' && (
                  <input
                    value={settings.customUrl}
                    onChange={(e) => setSettings((s) => ({ ...s, customUrl: e.target.value }))}
                    placeholder="https://your-endpoint.com/v1"
                    className="w-full rounded-lg bg-obsidian-900 border border-cyan/20 px-3 py-2 font-mono text-xs text-slate-200 placeholder-slate-600 outline-none focus:border-cyan/50 transition-colors"
                  />
                )}
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1 rounded bg-obsidian-700 overflow-hidden">
                    <div
                      className={`h-full rounded transition-all ${pct > 80 ? 'bg-danger' : 'bg-cyan/60'}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{pct}% daily</span>
                </div>
              </div>
            );
          })}
        </div>

        <button
          onClick={onAdminAction}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-600 text-slate-300 font-body py-2.5 hover:border-stark hover:text-stark transition-colors"
        >
          <Lock className="w-4 h-4" /> Admin Vault: rotate passwords · export backup
        </button>
      </div>
    </aside>
  );
}
