/**
 * The checklists, shared by the Checklists screen and the Talking First Officer, so ticking an
 * item by voice ticks it on screen too. Items with an \`auto\` check are verified against live
 * sim data (parking brake, lights, gear, flaps, engines).
 */
import type { FlightPhase, TelemetryFrame } from "@glidepath/protocol";

export type Auto = (f: TelemetryFrame) => boolean | null;
export interface Item { text: string; value: string; auto?: Auto }
export interface List { id: string; title: string; when: string; phases: FlightPhase[]; items: Item[] }
export type Family = "airbus" | "boeing";

const pb: Auto = (f) => f.controls.parkingBrake;
const pbOff: Auto = (f) => (f.controls.parkingBrake == null ? null : !f.controls.parkingBrake);
const beacon: Auto = (f) => f.lights.beacon;
const strobe: Auto = (f) => f.lights.strobe;
const landing: Auto = (f) => f.lights.landing;
const gearDown: Auto = (f) => f.controls.gearDown;
const gearUp: Auto = (f) => (f.controls.gearDown == null ? null : !f.controls.gearDown);
const flapsSet: Auto = (f) => (f.controls.flapsIndex == null ? null : f.controls.flapsIndex > 0);
const flapsUp: Auto = (f) => (f.controls.flapsIndex == null ? null : f.controls.flapsIndex === 0);
const enginesOff: Auto = (f) => (f.engines.length ? f.engines.every((e) => e.running === false) : null);

/** What the First Officer can set himself for an item the sim reports ("you do it" in a checklist). */
export function autoAction(a: Auto | undefined): { capability: string; value: number | boolean; say: string } | null {
  if (a === pb) return { capability: "brake.parking", value: true, say: "Parking brake set." };
  if (a === pbOff) return { capability: "brake.parking", value: false, say: "Parking brake released." };
  if (a === beacon) return { capability: "lights.beacon", value: true, say: "Beacon on." };
  if (a === strobe) return { capability: "lights.strobe", value: true, say: "Strobes on." };
  if (a === landing) return { capability: "lights.landing", value: true, say: "Landing lights on." };
  if (a === gearDown) return { capability: "gear", value: true, say: "Gear down." };
  if (a === gearUp) return { capability: "gear", value: false, say: "Gear up." };
  if (a === flapsUp) return { capability: "flaps.set", value: 0, say: "Flaps up." };
  return null;
}

