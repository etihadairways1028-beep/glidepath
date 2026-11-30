/**
 * Checklists: simplified normal checklists for sim flying, Airbus or Boeing
 * style. The one for the current phase opens by itself. Items the simulator
 * reports (parking brake, beacon, strobes, landing lights, gear, flaps) tick
 * themselves from live data and say so; everything else you tick by tapping.
 * These are written for Glidepath, not copied from any manufacturer's manual.
 */
import { useEffect, useMemo, useState } from "react";
import { useLive } from "../data/derive";
import { familyFor, KEY, lists, load, type Family, type List, type Ticks } from "../data/checklists";

export function ChecklistsScreen() {
  const L = useLive();
  const saved = useMemo(load, []);
  const guess = familyFor(L.flight?.aircraft?.icaoType ?? L.plan?.aircraftIcao ?? L.flight?.aircraft?.title);
  const [family, setFamily] = useState<Family>(guess ?? saved.family);
  const flightId = L.flight?.id ?? null;
  // A new flight starts with clean checklists.
  const [ticks, setTicks] = useState<Ticks>(saved.flight === flightId ? saved.ticks : {});
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ family, ticks, flight: flightId })); } catch { /* private mode */ } }, [family, ticks, flightId]);
  useEffect(() => { if (saved.flight !== flightId) setTicks({}); }, [flightId]);
  useEffect(() => {
    const re = () => { const n = load(); if (n.flight === flightId) setTicks(n.ticks); };
    window.addEventListener("gp-checklists", re); return () => window.removeEventListener("gp-checklists", re);
  }, [flightId]);

  const all = useMemo(() => lists(family), [family]);
  const current = L.frame ? all.find((l) => l.phases.includes(L.phase))?.id ?? null : null;
  const [open, setOpen] = useState<string | null>(null);
  const shown = open ?? current ?? all[0]!.id;

  const status = (l: List) => {
    let done = 0;
    for (const [i, it] of l.items.entries()) {
      const a = it.auto && L.frame ? it.auto(L.frame) : null;
      if (ticks[`${l.id}:${i}`] || a === true) done++;
    }
    return done;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="title">Checklists</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>Simplified for sim flying. Your aircraft's own checklist comes first.</p>
        </div>
        <div className="seg" role="group" aria-label="Aircraft style">
          <button className={family === "airbus" ? "on" : ""} onClick={() => setFamily("airbus")}>Airbus</button>
          <button className={family === "boeing" ? "on" : ""} onClick={() => setFamily("boeing")}>Boeing</button>
        </div>
      </div>
      <div className="cl-layout">
        <nav className="glass cl-index" aria-label="Checklists">
          {all.map((l) => {
            const d = status(l);
            const full = d === l.items.length;
            return (
              <button key={l.id} className={`cl-link${shown === l.id ? " on" : ""}${full ? " full" : ""}`} onClick={() => setOpen(l.id)}>
                <span className="cl-ring" style={{ ["--p" as string]: `${(d / l.items.length) * 100}%` }}>{full ? "✓" : ""}</span>
                <span className="cl-name">{l.title}{current === l.id && <em className="cl-now">Now</em>}</span>
                <span className="cl-count">{d}/{l.items.length}</span>
              </button>
            );
          })}
          <button className="btn" style={{ marginTop: 10 }} onClick={() => setTicks({})}>Reset all</button>
        </nav>
        {all.filter((l) => l.id === shown).map((l) => (
          <section key={l.id} className="glass strong cl-card page-enter">
            <div className="between">
              <div><h2 className="h2" style={{ margin: 0 }}>{l.title}</h2><span className="faint" style={{ fontSize: 13 }}>{l.when}</span></div>
              <ClRing done={status(l)} total={l.items.length} />
            </div>
            {status(l) === l.items.length && (() => {
              const i = all.findIndex((x) => x.id === l.id);
              const nx = all[i + 1];
              return (
                <div className="cl-done" role="status">
                  <span className="cl-done-ic" aria-hidden="true">✓</span>
                  <div><b>Checklist complete</b><span>{nx ? `Next up: ${nx.title}` : "That's every checklist for this flight."}</span></div>
                  {nx && <button className="btn primary small" onClick={() => setOpen(nx.id)}>Next checklist</button>}
                </div>
              );
            })()}
            <ol className="cl-items">
              {l.items.map((it, i) => {
                const k = `${l.id}:${i}`;
                const a = it.auto && L.frame ? it.auto(L.frame) : null;
                const on = !!ticks[k] || a === true;
                return (
                  <li key={k} className={on ? "on" : ""}>
                    <button onClick={() => setTicks((t) => ({ ...t, [k]: !t[k] }))} aria-pressed={on}>
                      <span className="cl-box">{on ? "✓" : ""}</span>
                      <span className="cl-text">{it.text}</span>
                      <span className="cl-dots" />
                      <span className="cl-val">{it.value}</span>
                    </button>
                    {it.auto && L.frame && a !== null && <span className={`cl-sim${a ? " ok" : ""}`}>{a ? "Sim says done" : "Sim says not yet"}</span>}
                  </li>
                );
              })}
            </ol>
            {L.isDemo && <p className="faint" style={{ fontSize: 12.5, margin: "10px 0 0" }}>Demo flight: the "sim says" ticks come from synthetic data.</p>}
          </section>
        ))}
      </div>
    </>
  );
}

/** How far through this checklist: a ring that fills as you tick. */
function ClRing({ done, total }: { done: number; total: number }) {
  const r = 26, c = 2 * Math.PI * r, p = total ? done / total : 0;
  return (
    <span className={`cl-bigring${p === 1 ? " full" : ""}`} role="img" aria-label={`${done} of ${total} done`}>
      <svg viewBox="0 0 64 64">
        <defs><linearGradient id="clg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#64D2FF" /><stop offset="1" stopColor="#30D158" /></linearGradient></defs>
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="url(#clg)" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 32 32)" className="clr-arc" />
      </svg>
      <b className="data">{done}<small>/{total}</small></b>
    </span>
  );
}
