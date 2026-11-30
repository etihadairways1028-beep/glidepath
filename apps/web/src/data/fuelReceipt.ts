/**
 * Real fuel receipts, from the fuel your aircraft actually took on in the sim.
 *
 * While you're on the ground with every engine off, the lowest fuel reading and the highest one
 * after it are remembered. The difference is the uplift, however it was loaded (GSX, the
 * aircraft's own EFB, the sim's fuel menu). It freezes when an engine starts or you take off, and
 * is kept per flight on this device. Nothing here is invented: no uplift, no receipt.
 */
import { store, useApp } from "./store";

export interface FuelRecord {
  flightId: string;
  icao: string | null;
  beforeKg: number;
  afterKg: number;
  /** Sim PC time (Unix ms) when the last fuel went in. */
  at: number;
  done: boolean;
}

const KEY = "gp.fuel";
const MIN_UPLIFT_KG = 50;

function readAll(): Record<string, FuelRecord> { try { return JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, FuelRecord>; } catch { return {}; } }
function writeAll(all: Record<string, FuelRecord>): void {
  // keep the 30 newest flights
  const list = Object.values(all).sort((a, b) => b.at - a.at).slice(0, 30);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(list.map((r) => [r.flightId, r])))); } catch { /* storage full */ }
}

/** Running state for the flight being watched (not saved until there's a real uplift). */
let cur: { flightId: string; minKg: number; rec: FuelRecord | null } | null = null;

function watch(): void {
  const s = store.get();
  const f = s.frame, flightId = s.flight?.id;
  if (!f || !flightId) return;
  const kg = f.fuel.totalKg;
  if (kg === null || !Number.isFinite(kg)) return;
  if (!cur || cur.flightId !== flightId) cur = { flightId, minKg: kg, rec: readAll()[flightId] ?? null };
  if (cur.rec?.done) return;
  const enginesOn = f.engines.some((e) => e.running === true);
  if (!f.position.onGround || enginesOn) {
    if (cur.rec && !cur.rec.done) { cur.rec.done = true; const all = readAll(); all[flightId] = cur.rec; writeAll(all); }
    return;
  }
  if (kg < cur.minKg && !cur.rec) cur.minKg = kg;
  const uplift = kg - cur.minKg;
  if (uplift >= MIN_UPLIFT_KG && (!cur.rec || kg > cur.rec.afterKg + 1)) {
    cur.rec = { flightId, icao: s.flight?.departureIcao ?? null, beforeKg: cur.minKg, afterKg: kg, at: f.t, done: false };
    const all = readAll(); all[flightId] = cur.rec; writeAll(all);
  }
}

let started = false;
export function startFuelWatch(): void {
  if (started) return;
  started = true;
  store.subscribe(watch);
}

/** The receipt for the current (or last) flight, if fuel was actually loaded. */
export function useFuelRecord(): FuelRecord | null {
  const id = useApp((s) => (s.flight ?? s.lastFlight)?.id ?? null);
  useApp((s) => s.frame?.fuel.totalKg); // re-render as fuel changes
  if (!id) return null;
  return (cur && cur.flightId === id ? cur.rec : null) ?? readAll()[id] ?? null;
}
