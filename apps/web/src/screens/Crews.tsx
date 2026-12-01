/** Crews: fly with friends. Your crews, who's flying now, this week's crew route and the crew logbook. */
import { useEffect, useState } from "react";
import { useCloud } from "../data/cloud";
import { createCrew, getCrew, joinCrew, leaveCrew, listCrews, noteCrews, removeCrewMember, setCrewEvent, setCrewName, type CrewDetail, type CrewSummary } from "../data/crews";
import { settingsStore, useSettings } from "../data/store";
import { PHASE_LABEL } from "../data/derive";
import { Notice } from "../components/ui";

const GRADE_COLOR: Record<string, string> = { "A+": "#64D2FF", A: "#30D158", B: "#34C7A0", C: "#FFD60A", D: "#FF9F0A", F: "#FF453A" };
const ago = (t: number) => { const d = Math.round((Date.now() - t) / 60_000); return d < 60 ? `${d} min ago` : d < 1440 ? `${Math.round(d / 60)} h ago` : `${Math.round(d / 1440)} d ago`; };
const fl = (alt: number | null) => (alt === null ? "" : alt >= 10_000 ? `FL${Math.round(alt / 100)}` : `${Math.round(alt / 100) * 100} ft`);

export function CrewsScreen() {
  const c = useCloud();
  const s = useSettings();
  const [crews, setCrews] = useState<CrewSummary[] | null>(null);
  const [open, setOpen] = useState<string | null>(() => sessionStorage.getItem("gp.crew"));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [code, setCode] = useState(() => new URLSearchParams(location.hash.split("?")[1] ?? "").get("code") ?? "");

  const load = () => listCrews().then((l) => { setCrews(l); noteCrews(l.length); if (open && !l.some((x) => x.id === open)) setOpen(null); }, (e) => setErr(e.message));
  useEffect(() => { if (c.active) void load(); else setCrews(null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [c.active]);
  useEffect(() => { try { open ? sessionStorage.setItem("gp.crew", open) : sessionStorage.removeItem("gp.crew"); } catch { /* ignore */ } }, [open]);

  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await f(); await load(); } catch (e) { setErr((e as Error).message); } setBusy(false); };

  if (!c.active) return (
    <div className="stack">
      <h1 className="title">Crews</h1>
      <CrewIntro />
      <Notice info>Sign in to make or join a crew. It's free. <a href="#/account">Sign in</a></Notice>
    </div>
  );
  if (open) return <CrewView id={open} onBack={() => { setOpen(null); void load(); }} />;

  return (
    <div className="stack">
      <h1 className="title">Crews</h1>
      <CrewIntro />
      {err && <Notice>{err}</Notice>}
      {crews === null ? <div className="skeleton" style={{ height: 120 }} /> : crews.length > 0 && (
        <section className="crew-list">
          {crews.map((cr) => (
            <button key={cr.id} className="glass pad crew-tile" onClick={() => setOpen(cr.id)}>
              <span className="crew-badge" aria-hidden="true">{cr.name.slice(0, 2).toUpperCase()}</span>
              <span className="crew-tile-txt"><b>{cr.name}</b><small className="muted">{cr.members} pilot{cr.members === 1 ? "" : "s"}{cr.owner ? " · you own it" : ""}</small></span>
              {cr.flying > 0 && <span className="crew-flying"><i />{cr.flying} flying</span>}
            </button>
          ))}
        </section>
      )}
      <div className="crew-forms">
        <form className="glass pad stack" onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await joinCrew(code); setCode(""); setOpen(r.id); }); }}>
          <h2 className="h3" style={{ margin: 0 }}>Join a crew</h2>
          <label className="field" style={{ margin: 0 }}><span>Crew code</span><input className="input data" value={code} maxLength={8} placeholder="e.g. 5G54P6" autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} /></label>
          <button className="btn primary" disabled={busy || code.replace(/[^A-Z0-9]/gi, "").length !== 6}>Join</button>
        </form>
        <form className="glass pad stack" onSubmit={(e) => { e.preventDefault(); void run(async () => { const r = await createCrew(newName.trim()); setNewName(""); setOpen(r.id); }); }}>
          <h2 className="h3" style={{ margin: 0 }}>Start a crew</h2>
          <label className="field" style={{ margin: 0 }}><span>Crew name</span><input className="input" value={newName} maxLength={24} placeholder="e.g. Night Owls" onChange={(e) => setNewName(e.target.value)} /></label>
          <button className="btn" disabled={busy || newName.trim().length < 2}>Make the crew</button>
        </form>
      </div>
      <label className="glass pad between" style={{ gap: 12 }}>
        <span><b>Show me to my crews while I fly</b><br /><small className="muted">Your position, callsign, route, aircraft and phase, every 15 seconds while the sim is flying. Only your crewmates see it. Nothing is sent in the demo or when you're not in a crew.</small></span>
        <input className="switch" type="checkbox" checked={s.crewShare} onChange={(e) => settingsStore.set({ crewShare: e.target.checked })} />
      </label>
    </div>
  );
}

