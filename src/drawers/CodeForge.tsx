import { useRef, useState } from 'react';
import { Code2, Download, FileText, Mic, ShieldCheck, X } from 'lucide-react';
import { useStore } from '@/store';
import { dictateOnce } from '@/voice/dictate';
import {
  verifyAdminPassword,
  getAdminLockout,
  adminLockoutRemainingMs,
  recordAdminFail,
  resetAdminFails,
} from '@/crypto/vault';

function extractHtml(raw: string): string {
  const m = raw.match(/```(?:html)?\s*\n?([\s\S]*?)```/i);
  return (m ? m[1] : raw).trim();
}

function downloadHtml(code: string): void {
  const blob = new Blob([code], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'harris-forge-app.html';
  a.click();
  URL.revokeObjectURL(url);
}

export function CodeForgeDrawer(): React.JSX.Element {
  const { setDrawer, settings, getKey, sessionKey, busy, setBusy } = useStore();
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [blueprint, setBlueprint] = useState('');
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [auditCode, setAuditCode] = useState('');
  const [audit, setAudit] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [adminOk, setAdminOk] = useState(false);
  const [adminMsg, setAdminMsg] = useState('');
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const lastPrompt = useRef('');

  const runRouter = async (content: string): Promise<string> => {
    const { execute } = await import('@/router');
    return execute(
      { provider: 'groq', reason: 'code forge' },
      {
        messages: [{ id: `f-${Date.now()}`, role: 'user', content, at: Date.now() }],
        needsVision: false,
        settings,
        getKey,
      },
    );
  };

  const build = async (instruction: string, iterate: boolean): Promise<void> => {
    if (!instruction.trim() || busy || !sessionKey) return;
    setBusy(true);
    setError('');
    try {
      const base = iterate && lastPrompt.current
        ? `${lastPrompt.current}\n\nApply this change: ${instruction}`
        : `Build: ${instruction}`;
      lastPrompt.current = base;
      const raw = await runRouter(
        `${base}\n\nReply with ONE complete, self-contained HTML file (inline CSS + JS, no external dependencies, no explanations). It must be fully working when opened directly.`,
      );
      setCode(extractHtml(raw));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Forge build failed');
    } finally {
      setBusy(false);
    }
  };

  const voiceIterate = async (): Promise<void> => {
    setListening(true);
    try {
      const said = await dictateOnce('en-US', 15000);
      if (said) await build(said, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Voice capture failed');
    } finally {
      setListening(false);
    }
  };

  const makeBlueprint = async (): Promise<void> => {
    if (busy || !sessionKey || !prompt.trim()) return;
    setBusy(true);
    setError('');
    try {
      const raw = await runRouter(
        `Create a phased Lovable/Bolt-style build blueprint for this website/app: ${prompt.trim() || lastPrompt.current}. ` +
          `Use "## Phase N: Title" sections (Scaffold, Core Features, Data, Polish, Deploy) with 2-4 concrete bullet steps each.`,
      );
      setBlueprint(raw);
      setShowBlueprint(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Blueprint failed');
    } finally {
      setBusy(false);
    }
  };

  const unlockAudit = async (): Promise<void> => {
    try {
      const remaining = await adminLockoutRemainingMs();
      if (remaining > 0) {
        setAdminMsg(`Admin locked — try again in ${Math.ceil(remaining / 1000)}s`);
        return;
      }
      if (await verifyAdminPassword(adminPass)) {
        setAdminOk(true);
        setAdminMsg('');
        await resetAdminFails();
      } else {
        const st: Awaited<ReturnType<typeof recordAdminFail>> = await recordAdminFail();
        await getAdminLockout();
        setAdminMsg(`Wrong admin password (fails: ${st.fails})`);
      }
    } catch (e) {
      setAdminMsg(e instanceof Error ? e.message : 'Admin check failed');
    }
  };

  const runAudit = async (): Promise<void> => {
    if (busy || !sessionKey || !auditCode.trim()) return;
    setBusy(true);
    setError('');
    try {
      const raw = await runRouter(
        `Defensive security & architecture audit for this code. List concrete issues as "- [SEVERITY] finding — fix". Cover injection, XSS, secret handling, error paths, structure. End with "Verdict: PASS" or "Verdict: FIX FIRST".\n\n${auditCode.slice(0, 6000)}`,
      );
      setAudit(raw);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Audit failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="flex flex-col h-full w-full glass-panel border-r border-cyan/20">
      <div className="p-4 border-b border-cyan/10 flex items-center justify-between">
        <h2 className="font-display text-sm tracking-widest text-cyan flex items-center gap-2">
          <Code2 className="w-4 h-4" /> CODE FORGE
        </h2>
        <button onClick={() => setDrawer(null)} className="text-slate-400 hover:text-cyan">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-3">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          placeholder="Describe the app, site or script to forge…"
          className="w-full rounded-lg bg-obsidian-800 border border-cyan/20 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-cyan/50"
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => build(prompt, false)}
            disabled={busy || !prompt.trim()}
            className="rounded-lg bg-cyan text-obsidian font-display font-bold tracking-wider py-2 hover:shadow-cyan-glow disabled:opacity-40"
          >
            {busy ? 'FORGING…' : 'FORGE IT'}
          </button>
          <button
            onClick={voiceIterate}
            disabled={busy || listening || !code}
            className={`flex items-center justify-center gap-1.5 rounded-lg border font-display font-bold tracking-wider py-2 disabled:opacity-40 ${listening ? 'border-danger text-danger animate-pulse' : 'border-cyan/40 text-cyan hover:bg-cyan/10'}`}
          >
            <Mic className="w-4 h-4" /> {listening ? 'LISTENING…' : 'SPEAK CHANGE'}
          </button>
        </div>
        <button
          onClick={makeBlueprint}
          disabled={busy}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-stark/40 text-stark font-display font-bold tracking-wider py-2 hover:bg-stark/10 disabled:opacity-40"
        >
          <FileText className="w-4 h-4" /> LOVABLE/BOLT BLUEPRINT
        </button>

        {code && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Live sandbox preview</h3>
              <button onClick={() => downloadHtml(code)} className="flex items-center gap-1 font-mono text-[10px] text-cyan hover:text-cyan/80">
                <Download className="w-3.5 h-3.5" /> .HTML
              </button>
            </div>
            <iframe
              title="Forge preview"
              srcDoc={code}
              sandbox="allow-scripts allow-modals"
              className="w-full h-72 rounded-lg border border-cyan/25 bg-white"
            />
          </section>
        )}

        {showBlueprint && blueprint && (
          <section className="space-y-1">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Phased blueprint</h3>
            <pre className="whitespace-pre-wrap font-body text-xs text-slate-300 rounded-lg border border-stark/25 bg-obsidian-800/60 p-3">{blueprint}</pre>
          </section>
        )}

        <section className="space-y-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-danger flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> Defensive auditor (admin gated)
          </p>
          {!adminOk ? (
            <div className="space-y-2">
              <input
                type="password"
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
                placeholder="Admin password…"
                className="w-full rounded-lg bg-obsidian-800 border border-danger/30 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-danger/60"
              />
              <button onClick={unlockAudit} disabled={!adminPass} className="w-full rounded-lg border border-danger/40 text-danger font-mono text-[10px] tracking-widest py-1.5 hover:bg-danger/10 disabled:opacity-40">
                UNLOCK AUDITOR
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={auditCode}
                onChange={(e) => setAuditCode(e.target.value)}
                rows={3}
                placeholder="Paste code to audit…"
                className="w-full rounded-lg bg-obsidian-800 border border-danger/30 px-3 py-2 font-body text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-danger/60"
              />
              <button onClick={runAudit} disabled={busy || !auditCode.trim()} className="w-full rounded-lg bg-danger text-white font-display font-bold tracking-wider py-2 hover:opacity-90 disabled:opacity-40">
                RUN AUDIT
              </button>
            </div>
          )}
          {adminMsg && <p className="font-mono text-[10px] text-danger">{adminMsg}</p>}
          {audit && <pre className="whitespace-pre-wrap font-body text-xs text-slate-300 rounded-lg border border-danger/25 bg-obsidian-800/60 p-3">{audit}</pre>}
        </section>

        {error && <p className="font-body text-sm text-danger">{error}</p>}
      </div>
    </aside>
  );
}
