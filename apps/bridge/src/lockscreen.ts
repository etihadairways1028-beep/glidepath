/**
 * Your flight on the lock screen: one notification on the pilot's devices that updates itself during
 * the flight (same tag, no sound), so they can see where the flight is without opening Glidepath.
 * Sent through the account like the other notifications; the pilot can switch it off in Settings.
 */
import type { FlightPhase, FlightSummary, TelemetryFrame } from "@glidepath/protocol";
import { PHASE } from "./discord.js";

const nm = (la1: number, lo1: number, la2: number, lo2: number) => {
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
};
const z = (ms: number) => `${new Date(ms).toISOString().slice(11, 16)}Z`;
const mins = (m: number) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`);

/** The lock-screen text for this moment of the flight. Pure, so it's easy to test. */
export function progressFor(flight: FlightSummary, frame: TelemetryFrame | null, phase: FlightPhase, now = Date.now()): { title: string; body: string } | null {
  const dep = flight.departureIcao ?? flight.plan?.origin?.icao ?? null;
  const arr = flight.plan?.destination?.icao ?? flight.arrivalIcao ?? null;
  const callsign = flight.plan?.callsign ?? flight.callsign ?? null;
  const title = [callsign, dep && arr ? `${dep} → ${arr}` : dep ? `From ${dep}` : arr ? `To ${arr}` : "Free flight"].filter(Boolean).join(" · ");
  const parts: string[] = [];
  if (phase === "COMPLETED") {
    const l = flight.landings.at(-1);
    parts.push(`Arrived${arr ? ` at ${arr}` : ""}`);
    if (l?.touchdownVsFpm != null) parts.push(`${Math.round(Math.abs(l.touchdownVsFpm))} fpm${l.grade ? `, grade ${l.grade}` : ""}`);
    if (flight.offBlockAt && flight.onBlockAt) parts.push(`block ${mins((flight.onBlockAt - flight.offBlockAt) / 60000)}`);
    return { title, body: parts.join(" · ") };
  }
  if (!frame) return null;
  const alt = frame.position.altMslFt, ground = frame.position.onGround, gs = frame.speed.gsKt;
  const level = !ground && alt != null ? (alt >= 18000 ? `FL${String(Math.round(alt / 100)).padStart(3, "0")}` : `${(Math.round(alt / 100) * 100).toLocaleString("en-US")} ft`) : null;
  parts.push(`${PHASE[phase] ?? "Flying"}${level ? ` at ${level}` : ""}${!ground && gs != null ? `, ${Math.round(gs)} kt` : ""}`);
  if (ground && (phase === "TAXI_OUT" || phase === "PUSHBACK") && flight.plan?.origin?.runway) parts.push(`runway ${flight.plan.origin.runway}`);
  const d = flight.plan?.destination;
  if (!ground && d?.lat != null && d?.lon != null && frame.position.lat != null) {
    const toGo = nm(frame.position.lat, frame.position.lon, d.lat, d.lon);
    parts.push(`${Math.round(toGo)} nm to ${arr ?? "go"}`);
    if (gs != null && gs > 80) {
      const minsToLand = (toGo / gs) * 60 + 4;               // a few minutes for the approach
      parts.push(`lands about ${z(now + minsToLand * 60000)}`);
      // Top of descent: about 3 nm per 1,000 ft to lose.
      if ((phase === "CRUISE" || phase === "CLIMB") && alt != null && alt > 10000) {
        const todNm = toGo - ((alt - (d.elevationFt ?? 0)) / 1000) * 3;
        if (todNm > 0) parts.push(`TOD in ${mins((todNm / gs) * 60)}`);
      }
    }
  }
  return { title, body: parts.join(" · ") };
}

/** When to send: on each new phase (not more than every ~3 min) and every 10 minutes in between. */
export class LockScreen {
  private phase = ""; private at = 0; private pending = false; private finished = new Set<string>();
  constructor(private readonly send: (flightId: string, title: string, body: string, final: boolean) => void) {}
  frame(flight: FlightSummary | null, frame: TelemetryFrame, phase: FlightPhase, now = Date.now()) {
    if (!flight || phase === "PREFLIGHT" || phase === "COMPLETED") return;
    if (phase !== this.phase) { this.phase = phase; this.pending = true; }
    const due = (this.pending && now - this.at >= 190_000) || now - this.at >= 600_000;
    if (!due) return;
    const p = progressFor(flight, frame, phase, now);
    if (!p) return;
    this.at = now; this.pending = false;
    this.send(flight.id, p.title, p.body, false);
  }
  done(flight: FlightSummary) {
    if (this.finished.has(flight.id)) return;
    this.finished.add(flight.id);
    const p = progressFor(flight, null, "COMPLETED");
    if (p) this.send(flight.id, p.title, p.body, true);
    this.phase = ""; this.at = 0; this.pending = false;
  }
}
