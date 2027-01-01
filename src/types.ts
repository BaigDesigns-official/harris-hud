export type Role = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  at: number;
  error?: boolean;
  provider?: string;
  language?: 'en' | 'ur' | 'ping';
}

export interface Thread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  pinned?: boolean;
}

export type VaultStage = 'loading' | 'setup' | 'locked' | 'unlocked';

export interface VaultMeta {
  vaultSalt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  schemaVersion: number;
  createdAt: number;
  hasTrustedDevice?: boolean;
}

export interface LockoutState {
  fails: number;
  lockedUntil: number;
}

export interface ProviderKeyInfo {
  provider: ProviderId;
  key: string;
}

export type ProviderId =
  | 'puter'
  | 'cerebras'
  | 'gemini'
  | 'groq'
  | 'venice'
  | 'openrouter'
  | 'custom';

export interface CoreSlot {
  id: ProviderId;
  label: string;
  color: 'cyan' | 'gold' | 'danger';
  key: string;
}

export interface CoreSettings {
  cores: CoreSlot[];
  customUrl: string;
  customModel: string;
  autoSpeak: boolean;
  rate: number;
  interpreter: boolean;
}

export interface MemoryFact {
  id: string;
  text: string;
  at: number;
  tag: string;
}

export interface SoulProfile {
  name: string;
  about: string;
  updatedAt: number;
}

export interface Capabilities {
  screenCapture: boolean;
  camera: boolean;
  mic: boolean;
  speechVoices: number;
  urduVoice: boolean;
  puterReady: boolean;
  chromeRuntime: boolean;
}

export interface ProviderCounter {
  provider: ProviderId;
  date: string;
  count: number;
}

export interface RouterDecision {
  provider: ProviderId;
  reason: string;
}
