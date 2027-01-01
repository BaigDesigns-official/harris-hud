import type { ChatMessage, CoreSettings, ProviderId, RouterDecision } from '@/types';
import { HARRIS_PERSONA } from '@/persona';
import { puterReady, puterRuntime } from '@/capabilities';
import { providerSpec } from '@/router/providers';
import { geminiPreflight, isProviderAvailable, recordUsage } from '@/router/counters';

export interface RoutedRequest {
  messages: ChatMessage[];
  needsVision: boolean;
  settings: CoreSettings;
  getKey: (id: ProviderId) => string | null;
}

let cerebrasDirect: boolean | null = null;

export async function initCerebrasRoute(): Promise<void> {
  try {
    const res = await fetch('https://api.cerebras.ai/v1/models', { method: 'OPTIONS' });
    cerebrasDirect = res.ok || res.type === 'opaque';
  } catch {
    cerebrasDirect = false;
  }
}

export function cerebrasNeedsProxy(): boolean {
  return cerebrasDirect === false;
}

export function isVisionCapable(provider: ProviderId): boolean {
  return providerSpec(provider).multimodal;
}

export function needsVision(messages: ChatMessage[]): boolean {
  return messages.some((m) => m.content.includes('[image]'));
}

export async function decide(req: RoutedRequest): Promise<RouterDecision> {
  const vision = req.needsVision;
  const puterUsable = puterReady() && (await puterSignedIn());

  const ordered: ProviderId[] = ['groq', 'openrouter', 'gemini', 'venice', 'cerebras', 'puter', 'custom'];
  if (vision) {
    for (const id of ['gemini', 'openrouter', 'custom'] as ProviderId[]) {
      const key = req.getKey(id);
      if (!key) continue;
      if (!isVisionCapable(id)) continue;
      if (!(await isProviderAvailable(id))) continue;
      return { provider: id, reason: 'vision-capable core with key' };
    }
    if (puterUsable) return { provider: 'puter', reason: 'vision fallback via Puter' };
    return { provider: 'gemini', reason: 'vision requested — blocked (no capable key)' };
  }

  for (const id of ordered) {
    if (!(await isProviderAvailable(id))) continue;
    if (id === 'puter') {
      if (puterUsable) return { provider: 'puter', reason: 'zero-key Puter core (signed in)' };
      continue;
    }
    if (req.getKey(id)) return { provider: id, reason: 'keyed core available' };
  }
  if (puterUsable) return { provider: 'puter', reason: 'fallback' };
  return { provider: 'puter', reason: 'fallback (unauthenticated — will prompt sign-in)' };
}

/**
 * Runs the decided provider; on network/CORS or HTTP failure, automatically
 * fails over to the next connected provider instead of surfacing the error.
 */
export async function executeWithFailover(
  decision: RouterDecision,
  req: RoutedRequest,
): Promise<{ text: string; provider: ProviderId; reason: string }> {
  try {
    const text = await execute(decision, req);
    return { text, provider: decision.provider, reason: decision.reason };
  } catch (firstErr) {
    if (req.needsVision) throw firstErr; // multimodal circuit-breaker: no text-only failover
    const others: ProviderId[] = ['groq', 'openrouter', 'venice', 'cerebras', 'gemini', 'custom', 'puter'];
    for (const id of others) {
      if (id === decision.provider) continue;
      if (!(await isProviderAvailable(id))) continue;
      if (id !== 'puter' && !req.getKey(id)) continue;
      try {
        const text = await execute({ provider: id, reason: `failover from ${decision.provider}` }, req);
        await recordUsage(id);
        return { text, provider: id, reason: `failover from ${decision.provider}` };
      } catch {
        continue; // try the next core
      }
    }
    throw firstErr; // every core failed — surface the original error
  }
}

