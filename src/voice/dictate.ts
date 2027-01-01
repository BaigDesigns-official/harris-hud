interface RecoEventLike {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

interface RecoLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: RecoEventLike) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
}

type RecoCtor = new () => RecoLike;

function recoCtor(): RecoCtor | null {
  const w = window as unknown as Record<string, unknown>;
  return ((w.SpeechRecognition ?? w.webkitSpeechRecognition) as RecoCtor | undefined) ?? null;
}

/** One-shot dictation: resolves with the final transcript on end, silence,
 *  error, or the maxMs watchdog — never hangs. */
export function dictateOnce(lang = 'en-US', maxMs = 20000): Promise<string> {
  return new Promise((resolve, reject) => {
    const Ctor = recoCtor();
    if (!Ctor) {
      reject(new Error('Speech recognition not supported in this browser'));
      return;
    }
    const reco = new Ctor();
    let final = '';
    let settled = false;
    let timer = 0;

    const finish = (err?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        reco.stop();
      } catch {
        /* not started */
      }
      if (err && !final) reject(err);
      else resolve(final.trim());
    };

    reco.lang = lang;
    reco.continuous = true;
    reco.interimResults = true;
    reco.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          for (let j = 0; j < r.length; j++) final += r[j].transcript;
        }
      }
    };
    reco.onerror = (e) => {
      const code = (e as { error?: string })?.error ?? 'speech error';
      finish(new Error(code));
    };
    reco.onend = () => finish();
    timer = window.setTimeout(() => finish(), maxMs);
    reco.start();
  });
}
