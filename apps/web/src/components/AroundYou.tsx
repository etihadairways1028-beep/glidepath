import { useMemo, useRef, useState } from "react";
import type { PlacedController } from "../data/networks";
import { NETWORK_LABEL, type NetworkPilot } from "../data/external";

/**
 * Who else is out there, from the live networks you've switched on (never made up):
 * how many are online, who's flying near you, who shares your departure or destination,
 * and which controller covers your airspace.
 */
const R = 3440.065;
function nm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLon = (b.lon - a.lon) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const altLabel = (ft: number) => (ft >= 18000 ? `FL${String(Math.round(ft / 100)).padStart(3, "0")}` : `${(Math.round(ft / 100) * 100).toLocaleString()} ft`);
const airborne = (p: NetworkPilot) => p.gsKt >= 45 || p.altFt >= 15000;

export function AroundYou(props: {
  focus?: boolean;
  traffic: NetworkPilot[];
  controllers: number;
  atc: PlacedController[];
  me: { lat: number; lon: number } | null;
  meOnGround: boolean;
  dep: string | null; arr: string | null;
  networks: string[];
  status: "ok" | "loading" | "error";
  error: string | null;
  onPick: (p: NetworkPilot) => void;
  onOpenLayers: () => void;
}) {
  const { focus, traffic, controllers, atc, me, meOnGround, dep, arr, networks, status, error, onPick, onOpenLayers } = props;
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("glidepath.aroundOpen") !== "0"; } catch { return true; } });
  const [userOpened, setUserOpened] = useState(false);
  const [userClosed, setUserClosed] = useState(false);
  const toggle = () => {
    if (props.focus) { if (shownRef.current) { setUserClosed(true); setUserOpened(false); } else { setUserOpened(true); setUserClosed(false); } return; }
    setOpen((o) => { try { localStorage.setItem("glidepath.aroundOpen", o ? "0" : "1"); } catch { /* private mode */ } return !o; });
  };
  const shownRef = useRef(false);

  const v = useMemo(() => {
    const people = traffic.filter((p) => p.network !== "sim");
    const near = me ? people.filter(airborne).map((p) => ({ p, d: nm(me, p) })).filter((x) => x.d <= 80).sort((a, b) => a.d - b.d) : [];
    const toArr = arr ? people.filter((p) => p.arr === arr) : [];
    const fromDep = dep ? people.filter((p) => p.dep === dep && !airborne(p)) : [];
    // The controller nearest you: an approach within 60 nm, else a centre within 250 nm (by distance; sector shapes vary).
    let ctl: { c: PlacedController; d: number } | null = null;
    if (me) {
      const by = (f: RegExp, max: number) => atc.filter((c) => f.test(c.facility)).map((c) => ({ c, d: nm(me, c) })).filter((x) => x.d <= max).sort((a, b) => a.d - b.d)[0] ?? null;
      ctl = by(/approach/i, 60) ?? by(/centre|center/i, 250);
    }
    return { people, near, toArr, fromDep, ctl };
  }, [traffic, atc, me, dep, arr]);

  // Focus: folded to the count line, unless someone is flying close to you (then it opens by itself).
  const close = v.near.length > 0 && v.near[0]!.d <= 20;
  const shown = focus ? userOpened || (close && !userClosed) : open;
  shownRef.current = shown;
  if (!networks.length) {
    return (
      <div className="around glass strong">
        <div className="ar-head"><span className="ar-dot off" aria-hidden="true" /><b>Fly with others</b></div>
        <p className="ar-note">Switch on VATSIM, IVAO or SayIntentions to see the real pilots and controllers online around you.</p>
        <button className="btn ar-btn" onClick={onOpenLayers}>Choose networks</button>
      </div>
    );
  }
  // Not loaded yet, or the feed can't be reached: say so rather than showing "0 pilots".
  if (status !== "ok" && !v.people.length) {
    return (
      <div className="around glass strong">
        <div className="ar-head"><span className={`ar-dot${status === "error" ? " off" : ""}`} aria-hidden="true" /><b>{status === "loading" ? `Finding who's online on ${networks.join(", ")}…` : "Can't see who's online right now"}</b></div>
        {status === "error" && !focus && <p className="ar-note">{error ?? "The live networks didn't answer."} It tries again by itself.</p>}
      </div>
    );
  }
  const total = v.people.length;
  return (
    <div className={`around glass strong${shown ? " open" : ""}`}>
      <button className="ar-head" onClick={toggle} aria-expanded={shown}>
        <span className="ar-dot" aria-hidden="true" />
        <b><span className="data">{total.toLocaleString()}</span> pilots <span className="ar-sep">·</span> <span className="data">{controllers.toLocaleString()}</span> ATC online</b>
        <span className="ar-chev" aria-hidden="true">{shown ? "−" : "+"}</span>
      </button>
      {shown && (
        <div className="ar-body">
          {v.ctl && (
            <div className="ar-ctl">
              <span className="ar-k">{/approach/i.test(v.ctl.c.facility) ? "Nearest approach" : "Nearest centre"}</span>
              <span><b>{v.ctl.c.callsign.replace(/_/g, " ")}</b>{v.ctl.c.frequency ? <span className="data ar-freq"> {v.ctl.c.frequency}</span> : null}</span>
            </div>
          )}
          {(v.toArr.length > 0 || v.fromDep.length > 0) && (
            <div className="ar-together">
              {v.fromDep.length > 0 && <span><b className="data">{v.fromDep.length}</b> {v.fromDep.length === 1 ? "pilot is" : "pilots are"} {meOnGround ? `at ${dep} with you` : `still at ${dep}`}</span>}
              {v.toArr.length > 0 && <span><b className="data">{v.toArr.length}</b> {v.toArr.length === 1 ? "other is" : "others are"} heading to {arr}</span>}
            </div>
          )}
          {me && (
            <>
              <div className="ar-k ar-k2">{v.near.length ? `Near you · ${v.near.length} within 80 nm` : "No one flying within 80 nm right now"}</div>
              {v.near.slice(0, 4).map(({ p, d }) => (
                <button key={`${p.network}:${p.callsign}`} className="ar-row" onClick={() => onPick(p)}>
                  <span className={`ar-net n-${p.network}`} title={NETWORK_LABEL[p.network]} aria-hidden="true" />
                  <span className="ar-cs">{p.callsign}</span>
                  <span className="ar-route">{p.type ?? ""}{p.dep || p.arr ? ` ${p.dep ?? "?"}→${p.arr ?? "?"}` : ""}</span>
                  <span className="ar-alt data">{altLabel(p.altFt)}</span>
                  <span className="ar-d data">{Math.round(d)} nm</span>
                </button>
              ))}
            </>
          )}
          {!me && <p className="ar-note">Start a flight (or the demo) to see who's near you.</p>}
          <div className="ar-src">Live from {networks.join(", ")}</div>
        </div>
      )}
    </div>
  );
}
