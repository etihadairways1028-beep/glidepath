import { activeBridge } from "../data/bridge";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../data/store";

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const Icon = {
  career: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 7h16v4H4zM4 14h16M4 18h16" /><path d="M9 7V5h6v2" /></svg>,
  pencil: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z" /><path d="M13.5 7l3.5 3.5M4 20l4.6-1.2" /></svg>,
  crew: () => <svg viewBox="0 0 24 24" {...P}><circle cx="9" cy="8" r="3.2" /><circle cx="17" cy="9.5" r="2.4" /><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M15 14.6c.6-.2 1.3-.3 2-.3 2.6 0 4 1.9 4 4.7" /></svg>,
  trophy: () => <svg viewBox="0 0 24 24" {...P}><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M9.5 17h5" /></svg>,
  home: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" /></svg>,
  map: () => <svg viewBox="0 0 24 24" {...P}><path d="m9 4-5 2v14l5-2 6 2 5-2V4l-5 2zM9 4v14M15 6v14" /></svg>,
  flight: () => <svg viewBox="0 0 24 24" {...P}><path d="M21 15.5v-1.8l-8-5V4.5a1.5 1.5 0 0 0-3 0v4.2l-8 5v1.8l8-2.4v4.3l-2.2 1.6V21l3.7-1 3.7 1v-2l-2.2-1.6v-4.3z" /></svg>,
  book: () => <svg viewBox="0 0 24 24" {...P}><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6" /></svg>,
  tower: () => <svg viewBox="0 0 24 24" {...P}><path d="M8 3h8l-1 5H9zM9 8l-1 13h8L15 8M6 21h12M10.5 13h3" /></svg>,
  gear: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" /></svg>,
  more: () => <svg viewBox="0 0 24 24" {...P}><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></svg>,
  expand: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>,
  target: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>,
  layers: () => <svg viewBox="0 0 24 24" {...P}><path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5" /></svg>,
  close: () => <svg viewBox="0 0 24 24" {...P}><path d="M6 6l12 12M18 6 6 18" /></svg>,
  trash: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>,
  search: () => <svg viewBox="0 0 24 24" {...P}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>,
  back: () => <svg viewBox="0 0 24 24" {...P}><path d="M15 5l-7 7 7 7" /></svg>,
  cloud: () => <svg viewBox="0 0 24 24" {...P}><path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.6 4.2 4.2 0 0 0 7 18Z" /></svg>,
  panel: () => <svg viewBox="0 0 24 24" {...P}><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M7 8h10M7 12h4M7 16h4M14 12h3v4h-3z" /></svg>,
  route: () => <svg viewBox="0 0 24 24" {...P}><circle cx="5" cy="18" r="2.2" /><circle cx="19" cy="6" r="2.2" /><path d="M7 17.2c3-1 2.5-4.6 5-5.6s3.7-2.6 5.2-4.4" strokeDasharray="2.4 2.4" /></svg>,
  approach: () => <svg viewBox="0 0 24 24" {...P}><path d="M3 6 21 16" /><path d="M14 19h8" /><path d="M6 4.5 7 9" /><circle cx="9" cy="8.5" r="1.6" /></svg>,
  perf: () => <svg viewBox="0 0 24 24" {...P}><path d="M3 18h18" /><path d="M5 18c3-1 6-4 8-8l2-4" /><path d="m13 6 2 0 0 2" /><circle cx="17" cy="14" r="3" /><path d="M17 12.6v1.6l1 .8" /></svg>,
  briefing: () => <svg viewBox="0 0 24 24" {...P}><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5z" /><path d="M14 3.5V8h4M9 12h6M9 15.5h4" /><path d="m14.5 19.5 4.8-4.8 1.6 1.6-4.8 4.8-2 .4z" /></svg>,
  checklist: () => <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3.5" width="16" height="17" rx="3" /><path d="m8 9 1.5 1.5L12 8M8 15l1.5 1.5L12 14M14.5 9.5H17M14.5 15.5H17" /></svg>,
  calc: () => <svg viewBox="0 0 24 24" {...P}><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M8.5 7h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" /></svg>,
  remote: () => <svg viewBox="0 0 24 24" {...P}><rect x="6" y="2.5" width="12" height="19" rx="3.5" /><circle cx="12" cy="9" r="2.6" /><path d="M9.5 15h.01M12 15h.01M14.5 15h.01M9.5 18h.01M12 18h.01M14.5 18h.01" /></svg>,
  chart: () => <svg viewBox="0 0 24 24" {...P}><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 17l2.5-5 2 3 1.5-2.5" /></svg>,
  plus: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 5v14M5 12h14" /></svg>,
  person: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>,
  headset: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14a2 2 0 0 1 2-2h1v6H6a2 2 0 0 1-2-2zM20 14a2 2 0 0 0-2-2h-1v6h1a2 2 0 0 0 2-2zM17 18c0 1.7-1.8 3-5 3" /></svg>,
  spark: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7zM19 16c.3 1.6 1.1 2.4 2.7 2.7-1.6.3-2.4 1.1-2.7 2.7-.3-1.6-1.1-2.4-2.7-2.7 1.6-.3 2.4-1.1 2.7-2.7z" /></svg>,
  speaker: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 10v4h4l5 4V6L8 10zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></svg>,
  send: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 19V5m0 0-6 6m6-6 6 6" /></svg>,
  download: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14" /></svg>,
};

