import { encryptRecord, decryptRecord } from '@/lib/records';
import { idbGet, idbPut, STORE_RECORDS } from '@/lib/idb';

interface EncryptedRecord {
  iv: string;
  ct: string;
  aad: string;
}

/** Encrypted at-rest persistence for Life Suite data, keyed off the vault
 *  session key so planner/health/gym data is sealed like every other record. */
export async function putLife(key: CryptoKey, id: string, value: unknown): Promise<void> {
  await idbPut(STORE_RECORDS, id, await encryptRecord(key, id, value));
}

export async function loadLife<T>(key: CryptoKey, id: string, fallback: T): Promise<T> {
  const rec = await idbGet<EncryptedRecord>(STORE_RECORDS, id);
  if (!rec) return fallback;
  try {
    return await decryptRecord<T>(key, id, rec);
  } catch {
    return fallback;
  }
}
