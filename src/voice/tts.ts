import { puterRuntime } from '@/capabilities';

export type SpeechLang = 'en' | 'ur' | 'ping';

const RATE = 1.08;
const CHUNK = 180;

let voices: SpeechSynthesisVoice[] = [];

export function refreshVoices(): void {
  voices = speechSynthesis.getVoices();
}

export function hasUrduVoice(): boolean {
  return voices.some((v) => v.lang.toLowerCase().startsWith('ur'));
}

export function initVoices(): void {
  refreshVoices();
  speechSynthesis.addEventListener('voiceschanged', refreshVoices);
}

/** Removes markdown so headers, bold, code, and links are spoken as plain words. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\s{0,3}\*\*\*(.+?)\*\*\*/g, '$1')
    .replace(/\s{0,3}\*\*(.+?)\*\*/g, '$1')
    .replace(/\s{0,3}\*(.+?)\*/g, '$1')
    .replace(/\s{0,3}_(.+?)_/g, '$1')
    .replace(/^\s*\|.*\|\s*$/gm, (row) =>
      row.includes('---') ? '' : row.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim(),
    )
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitChunks(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= CHUNK) return [clean];
  const parts: string[] = [];
  let rest = clean;
  while (rest.length > CHUNK) {
    let cut = rest.lastIndexOf('. ', CHUNK);
    if (cut < CHUNK * 0.5) cut = rest.lastIndexOf(' ', CHUNK);
    if (cut < 40) cut = CHUNK;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * Highest-quality neural voices first, ranked. Falls back to any matching
 * locale voice, then the first available voice.
 */
const PREFERRED: Record<'en' | 'ur', Array<{ name: RegExp; lang: RegExp }>> = {
  ur: [
    { name: /asad/i, lang: /ur/i },
    { name: /uzma/i, lang: /ur/i },
    { name: /.*/, lang: /^ur/i },
  ],
  en: [
    { name: /ryan/i, lang: /en/i },
    { name: /guy/i, lang: /en/i },
    { name: /aria/i, lang: /en/i },
    { name: /jenny/i, lang: /en/i },
    { name: /google uk english male/i, lang: /en/i },
    { name: /google uk english female/i, lang: /en/i },
    { name: /google us english/i, lang: /en/i },
    { name: /.*/, lang: /^en/i },
  ],
};

function pickVoice(lang: SpeechLang): SpeechSynthesisVoice | undefined {
  const target: 'en' | 'ur' = lang === 'ur' ? 'ur' : 'en';
  if (target === 'ur' && !hasUrduVoice()) return undefined;
  for (const pref of PREFERRED[target]) {
    const match = voices.find(
      (v) => pref.name.test(v.name) && pref.lang.test(v.lang),
    );
    if (match) return match;
  }
  return voices.find((v) => v.lang.toLowerCase().startsWith(target)) ?? voices[0];
}

export function stopSpeech(): void {
  speechSynthesis.cancel();
}

let puterAudio: { pause: () => void } | null = null;

export function stopAllAudio(): void {
  stopSpeech();
  document.querySelectorAll('audio, video').forEach((el) => {
    (el as HTMLMediaElement).pause();
  });
  puterAudio?.pause();
  puterAudio = null;
}

function puterSignedInForTts(): boolean {
  try {
    const auth = puterRuntime()?.auth as { isSignedIn?: () => boolean } | undefined;
    return Boolean(auth?.isSignedIn?.());
  } catch {
    return false;
  }
}

async function speakViaPuter(text: string, lang: SpeechLang): Promise<boolean> {
  const rt = puterRuntime();
  if (!rt?.ai?.txt2speech || !puterSignedInForTts()) return false;
  const voiceId = lang === 'ur' ? 'ur-PK' : 'en-US';
  try {
    const audio = (await rt.ai.txt2speech(text, voiceId)) as HTMLAudioElement & {
      pause: () => void;
      play?: () => void;
    };
    puterAudio = audio;
    audio.play?.();
    return true;
  } catch {
    return false;
  }
}

export async function speak(text: string, lang: SpeechLang, rate: number = RATE): Promise<void> {
  const plain = stripMarkdown(text);
  if (!plain) return;
  // Neural Puter TTS first when signed in; local neural voices otherwise.
  if (await speakViaPuter(plain, lang)) return;
  if (lang === 'ur' && !hasUrduVoice()) {
    const ok = await speakViaPuter(plain, 'ur');
    if (ok) return;
    return;
  }
  for (const chunk of splitChunks(plain)) {
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(chunk);
      const voice = pickVoice(lang);
      if (voice) u.voice = voice;
      u.rate = rate;
      u.pitch = 1;
      u.lang = lang === 'ur' ? 'ur-PK' : 'en-US';
      u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }
}

export function detectLang(text: string): SpeechLang {
  if (/[\u0600-\u06FF]/.test(text)) return 'ur';
  const romanWords = text.toLowerCase().match(
    /\b(hai|ho|kya|kaise|acha|theek|nahi|haan|yaar|mera|tera|karo|karo|kar|bhai|jan|abhi|kal|aaj)\b/g,
  );
  if (romanWords && romanWords.length >= 2) return 'ping';
  return 'en';
}
