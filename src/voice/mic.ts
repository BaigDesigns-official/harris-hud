export interface MicSession {
  recognition: SpeechRecognitionLike | null;
  stream: MediaStream | null;
  onFinal: (text: string) => void;
  onState: (state: 'idle' | 'listening' | 'locked') => void;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

type Ctor = new () => SpeechRecognitionLike;

const RECO_LANG: Record<string, string> = {
  en: 'en-US',
  ur: 'ur-PK',
  ping: 'en-US',
};

export class MicEngine {
  private recognition: SpeechRecognitionLike | null = null;
  private locked = false;
  private active = false;
  private finalText = '';
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lang: string = 'en-US';

  constructor(
    private onFinal: (text: string) => void,
    private onState: (s: 'idle' | 'listening' | 'locked') => void,
  ) {}

  setLanguage(lang: string): void {
    this.lang = RECO_LANG[lang] ?? 'en-US';
  }

  isLocked(): boolean {
    return this.locked;
  }

  isActive(): boolean {
    return this.active;
  }

  async startPush(): Promise<void> {
    if (this.active) return;
    this.finalText = '';
    await this.begin();
    this.active = true;
    this.onState('listening');
    this.startWatchdog();
  }

  async stopPushAndSend(): Promise<void> {
    if (!this.active) return;
    this.active = false;
    this.stopWatchdog();
    this.recognition?.stop();
    this.onState('idle');
    const text = this.finalText.trim();
    this.finalText = '';
    if (text) this.onFinal(text);
  }

  async toggleLock(): Promise<void> {
    if (this.locked) {
      this.locked = false;
      this.recognition?.stop();
      this.onState('idle');
      const text = this.finalText.trim();
      this.finalText = '';
      if (text) this.onFinal(text);
      return;
    }
    this.finalText = '';
    await this.begin();
    this.locked = true;
    this.active = true;
    this.onState('locked');
    this.startWatchdog();
  }

  hardStop(): void {
    this.locked = false;
    this.active = false;
    this.stopWatchdog();
    this.recognition?.abort();
    this.onState('idle');
    this.finalText = '';
  }

  private async begin(): Promise<void> {
    const Ctor = (window as unknown as Record<string, unknown>).SpeechRecognition as Ctor
      ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition as Ctor
      ?? null;
    if (!Ctor) throw new Error('Speech recognition not supported in this browser');
    const reco = new Ctor();
    reco.lang = this.lang;
    reco.continuous = true;
    reco.interimResults = true;
    reco.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) this.finalText += res[0].transcript + ' ';
      }
    };
    reco.onerror = () => {};
    reco.onend = () => {
      if (this.active) {
        try {
          reco.start();
        } catch {
          // restarting after abort races; watchdog recovers
        }
      }
    };
    reco.start();
    this.recognition = reco;
  }

  /** 90s stuck-key watchdog: if still "active" with zero words, force stop. */
  private startWatchdog(): void {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      if (!this.active || this.locked) return;
      this.hardStop();
    }, 90_000);
  }

  private stopWatchdog(): void {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }
}

export interface InterpreterHandle {
  stop: () => void;
}

export async function startInterpreter(
  sourceLang: 'en' | 'ur',
  onFinal: (text: string) => void,
): Promise<InterpreterHandle> {
  const Ctor = (window as unknown as Record<string, unknown>).SpeechRecognition as Ctor
    ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition as Ctor
    ?? null;
  if (!Ctor) throw new Error('Speech recognition not supported');
  const reco = new Ctor();
  reco.lang = sourceLang === 'ur' ? 'ur-PK' : 'en-US';
  reco.continuous = true;
  reco.interimResults = false;
  reco.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) onFinal(res[0].transcript.trim());
    }
  };
  reco.onerror = () => {};
  reco.onend = () => {
    try {
      reco.start();
    } catch {
      // interpreter loop restart
    }
  };
  reco.start();
  return { stop: () => reco.abort() };
}
