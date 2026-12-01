/**
 * Crews: fly with friends. Make a crew, share its code, and crewmates see each other on the map
 * while they fly, with a weekly crew route ranked by landing and a shared logbook.
 * While you're in a crew and flying in the sim (not the demo), the app sends your position to your
 * account every 15 seconds; only your crewmates can see it. Turn that off in Crews any time.
 */
import { authed, cloudStore } from "./cloud";
import type { NetworkPilot } from "./external";
import { settingsStore, store } from "./store";

export interface CrewSummary { id: string; name: string; code: string; owner: boolean; members: number; flying: number }
export interface CrewLive { pos: { lat: number; lon: number; alt: number | null; gs: number | null; hdg: number | null; vs: number | null; onGround: boolean }; info: { callsign: string | null; dep: string | null; arr: string | null; aircraft: string | null; phase: string | null }; seenAgoS: number }
export interface CrewMember { ref?: string; name: string; you: boolean; owner: boolean; live: CrewLive | null }
export interface CrewFlight { pilot: string; you?: boolean; callsign: string | null; dep: string | null; arr: string | null; aircraft: string | null; at: number; minutes: number | null; score: number | null; grade: string | null; fpm: number | null; rank?: number }
export interface CrewDetail {
  id: string; name: string; code: string; owner: boolean; members: CrewMember[];
  event: { week: string; endsAt: number; dep: string; arr: string; picked: boolean; board: CrewFlight[] };
  logbook: CrewFlight[]; stats: { flightsThisWeek: number; hoursThisWeek: number };
  airline: CrewAirline | null;
}
export interface CrewAirline { code: string; hub: string | null; routes: Array<{ dep: string; arr: string }>; totalFlights: number;
  roster: Array<{ name: string; you: boolean; flights: number; hours: number; avgScore: number | null; rank: string; next: string | null; toNext: number | null }> }
export interface CrewMessage { id: number; name: string; body: string; at: number; you: boolean; mine: boolean }

export const crewChat = (id: string, after = 0) => authed<{ messages: CrewMessage[] }>(`/crews/${id}/chat?after=${after}`).then((r) => r.messages);
export const sendCrewMessage = (id: string, body: string) => authed(`/crews/${id}/chat`, "POST", { body });
export const unsendCrewMessage = (id: string, mid: number) => authed(`/crews/${id}/unsend`, "POST", { id: mid });
export const setAirline = (id: string, code: string, hub: string) => authed(`/crews/${id}/airline`, "POST", { code, hub });
export const endAirline = (id: string) => authed(`/crews/${id}/airline`, "POST", { off: true });
export const setRoute = (id: string, dep: string, arr: string, remove = false) => authed(`/crews/${id}/routes`, "POST", { dep, arr, remove });

export const listCrews = () => authed<{ crews: CrewSummary[] }>("/crews").then((r) => r.crews);
export const getCrew = (id: string) => authed<CrewDetail>(`/crews/${id}`);
export const createCrew = (name: string, pilot?: string) => authed<{ id: string; name: string; code: string }>("/crews", "POST", { name, pilot });
export const joinCrew = (code: string, pilot?: string) => authed<{ id: string; name: string; already?: boolean }>("/crews/join", "POST", { code, pilot });
export const leaveCrew = (id: string) => authed("/crews/" + id + "/leave", "POST", {});
export const setCrewEvent = (id: string, dep: string, arr: string) => authed("/crews/" + id + "/event", "POST", { dep, arr });
export const setCrewName = (id: string, name: string) => authed("/crews/" + id + "/name", "POST", { name });
export const removeCrewMember = (id: string, member: string) => authed("/crews/" + id + "/remove", "POST", { member });

/** Crewmates flying right now, shaped like network traffic so the map can draw them. */
export async function crewTraffic(): Promise<NetworkPilot[]> {
  const r = await authed<{ pilots: Array<CrewLive & { name: string; crew: string }> }>("/crews/live");
  return r.pilots.map((p) => ({
    callsign: p.info.callsign || p.name, lat: p.pos.lat, lon: p.pos.lon, altFt: p.pos.alt ?? 0, gsKt: p.pos.gs ?? 0, hdg: p.pos.hdg ?? 0,
    type: p.info.aircraft, dep: p.info.dep, arr: p.info.arr, network: "crew" as const, pilotName: p.name, crewName: p.crew,
  }));
}

// ------------------------------------------------------------ sending my position to my crews

let inCrews = false, timer: ReturnType<typeof setInterval> | null = null, lastSent = 0, sentLive = false;
export const crewSharing = () => ({ inCrews, sentLive, lastSent });

/** Remember whether I'm in any crew (so pilots without crews never send anything). */
export function noteCrews(n: number) { inCrews = n > 0; try { localStorage.setItem("gp.inCrews", inCrews ? "1" : "0"); } catch { /* ignore */ } }

async function tick() {
  const c = cloudStore.get();
  if (!inCrews || !c.active || !settingsStore.get().crewShare) return;
  const s = store.get(), f = s.frame;
  const live = !!f && s.mode !== "none" && s.mode !== "demo" && !!s.lastFrameAt && Date.now() - s.lastFrameAt < 30_000 && !!s.flight;
  if (!live || !f) {
    if (sentLive && Date.now() - lastSent > 60_000) { sentLive = false; try { await authed("/crew/pos", "DELETE"); } catch { /* expires anyway */ } }
    return;
  }
  const fl = s.flight;
  try {
    await authed("/crew/pos", "POST", {
      pos: { lat: f.position.lat, lon: f.position.lon, alt: f.position.altMslFt, gs: f.speed.gsKt, hdg: f.attitude.headingTrueDeg, vs: f.speed.vsFpm, onGround: f.position.onGround },
      info: {
        callsign: fl?.plan?.callsign ?? fl?.callsign ?? null,
        dep: fl?.departureIcao ?? fl?.plan?.origin?.icao ?? null, arr: fl?.plan?.destination?.icao ?? fl?.arrivalIcao ?? null,
        aircraft: fl?.aircraft?.icaoType ?? null, phase: s.phase,
      },
    });
    lastSent = Date.now(); sentLive = true;
  } catch { /* try again next time */ }
}

export function startCrewShare() {
  try { inCrews = localStorage.getItem("gp.inCrews") === "1"; } catch { /* ignore */ }
  if (timer) return;
  timer = setInterval(() => void tick(), 15_000);
  setTimeout(() => void tick(), 5000);
  // Find out once per session whether I'm in a crew (another device may have joined one).
  setTimeout(() => { if (cloudStore.get().active) listCrews().then((l) => noteCrews(l.length), () => undefined); }, 8000);
}
