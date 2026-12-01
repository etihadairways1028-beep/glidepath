/** Crews: fly with friends. Your crews, who's flying now, this week's crew route and the crew logbook. */
import { useEffect, useRef, useState } from "react";
import { useCloud } from "../data/cloud";
import { createCrew, crewChat, endAirline, getCrew, sendCrewMessage, setAirline, setRoute, unsendCrewMessage, type CrewMessage, joinCrew, leaveCrew, listCrews, noteCrews, removeCrewMember, setCrewEvent, setCrewName, type CrewDetail, type CrewSummary } from "../data/crews";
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
  const [tab, setTab] = useState<"crew" | "chat" | "airline">(() => (sessionStorage.getItem("gp.crewTab") as "crew") || "crew");
  useEffect(() => { try { sessionStorage.setItem("gp.crewTab", tab); } catch { /* ignore */ } }, [tab]);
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

      <div className="seg crew-tabs" role="tablist">
        {([["crew", "Crew"], ["chat", "Chat"], ["airline", d.airline ? `${d.airline.code} airline` : "Airline"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === "chat" ? <CrewChat id={id} /> : tab === "airline" ? <AirlinePanel d={d} busy={busy} run={run} /> : <>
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
      </>}
    </div>
  );
}

function CrewChat({ id }: { id: string }) {
  const [msgs, setMsgs] = useState<CrewMessage[] | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = () => crewChat(id).then((m) => { setMsgs(m); setErr(null); }, (e) => setErr(e.message));
  useEffect(() => { void load(); const t = setInterval(() => { if (!document.hidden) void load(); }, 6000); return () => clearInterval(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs?.length]);
  const send = async () => {
    const b = text.trim(); if (!b) return;
    setBusy(true);
    try { await sendCrewMessage(id, b); setText(""); await load(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const time = (t: number) => { const d = new Date(t); return Date.now() - t < 86_400_000 ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" }); };
  return (
    <section className="glass pad crew-chat">
      <div className="crew-msgs">
        {msgs === null ? <div className="skeleton" style={{ height: 160 }} /> : msgs.length === 0 ? <p className="muted" style={{ margin: 0 }}>No messages yet. Say hello, or ask who's flying tonight.</p> :
          msgs.map((m) => (
            <div key={m.id} className={`crew-msg${m.you ? " you" : ""}`}>
              {!m.you && <b>{m.name}</b>}
              <p>{m.body}</p>
              <small className="muted">{time(m.at)}{m.mine && <button className="linkish" onClick={() => { if (confirm("Delete this message for everyone?")) void unsendCrewMessage(id, m.id).then(load, (e) => setErr(e.message)); }}>Delete</button>}</small>
            </div>
          ))}
        <div ref={end} />
      </div>
      {err && <Notice>{err}</Notice>}
      <form className="crew-send" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input className="input" value={text} maxLength={400} placeholder="Message your crew" onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" disabled={busy || !text.trim()}>Send</button>
      </form>
      <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>Only your crew sees these. Messages are kept for 30 days.</p>
    </section>
  );
}

function AirlinePanel({ d, busy, run }: { d: CrewDetail; busy: boolean; run: (f: () => Promise<unknown>) => Promise<void> }) {
  const a = d.airline;
  const [code, setCode] = useState(a?.code ?? "");
  const [hub, setHub] = useState(a?.hub ?? "");
  const [dep, setDep] = useState(a?.hub ?? ""); const [arr, setArr] = useState("");
  if (!a) return (
    <section className="glass pad stack">
      <div className="eyebrow">Virtual airline</div>
      <h2 className="h2" style={{ margin: 0 }}>Run {d.name} as an airline</h2>
      <p className="muted" style={{ margin: 0 }}>Give it a three-letter code and a hub, then add the routes your airline flies. Every flight a pilot flies on those routes (either way round) counts toward their rank, from Cadet to Captain and Chief Pilot.</p>
      {d.owner ? (
        <form className="row wrap" style={{ gap: 10, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void run(() => setAirline(d.id, code, hub)); }}>
          <label className="field" style={{ margin: 0, width: 120 }}><span>Airline code</span><input className="input data" maxLength={3} value={code} placeholder="GLX" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></label>
          <label className="field" style={{ margin: 0, width: 120 }}><span>Hub (optional)</span><input className="input data" maxLength={4} value={hub} placeholder="OMDB" onChange={(e) => setHub(e.target.value.toUpperCase())} /></label>
          <button className="btn primary" disabled={busy || code.length !== 3}>Start the airline</button>
        </form>
      ) : <p className="muted" style={{ margin: 0 }}>The crew's owner can turn this on.</p>}
    </section>
  );
  return (
    <>
      <section className="glass strong pad">
        <div className="between wrap" style={{ gap: 10 }}>
          <div><div className="eyebrow">Virtual airline</div><h2 className="h2" style={{ margin: "6px 0 2px" }}><span className="data">{a.code}</span> · {d.name}</h2>
            <p className="muted" style={{ margin: 0 }}>{a.hub ? `Hub ${a.hub} · ` : ""}{a.routes.length} route{a.routes.length === 1 ? "" : "s"} · {a.totalFlights} airline flight{a.totalFlights === 1 ? "" : "s"}</p></div>
          <p className="muted" style={{ margin: 0, fontSize: 13, maxWidth: 360 }}>File your SimBrief flights with the callsign {a.code} and a flight number, like {a.code}123.</p>
        </div>
      </section>
      <section className="glass pad">
        <h2 className="h3" style={{ margin: 0 }}>Pilots and ranks</h2>
        <ol className="board" style={{ marginTop: 12 }}>
          {a.roster.map((r, i) => (
            <li key={i} className={r.you ? "you" : ""}>
              <span className={`pos data${i < 3 && r.flights ? ` p${i + 1}` : ""}`}>{i + 1}</span>
              <span className="who"><b>{r.name}{r.you ? " (you)" : ""}</b><small className="muted">{r.rank}{r.next ? ` · ${r.toNext} more to ${r.next}` : ""}</small></span>
              <span className="fpm data">{r.hours} h</span>
              <span className="score data">{r.flights}</span>
            </li>
          ))}
        </ol>
        <p className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>Flights on the airline's routes since each pilot joined. Ranks: Cadet, Second Officer (5), First Officer (15), Senior First Officer (35), Captain (60), Senior Captain (100), Chief Pilot (200).</p>
      </section>
      <section className="glass pad">
        <h2 className="h3" style={{ margin: 0 }}>Route network</h2>
        {a.routes.length === 0 ? <p className="muted" style={{ margin: "8px 0 0" }}>No routes yet.{d.owner ? " Add the first one below." : ""}</p> : (
          <ul className="crew-routes">
            {a.routes.map((r) => <li key={`${r.dep}-${r.arr}`}><span className="data">{r.dep} ⇄ {r.arr}</span>{d.owner && <button className="btn small" disabled={busy} onClick={() => void run(() => setRoute(d.id, r.dep, r.arr, true))}>Remove</button>}</li>)}
          </ul>
        )}
        {d.owner && (
          <form className="row wrap" style={{ gap: 8, marginTop: 12, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await setRoute(d.id, dep, arr); setArr(""); }); }}>
            <label className="field" style={{ margin: 0, width: 110 }}><span>From</span><input className="input data" maxLength={4} value={dep} onChange={(e) => setDep(e.target.value.toUpperCase())} /></label>
            <label className="field" style={{ margin: 0, width: 110 }}><span>To</span><input className="input data" maxLength={4} value={arr} onChange={(e) => setArr(e.target.value.toUpperCase())} /></label>
            <button className="btn primary small" disabled={busy || dep.length < 3 || arr.length < 3}>Add route</button>
          </form>
        )}
      </section>
      {d.owner && (
        <section className="glass pad between wrap" style={{ gap: 10 }}>
          <form className="row wrap" style={{ gap: 8, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void run(() => setAirline(d.id, code, hub)); }}>
            <label className="field" style={{ margin: 0, width: 110 }}><span>Code</span><input className="input data" maxLength={3} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} /></label>
            <label className="field" style={{ margin: 0, width: 110 }}><span>Hub</span><input className="input data" maxLength={4} value={hub} onChange={(e) => setHub(e.target.value.toUpperCase())} /></label>
            <button className="btn small" disabled={busy || code.length !== 3}>Save</button>
          </form>
          <button className="btn small" disabled={busy} onClick={() => { if (confirm(`Stop running ${d.name} as an airline? The routes are removed; flights stay in everyone's logbook.`)) void run(() => endAirline(d.id)); }}>Stop the airline</button>
        </section>
      )}
    </>
  );
}
