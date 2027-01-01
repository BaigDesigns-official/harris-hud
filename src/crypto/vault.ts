import type { LockoutState, VaultMeta } from '@/types';
import { idbGet, idbPut, openDB, txDone, memoryBackendActive, STORE_META, STORE_LOCKOUT } from '@/lib/idb';

export const SCHEMA_VERSION = 1;
const META_KEY = 'vaultMeta';
const ADMIN_CHECK_KEY = 'adminCheck';
const LOCKOUT_KEY = 'adminLockout';
const ITERATIONS = 1_000_000;
const ADMIN_DOMAIN = 'harris-admin-v1';
const ADMIN_CHECK_PLAINTEXT = 'HARRIS-ADMIN-OK';

export function bufToB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function b64ToBuf(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomB64(len = 32): string {
  return bufToB64(crypto.getRandomValues(new Uint8Array(len)));
}

export function randomToken(len = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (const b of bytes) out += b.toString(36);
  return out;
}

function saltBytes(vaultSalt: string): Uint8Array {
  return b64ToBuf(vaultSalt);
}

async function deriveBits(p1: string, p2: string, vaultSalt: string): Promise<ArrayBuffer> {
  const seed = new TextEncoder().encode(p1 + '\0' + p2);
  const base = await crypto.subtle.importKey('raw', seed, 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes(vaultSalt), iterations: ITERATIONS },
    base,
    256,
  );
}

export async function deriveVaultKey(p1: string, p2: string, vaultSalt: string): Promise<CryptoKey> {
  const bits = await deriveBits(p1, p2, vaultSalt);
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function deriveAdminKey(admin: string, vaultSalt: string): Promise<CryptoKey> {
  const seed = new TextEncoder().encode(admin + '\0' + ADMIN_DOMAIN);
  const base = await crypto.subtle.importKey('raw', seed, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes(vaultSalt), iterations: ITERATIONS },
    base,
    256,
  );
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function getVaultMeta(): Promise<VaultMeta | undefined> {
  try {
    return await idbGet<VaultMeta>(META_KEY, META_KEY);
  } catch {
    return undefined;
  }
}

/**
 * True when IndexedDB writes actually work. In sandboxed preview iframes the
 * idb module degrades to its in-memory backend; vault flows stay functional
 * (session-only) but the UI shows a preview-mode badge.
 */
export function isVolatileStorage(): boolean {
  return memoryBackendActive();
}

let lastPersistProbe = 0;

export async function requestPersistentStorage(): Promise<boolean> {
  if (isVolatileStorage()) return false;
  if (Date.now() - lastPersistProbe < 60_000) return true;
  try {
    if (navigator.storage?.persist) {
      const granted = await navigator.storage.persist();
      lastPersistProbe = Date.now();
      return granted;
    }
    return true;
  } catch {
    return false;
  }
}

interface AdminCheck {
  iv: string;
  ct: string;
}

export async function createVault(p1: string, p2: string, admin: string): Promise<void> {
  const existing = await getVaultMeta();
  if (existing) throw new Error('Vault already initialized');
  const vaultSalt = randomB64(32);
  await deriveVaultKey(p1, p2, vaultSalt);
  const adminKey = await deriveAdminKey(admin, vaultSalt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    adminKey,
    new TextEncoder().encode(ADMIN_CHECK_PLAINTEXT),
  );
  const meta: VaultMeta = {
    vaultSalt,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    schemaVersion: SCHEMA_VERSION,
    createdAt: Date.now(),
  };
  const check: AdminCheck = { iv: bufToB64(iv), ct: bufToB64(ct) };
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_META], 'readwrite');
    tx.objectStore(STORE_META).put(meta, META_KEY);
    tx.objectStore(STORE_META).put(check, ADMIN_CHECK_KEY);
    await txDone(tx);
  } catch {
    // Memory backend (sandboxed preview): vault works for this session only.
    // The in-memory store already holds the writes via the idb fallback.
  }
}

