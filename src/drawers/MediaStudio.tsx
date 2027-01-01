import { useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, Loader2, Music4, Play, Wand2, X } from 'lucide-react';
import { useStore } from '@/store';
import { BEAT_PRESETS, encodeWavPcm16, renderBeat, type BeatStyle } from '@/audio/wavEncoder';
import { playBufferOnce } from '@/audio/alarm';
import { composeCanvas, generateImage, parseShortPlan, txt2vid } from '@/lib/media';

type Tab = 'beats' | 'image' | 'shorts';

function dl(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function MediaStudioDrawer(): React.JSX.Element {
  const { setDrawer, settings, getKey, sessionKey, busy, setBusy } = useStore();
  const [tab, setTab] = useState<Tab>('beats');

  // beats
  const [style, setStyle] = useState<BeatStyle>('lofi');
  const [bpm, setBpm] = useState(78);
  const [rendering, setRendering] = useState(false);

  // image studio
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgUrl, setImgUrl] = useState('');
  const [imgSrcLabel, setImgSrcLabel] = useState('');
  const [overlay, setOverlay] = useState('');
  const [ratio, setRatio] = useState<'1:1' | '16:9' | '9:16'>('1:1');

  // shorts + txt2vid
  const [shortTopic, setShortTopic] = useState('');
  const [plan, setPlan] = useState<ReturnType<typeof parseShortPlan> | null>(null);
  const [vidPrompt, setVidPrompt] = useState('');
  const [confirmVid, setConfirmVid] = useState(false);
  const [vidMsg, setVidMsg] = useState('');
  const stageRef = useRef('');

  const run = async (content: string): Promise<string> => {
    const { execute } = await import('@/router');
    return execute(
      { provider: 'groq', reason: 'media studio' },
      {
        messages: [{ id: `m-${Date.now()}`, role: 'user', content, at: Date.now() }],
        needsVision: false,
        settings,
        getKey,
      },
    );
  };

  const makeBeat = async (): Promise<void> => {
    setRendering(true);
    try {
      const buf = await renderBeat(style, bpm, 8);
      playBufferOnce(buf);
      dl(encodeWavPcm16(buf), `harris-${style}-${bpm}bpm.wav`);
    } finally {
      setRendering(false);
    }
  };

  const makeImage = async (): Promise<void> => {
    if (!imgPrompt.trim() || busy) return;
    setBusy(true);
    try {
      const r = await generateImage(imgPrompt.trim());
      setImgUrl(r.url);
      setImgSrcLabel(r.source === 'puter' ? 'PUTER FLUX' : 'POLLINATIONS');
    } catch (e) {
      setImgSrcLabel(e instanceof Error ? e.message : 'image failed');
    } finally {
      setBusy(false);
    }
  };

  const compose = async (): Promise<void> => {
    if (!imgUrl) return;
    setBusy(true);
    try {
      const blob = await composeCanvas(imgUrl, ratio, overlay);
      dl(blob, `harris-thumb-${ratio.replace(':', 'x')}.png`);
    } finally {
      setBusy(false);
    }
  };

  const makeShort = async (): Promise<void> => {
    if (!shortTopic.trim() || busy || !sessionKey) return;
    setBusy(true);
    try {
      stageRef.current = 'scripting';
      const raw = await run(
        `Write a 45-second YouTube Shorts plan about: ${shortTopic.trim()}. Reply EXACTLY in this format:\nHook: <3s opener>\nBeats: <beat 1> | <beat 2> | <beat 3> | <beat 4>\nCaption: <one line>\nHashtags: #tag1 #tag2 #tag3`,
      );
      setPlan(parseShortPlan(raw));
    } finally {
      setBusy(false);
    }
  };

  const makeVideo = async (): Promise<void> => {
    if (!vidPrompt.trim() || busy) return;
    setBusy(true);
    try {
      const url = await txt2vid(vidPrompt.trim());
      window.open(url, '_blank', 'noopener');
      setVidMsg('Video ready — opened in a new tab.');
    } catch (e) {
      setVidMsg(e instanceof Error ? e.message : 'video failed');
    } finally {
      setBusy(false);
      setConfirmVid(false);
    }
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <Wand2 className="w-4 h-4" /> MEDIA STUDIO
        </h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex border-b border-cyan/10">
        {([['beats', 'BEATS', Music4], ['image', 'DESIGNER', ImageIcon], ['shorts', 'SHORTS', Film]] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 font-mono text-[10px] tracking-widest ${tab === id ? 'text-cyan border-b-2 border-cyan' : 'text-slate-500 hover:text-slate-300'}`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-3">
        {tab === 'beats' && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {BEAT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { setStyle(p.id); setBpm(p.bpm); }}
                  className={`rounded-lg border px-2 py-2 font-body text-xs ${style === p.id ? 'border-cyan text-cyan bg-cyan/10' : 'border-cyan/20 text-slate-400 hover:border-cyan/50'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label className="block font-mono text-[10px] text-slate-500 tracking-wider">
              TEMPO: {bpm} BPM
              <input type="range" min={60} max={140} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="w-full accent-cyan mt-1" />
            </label>
            <button
              onClick={makeBeat}
              disabled={rendering}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2 hover:shadow-cyan-glow disabled:opacity-40"
            >
              {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {rendering ? 'RENDERING…' : 'RENDER & PLAY + .WAV'}
            </button>
            <p className="font-body text-xs text-slate-500">
              Real PCM16 audio: rendered offline, previewed instantly, and downloaded as a genuine 44-byte-header .WAV (never mislabeled WebM).
            </p>
          </>
        )}

        {tab === 'image' && (
          <>
            <textarea
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              rows={2}
              placeholder="Describe the graphic, poster or thumbnail…"
              className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
            />
            <button onClick={makeImage} disabled={busy || !imgPrompt.trim()} className="w-full rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2 hover:shadow-cyan-glow disabled:opacity-40">
              GENERATE (FREE)
            </button>
            {imgUrl && (
              <div className="space-y-2">
                <img src={imgUrl} alt="Generated" className="w-full rounded-lg border border-cyan/25" />
                <p className="font-mono text-[10px] text-slate-500">{imgSrcLabel}</p>
                <input
                  value={overlay}
                  onChange={(e) => setOverlay(e.target.value)}
                  placeholder="Overlay headline (optional)…"
                  className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
                />
                <div className="grid grid-cols-3 gap-2">
                  {(['1:1', '16:9', '9:16'] as const).map((r) => (
                    <button key={r} onClick={() => setRatio(r)} className={`rounded-lg border px-2 py-1.5 font-mono text-[10px] ${ratio === r ? 'border-cyan text-cyan' : 'border-cyan/20 text-slate-400'}`}>
                      {r}
                    </button>
                  ))}
                </div>
                <button onClick={compose} disabled={busy} className="w-full flex items-center justify-center gap-2 rounded-lg border border-stark/40 text-stark font-display font-bold tracking-wider py-2 hover:bg-stark/10 disabled:opacity-40">
                  <Download className="w-4 h-4" /> COMPOSE & DOWNLOAD {ratio}
                </button>
              </div>
            )}
          </>
        )}

        {tab === 'shorts' && (
          <>
            <input
              value={shortTopic}
              onChange={(e) => setShortTopic(e.target.value)}
              placeholder="Shorts topic (e.g. why startups fail in Pakistan)…"
              className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
            />
            <button onClick={makeShort} disabled={busy || !shortTopic.trim()} className="w-full rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2 hover:shadow-cyan-glow disabled:opacity-40">
              WRITE SHORTS SCRIPT
            </button>
            {plan && (
              <div className="space-y-2 rounded-lg border border-cyan/15 bg-obsidian-800/50 p-3">
                <p className="font-body text-sm text-cyan">Hook: {plan.hook}</p>
                {plan.beats.map((b, i) => (
                  <p key={i} className="font-body text-xs text-slate-300">{i + 1}. {b}</p>
                ))}
                {plan.caption && <p className="font-body text-xs text-slate-400">Caption: {plan.caption}</p>}
                {plan.hashtags.length > 0 && <p className="font-mono text-[10px] text-stark">{plan.hashtags.join(' ')}</p>}
              </div>
            )}
            <div className="rounded-lg border border-stark/25 bg-stark/5 p-3 space-y-2">
              <p className="font-mono text-[10px] tracking-wider text-stark">AI VIDEO (USES PUTER CREDITS)</p>
              <input
                value={vidPrompt}
                onChange={(e) => setVidPrompt(e.target.value)}
                placeholder="Video prompt…"
                className="w-full rounded-lg bg-obsidian-800 border border-stark/30 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-stark/60"
              />
              <button onClick={() => setConfirmVid(true)} disabled={busy || !vidPrompt.trim()} className="w-full rounded-lg border border-stark/40 text-stark font-mono text-[10px] tracking-widest py-2 hover:bg-stark/10 disabled:opacity-40">
                GENERATE VIDEO
              </button>
              {vidMsg && <p className="font-body text-xs text-slate-400">{vidMsg}</p>}
            </div>
          </>
        )}
      </div>

      {confirmVid && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4">
          <div className="rounded-xl border border-stark/40 bg-obsidian-900 p-4 max-w-xs space-y-3">
            <p className="font-body text-sm text-slate-200">
              puter.ai.txt2vid consumes your Puter credits. Continue with “{vidPrompt.slice(0, 40)}”?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmVid(false)} className="rounded-lg border border-slate-600 text-slate-400 font-mono text-[10px] tracking-widest py-2">CANCEL</button>
              <button onClick={makeVideo} disabled={busy} className="rounded-lg bg-stark text-obsidian font-mono text-[10px] tracking-widest py-2 disabled:opacity-40">YES, SPEND</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