function CrewIntro() {
  return (
    <section className="glass strong pad crew-hero">
      <div className="eyebrow">Fly with friends</div>
      <h2 className="h2" style={{ margin: "6px 0 4px" }}>Your crew, live on the map</h2>
      <p className="muted" style={{ margin: 0 }}>Make a crew and send your friends its code. While you fly, you see each other on the Live map in gold. Every week your crew gets one route to fly, ranked by landing, and a shared logbook of everyone's flights.</p>
    </section>
  );
}

function CrewView({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<CrewDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [ev, setEv] = useState<{ dep: string; arr: string } | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const load = () => getCrew(id).then(setD, (e) => setErr(e.message));
  useEffect(() => { void load(); const t = setInterval(() => void load(), 15_000); return () => clearInterval(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await f(); await load(); } catch (e) { setErr((e as Error).message); } setBusy(false); };

  const invite = async () => {
    if (!d) return;
    const url = `${location.origin}${location.pathname}#/crews?code=${d.code}`;
    const text = `Fly with me in Glidepath. Join my crew "${d.name}" with code ${d.code}: ${url}`;
    try { if (navigator.share) { await navigator.share({ title: `Join ${d.name}`, text }); return; } } catch { /* fall back to copy */ }
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };

  if (!d) return <div className="stack"><button className="btn small" onClick={onBack}>← Crews</button>{err ? <Notice>{err}</Notice> : <div className="skeleton" style={{ height: 240 }} />}</div>;
  const flying = d.members.filter((m) => m.live);
  const me = d.members.find((m) => m.you);
  const daysLeft = Math.max(0, Math.ceil((d.event.endsAt - Date.now()) / 86_400_000));

  return (
    <div className="stack">
      <div className="between wrap">
        <button className="btn small" onClick={onBack}>← Crews</button>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn small" onClick={invite}>{copied ? "Invite copied" : "Invite friends"}</button>
        </div>
      </div>
      <section className="glass strong pad crew-hero">
        <div className="between wrap" style={{ gap: 12 }}>
          <div>
            <div className="eyebrow">Crew</div>
            <h1 className="h2" style={{ margin: "6px 0 2px" }}>{d.name}</h1>
            <p className="muted" style={{ margin: 0 }}>{d.members.length} pilot{d.members.length === 1 ? "" : "s"} · {d.stats.flightsThisWeek} flight{d.stats.flightsThisWeek === 1 ? "" : "s"} and {d.stats.hoursThisWeek} h this week</p>
          </div>
          <div className="crew-code"><small>Code</small><b className="data">{d.code}</b></div>
        </div>
      </section>
      {err && <Notice>{err}</Notice>}

      <section className="glass pad">
        <div className="between"><h2 className="h3" style={{ margin: 0 }}>Flying now</h2>{flying.length > 0 && <a className="btn small" href="#/map">See them on the map</a>}</div>
        {flying.length === 0 ? <p className="muted" style={{ margin: "8px 0 0" }}>Nobody in {d.name} is flying right now. When someone takes off, they show up here and on the Live map in gold.</p> : (
          <ul className="crew-live">
            {flying.map((m) => (
              <li key={m.name}>
                <span className="crew-flying"><i /></span>
                <span><b>{m.name}{m.you ? " (you)" : ""}</b> <span className="muted">{m.live!.info.callsign ?? ""}</span><br />
                  <small className="muted">{[m.live!.info.dep && m.live!.info.arr ? `${m.live!.info.dep} → ${m.live!.info.arr}` : null, m.live!.info.aircraft, m.live!.pos.onGround ? "on the ground" : fl(m.live!.pos.alt), m.live!.info.phase ? PHASE_LABEL[m.live!.info.phase as keyof typeof PHASE_LABEL] ?? null : null].filter(Boolean).join(" · ")}</small></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass pad">
        <div className="between wrap" style={{ gap: 8 }}>
          <div>
            <div className="eyebrow">This week's crew route · {daysLeft} day{daysLeft === 1 ? "" : "s"} left</div>
            <h2 className="h2 data" style={{ margin: "6px 0 2px" }}>{d.event.dep} → {d.event.arr}</h2>
            <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>{d.event.picked ? "Picked by the crew's owner." : "Suggested by Glidepath."} Fly it any time this week; your best landing counts.</p>
          </div>
          {d.owner && !ev && <button className="btn small" onClick={() => setEv({ dep: d.event.dep, arr: d.event.arr })}>Change route</button>}
        </div>
        {ev && (
          <form className="row wrap" style={{ gap: 8, marginTop: 12, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await setCrewEvent(id, ev.dep, ev.arr); setEv(null); }); }}>
            <label className="field" style={{ margin: 0, width: 110 }}><span>From</span><input className="input data" maxLength={4} value={ev.dep} onChange={(e) => setEv({ ...ev, dep: e.target.value.toUpperCase() })} /></label>
            <label className="field" style={{ margin: 0, width: 110 }}><span>To</span><input className="input data" maxLength={4} value={ev.arr} onChange={(e) => setEv({ ...ev, arr: e.target.value.toUpperCase() })} /></label>
            <button className="btn primary small" disabled={busy}>Save</button>
            <button type="button" className="btn small" onClick={() => setEv(null)}>Cancel</button>
          </form>
        )}
        {d.event.board.length === 0 ? <p className="muted" style={{ margin: "12px 0 0" }}>No landings on this route yet this week. Be the first.</p> : (
          <ol className="board" style={{ marginTop: 12 }}>
            {d.event.board.map((e, i) => (
              <li key={`${e.pilot}-${i}`} className={e.you ? "you" : ""}>
                <span className={`pos data${i < 3 ? ` p${i + 1}` : ""}`}>{i + 1}</span>
                <span className="who"><b>{e.pilot}{e.you ? " (you)" : ""}</b><small className="muted">{[e.aircraft, ago(e.at)].filter(Boolean).join(" · ")}</small></span>
                <span className="fpm data">{e.fpm != null ? `${e.fpm} fpm` : "—"}</span>
                <span className="grade" style={{ background: GRADE_COLOR[e.grade ?? ""] ?? "#8E9AAF" }}>{e.grade ?? "?"}</span>
                <span className="score data">{e.score}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="glass pad">
        <h2 className="h3" style={{ margin: 0 }}>Crew logbook</h2>
        {d.logbook.length === 0 ? <p className="muted" style={{ margin: "8px 0 0" }}>Flights crewmates complete (with their account signed in) show up here.</p> : (
          <ul className="crew-log">
            {d.logbook.map((f, i) => (
              <li key={i}>
                <span className="data crew-route">{f.dep ?? "?"} → {f.arr ?? "?"}</span>
                <span><b>{f.pilot}{f.you ? " (you)" : ""}</b><small className="muted"> {[f.callsign, f.aircraft, f.minutes ? `${Math.floor(f.minutes / 60)}h ${String(f.minutes % 60).padStart(2, "0")}` : null, ago(f.at)].filter(Boolean).join(" · ")}</small></span>
                {f.grade && <span className="grade" style={{ background: GRADE_COLOR[f.grade] ?? "#8E9AAF" }}>{f.grade}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass pad">
        <h2 className="h3" style={{ margin: 0 }}>Pilots</h2>
        <ul className="crew-members">
          {d.members.map((m, i) => (
            <li key={i}>
              <span className="crew-badge small" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
              <span style={{ flex: 1 }}><b>{m.name}</b>{m.you ? " (you)" : ""}{m.owner ? <small className="muted"> · owner</small> : null}</span>
              {m.you && rename === null && <button className="btn small" onClick={() => setRename(m.name)}>Rename</button>}
              {d.owner && !m.you && m.ref && <button className="btn small" disabled={busy} onClick={() => { if (confirm(`Remove ${m.name} from ${d.name}?`)) void run(() => removeCrewMember(id, m.ref!)); }}>Remove</button>}
            </li>
          ))}
        </ul>
        {rename !== null && me && (
          <form className="row wrap" style={{ gap: 8, marginTop: 10, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await setCrewName(id, rename.trim()); setRename(null); }); }}>
            <label className="field" style={{ margin: 0, flex: "1 1 200px" }}><span>Your name in this crew</span><input className="input" maxLength={24} value={rename} onChange={(e) => setRename(e.target.value)} /></label>
            <button className="btn primary small" disabled={busy || rename.trim().length < 2}>Save</button>
            <button type="button" className="btn small" onClick={() => setRename(null)}>Cancel</button>
          </form>
        )}
        <div style={{ marginTop: 14 }}>
          <button className="btn small" disabled={busy} onClick={() => { if (confirm(`Leave ${d.name}?${d.owner && d.members.length > 1 ? " The next pilot who joined becomes the owner." : d.members.length === 1 ? " You're the last pilot, so the crew is deleted." : ""}`)) void run(async () => { await leaveCrew(id); onBack(); }); }}>Leave crew</button>
        </div>
      </section>
    </div>
  );
}
