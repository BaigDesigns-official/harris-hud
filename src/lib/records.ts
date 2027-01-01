import type { CoreSettings, MemoryFact, SoulProfile, Thread } from '@/types';
import { bufToB64, b64ToBuf, randomB64, SCHEMA_VERSION } from '@/crypto/vault';
import { idbDelete, idbGet, idbGetAllKeys, idbPut, STORE_MEMORY, STORE_RECORDS, STORE_SETTINGS, STORE_SOUL, STORE_THREADS } from '@/lib/idb';

interface EncryptedRecord {
  iv: string;
  ct: string;
  aad: string;
}

export async function encryptRecord(
  key: CryptoKey,
  recordId: string,
  plain: unknown,
): Promise<EncryptedRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = `${recordId}:${SCHEMA_VERSION}`;
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) },
    key,
    new TextEncoder().encode(JSON.stringify(plain)),
  );
  return { iv: bufToB64(iv), ct: bufToB64(ct), aad };
}

export async function decryptRecord<T>(
  key: CryptoKey,
  recordId: string,
  rec: EncryptedRecord,
): Promise<T> {
  const aad = `${recordId}:${SCHEMA_VERSION}`;
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBuf(rec.iv), additionalData: new TextEncoder().encode(aad) },
    key,
    b64ToBuf(rec.ct),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export async function putThread(key: CryptoKey, thread: Thread): Promise<void> {
  await idbPut(STORE_RECORDS, `thread:${thread.id}`, await encryptRecord(key, `thread:${thread.id}`, thread));
}

export async function loadThreads(key: CryptoKey): Promise<Thread[]> {
  const keys = await idbGetAllKeys(STORE_RECORDS);
  const out: Thread[] = [];
  for (const k of keys) {
    if (!k.startsWith('thread:')) continue;
    const rec = await idbGet<EncryptedRecord>(STORE_RECORDS, k);
    if (!rec) continue;
    try {
      out.push(await decryptRecord<Thread>(key, k, rec));
    } catch {
      // wrong epoch / corrupted record: skip rather than crash the HUD
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteThread(id: string): Promise<void> {
  await idbDelete(STORE_RECORDS, `thread:${id}`);
}

export async function putMemory(key: CryptoKey, facts: MemoryFact[]): Promise<void> {
  await idbPut(STORE_RECORDS, 'memory', await encryptRecord(key, 'memory', facts));
}

export async function loadMemory(key: CryptoKey): Promise<MemoryFact[]> {
  const rec = await idbGet<EncryptedRecord>(STORE_RECORDS, 'memory');
  if (!rec) return [];
  try {
    return await decryptRecord<MemoryFact[]>(key, 'memory', rec);
  } catch {
    return [];
  }
}

export async function putSoul(key: CryptoKey, soul: SoulProfile): Promise<void> {
  await idbPut(STORE_RECORDS, 'soul', await encryptRecord(key, 'soul', soul));
}

export async function loadSoul(key: CryptoKey): Promise<SoulProfile> {
  const rec = await idbGet<EncryptedRecord>(STORE_RECORDS, 'soul');
  if (!rec) return { name: '', about: '', updatedAt: 0 };
  try {
    return await decryptRecord<SoulProfile>(key, 'soul', rec);
  } catch {
    return { name: '', about: '', updatedAt: 0 };
  }
}

export async function putSettings(key: CryptoKey, settings: CoreSettings): Promise<void> {
  await idbPut(STORE_RECORDS, 'settings', await encryptRecord(key, 'settings', settings));
}

export async function loadSettings(key: CryptoKey): Promise<CoreSettings> {
  const rec = await idbGet<EncryptedRecord>(STORE_RECORDS, 'settings');
  if (!rec) return { cores: [], customUrl: '', customModel: '', autoSpeak: true, rate: 1.18, interpreter: false };
  try {
    return await decryptRecord<CoreSettings>(key, 'settings', rec);
  } catch {
    return { cores: [], customUrl: '', customModel: '', autoSpeak: true, rate: 1.18, interpreter: false };
  }
}

export async function exportVaultJson(key: CryptoKey): Promise<string> {
  const keys = await idbGetAllKeys(STORE_RECORDS);
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const rec = await idbGet<EncryptedRecord>(STORE_RECORDS, k);
    if (rec) out[k] = rec;
  }
  return JSON.stringify(
    { format: 'harris-vault', schemaVersion: SCHEMA_VERSION, records: out, exportedAt: new Date().toISOString() },
    null,
    2,
  );
}

export async function importVaultJson(key: CryptoKey, json: string): Promise<number> {
  const parsed = JSON.parse(json) as { format?: string; records?: Record<string, EncryptedRecord> };
  if (parsed.format !== 'harris-vault' || !parsed.records) throw new Error('Not a HARRIS vault backup');
  let count = 0;
  for (const [id, rec] of Object.entries(parsed.records)) {
    await decryptRecord(key, id, rec);
    await idbPut(STORE_RECORDS, id, rec);
    count++;
  }
  return count;
}