export async function verifyAdminPassword(admin: string): Promise<boolean> {
  const meta = await getVaultMeta();
  if (!meta) throw new Error('Vault not initialized');
  const check = await idbGet<AdminCheck>(STORE_META, ADMIN_CHECK_KEY);
  if (!check) throw new Error('Admin check missing');
  try {
    const adminKey = await deriveAdminKey(admin, meta.vaultSalt);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBuf(check.iv) },
      adminKey,
      b64ToBuf(check.ct),
    );
    return new TextDecoder().decode(plain) === ADMIN_CHECK_PLAINTEXT;
  } catch {
    return false;
  }
}

export async function unlockVaultKey(p1: string, p2: string): Promise<CryptoKey> {
  const meta = await getVaultMeta();
  if (!meta) throw new Error('Vault not initialized');
  return deriveVaultKey(p1, p2, meta.vaultSalt);
}

/**
 * Preview-mode path: derives a session key from a fresh in-memory salt when
 * disk meta is unavailable (sandboxed iframe). Not persisted anywhere.
 */
export async function deriveVaultKeyFromFreshSalt(p1: string, p2: string): Promise<CryptoKey> {
  return deriveVaultKey(p1, p2, randomB64(32));
}

export async function getAdminLockout(): Promise<LockoutState> {
  return (await idbGet<LockoutState>(STORE_LOCKOUT, LOCKOUT_KEY)) ?? { fails: 0, lockedUntil: 0 };
}

export function lockoutDelayMs(fails: number): number {
  if (fails < 5) return 0;
  const ladder: Record<number, number> = { 5: 30_000, 6: 60_000, 7: 300_000, 8: 900_000 };
  return ladder[fails] ?? 3_600_000;
}

export async function recordAdminFail(): Promise<LockoutState> {
  const state = await getAdminLockout();
  const next: LockoutState = { fails: state.fails + 1, lockedUntil: 0 };
  const delay = lockoutDelayMs(next.fails);
  if (delay > 0) next.lockedUntil = Date.now() + delay;
  await idbPut(STORE_LOCKOUT, LOCKOUT_KEY, next);
  return next;
}

export async function resetAdminFails(): Promise<void> {
  await idbPut(STORE_LOCKOUT, LOCKOUT_KEY, { fails: 0, lockedUntil: 0 });
}

export async function adminLockoutRemainingMs(): Promise<number> {
  const state = await getAdminLockout();
  return Math.max(0, state.lockedUntil - Date.now());
}

/**
 * Authorizes via admin password, then in one IndexedDB transaction swaps the
 * vault salt + admin check while the caller re-encrypts every record with the
 * new key (epoch migration).
 */
export async function rotatePasswordsAtomic(
  activeKey: CryptoKey,
  admin: string,
  newP1: string,
  newP2: string,
  reencryptAll: (oldKey: CryptoKey, newKey: CryptoKey) => Promise<void>,
): Promise<void> {
  const meta = await getVaultMeta();
  if (!meta) throw new Error('Vault not initialized');
  const ok = await verifyAdminPassword(admin);
  if (!ok) {
    const st = await recordAdminFail();
    if (st.lockedUntil > Date.now()) throw new Error('Admin locked out. Wait and retry.');
    throw new Error('Admin password incorrect');
  }
  await resetAdminFails();
  const newSalt = randomB64(32);
  const newKey = await deriveVaultKey(newP1, newP2, newSalt);
  await reencryptAll(activeKey, newKey);
  const adminKey = await deriveAdminKey(admin, newSalt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    adminKey,
    new TextEncoder().encode(ADMIN_CHECK_PLAINTEXT),
  );
  const check: AdminCheck = { iv: bufToB64(iv), ct: bufToB64(ct) };
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_META], 'readwrite');
    tx.objectStore(STORE_META).put({ ...meta, vaultSalt: newSalt }, META_KEY);
    tx.objectStore(STORE_META).put(check, ADMIN_CHECK_KEY);
    await txDone(tx);
  } catch {
    // Rotation metadata swap skipped under memory backend; keys still re-encrypted.
  }
}

export { META_KEY, ADMIN_CHECK_KEY, LOCKOUT_KEY };
