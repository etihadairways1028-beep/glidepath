/**
 * Briefing: your flight's paperwork, like the airline crew room.
 *  - OFP: the full SimBrief operational flight plan, which you can write on with Apple Pencil.
 *  - Loadsheet: an airline-style final loadsheet from your SimBrief weights.
 *  - Fuel receipt: what your aircraft actually took on in the sim (only when fuel was loaded).
 * The OFP is kept on this device, so it still opens with no internet.
 */
import { useEffect, useState } from "react";
import { InkPage } from "../components/Ink";
import { Notice } from "../components/ui";
import { SaveForMsfs } from "../components/SaveForMsfs";
import { publicGet } from "../data/cloud";
import { fuel, useLive } from "../data/derive";
import { useFuelRecord } from "../data/fuelReceipt";
import { useApp, useSettings } from "../data/store";

type Ofp = { ofpId: string; text: string; at: number };
const OFP_KEY = "gp.ofp";
const readOfp = (): Ofp | null => { try { return JSON.parse(localStorage.getItem(OFP_KEY) || "null") as Ofp | null; } catch { return null; } };

function useOfp(user: string) {
  const [ofp, setOfp] = useState<Ofp | null>(readOfp);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fetchIt = async () => {
    if (!user) return;
    setBusy(true); setErr(null);
    try {
      const j = await publicGet<{ ofpId: string; text: string }>(`/simbrief/ofp?user=${encodeURIComponent(user)}`);
      const o = { ...j, at: Date.now() };
      setOfp(o);
      try { localStorage.setItem(OFP_KEY, JSON.stringify(o)); } catch { /* too big for storage: keep it for now */ }
    } catch (e) { setErr((e as Error).message || "Couldn't get your OFP."); }
    setBusy(false);
  };
  useEffect(() => { void fetchIt(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ofp, err, busy, refresh: fetchIt };
}

function OfpTab() {
  const { simbriefUser } = useSettings();
  const { ofp, err, busy, refresh } = useOfp(simbriefUser.trim());
  if (!simbriefUser.trim()) {
    return <Notice>Add your SimBrief username in <a href="#/settings">Settings</a> to see your OFP here.</Notice>;
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="between">
        <span className="faint" style={{ fontSize: 13 }}>{ofp ? `OFP ${ofp.ofpId || ""} · fetched ${new Date(ofp.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : busy ? "Getting your OFP from SimBrief…" : ""}</span>
        <button className="btn small" onClick={() => void refresh()} disabled={busy}>{busy ? "Updating…" : "Get latest OFP"}</button>
      </div>
      {err && <Notice>{err}{ofp ? " Showing the copy saved on this device." : ""}</Notice>}
      {ofp && (
        <InkPage storeKey={`ofp-${ofp.ofpId || "latest"}`} width={760} className="ofp-ink">
          <div className="ofp-paper">
            {ofp.text.split("\f").map((pg, i) => (
              <pre key={i} className="ofp-page">{pg.replace(/^\n+|\n+$/g, "")}</pre>
            ))}
          </div>
        </InkPage>
      )}
    </div>
  );
}

const pad = (s: string, n: number) => s.length >= n ? s : s + " ".repeat(n - s.length);
const lpad = (s: string, n: number) => s.length >= n ? s : " ".repeat(n - s.length) + s;

function LoadsheetTab() {
  const L = useLive();
  const { fuelUnit } = useSettings();
  const p = L.plan;
  if (!p) return <Notice>Load a SimBrief plan to see your loadsheet.</Notice>;
  if (p.zfwKg == null && p.towKg == null) return <Notice>This plan has no weights. Plans from SimBrief include them; plans from the sim don't.</Notice>;
  const u = fuelUnit, f = (kg: number | null | undefined) => kg == null ? "----" : Math.round(u === "lb" ? kg * 2.20462 : kg).toString();
  const d = new Date();
  const date = `${String(d.getUTCDate()).padStart(2, "0")}${d.toLocaleString("en", { month: "short", timeZone: "UTC" }).toUpperCase()}${String(d.getUTCFullYear()).slice(2)}`;
  const tof = p.fuelTakeoffKg ?? (p.fuelRampKg != null && p.fuelTaxiKg != null ? p.fuelRampKg - p.fuelTaxiKg : null);
  const lines = [
    "LOADSHEET               FINAL",
    `${pad(`${p.flightNumber ?? p.callsign ?? "----"}/${date}`, 18)}${p.origin.icao} ${p.destination.icao}`,
    `${pad(p.aircraftIcao ?? "----", 8)}${p.registration ?? ""}`,
    "",
    `ALL WEIGHTS IN ${u.toUpperCase()}`,
    "",
    `PAX          ${lpad(p.paxCount == null ? "---" : String(p.paxCount), 8)}`,
    `PAYLOAD      ${lpad(f(p.payloadKg), 8)}`,
    `ZERO FUEL WT ${lpad(f(p.zfwKg), 8)}`,
    `TAKE OFF FUEL${lpad(f(tof), 8)}`,
    `TAKE OFF WT  ${lpad(f(p.towKg), 8)}`,
    `TRIP FUEL    ${lpad(f(p.fuelBurnKg), 8)}`,
    `LANDING WT   ${lpad(f(p.ldwKg), 8)}`,
    "",
    `BLOCK FUEL   ${lpad(f(p.fuelRampKg), 8)}`,
    `TAXI         ${lpad(f(p.fuelTaxiKg), 8)}`,
    `CONTINGENCY  ${lpad(f(p.fuelContKg), 8)}`,
    `ALTERNATE    ${lpad(f(p.fuelAltnKg), 8)}`,
    `FINAL RESERVE${lpad(f(p.fuelReserveKg), 8)}`,
    `EXTRA        ${lpad(f(p.fuelExtraKg), 8)}`,
    "",
    "PREPARED BY GLIDEPATH FROM YOUR SIMBRIEF OFP",
    "LMC NIL",
  ];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <pre className="doc-paper loadsheet">{lines.join("\n")}</pre>
      <p className="faint" style={{ fontSize: 13, margin: 0 }}>Built from your SimBrief plan. Check weights against your aircraft's limits before flight.</p>
    </div>
  );
}

function ReceiptTab() {
  const r = useFuelRecord();
  const { fuelUnit } = useSettings();
  const L = useLive();
  const status = useApp((s) => s.status);
  if (!r) {
    return (
      <Notice info>
        No fuel loaded yet on this flight. Load fuel in the sim (GSX, your aircraft's EFB or the fuel menu) while parked with the engines off, and your receipt appears here with the exact amount. It closes when an engine starts.
      </Notice>
    );
  }
  const up = r.afterKg - r.beforeKg;
  const litres = up / 0.8;
  const planned = L.plan?.fuelRampKg ?? null;
  const diff = planned != null ? r.afterKg - planned : null;
  const d = new Date(r.at);
  const ac = status?.aircraft;
  const no = `GP-${r.flightId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="doc-paper receipt">
        <div className="rc-head"><b>FUEL DELIVERY RECEIPT</b><span>{no}</span></div>
        <div className="rc-row"><span>Airport</span><b>{r.icao ?? L.plan?.origin.icao ?? "----"}</b></div>
        <div className="rc-row"><span>Date (UTC)</span><b>{d.toISOString().slice(0, 10)} {d.toISOString().slice(11, 16)}Z</b></div>
        <div className="rc-row"><span>Aircraft</span><b>{[ac?.registration, ac?.icaoType ?? L.plan?.aircraftIcao].filter(Boolean).join(" · ") || "----"}</b></div>
        <div className="rc-row"><span>Flight</span><b>{L.plan?.flightNumber ?? L.plan?.callsign ?? "----"}</b></div>
        <hr />
        <div className="rc-row"><span>Fuel on board before</span><b>{fuel(r.beforeKg, fuelUnit)}</b></div>
        <div className="rc-row"><span>Fuel on board after</span><b>{fuel(r.afterKg, fuelUnit)}</b></div>
        <div className="rc-row big"><span>Uplift</span><b>{fuel(up, fuelUnit)}</b></div>
        <div className="rc-row"><span>Volume (at 0.8 kg/L)</span><b>{Math.round(litres).toLocaleString()} L · {Math.round(litres / 3.785).toLocaleString()} US gal</b></div>
        {planned != null && <div className="rc-row"><span>Planned block fuel</span><b>{fuel(planned, fuelUnit)}{diff != null && Math.abs(diff) >= 50 ? ` (${diff > 0 ? "+" : "−"}${fuel(Math.abs(diff), fuelUnit)})` : " ✓"}</b></div>}
        <hr />
        <div className="rc-foot">{r.done ? "Closed at engine start." : "Open: more fuel loaded now is added."} Measured from your aircraft's fuel gauges in the sim.</div>
      </div>
    </div>
  );
}

export function BriefingScreen() {
  const [tab, setTab] = useState<"ofp" | "load" | "fuel">(() => (location.hash.includes("tab=fuel") ? "fuel" : location.hash.includes("tab=load") ? "load" : "ofp"));
  const L = useLive();
  return (
    <div className="stack">
      <div className="between wrap" style={{ gap: 12 }}>
        <h1 className="title" style={{ margin: 0 }}>Briefing{L.plan ? <span className="muted" style={{ fontWeight: 600 }}> · {L.plan.origin.icao}–{L.plan.destination.icao}</span> : null}</h1>
        <div className="seg" role="tablist" aria-label="Briefing documents">
          <button role="tab" aria-selected={tab === "ofp"} className={tab === "ofp" ? "on" : ""} onClick={() => setTab("ofp")}>OFP</button>
          <button role="tab" aria-selected={tab === "load"} className={tab === "load" ? "on" : ""} onClick={() => setTab("load")}>Loadsheet</button>
          <button role="tab" aria-selected={tab === "fuel"} className={tab === "fuel" ? "on" : ""} onClick={() => setTab("fuel")}>Fuel receipt</button>
        </div>
      </div>
      {L.plan && <SaveForMsfs plan={L.plan} />}
      {tab === "ofp" ? <OfpTab /> : tab === "load" ? <LoadsheetTab /> : <ReceiptTab />}
    </div>
  );
}
