import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Instagram, Mail, MapPin, Search, X } from 'lucide-react';
import { useStore } from '@/store';
import { idbGet, idbPut, idbGetAll, idbDelete } from '@/lib/idb';
import {
  buildAreaQuery, mapsLink, nominatimSearch, overpassQuery, pitchFor,
  RECON_CATEGORIES, type OverpassPoi,
} from '@/grounding/maps';

const LEADS_STORE = 'reconLeads';

interface Lead extends OverpassPoi {
  savedAt: number;
  pitch: string;
}

export function ReconDrawer(): React.JSX.Element {
  const { setDrawer } = useStore();
  const [category, setCategory] = useState('shop');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<OverpassPoi[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    idbGetAll<Lead>(LEADS_STORE).then((raw) => {
      setLeads(raw.sort((a, b) => b.savedAt - a.savedAt).slice(0, 30));
    }).catch(() => {});
  }, []);

  const search = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      if (query.trim()) {
        await nominatimSearch(query.trim()).catch(() => []);
      }
      const pois = await overpassQuery(buildAreaQuery(category));
      setResults(pois);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recon failed');
    } finally {
      setBusy(false);
    }
  };

  const saveLead = async (poi: OverpassPoi): Promise<void> => {
    const lead: Lead = { ...poi, savedAt: Date.now(), pitch: pitchFor(poi, 'HARRIS') };
    await idbPut(LEADS_STORE, `lead:${poi.id}`, lead).catch(() => {});
    setLeads((prev) => [lead, ...prev.filter((l) => l.id !== poi.id)].slice(0, 30));
  };

  const removeLead = async (id: string): Promise<void> => {
    await idbDelete(LEADS_STORE, `lead:${id}`).catch(() => {});
    setLeads((prev) => prev.filter((l) => l.id !== id));
  };

  const copyPitch = async (lead: Lead): Promise<void> => {
    await navigator.clipboard.writeText(lead.pitch).catch(() => {});
    setCopied(lead.id);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <MapPin className="w-4 h-4" /> MAPS RECON
        </h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-4">
        <p className="font-mono text-[10px] tracking-wider text-slate-500">
          CONTEXT: ISLAMABAD, PK · OSM OVERPASS ×3 MIRRORS + NOMINATIM (1/s) + GMAPS DEEPLINKS
        </p>

        <div className="flex gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="flex-1 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 outline-none focus:border-cyan/50"
          >
            {Object.keys(RECON_CATEGORIES).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && search()}
            placeholder="Area hint (e.g. F-11)…"
            className="flex-1 rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
          />
          <button
            onClick={search}
            disabled={busy}
            className="px-3 rounded-lg bg-cyan text-obsidian font-bold disabled:opacity-40"
          >
            <Search className={`w-4 h-4 ${busy ? 'animate-pulse' : ''}`} />
          </button>
        </div>

        {results.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
              Found ({results.length})
            </h3>
            {results.slice(0, 12).map((poi) => (
              <div key={poi.id} className="rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-body font-semibold text-sm text-slate-200">{poi.name}</p>
                  <button onClick={() => saveLead(poi)} className="font-mono text-[10px] tracking-wider text-stark hover:text-stark/80 shrink-0">
                    SAVE LEAD
                  </button>
                </div>
                <p className="font-body text-xs text-slate-500">{poi.category}{poi.openingHours ? ` · ${poi.openingHours}` : ''}</p>
                <a href={mapsLink(poi.name, poi.lat, poi.lon)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[10px] text-cyan hover:text-cyan/80">
                  <ExternalLink className="w-3 h-3" /> Google Maps
                </a>
              </div>
            ))}
          </section>
        )}

        {leads.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
              Saved Leads ({leads.length})
            </h3>
            {leads.map((lead) => (
              <div key={lead.id} className="rounded-lg border border-stark/25 bg-obsidian-800/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-body font-semibold text-sm text-slate-200">{lead.name}</p>
                  <button onClick={() => removeLead(lead.id)} className="font-mono text-[10px] text-slate-500 hover:text-danger shrink-0">
                    DROP
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => copyPitch(lead)}
                    className="flex items-center gap-1 rounded border border-cyan/30 px-2 py-1 font-mono text-[10px] text-cyan hover:bg-cyan/10"
                  >
                    <Copy className="w-3 h-3" /> {copied === lead.id ? 'COPIED' : 'COPY PITCH'}
                  </button>
                  <a
                    href={`https://ig.me/m/${lead.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
                    target="_blank" rel="noreferrer"
                    className="flex items-center gap-1 rounded border border-stark/40 px-2 py-1 font-mono text-[10px] text-stark hover:bg-stark/10"
                  >
                    <Instagram className="w-3 h-3" /> IG
                  </a>
                  <a
                    href={`https://mail.google.com/mail/?view=cm&su=${encodeURIComponent(`Partnership — ${lead.name}`)}&body=${encodeURIComponent(lead.pitch)}`}
                    target="_blank" rel="noreferrer"
                    className="flex items-center gap-1 rounded border border-cyan/30 px-2 py-1 font-mono text-[10px] text-cyan hover:bg-cyan/10"
                  >
                    <Mail className="w-3 h-3" /> Gmail
                  </a>
                </div>
              </div>
            ))}
          </section>
        )}

        {error && <p className="font-body text-sm text-danger">{error}</p>}
      </div>
    </aside>
  );
}
