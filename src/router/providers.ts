import type { ProviderId } from '@/types';

export interface ProviderSpec {
  id: ProviderId;
  label: string;
  model: string;
  docsUrl: string;
  keysUrl: string;
  keyHint: string;
  multimodal: boolean;
}

export const PROVIDERS: ProviderSpec[] = [
  {
    id: 'puter',
    label: 'Puter (zero-key)',
    model: 'gpt-oss-120b',
    docsUrl: 'https://puter.com',
    keysUrl: 'https://puter.com',
    keyHint: 'No key needed — sign in with Puter',
    multimodal: false,
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    model: 'gpt-oss-120b',
    docsUrl: 'https://cerebras.ai',
    keysUrl: 'https://cloud.cerebras.ai/platform/apikeys',
    keyHint: 'Free key at cloud.cerebras.ai',
    multimodal: false,
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    model: 'gemini-3.5-flash-lite',
    docsUrl: 'https://ai.google.dev',
    keysUrl: 'https://aistudio.google.com/app/apikey',
    keyHint: 'Free key at aistudio.google.com (AIza... or AQ.)',
    multimodal: true,
  },
  {
    id: 'groq',
    label: 'Groq',
    model: 'openai/gpt-oss-120b',
    docsUrl: 'https://groq.com',
    keysUrl: 'https://console.groq.com/keys',
    keyHint: 'Free key at console.groq.com',
    multimodal: false,
  },
  {
    id: 'venice',
    label: 'Venice AI',
    model: 'glm-5-3-flash-uncensored',
    docsUrl: 'https://venice.ai',
    keysUrl: 'https://venice.ai/settings/api',
    keyHint: 'Key at venice.ai/settings/api',
    multimodal: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    model: 'openai/gpt-oss-120b',
    docsUrl: 'https://openrouter.ai',
    keysUrl: 'https://openrouter.ai/settings/keys',
    keyHint: 'Key at openrouter.ai/settings/keys',
    multimodal: true,
  },
  {
    id: 'custom',
    label: 'Custom Endpoint',
    model: 'custom-model',
    docsUrl: 'https://openrouter.ai/docs',
    keysUrl: 'https://openrouter.ai/settings/keys',
    keyHint: 'Any OpenAI-compatible base URL + key',
    multimodal: true,
  },
];

export function providerSpec(id: ProviderId): ProviderSpec {
  const found = PROVIDERS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown provider: ${id}`);
  return found;
}