export function lists(family: Family): List[] {
  const ab = family === "airbus";
  return [
    { id: "cockpit", title: "Cockpit preparation", when: "At the gate, before boarding", phases: ["PREFLIGHT"], items: [
      { text: "Battery / external power", value: "On" },
      { text: ab ? "ADIRS" : "IRS", value: "Nav, aligning" },
      { text: "Flight plan", value: ab ? "Loaded in the MCDU" : "Loaded in the FMC" },
      { text: "Fuel", value: "Checked against the plan" },
      { text: "Altimeters", value: "Set to QNH" },
      { text: "Parking brake", value: "Set", auto: pb },
    ] },
    { id: "beforestart", title: "Before start", when: "Doors closed, ready to push", phases: ["PREFLIGHT"], items: [
      { text: "Take-off speeds", value: ab ? "Entered (V1, VR, V2, FLEX)" : "Set (V1, VR, V2)" },
      { text: "Take-off briefing", value: "Done" },
      { text: "Seat belt signs", value: "On" },
      { text: "Beacon", value: "On", auto: beacon },
      { text: "Doors", value: "Closed" },
      { text: "Pushback clearance", value: "Received" },
    ] },
    { id: "beforetaxi", title: "Before taxi", when: "Engines running, tug clear", phases: ["PUSHBACK"], items: [
      { text: ab ? "APU bleed / APU" : "APU", value: "Off" },
      { text: "Flaps", value: "Set for take-off", auto: flapsSet },
      { text: "Flight controls", value: "Checked" },
      { text: "Trim", value: "Set for take-off" },
      { text: "Taxi clearance", value: "Received" },
    ] },
    { id: "beforeto", title: "Before take-off", when: "Holding short of the runway", phases: ["TAXI_OUT"], items: [
      { text: "Flaps", value: "Set", auto: flapsSet },
      { text: ab ? "Auto brake" : "Autobrake", value: "RTO / MAX" },
      { text: "Transponder", value: "TA/RA" },
      { text: "Cabin", value: "Ready" },
      { text: "Strobes", value: "On", auto: strobe },
      { text: "Landing lights", value: "On", auto: landing },
      { text: "Take-off clearance", value: "Received" },
    ] },
    { id: "afterto", title: "After take-off", when: "Positive climb", phases: ["TAKEOFF", "CLIMB"], items: [
      { text: "Gear", value: "Up", auto: gearUp },
      { text: "Flaps", value: "Up on schedule", auto: flapsUp },
      { text: ab ? "Thrust" : "Thrust", value: ab ? "CL detent" : "Climb" },
      { text: "Altimeters", value: "Standard above transition" },
      { text: "Landing lights (passing 10,000 ft)", value: "Off" },
    ] },
    { id: "descent", title: "Descent and approach", when: "Before top of descent", phases: ["CRUISE", "DESCENT"], items: [
      { text: "Arrival weather (ATIS)", value: "Received" },
      { text: "Approach", value: ab ? "Set in the MCDU" : "Set in the FMC" },
      { text: "Landing speeds", value: "Set" },
      { text: "Approach briefing", value: "Done" },
      { text: "Altimeters", value: "Set to QNH at transition" },
      { text: "Landing lights (passing 10,000 ft)", value: "On", auto: landing },
    ] },
    { id: "landing", title: "Landing", when: "Established on the approach", phases: ["APPROACH"], items: [
      { text: "Gear", value: "Down, three green", auto: gearDown },
      { text: "Flaps", value: "Landing setting", auto: flapsSet },
      { text: ab ? "Ground spoilers" : "Speedbrake", value: "Armed" },
      { text: ab ? "Auto brake" : "Autobrake", value: "Set" },
      { text: "Cabin", value: "Secure" },
      { text: "Landing clearance", value: "Received" },
    ] },
    { id: "afterlanding", title: "After landing", when: "Clear of the runway", phases: ["LANDING", "TAXI_IN"], items: [
      { text: ab ? "Ground spoilers" : "Speedbrake", value: "Retracted" },
      { text: "Flaps", value: "Up", auto: flapsUp },
      { text: "Strobes", value: "Off", auto: (f) => (f.lights.strobe == null ? null : !f.lights.strobe) },
      { text: "Landing lights", value: "Off", auto: (f) => (f.lights.landing == null ? null : !f.lights.landing) },
      { text: "Transponder", value: "Standby or as required" },
      { text: "APU", value: "Start if needed" },
    ] },
    { id: "parking", title: "Parking", when: "On stand", phases: ["COMPLETED"], items: [
      { text: "Parking brake", value: "Set", auto: pb },
      { text: "Engines", value: "Off", auto: enginesOff },
      { text: "Seat belt signs", value: "Off" },
      { text: "Beacon", value: "Off", auto: (f) => (f.lights.beacon == null ? null : !f.lights.beacon) },
      { text: "Fuel pumps", value: "Off" },
    ] },
  ];
}

export const KEY = "glidepath.checklists";
export type Ticks = Record<string, boolean>;
export const load = (): { family: Family; ticks: Ticks; flight: string | null } => {
  try { return { family: "airbus", ticks: {}, flight: null, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { family: "airbus", ticks: {}, flight: null }; }
};

/** A guess from the aircraft type, so the right style opens first. */
export function familyFor(type: string | null | undefined): Family | null {
  if (!type) return null;
  const t = type.toUpperCase();
  if (/^A3|AIRBUS|^A2|^BCS/.test(t)) return "airbus";
  if (/^B7|BOEING|^B3/.test(t)) return "boeing";
  return null;
}


/** Tick one item (from the First Officer) and tell an open Checklists screen. */
export function tickItem(listId: string, index: number, flightId: string | null, family: Family): void {
  const cur = load();
  const ticks = cur.flight === flightId ? { ...cur.ticks } : {};
  ticks[`${listId}:${index}`] = true;
  try { localStorage.setItem(KEY, JSON.stringify({ family: cur.family ?? family, ticks, flight: flightId })); } catch { /* private mode */ }
  window.dispatchEvent(new Event("gp-checklists"));
}
