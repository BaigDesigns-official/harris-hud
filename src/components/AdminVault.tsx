import { useEffect, useRef, useState } from 'react';
import { Download, KeyRound, RotateCcw, Upload, X } from 'lucide-react';
import { useStore } from '@/store';
import {
  adminLockoutRemainingMs,
  getAdminLockout,
  resetAdminFails,
  rotatePasswordsAtomic,
  verifyAdminPassword,
} from '@/crypto/vault';
import { exportVaultJson, importVaultJson, loadThreads, putThread, putMemory, putSoul, putSettings } from '@/lib/records';
import { PROVIDERS } from '@/router/providers';

export function AdminVault(): React.JSX.Element | null {
  const { setDrawer, sessionKey, threads, setThreads, memory, setMemory, soul, setSoul, settings, setSettings } = useStore();
  const [authorized, setAuthorized] = useState(false);
  const [admin, setAdmin] = useState('');
  const [n1, setN1] = useState('');
  const [n2, setN2] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [lockLeft, setLockLeft] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const ms = await adminLockoutRemainingMs();
      if (alive) setLockLeft(ms);
    };
    tick();
    const iv = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(iv);
    };
  }, []);

  if (!sessionKey) return null;

  const tryAuth = async (): Promise<void> => {
    setError('');
    const state = await getAdminLockout();
    if (state.lockedUntil > Date.now()) {
      setError(`Admin locked. Try again in ${Math.ceil(state.lockedUntil - Date.now() / 1000)}s.`);
      return;
    }
    const ok = await verifyAdminPassword(admin);
    if (ok) {
      await resetAdminFails();
      setAuthorized(true);
      setStatus('Admin authorized.');
    } else {
      const next = await getAdminLockout();
      setError(`Wrong admin password. Fails: ${next.fails}. Ladder: 5 fails = 30s, then 1m, 5m, 15m, 1h.`);
    }
  };

  const rotate = async (): Promise<void> => {
    setError('');
    if (n1.length < 8 || n2.length < 8) {
      setError('New passwords need at least 8 characters each.');
      return;
    }
    setStatus('Rotating… re-encrypting every record (epoch migration).');
    try {
      await rotatePasswordsAtomic(sessionKey, admin, n1, n2, async (oldKey, newKey) => {
        for (const t of threads) await putThread(newKey, { ...t, messages: t.messages });
        await putMemory(newKey, memory);
        await putSoul(newKey, soul);
        await putSettings(newKey, settings);
        void oldKey;
      });
      setStatus('Passwords rotated. All records migrated to the new epoch.');
      setN1('');
      setN2('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rotation failed');
    }
  };

  const exportBackup = async (): Promise<void> => {
    try {
      const json = await exportVaultJson(sessionKey);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `harris-vault-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus('Encrypted backup exported.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed');
    }
  };

  const importBackup = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const count = await importVaultJson(sessionKey, text);
      const fresh = await loadThreads(sessionKey);
      setThreads(fresh);
      setStatus(`Imported ${count} records. Threads reloaded.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed — wrong key or corrupt file');
    }
  };

  const inputCls =
    'w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50 transition-colors';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="glass-panel w-full max-w-md rounded-2xl p-6 animate-fade-up max-h-[90vh] overflow-y-auto hud-scroll">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-sm tracking-widest text-stark flex items-center gap-2">
            <KeyRound className="w-4 h-4" /> ADMIN VAULT
          </h2>
          <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan">
            <X className="w-5 h-5" />
          </button>
        </div>

        {lockLeft > 0 && (
          <p className="mb-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 font-body text-sm text-danger">
            Admin locked for {Math.ceil(lockLeft / 1000)}s.
          </p>
        )}

        {!authorized ? (
          <div className="space-y-3">
            <input
              type="password"
              value={admin}
              onChange={(e) => setAdmin(e.target.value)}
              placeholder="Admin password"
              className={inputCls}
              autoComplete="current-password"
            />
            <button
              onClick={tryAuth}
              disabled={!admin}
              className="w-full rounded-lg bg-stark text-obsidian font-display font-bold tracking-wider py-2.5 hover:shadow-gold-glow transition-all disabled:opacity-40"
            >
              AUTHORIZE
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">
                <RotateCcw className="w-3.5 h-3.5" /> Rotate Passwords
              </h3>
              <input
                type="password"
                value={n1}
                onChange={(e) => setN1(e.target.value)}
                placeholder="New Password 1 (min 8 chars)"
                className={inputCls}
              />
              <input
                type="password"
                value={n2}
                onChange={(e) => setN2(e.target.value)}
                placeholder="New Password 2 (min 8 chars)"
                className={inputCls}
              />
              <button
                onClick={rotate}
                disabled={!n1 || !n2}
                className="w-full rounded-lg border border-cyan/40 text-cyan font-body font-semibold py-2 hover:bg-cyan/10 transition-colors disabled:opacity-40"
              >
                ROTATE &amp; RE-ENCRYPT ALL
              </button>
            </section>

            <section className="space-y-2">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Encrypted Backup</h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={exportBackup}
                  className="flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-body py-2 hover:bg-cyan/10 transition-colors"
                >
                  <Download className="w-4 h-4" /> Export
                </button>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-lg border border-cyan/30 text-cyan font-body py-2 hover:bg-cyan/10 transition-colors"
                >
                  <Upload className="w-4 h-4" /> Import
                </button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importBackup(f);
                  e.target.value = '';
                }}
              />
            </section>

            <section className="space-y-2">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Raw API Keys</h3>
              {settings.cores.length === 0 && (
                <p className="font-body text-sm text-slate-500">No keys stored yet.</p>
              )}
              {settings.cores.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg bg-obsidian-900/70 px-3 py-2">
                  <span className="font-body text-xs text-slate-300">
                    {PROVIDERS.find((p) => p.id === c.id)?.label ?? c.id}
                  </span>
                  <code className="font-mono text-[11px] text-cyan break-all max-w-[60%] text-right">{c.key}</code>
                </div>
              ))}
            </section>
          </div>
        )}

        {status && <p className="mt-3 font-body text-sm text-cyan">{status}</p>}
        {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}
      </div>
    </div>
  );
}
