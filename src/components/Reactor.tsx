import { useEffect, useRef } from 'react';

export function Reactor(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef({ x: 0.5, y: 0.5 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;
    const NODES = 36;
    const RINGS = 3;

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const onMouse = (e: MouseEvent): void => {
      const rect = canvas.getBoundingClientRect();
      mouseRef.current = {
        x: (e.clientX - rect.left) / rect.width - 0.5,
        y: (e.clientY - rect.top) / rect.height - 0.5,
      };
    };
    window.addEventListener('mousemove', onMouse);

    const draw = (): void => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.36;
      const tiltX = (mouseRef.current.y - 0) * 0.6;
      const tiltY = (mouseRef.current.x - 0) * 0.6;
      ctx.clearRect(0, 0, w, h);

      // rings of 3D-projected wireframe nodes
      const pts: Array<{ x: number; y: number; z: number; ring: number }> = [];
      for (let ring = 0; ring < RINGS; ring++) {
        const rr = R * (0.45 + ring * 0.28);
        const speed = 0.4 + ring * 0.25;
        for (let i = 0; i < NODES; i++) {
          const a = (i / NODES) * Math.PI * 2 + t * speed * (ring % 2 === 0 ? 1 : -1);
          let x = Math.cos(a) * rr;
          let z = Math.sin(a) * rr;
          const y = Math.sin(a * 3 + t) * 8;
          // rotate around X by tilt
          const y2 = y * Math.cos(tiltX) - z * Math.sin(tiltX);
          const z2 = y * Math.sin(tiltX) + z * Math.cos(tiltX);
          // rotate around Y
          const x3 = x * Math.cos(tiltY) + z2 * Math.sin(tiltY);
          const z3 = -x * Math.sin(tiltY) + z2 * Math.cos(tiltY);
          const persp = 1 / (1 + z3 / (R * 4));
          pts.push({ x: cx + x3 * persp, y: cy + y2 * persp, z: z3, ring });
        }
      }

      // connect neighbors within ring
      ctx.lineWidth = 1;
      for (let ring = 0; ring < RINGS; ring++) {
        const ringPts = pts.filter((p) => p.ring === ring);
        for (let i = 0; i < ringPts.length; i++) {
          const a = ringPts[i];
          const b = ringPts[(i + 1) % ringPts.length];
          const depth = Math.max(0.25, 1 - Math.abs(a.z) / (R * 2));
          ctx.strokeStyle = `rgba(0, 240, 255, ${0.28 * depth})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // spokes + core glow
      for (let ring = 1; ring < RINGS; ring++) {
        const outer = pts.filter((p) => p.ring === ring);
        const inner = pts.filter((p) => p.ring === ring - 1);
        for (let i = 0; i < NODES; i += 3) {
          const a = outer[i % outer.length];
          const b = inner[i % inner.length];
          ctx.strokeStyle = 'rgba(255, 184, 0, 0.10)';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      const pulse = 1 + Math.sin(t * 2) * 0.06;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.5 * pulse);
      grad.addColorStop(0, 'rgba(255, 184, 0, 0.55)');
      grad.addColorStop(0.4, 'rgba(0, 240, 255, 0.18)');
      grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.5 * pulse, 0, Math.PI * 2);
      ctx.fill();

      for (const p of pts) {
        if (p.ring !== 1) continue;
        const depth = Math.max(0.3, 1 - Math.abs(p.z) / (R * 2));
        ctx.fillStyle = `rgba(0, 240, 255, ${0.7 * depth})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.6 * depth, 0, Math.PI * 2);
        ctx.fill();
      }

      t += 0.012;
      raf = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouse);
    };
  }, []);

  return <canvas ref={canvasRef} className="w-full h-full block" aria-label="Arc reactor visualization" />;
}
