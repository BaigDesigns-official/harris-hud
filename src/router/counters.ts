import type { ProviderId } from '@/types';
import { idbGet, idbPut, STORE_COUNTERS } from '@/lib/idb';
import { providerSpec } from '@/router/providers';

interface ModelCache {
  at: number;
  models: string[];
}

const modelCache = new Map<ProviderId, ModelCache>();
const MODEL_TTL = 10 * 60 * 1000;
export const CAPACITY_LIMIT = 200;
export const ROTATE_AT = Math.floor(CAPACITY_LIMIT * 0.8);

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

interface CounterRow {
  count: number;
  date: string;
}

async function readCounter(provider: ProviderId): Promise<number> {
  const key = `${provider}:${today()}`;
  const row = await idbGet<CounterRow>(STORE_COUNTERS, key);
  if (!row || row.date !== today()) return 0;
  return row.count;
}

async function bumpCounter(provider: ProviderId): Promise<void> {
  const key = `${provider}:${today()}`;
  const count = (await readCounter(provider)) + 1;
  await idbPut(STORE_COUNTERS, key, { count, date: today() });
}

export async function usagePercent(provider: ProviderId): Promise<number> {
  return Math.round(((await readCounter(provider)) / CAPACITY_LIMIT) * 100);
}

export async function allUsage(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const p of ['puter', 'cerebras', 'gemini', 'groq', 'venice', 'openrouter', 'custom']) {
    out[p] = await usagePercent(p as ProviderId);
  }
  return out;
}

/** Picks the provider to use next: full ones at/over rotate threshold are skipped. */
export async function isProviderAvailable(provider: ProviderId): Promise<boolean> {
  return (await readCounter(provider)) < ROTATE_AT;
}

export async function recordUsage(provider: ProviderId): Promise<void> {
  await bumpCounter(provider);
}

export async function fetchModels(
  provider: ProviderId,
  apiKey: string,
  baseUrl?: string,
): Promise<string[]> {
  const cached = modelCache.get(provider);
  if (cached && Date.now() - cached.at < MODEL_TTL) return cached.models;
  let url: string;
  if (provider === 'gemini') {
    url = 'https://generativelanguage.googleapis.com/v1beta/models';
  } else if (provider === 'custom' && baseUrl) {
    url = `${baseUrl.replace(/\/+$/, '')}/models`;
  } else if (provider === 'puter') {
    return [providerSpec(provider).model];
  } else {
    const host: Record<string, string> = {
      cerebras: 'https://api.cerebras.ai/v1/models',
      groq: 'https://api.groq.com/openai/v1/models',
      venice: 'https://api.venice.ai/api/v1/models',
      openrouter: 'https://openrouter.ai/api/v1/models',
    };
    url = host[provider];
    if (!url) return [providerSpec(provider).model];
  }
  try {
    const res = await fetch(url, {
      headers: provider === 'gemini'
        ? { 'x-goog-api-key': apiKey }
        : { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`models ${res.status}`);
    const json = (await res.json()) as { data?: Array<{ id?: string; name?: string }> };
    const models = (json.data ?? [])
      .map((m) => m.id ?? m.name ?? '')
      .filter((id): id is string => Boolean(id));
    if (models.length) modelCache.set(provider, { at: Date.now(), models });
    return models.length ? models : [providerSpec(provider).model];
  } catch {
    return [providerSpec(provider).model];
  }
}

export async function geminiPreflight(): Promise<boolean> {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      method: 'OPTIONS',
    });
    return res.ok || res.status === 404 || res.status === 405;
  } catch {
    return false;
  }
}
