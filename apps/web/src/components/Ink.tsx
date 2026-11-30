/**
 * Ink: write on a page with Apple Pencil, a finger or a mouse, like on paper.
 *
 * Strokes are kept as vector paths in the page's own coordinates, so they stay sharp at any zoom
 * and line up with the page as it scales. They're saved on this device under `storeKey`.
 * Apple Pencil always draws; a finger draws only when "Draw with finger" is on, so you can still
 * scroll with your finger while writing with the Pencil.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type Tool = "pen" | "hl" | "erase";
type Stroke = { t: "pen" | "hl"; c: string; w: number; p: number[] };

const PENS = ["#1f6bff", "#e5484d", "#1c2230"];
const HLS = ["#ffd60a", "#5ce08a", "#ff8ad8"];

function load(key: string): Stroke[] { try { return JSON.parse(localStorage.getItem(`gp.ink.${key}`) || "[]") as Stroke[]; } catch { return []; } }
function save(key: string, s: Stroke[]): void {
  try { if (s.length) localStorage.setItem(`gp.ink.${key}`, JSON.stringify(s)); else localStorage.removeItem(`gp.ink.${key}`); } catch { /* storage full: keep in memory */ }
}
/** Smooth path through the points: quadratic curves via the midpoints. */
function pathOf(p: number[]): string {
  if (p.length < 4) return p.length === 2 ? `M${p[0]} ${p[1]}l0.01 0` : "";
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i]! + p[i + 2]!) / 2, my = (p[i + 1]! + p[i + 3]!) / 2;
    d += `Q${p[i]} ${p[i + 1]} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/**
 * `width`/`height` are the page's natural size in px. The page is drawn at that size and scaled to
 * fit its container, so text and ink always stay aligned.
 */
export function InkPage({ storeKey, width, height: fixedH, children, className }: { storeKey: string; width: number; height?: number; children: ReactNode; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [natH, setNatH] = useState(fixedH ?? 800);
  const height = fixedH ?? natH;
  // Without a fixed height, the page is as tall as its content (measured unscaled).
  useEffect(() => {
    if (fixedH !== undefined || !page.current) return;
    const el = page.current.querySelector<HTMLElement>(".ink-content");
    if (!el) return;
    const ro = new ResizeObserver(() => setNatH(Math.max(200, el.offsetHeight)));
    ro.observe(el); return () => ro.disconnect();
  }, [fixedH]);
  const svg = useRef<SVGSVGElement>(null);
  const [scale, setScale] = useState(1);
  const [strokes, setStrokes] = useState<Stroke[]>(() => load(storeKey));
  const [undo, setUndo] = useState<Stroke[][]>([]);
  const [tool, setTool] = useState<Tool>("pen");
  const [pen, setPen] = useState(PENS[0]!);
  const [hl, setHl] = useState(HLS[0]!);
  const [finger, setFinger] = useState(false);
  const [live, setLive] = useState<Stroke | null>(null);
  const drawing = useRef<{ id: number; s: Stroke | null } | null>(null);

  useEffect(() => { setStrokes(load(storeKey)); setUndo([]); }, [storeKey]);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1.6, el.clientWidth / width)));
    ro.observe(el); return () => ro.disconnect();
  }, [width]);

  const commit = useCallback((next: Stroke[]) => { setUndo((u) => [...u.slice(-40), strokes]); setStrokes(next); save(storeKey, next); }, [strokes, storeKey]);

  const pt = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / scale) * 10) / 10, Math.round(((e.clientY - r.top) / scale) * 10) / 10];
  };
  const wants = (type: string) => type === "pen" || type === "mouse" || finger;
  const eraseAt = (x: number, y: number) => {
    const r = 12;
    const keep = strokes.filter((s) => { for (let i = 0; i < s.p.length; i += 2) if (Math.abs(s.p[i]! - x) < r && Math.abs(s.p[i + 1]! - y) < r) return false; return true; });
    if (keep.length !== strokes.length) commit(keep);
  };

  // Apple Pencil touches: stop Safari from scrolling so the stroke follows the tip.
  useEffect(() => {
    const el = svg.current; if (!el) return;
    const stop = (e: TouchEvent) => {
      const stylus = [...e.touches].some((t) => (t as Touch & { touchType?: string }).touchType === "stylus");
      if (stylus || finger) e.preventDefault();
    };
    el.addEventListener("touchstart", stop, { passive: false });
    el.addEventListener("touchmove", stop, { passive: false });
    return () => { el.removeEventListener("touchstart", stop); el.removeEventListener("touchmove", stop); };
  }, [finger]);

  const down = (e: React.PointerEvent) => {
    if (!wants(e.pointerType) || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const [x, y] = pt(e);
    if (tool === "erase") { drawing.current = { id: e.pointerId, s: null }; eraseAt(x, y); return; }
    const s: Stroke = tool === "pen" ? { t: "pen", c: pen, w: 2.2, p: [x, y] } : { t: "hl", c: hl, w: 15, p: [x, y] };
    drawing.current = { id: e.pointerId, s };
    setLive({ ...s });
  };
  const move = (e: React.PointerEvent) => {
    const d = drawing.current; if (!d || d.id !== e.pointerId) return;
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    if (!d.s) { for (const ev of evs) { const [x, y] = pt(ev); eraseAt(x, y); } return; }
    for (const ev of evs) {
      const [x, y] = pt(ev);
      const n = d.s.p.length;
      if (Math.hypot(x - d.s.p[n - 2]!, y - d.s.p[n - 1]!) > 0.8) d.s.p.push(x, y);
    }
    setLive({ ...d.s, p: [...d.s.p] });
  };
  const up = (e: React.PointerEvent) => {
    const d = drawing.current; if (!d || d.id !== e.pointerId) return;
    drawing.current = null; setLive(null);
    if (d.s) commit([...strokes, d.s]);
  };

  const one = (s: Stroke, k: number | string) => (
    <path key={k} d={pathOf(s.p)} fill="none" stroke={s.c} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round"
      strokeOpacity={s.t === "hl" ? 0.38 : 1} style={s.t === "hl" ? { mixBlendMode: "multiply" } : undefined} />
  );

  return (
    <div className={`ink ${className ?? ""}`}>
      <div className="ink-bar glass" role="toolbar" aria-label="Writing tools">
        <button className={`ink-tool${tool === "pen" ? " on" : ""}`} onClick={() => setTool("pen")} aria-pressed={tool === "pen"} aria-label="Pen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3" /></svg>
        </button>
        {tool === "pen" && PENS.map((c) => <button key={c} className={`ink-dot${pen === c ? " on" : ""}`} style={{ background: c }} onClick={() => setPen(c)} aria-label={`Pen colour ${c}`} aria-pressed={pen === c} />)}
        <button className={`ink-tool${tool === "hl" ? " on" : ""}`} onClick={() => setTool("hl")} aria-pressed={tool === "hl"} aria-label="Highlighter">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14l-4 4v2h6l2-2M9 14l7-9 4 3-7 9-4-3zM4 21h16" /></svg>
        </button>
        {tool === "hl" && HLS.map((c) => <button key={c} className={`ink-dot${hl === c ? " on" : ""}`} style={{ background: c }} onClick={() => setHl(c)} aria-label={`Highlighter colour ${c}`} aria-pressed={hl === c} />)}
        <button className={`ink-tool${tool === "erase" ? " on" : ""}`} onClick={() => setTool("erase")} aria-pressed={tool === "erase"} aria-label="Eraser">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4l5 5-9 9H7l-3-3 12-11zM11 18h9" /></svg>
        </button>
        <span className="ink-sep" />
        <button className="ink-tool" disabled={!undo.length} onClick={() => { const prev = undo[undo.length - 1]; if (!prev) return; setUndo(undo.slice(0, -1)); setStrokes(prev); save(storeKey, prev); }} aria-label="Undo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2" /></svg>
        </button>
        <button className="ink-tool" disabled={!strokes.length} onClick={() => { if (confirm("Clear everything you've written on this page?")) commit([]); }} aria-label="Clear all writing">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
        </button>
        <label className="ink-finger"><input type="checkbox" className="switch" checked={finger} onChange={(e) => setFinger(e.target.checked)} /> Draw with finger</label>
      </div>
      <div ref={wrap} className="ink-wrap" style={{ height: height * scale }}>
        <div ref={page} className="ink-page" style={{ width, height, transform: `scale(${scale})` }}>
          <div className="ink-content">{children}</div>
          <svg ref={svg} className={`ink-svg${finger ? " finger" : ""}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-no-press>
            {strokes.map(one)}
            {live && one(live, "live")}
          </svg>
        </div>
      </div>
      <p className="ink-hint faint">{finger ? "Drawing with your finger. Turn it off to scroll with your finger again." : "Write with Apple Pencil or your mouse. Your finger still scrolls."} Notes are saved on this device.</p>
    </div>
  );
}