export async function execute(
  decision: RouterDecision,
  req: RoutedRequest,
): Promise<string> {
  if (decision.provider === 'puter') return executePuter(req.messages);
  const key = req.getKey(decision.provider);
  if (!key) throw new Error(`${providerSpec(decision.provider).label}: no API key set`);
  let out: string;
  switch (decision.provider) {
    case 'cerebras':
      out = await executeOpenAICompat(decision.provider, key, req, 'https://api.cerebras.ai/v1');
      break;
    case 'groq':
      out = await executeOpenAICompat(decision.provider, key, req, 'https://api.groq.com/openai/v1');
      break;
    case 'venice':
      out = await executeVenice(key, req);
      break;
    case 'openrouter':
      out = await executeOpenAICompat(decision.provider, key, req, 'https://openrouter.ai/api/v1');
      break;
    case 'custom': {
      const base = req.settings.customUrl.replace(/\/+$/, '');
      if (!base) throw new Error('Custom endpoint URL not set');
      out = await executeOpenAICompat(decision.provider, key, req, base);
      break;
    }
    case 'gemini':
      out = await executeGemini(key, req);
      break;
    default:
      throw new Error('Unhandled provider');
  }
  await recordUsage(decision.provider);
  return out;
}

function toOpenAIMessages(req: RoutedRequest, persona: string): Array<Record<string, unknown>> {
  return [
    { role: 'system', content: persona },
    ...req.messages.map((m) => ({ role: m.role, content: m.content })),
  ];
}

async function executeOpenAICompat(
  provider: ProviderId,
  key: string,
  req: RoutedRequest,
  base: string,
): Promise<string> {
  const spec = providerSpec(provider);
  const url = `${base}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: spec.model,
      messages: toOpenAIMessages(req, HARRIS_PERSONA),
      max_tokens: 2048,
    }),
  });
  if (!res.ok) throw new Error(`${spec.label} error ${res.status}`);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error(`${spec.label}: empty response`);
  return content;
}

async function executeVenice(key: string, req: RoutedRequest): Promise<string> {
  const spec = providerSpec('venice');
  const res = await fetch('https://api.venice.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: spec.model,
      messages: toOpenAIMessages(req, HARRIS_PERSONA),
      venice_parameters: { include_venice_system_prompt: false },
    }),
  });
  if (!res.ok) throw new Error(`Venice error ${res.status}`);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error('Venice: empty response');
  return content;
}

async function executeGemini(key: string, req: RoutedRequest): Promise<string> {
  const spec = providerSpec('gemini');
  // All Gemini keys go in x-goog-api-key — Authorization: Bearer triggers CORS
  // preflights that browsers block for googleapis.com regardless of key type.
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-goog-api-key': key,
  };
  const contents = req.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const url = `https://generativelanguage.googleapis.com/v1beta/${spec.model}:generateContent`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contents,
        systemInstruction: { parts: [{ text: HARRIS_PERSONA }] },
      }),
    });
  } catch (e) {
    if (e instanceof TypeError && e.message.includes('Failed to fetch')) {
      throw new Error(
        'Gemini: request blocked by browser CORS or network. Paste an AIza... key from aistudio.google.com, or grab a free Groq key at console.groq.com — HARRIS will route automatically.',
      );
    }
    throw e;
  }
  if (!res.ok) throw new Error(`Gemini error ${res.status}`);
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text) throw new Error('Gemini: empty response');
  return text;
}

async function executePuter(messages: ChatMessage[]): Promise<string> {
  const rt = await waitForPuter();
  if (!rt?.ai?.chat) throw new Error('Puter.js not loaded');
  const payload = messages.map((m) => ({ role: m.role, content: m.content }));
  const r = await rt.ai.chat(payload, { model: 'gpt-oss-120b' });
  const asRecord = r as { message?: { content?: unknown } };
  const content: string =
    typeof asRecord?.message?.content === 'string'
      ? asRecord.message.content
      : String(r);
  if (!content || content === 'undefined') throw new Error('Puter: empty response');
  return content;
}

/**
 * Puter's script may finish loading after this app mounts. On a user click we
 * poll briefly for window.puter instead of failing with "not loaded".
 */
async function waitForPuter(timeoutMs = 8000): Promise<ReturnType<typeof puterRuntime>> {
  const start = Date.now();
  for (;;) {
    if (puterReady()) return puterRuntime();
    if (Date.now() - start >= timeoutMs) return puterRuntime();
    await new Promise((res) => setTimeout(res, 150));
  }
}

/** True only when window.puter.auth.isSignedIn() reports signed in. Never throws. */
async function puterSignedIn(): Promise<boolean> {
  try {
    const rt = puterRuntime();
    const auth = rt?.auth as { isSignedIn?: () => boolean } | undefined;
    return Boolean(auth?.isSignedIn?.());
  } catch {
    return false;
  }
}
