/**
 * Second seat: the captain invites a friend to be their First Officer. The friend opens a link on
 * their own phone or tablet (any network, no account), sees the flight live and flies the cockpit
 * controls: autopilot, lights, gear, flaps and the parking brake. The captain keeps the engines,
 * pause, the camera, the plan, the settings and the logbook, and can end it any time (it also ends
 * by itself after 12 hours). The Bridge enforces all of this with a separate, limited key.
 */
import { useEffect, useState } from "react";
import { activeBridge } from "../data/bridge";
import { SITE } from "../data/cloud";
import { settingsStore, useApp, useSettings } from "../data/store";
import { connectFromSettings } from "../App";

interface SeatState { active: boolean; until: number | null; connected: number; bid: string; online: boolean }
const PREV = "glidepath.foPrev";

export function SecondSeatCard() {
  const mode = useApp((st) => st.mode);
  const fo = useSettings().foSeat;
  const b = mode === "bridge" ? activeBridge() : null;
  const [st, setSt] = useState<SeatState | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!b || fo) return;
    let on = true;
    const load = () => b.get<SeatState>("/api/seat").then((s) => { if (on) setSt(s); }).catch(() => { if (on) setSt(null); });
    load(); const t = setInterval(load, 8000);
    return () => { on = false; clearInterval(t); };
  }, [b, fo]);
  if (!b || fo) return null;
  if (!st) return null; // an older Bridge without Second seat

  const invite = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await b.post<{ token: string; bid: string; until: number; online: boolean }>("/api/seat/invite", {});
      const url = `${SITE}/app/#/fo?b=${encodeURIComponent(r.bid)}&t=${encodeURIComponent(r.token)}`;
      setLink(url); setSt({ ...st, active: true, until: r.until });
      if (!r.online) setMsg("Your PC's online link isn't connected yet, so your First Officer can't join until it is. Check the Bridge has internet.");
      await share(url);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const share = async (url: string) => {
    try { if (navigator.share) { await navigator.share({ title: "Be my First Officer", text: "Join my flight as First Officer on Glidepath: you'll see everything live and can fly the autopilot, lights, gear and flaps.", url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };
  const end = async () => { setBusy(true); try { await b.post("/api/seat/end", {}); setSt({ ...st, active: false, connected: 0 }); setLink(null); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } setBusy(false); };
  const left = st.until ? Math.max(0, Math.round((st.until - Date.now()) / 3600_000)) : 0;

  return (
    <section className="glass rc-card seat-card">
      <div className="between">
        <h2 className="h2" style={{ margin: 0 }}>👨‍✈️ Second seat</h2>
        {st.active && <span className={`seat-pill${st.connected ? " on" : ""}`}>{st.connected ? `${st.connected} First Officer${st.connected > 1 ? "s" : ""} on board` : "Waiting for your FO"}</span>}
      </div>
      <p className="muted small" style={{ margin: "6px 0 12px" }}>
        Invite a friend to fly with you as First Officer from their own phone or tablet, from anywhere and with no account. They see the flight live and can work the autopilot, lights, gear, flaps and parking brake. You keep the engines, pause, camera, plan and settings.
      </p>
      {!st.active ? (
        <button className={`btn primary${busy ? " busy" : ""}`} disabled={busy} onClick={invite}>{busy ? "Creating…" : "Invite a First Officer"}</button>
      ) : (
        <div className="row wrap">
          {link && <button className={`btn primary${copied ? " ok" : ""}`} onClick={() => void share(link)}>{copied ? "✓ Copied" : "Send the link again"}</button>}
          {!link && <button className="btn" disabled={busy} onClick={invite}>New invite link</button>}
          <button className="btn" disabled={busy} onClick={end}>End Second seat</button>
          <span className="faint small">Ends by itself in about {left} h.</span>
        </div>
      )}
      {msg && <p className="pair-msg">{msg}</p>}
    </section>
  );
}

/** Opening the invite link (#/fo?b=…&t=…): join that flight, keeping this device's own setup to restore later. */
export function joinSeatFromHash(): boolean {
  const h = location.hash; if (!h.startsWith("#/fo")) return false;
  const q = new URLSearchParams(h.split("?")[1] ?? "");
  const bid = q.get("b") ?? "", t = q.get("t") ?? "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(bid) || t.length < 20) { location.hash = "#/home"; return false; }
  const s = settingsStore.get();
  try { if (!s.foSeat) localStorage.setItem(PREV, JSON.stringify({ token: s.token, pcRelay: s.pcRelay ?? null, bridgeUrl: s.bridgeUrl })); localStorage.setItem("glidepath.welcomed", "1"); } catch { /* private mode */ }
  settingsStore.set({ token: t, pcRelay: bid, bridgeUrl: "", foSeat: true });
  history.replaceState(history.state, "", `${location.pathname}${location.search}#/remote`);
  connectFromSettings();
  return true;
}

export function leaveSeat(): void {
  let prev: { token?: string; pcRelay?: string | null; bridgeUrl?: string } = {};
  try { prev = JSON.parse(localStorage.getItem(PREV) ?? "{}"); localStorage.removeItem(PREV); } catch { /* ignore */ }
  settingsStore.set({ token: prev.token ?? "", pcRelay: prev.pcRelay ?? null, bridgeUrl: prev.bridgeUrl ?? "", foSeat: false });
  connectFromSettings();
  location.hash = "#/home";
}

/** On the First Officer's device: who they are flying with, and the way out. */
export function FoBanner() {
  const fo = useSettings().foSeat;
  const conn = useApp((st) => st.conn);
  const flight = useApp((st) => st.flight);
  if (!fo) return null;
  const who = [flight?.plan?.callsign ?? flight?.callsign, flight?.departureIcao && flight?.plan?.destination?.icao ? `${flight.departureIcao} → ${flight.plan.destination.icao}` : null].filter(Boolean).join(" · ");
  return (
    <div className="fo-banner glass strong" role="status">
      <span className="fo-badge">FO</span>
      <div className="fo-t">
        <b>You're the First Officer{who ? ` on ${who}` : ""}</b>
        <span>{conn === "live" ? "Autopilot, lights, gear, flaps and parking brake are yours. The captain keeps engines, pause and the camera." : "Connecting to the captain's flight…"}</span>
      </div>
      <button className="btn small" onClick={leaveSeat}>Leave</button>
    </div>
  );
}
