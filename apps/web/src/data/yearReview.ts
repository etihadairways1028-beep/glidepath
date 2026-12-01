/** Year in review: the numbers behind "Your 2026 in Glidepath", from the logbook only. */
import type { FlightSummary } from "@glidepath/protocol";

export interface YearStats {
  year: number; flights: number; hours: number; nm: number; landings: number; airports: number;
  topAircraft: { name: string; flights: number } | null;
  topAirport: { icao: string; visits: number } | null;
  longest: { dep: string | null; arr: string | null; minutes: number; nm: number } | null;
  best: { dep: string | null; arr: string | null; fpm: number; grade: string | null; score: number } | null;
  busiestMonth: { month: number; flights: number } | null;
  aPlus: number; nightFlights: number; firstFlightAt: number | null;
}

const minutesOf = (f: FlightSummary) => Math.max(0, ((f.onBlockAt ?? f.endedAt ?? f.startedAt) - (f.offBlockAt ?? f.startedAt)) / 60_000);

export function yearStats(all: FlightSummary[], year: number): YearStats {
  const fl = all.filter((f) => f.status === "completed" && new Date(f.offBlockAt ?? f.startedAt).getFullYear() === year && f.simulator?.source !== "replay");
  const ac = new Map<string, number>(), ap = new Map<string, number>(), months = new Array(12).fill(0) as number[];
  let mins = 0, nm = 0, landings = 0, aPlus = 0, night = 0;
  let longest: YearStats["longest"] = null, best: YearStats["best"] = null;
  for (const f of fl) {
    const m = minutesOf(f); mins += m; nm += f.distanceNm || 0;
    const name = f.aircraft?.icaoType || f.aircraft?.title || null; if (name) ac.set(name, (ac.get(name) ?? 0) + 1);
    for (const c of [f.departureIcao, f.arrivalIcao]) if (c) ap.set(c, (ap.get(c) ?? 0) + 1);
    const t = new Date(f.offBlockAt ?? f.startedAt); months[t.getMonth()]!++;
    const h = new Date(f.wheelsUpAt ?? f.offBlockAt ?? f.startedAt).getHours(); if (h >= 21 || h < 5) night++;
    if (!longest || m > longest.minutes) longest = { dep: f.departureIcao, arr: f.arrivalIcao, minutes: Math.round(m), nm: Math.round(f.distanceNm || 0) };
    for (const l of f.landings ?? []) {
      landings++; if (l.grade === "A+") aPlus++;
      const fpm = Math.abs(l.touchdownVsFpm ?? 9999);
      if (l.score != null && (!best || l.score > best.score || (l.score === best.score && fpm < best.fpm))) best = { dep: f.departureIcao, arr: f.arrivalIcao, fpm: Math.round(fpm), grade: l.grade ?? null, score: Math.round(l.score) };
    }
  }
  const top = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  const ta = top(ac), tp = top(ap);
  const bm = months.reduce((b, n, i) => (n > b.flights ? { month: i, flights: n } : b), { month: -1, flights: 0 });
  return {
    year, flights: fl.length, hours: Math.round(mins / 6) / 10, nm: Math.round(nm), landings, airports: ap.size,
    topAircraft: ta ? { name: ta[0], flights: ta[1] } : null, topAirport: tp ? { icao: tp[0], visits: tp[1] } : null,
    longest, best, busiestMonth: bm.month >= 0 ? bm : null, aPlus, nightFlights: night,
    firstFlightAt: fl.length ? Math.min(...fl.map((f) => f.offBlockAt ?? f.startedAt)) : null,
  };
}

/** "That's 1.4 times around the world" (40,075 km = 21,639 nm). */
export const aroundWorld = (nm: number) => nm / 21_639;
