import { useEffect, useState } from 'react';
import { KeyRound, Loader2, ShieldCheck, AlertTriangle, Info, ShieldEllipsis } from 'lucide-react';
import { createVault, getAdminLockout, lockoutDelayMs, unlockVaultKey, isVolatileStorage, requestPersistentStorage, getVaultMeta } from '@/crypto/vault';import { bindTrustedDevice, bindSessionTrust, hasSessionTrust, hasValidTrustedDevice } from '@/crypto/trustedDevice';

interface Props {
  mode: 'setup' | 'locked';
  onUnlock: (key: CryptoKey) => void;
}

export function VaultGate({ mode, onUnlock }: Props): React.JSX.Element {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [admin, setAdmin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [trustDevice, setTrustDevice] = useState(false);

  useEffect(() => {
    requestPersistentStorage().catch(() => {});
    setPreviewMode(isVolatileStorage());
  }, []);

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'setup') {
        if (p1.length < 8 || p2.length < 8 || admin.length < 8) {
          setError('All three passwords need at least 8 characters.');
          return;
        }
        // Init FIRST: meta + masterKey must exist before any trust binding.
        const masterKey = await initVault(p1, p2, admin);
        await bindTrustIfRequested(masterKey);
        onUnlock(masterKey);
        return;
      }
      const key = await unlockVaultKey(p1, p2);
      await bindTrustIfRequested(key);
      onUnlock(key);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unlock failed';
      if (msg.includes('Vault not initialized') && previewMode) {
        // First forge in a sandboxed iframe where meta could not persist:
        // derive the key directly and enter the HUD without disk state.
        try {
          const key = await unlockVaultKeyFresh(p1, p2);
          onUnlock(key);
          return;
        } catch {
          setError('Preview storage blocked. Reload once and forge again.');
          return;
        }
      }
      if (msg.includes('decrypt')) setError('Wrong passwords.');
      else setError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function bindTrustIfRequested(masterKey: CryptoKey): Promise<void> {
    if (!trustDevice) return;
    try {
      if ((await getVaultMeta()) && !isVolatileStorage()) {
        await bindTrustedDevice(masterKey, admin);
      } else {
        bindSessionTrust();
      }
    } catch {
      // binding is optional; unlock proceeds regardless
    }
  }

  const inputCls =
    'w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-4 py-3 font-body text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/60 focus:shadow-cyan-glow transition-all';

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-obsidian relative overflow-hidden">
      <div className="absolute inset-0 opacity-30 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse 60% 40% at 50% 40%, rgba(0,240,255,0.15), transparent 70%)' }}
      />
      <div className="animate-scan absolute left-0 right-0 h-24 bg-gradient-to-b from-transparent via-cyan/5 to-transparent pointer-events-none" />
      <form onSubmit={submit} className="glass-panel relative z-10 w-full max-w-md mx-4 rounded-2xl p-8 animate-fade-up">
        <div className="flex flex-col items-center gap-3 mb-6">
          <div className="relative">
            <ShieldCheck className="w-14 h-14 text-cyan" strokeWidth={1.5} />
            <span className="absolute inset-0 rounded-full border border-cyan/40 animate-pulse-ring" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-[0.3em] text-cyan">HARRIS</h1>
          <p className="font-body text-sm text-slate-400 text-center">
            {mode === 'setup'
              ? 'First boot: set three passwords to forge your vault.'
              : 'Vault locked. Sequential password clearance required.'}
          </p>
          {previewMode && (
            <span className="flex items-center gap-1.5 rounded-full border border-stark/40 bg-stark/10 px-3 py-1 font-mono text-[10px] tracking-wider text-stark">
              <Info className="w-3 h-3" /> PREVIEW MODE: MEMORY STORAGE
            </span>
          )}
        </div>

        <div className="space-y-4">
          <label className="block">
            <span className="font-body text-xs uppercase tracking-widest text-slate-400">Password 1</span>
            <input type="password" value={p1} onChange={(e) => setP1(e.target.value)} placeholder="Primary clearance" className={inputCls} autoComplete="new-password" />
          </label>
          <label className="block">
            <span className="font-body text-xs uppercase tracking-widest text-slate-400">Password 2</span>
            <input type="password" value={p2} onChange={(e) => setP2(e.target.value)} placeholder="Secondary clearance" className={inputCls} autoComplete="new-password" />
          </label>
          {mode === 'setup' && (
            <label className="block">
              <span className="font-body text-xs uppercase tracking-widest text-stark">Admin Password</span>
              <input type="password" value={admin} onChange={(e) => setAdmin(e.target.value)} placeholder="Vault keeper — for rotations & exports" className={inputCls} autoComplete="new-password" />
            </label>
          )}
          {(
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(e) => setTrustDevice(e.target.checked)}
                className="w-4 h-4 accent-cyan"
              />
              <span className="flex items-center gap-1.5 font-body text-sm text-slate-300">
                <ShieldEllipsis className="w-4 h-4 text-cyan/70" />
                Trust This Device (Skip passwords for 7 days)
              </span>
            </label>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
            <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
            <span className="font-body text-sm text-danger">{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full flex items-center justify-center gap-2 rounded-lg bg-cyan text-obsidian font-display font-bold tracking-widest py-3 hover:shadow-cyan-glow transition-all disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />}
          {mode === 'setup' ? 'FORGE VAULT' : 'UNLOCK'}
        </button>

        <p className="mt-4 text-center font-body text-xs text-slate-500">
          AES-GCM 256 · PBKDF2 1,000,000 iterations · keys never leave this device
        </p>
      </form>
    </div>
  );
}

async function initVault(p1: string, p2: string, admin: string): Promise<CryptoKey> {
  try {
    await createVault(p1, p2, admin);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    // Memory-backed preview: "already initialized" means a previous
    // attempt this session left meta behind — allow the re-forge.
    if (!msg.includes('already initialized')) throw err;
  }
  return unlockVaultKey(p1, p2);
}
async function unlockVaultKeyFresh(p1: string, p2: string): Promise<CryptoKey> {
  const { deriveVaultKeyFromFreshSalt } = await import('@/crypto/vault');
  return deriveVaultKeyFromFreshSalt(p1, p2);
}

export { hasValidTrustedDevice, hasSessionTrust, getAdminLockout, lockoutDelayMs };
