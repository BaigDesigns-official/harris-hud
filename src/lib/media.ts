import { puterRuntime } from '@/capabilities';

export interface GeneratedImage {
  url: string;
  source: 'puter' | 'pollinations';
}

const POLLINATIONS = 'https://image.pollinations.ai/prompt/';

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas encode failed'))), 'image/png');
  });
}

/** puter.ai.txt2img(prompt, false, { model: 'flux' }) first; Pollinations fallback. */
export async function generateImage(prompt: string): Promise<GeneratedImage> {
  const rt = puterRuntime();
  const ai = rt?.ai as {
    txt2img?: (p: string, testMode: boolean, opts: { model: string }) => Promise<unknown>;
  } | undefined;
  if (ai?.txt2img) {
    try {
      const r = await ai.txt2img(prompt, false, { model: 'flux' });
      const url = typeof r === 'string' ? r : r instanceof Blob ? URL.createObjectURL(r) : '';
      if (url) return { url, source: 'puter' };
      // Some runtimes return an <img> / element with src
      const maybeSrc = (r as { src?: string } | null)?.src;
      if (maybeSrc) return { url: maybeSrc, source: 'puter' };
    } catch {
      /* fall through to Pollinations */
    }
  }
  const pollUrl = `${POLLINATIONS}${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true`;
  const res = await fetch(pollUrl);
  if (!res.ok) throw new Error(`Image generation failed (${res.status})`);
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), source: 'pollinations' };
}

/** Fetches an image as a blob via the extension SW relay when available so
 *  canvas compositing never taints; falls back to a direct fetch. */
export async function fetchImageBlob(url: string): Promise<Blob> {
  const viaRelay = await relayFetch(url);
  if (viaRelay) return viaRelay;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image fetch failed (${res.status})`);
  return res.blob();
}

async function relayFetch(url: string): Promise<Blob | null> {
  const w = window as unknown as { chrome?: { runtime?: { sendMessage?: (...a: unknown[]) => void } } };
  const send = w.chrome?.runtime?.sendMessage;
  if (!send) return null;
  return new Promise<Blob | null>((resolve) => {
    try {
      send(
        { type: 'relay', url },
        (resp: { error?: string; text?: string } | undefined) => {
          if (!resp || resp.error || !resp.text) {
            resolve(null);
            return;
          }
          // relay returns text; re-encode as blob for canvas use
          fetch(`data:application/octet-stream;base64,${btoa(unescape(encodeURIComponent(resp.text)))}`)
            .then((r) => r.blob())
            .then((b) => resolve(b))
            .catch(() => resolve(null));
        },
      );
    } catch {
      resolve(null);
    }
  });
}

export async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = url;
  });
  return img;
}

/** Composites a generated image onto a canvas at social ratios. */
export async function composeCanvas(
  imgSrc: string,
  ratio: '1:1' | '16:9' | '9:16',
  overlayText: string,
): Promise<Blob> {
  const [w, h] = ratio === '1:1' ? [1080, 1080] : ratio === '16:9' ? [1920, 1080] : [1080, 1920];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d unavailable');
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, w, h);
  try {
    const blob = await fetchImageBlob(imgSrc);
    const img = await blobToImage(blob);
    const scale = Math.max(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } catch {
    // keep obsidian background if the image can't be drawn
  }
  if (overlayText.trim()) {
    ctx.font = `bold ${Math.round(w / 18)}px Rajdhani, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00F0FF';
    ctx.shadowColor = '#020617';
    ctx.shadowBlur = 12;
    const words = overlayText.trim().split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > w * 0.85 && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    const lh = Math.round(w / 14);
    lines.forEach((l, i) => ctx.fillText(l, w / 2, h - (lines.length - i) * lh - h * 0.06, w * 0.9));
  }
  return canvasToBlob(canvas);
}

export async function txt2vid(prompt: string): Promise<string> {
  const rt = puterRuntime();
  const ai = rt?.ai as { txt2vid?: (p: string, testMode: boolean, o: unknown) => Promise<unknown> } | undefined;
  if (!ai?.txt2vid) throw new Error('puter.ai.txt2vid is not available (not signed in or unsupported)');
  const r = await ai.txt2vid(prompt, false, { });
  const url = typeof r === 'string' ? r : (r as { url?: string })?.url ?? '';
  if (!url) throw new Error('Video generation returned no URL');
  return url;
}

/** Extracts a downloadable poster frame + script beats for a Short. */
export interface ShortPlan {
  hook: string;
  beats: string[];
  caption: string;
  hashtags: string[];
}

export function parseShortPlan(raw: string): ShortPlan {
  const grab = (label: string): string => {
    const m = raw.match(new RegExp(`${label}:\\s*(.+)`, 'i'));
    return m?.[1]?.trim() ?? '';
  };
  const beatsRaw = raw.match(/Beats?:\s*([^\n]+)/i)?.[1] ?? '';
  const tagsRaw = raw.match(/Hashtags?:\s*([^\n]+)/i)?.[1] ?? '';
  return {
    hook: grab('Hook'),
    beats: beatsRaw.split('|').map((b) => b.trim()).filter(Boolean),
    caption: grab('Caption'),
    hashtags: tagsRaw.split(/\s+/).map((t) => t.trim()).filter((t) => t.startsWith('#')),
  };
}