export function Mark({ size = 28 }: { size?: number }) {
  return <img src="icons/mark.svg" width={size} height={size} alt="" aria-hidden="true" style={{ display: "block", filter: "drop-shadow(0 4px 10px rgba(10,108,255,.4))" }} />;
}

export function ConnPill() {
  const mode = useApp((s) => s.mode);
  const conn = useApp((s) => s.conn);
  const sim = useApp((s) => s.status?.simState);
  const simName = useApp((s) => s.status?.simulator?.name);
  if (mode === "demo") return <span className="pill demo"><span className="dot" />Demo flight</span>;
  if (mode === "none") return <span className="pill"><span className="dot" />Not connected</span>;
  if (conn === "live") {
    const via = activeBridge()?.isRelay ? "through your account" : "on your Wi-Fi";
    if (sim === "connected") return <span className="pill live" title={`${simName ?? "Live"}, ${via}`}><span className="dot" />{simName?.replace("Microsoft Flight Simulator", "MSFS") ?? "Live"}</span>;
    return <span className="pill wait"><span className="dot" />Bridge connected, waiting for sim</span>;
  }
  if (conn === "connecting" || conn === "reconnecting") return <span className="pill wait"><span className="dot" />{conn === "connecting" ? "Connecting…" : "Reconnecting…"}</span>;
  return <span className="pill bad"><span className="dot" />{conn === "unauthorised" ? "Sign in again on your PC" : "PC not reachable"}</span>;
}

/**
 * Numbers that roll to their new value (like the iOS clock) instead of jumping.
 * Works on already-formatted text such as "12,080", "+2,000" or "0.545"; anything
 * that isn't a plain number is shown as it is.
 */
export function Roll({ text, ms = 450 }: { text: string; ms?: number }) {
  const m = /^([+-]?)([\d,]+)(\.(\d+))?$/.exec(text.trim());
  const target = m ? Number(`${m[1] === "-" ? "-" : ""}${m[2]!.replace(/,/g, "")}${m[3] ?? ""}`) : NaN;
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const raf = useRef(0);
  const lastChange = useRef(0);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const start = performance.now(), a = Number.isFinite(from.current) ? from.current : target;
    // Live numbers change several times a second: they just update. Rolling each of them, every
    // time, kept dozens of animations running non-stop and made the iPad stutter.
    const now = Date.now(), quick = now - lastChange.current < 1500;
    lastChange.current = now;
    if (a === target || quick || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches)) { cancelAnimationFrame(raf.current); from.current = target; setShown(target); return; }
    cancelAnimationFrame(raf.current);
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - k, 3);
      const v = a + (target - a) * e;
      from.current = v; setShown(v);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target]);
  if (!m || !Number.isFinite(shown)) return <>{text}</>;
  const dec = m[4]?.length ?? 0;
  const abs = Math.abs(shown);
  const body = dec ? abs.toFixed(dec) : Math.round(abs).toString();
  const [ip, fp] = body.split(".");
  const withCommas = m[2]!.includes(",") || Math.round(abs) >= 1000 ? ip!.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : ip!;
  const sign = shown < 0 || m[1] === "-" ? (Math.round(shown * 10 ** dec) === 0 ? "" : "-") : m[1] === "+" ? "+" : "";
  return <>{sign}{withCommas}{fp !== undefined ? `.${fp}` : ""}</>;
}

export function Tile({ k, v, unit, na }: { k: string; v: ReactNode; unit?: string; na?: boolean }) {
  return (
    <div className="tile">
      <div className="k">{k}</div>
      {na ? <div className="v na">Not available</div> : <div className="v">{typeof v === "string" ? <Roll text={v} /> : v}{unit && <span className="unit">{unit}</span>}</div>}
    </div>
  );
}

export function Kv({ k, v }: { k: ReactNode; v: ReactNode }) {
  return <div className="kv"><span className="k">{k}</span><span className="v">{v}</span></div>;
}

export function Notice({ children, info }: { children: ReactNode; info?: boolean }) {
  return <div className={`notice${info ? " info" : ""}`}>{children}</div>;
}

export function Grade({ grade, score }: { grade: string; score?: number }) {
  const cls = grade.startsWith("A") ? "" : grade === "B" || grade === "C" ? " mid" : " low";
  return <span className={`grade${cls}`} title={score !== undefined ? `${score} / 100` : undefined}>{grade}</span>;
}

export function Section({ title, right, children, className }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`glass pad ${className ?? ""}`}>
      <div className="between" style={{ marginBottom: 12 }}><h2 className="h2">{title}</h2>{right}</div>
      {children}
    </section>
  );
}

export function onOff(v: boolean | null | undefined): string {
  return v === null || v === undefined ? "—" : v ? "On" : "Off";
}

/**
 * A readout whose changed digits roll into place, like a drum counter on an instrument.
 * Only the characters that changed re-mount (and animate); screen readers get the plain text.
 */
export function Drum({ text }: { text: string }) {
  return (
    <span className="drum" aria-label={text}>
      {[...text].map((c, i) => <span key={`${i}:${c}`} className={/\d/.test(c) ? "drum-c" : "drum-s"} aria-hidden="true">{c}</span>)}
    </span>
  );
}
