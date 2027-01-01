import { bufToB64, b64ToBuf, randomB64, getVaultMeta } from '@/crypto/vault';
import { idbDelete, idbGet, idbPut } from '@/lib/idb';

const WRAP_STORE = 'trustedDevice';
const WRAP_KEY = 'deviceWrap';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TRUST_KEY = 'harris-trusted-session';

interface DeviceWrap {
  wrapped: string;
  createdAt: number;
  expiresAt: number;
  deviceId: string;
}

async function deriveWrapKeyRaw(admin: string, vaultSalt: string): Promise<CryptoKey> {
  const seed = new TextEncoder().encode(admin + '\0' + 'harris-kw-wrap');
  const base = await crypto.subtle.importKey('raw', seed, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: b64ToBuf(vaultSalt), iterations: 500_000 },
    base,
    256,
  );
  return crypto.subtle.importKey('raw', bits, { name: 'AES-KW' }, false, ['wrapKey', 'unwrapKey']);
}

export async function bindTrustedDevice(
  sessionKey: CryptoKey,
  admin: string,
): Promise<DeviceWrap> {
  const meta = await getVaultMeta();
  if (!meta) throw new Error('Vault not initialized');
  const wrapKey = await deriveWrapKeyRaw(admin, meta.vaultSalt);
  const wrapped = await crypto.subtle.wrapKey('raw', sessionKey, wrapKey, { name: 'AES-KW' });
  const record: DeviceWrap = {
    wrapped: bufToB64(wrapped),
    createdAt: Date.now(),
    expiresAt: Date.now() + TTL_MS,
    deviceId: randomB64(16),
  };
  await idbPut(WRAP_STORE, WRAP_KEY, record);
  return record;
}

export async function loadTrustedSessionKey(admin: string): Promise<CryptoKey | null> {
  const meta = await getVaultMeta();
  if (!meta) return null;
  const rec = await idbGet<DeviceWrap>(WRAP_STORE, WRAP_KEY);
  if (!rec) return null;
  if (Date.now() > rec.expiresAt) {
    await idbDelete(WRAP_STORE, WRAP_KEY);
    return null;
  }
  try {
    const wrapKey = await deriveWrapKeyRaw(admin, meta.vaultSalt);
    return await crypto.subtle.unwrapKey(
      'raw',
      b64ToBuf(rec.wrapped),
      wrapKey,
      { name: 'AES-KW' },
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt'],
    );
  } catch {
    return null;
  }
}

export async function hasValidTrustedDevice(): Promise<boolean> {
  const rec = await idbGet<DeviceWrap>(WRAP_STORE, WRAP_KEY);
  if (!rec) return false;
  if (Date.now() > rec.expiresAt) {
    await idbDelete(WRAP_STORE, WRAP_KEY);
    return false;
  }
  return true;
}

export async function unbindTrustedDevice(): Promise<void> {
  await idbDelete(WRAP_STORE, WRAP_KEY);
}

function sessionStorageAvailable(): boolean {
  try {
    const k = '__harris_probe__';
    sessionStorage.setItem(k, '1');
    sessionStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

/**
 * Preview-iframe path: when IndexedDB is blocked, trust lives in sessionStorage
 * — scoped to the tab and cleared when the tab closes. Refreshes skip passwords.
 */
export function bindSessionTrust(): void {
  if (!sessionStorageAvailable()) return;
  try {
    sessionStorage.setItem(
      SESSION_TRUST_KEY,
      JSON.stringify({ trustedAt: Date.now(), expiresAt: Date.now() + TTL_MS }),
    );
  } catch {
    // sessionStorage full/blocked: trust simply not granted this session
  }
}

export function hasSessionTrust(): boolean {
  if (!sessionStorageAvailable()) return false;
  try {
    const raw = sessionStorage.getItem(SESSION_TRUST_KEY);
    if (!raw) return false;
    const rec = JSON.parse(raw) as { expiresAt: number };
    if (Date.now() > rec.expiresAt) {
      sessionStorage.removeItem(SESSION_TRUST_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function clearSessionTrust(): void {
  if (!sessionStorageAvailable()) return;
  try {
    sessionStorage.removeItem(SESSION_TRUST_KEY);
  } catch {
    // nothing to clear
  }
}

export type { DeviceWrap };
