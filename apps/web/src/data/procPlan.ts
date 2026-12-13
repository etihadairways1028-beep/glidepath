/**
 * When you choose a different SID or STAR (in the MCDU, which Glidepath mirrors, or in Flight Setup),
 * the flight plan swaps the plan's old procedure for the new one: the old SID/STAR waypoints come out
 * and the new procedure's legs (for your runway and transition, from the sim's navigation data) go in.
 * Map, nav log, profile, distances and top of descent all use the swapped plan.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { FlightPlan } from "@glidepath/protocol";
import { loadChoice, navCached, navKeep } from "../components/Procedures";
import type { Fix, SidStar } from "../components/ProcChart";
import { activeBridge } from "./bridge";

type PlanFix = FlightPlan["fixes"][number];
export interface ProcLegs { name: string; fixes: PlanFix[] }
export interface ProcOverride { dep: string; arr: string; depRunway?: string; arrRunway?: string; sid?: ProcLegs; star?: ProcLegs }

const rw = (s?: string | null) => (s ?? "").toUpperCase().replace(/^RW/, "").trim();
const anyRunway = (r: string) => !r || r === "ALL" || r === "B";

/** The legs you'll fly on a SID or STAR: runway part, common part and transition, in flying order. */
export function legsFor(list: SidStar[], kind: "sid" | "star", name: string, runway?: string, trans?: string): ProcLegs | undefined {
  const p = list.find((x) => x.kind === kind && x.name === name) ?? list.find((x) => x.name === name);
  if (!p) return undefined;
  const want = rw(runway);
  const rwy = p.runways.find((r) => want && rw(r.runway) === want) ?? p.runways.find((r) => anyRunway(rw(r.runway))) ?? (p.runways.length === 1 ? p.runways[0] : undefined);
  const tr = trans ? p.enroute.find((t) => t.name === trans) : undefined;
  const seq: Fix[] = kind === "sid" ? [...(rwy?.legs ?? []), ...p.common, ...(tr?.legs ?? [])] : [...(tr?.legs ?? []), ...p.common, ...(rwy?.legs ?? [])];
  const fixes: PlanFix[] = [];
  for (const f of seq) {
    if (!f.ident || !Number.isFinite(f.lat) || !Number.isFinite(f.lon) || (f.lat === 0 && f.lon === 0)) continue;
    if (/^RW\d/.test(f.ident)) continue; // the runway itself is the airport end of the line
    if (fixes.at(-1)?.ident === f.ident) continue;
    fixes.push({ ident: f.ident, lat: f.lat, lon: f.lon, altitudeFt: f.altFt ?? null, proc: kind, via: name });
  }
  return fixes.length ? { name, fixes } : undefined;
}

/** The plan with your chosen SID/STAR in place of the plan's own. Unchanged (same object) when nothing differs. */
export function applyProcs(plan: FlightPlan, ov: ProcOverride | null): FlightPlan {
  if (!ov || ov.dep !== plan.origin.icao.toUpperCase() || ov.arr !== plan.destination.icao.toUpperCase()) return plan;
  let fixes = plan.fixes, out: FlightPlan | null = null;
  const sidDiff = ov.sid && (ov.sid.name !== plan.sid || (!!ov.depRunway && rw(ov.depRunway) !== rw(plan.origin.runway)));
  if (ov.sid && sidDiff) {
    const enr = fixes.filter((f) => f.proc !== "sid");
    // The new SID may end further along the route: drop the en-route waypoints it now covers.
    const last = ov.sid.fixes.at(-1)!.ident, limit = Math.ceil(enr.length * 0.4);
    const k = enr.findIndex((f, i) => i < limit && f.proc !== "star" && f.ident === last);
    fixes = [...ov.sid.fixes, ...(k >= 0 ? enr.slice(k + 1) : enr)];
    out = { ...(out ?? plan), sid: ov.sid.name, origin: { ...plan.origin, runway: ov.depRunway ? rw(ov.depRunway) : plan.origin.runway } };
  }
  const starDiff = ov.star && (ov.star.name !== plan.star || (!!ov.arrRunway && rw(ov.arrRunway) !== rw(plan.destination.runway)));
  if (ov.star && starDiff) {
    const enr = fixes.filter((f) => f.proc !== "star");
    // The new STAR may start earlier in the route: drop the en-route waypoints it now covers.
    const first = ov.star.fixes[0]!.ident, from = Math.floor(enr.length * 0.6);
    let k = -1; for (let i = enr.length - 1; i >= from; i--) if (enr[i]!.proc !== "sid" && enr[i]!.ident === first) { k = i; break; }
    fixes = [...(k >= 0 ? enr.slice(0, k) : enr), ...ov.star.fixes];
    out = { ...(out ?? plan), star: ov.star.name, destination: { ...plan.destination, runway: ov.arrRunway ? rw(ov.arrRunway) : plan.destination.runway } };
  }
  return out ? { ...out, fixes } : plan;
}

/* ---- the current override, shared by every screen ---- */
let current: ProcOverride | null = null;
const subs = new Set<() => void>();
const setOverride = (v: ProcOverride | null) => { if (JSON.stringify(v) === JSON.stringify(current)) return; current = v; subs.forEach((f) => f()); };
export const useProcOverride = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current);

/** Remembers the last swap, so the plan object stays the same between live updates. */
let memo: { plan: FlightPlan; ov: ProcOverride | null; out: FlightPlan } | null = null;
export function planWithProcs(plan: FlightPlan, ov: ProcOverride | null): FlightPlan {
  if (memo && memo.plan === plan && memo.ov === ov) return memo.out;
  const out = applyProcs(plan, ov);
  memo = { plan, ov, out };
  return out;
}

async function sidstar(icao: string): Promise<SidStar[] | null> {
  const c = navCached<SidStar[]>(icao, ".sidstar");
  if (c) return c;
  const b = activeBridge();
  if (!b) return null;
  try { const r = await b.get<SidStar[]>(`/api/procedures/${icao}/sidstar`); if (Array.isArray(r) && r.length) { navKeep(icao, r, ".sidstar"); return r; } } catch { /* sim not ready */ }
  return null;
}

/** Mounted once: follows your chosen SID/STAR for the current plan and fetches their legs. */
export function useProcPlanWatch(dep: string | null, arr: string | null): void {
  useEffect(() => {
    if (!dep || !arr) { setOverride(null); return; }
    let stop = false, retry: ReturnType<typeof setTimeout> | null = null;
    const run = async () => {
      if (retry) { clearTimeout(retry); retry = null; }
      const ch = loadChoice(dep, arr);
      if (!ch.sid && !ch.star) { setOverride(null); return; }
      const [ds, as] = await Promise.all([ch.sid ? sidstar(dep) : null, ch.star ? sidstar(arr) : null]);
      if (stop) return;
      const v: ProcOverride = { dep, arr, depRunway: ch.depRunway, arrRunway: ch.arrRunway };
      if (ch.sid && ds) v.sid = legsFor(ds, "sid", ch.sid, ch.depRunway, ch.sidTrans);
      if (ch.star && as) v.star = legsFor(as, "star", ch.star, ch.arrRunway, ch.starTrans);
      setOverride(v.sid || v.star ? v : null);
      // The sim hadn't sent the airport yet: try again shortly.
      if ((ch.sid && !ds) || (ch.star && !as)) retry = setTimeout(() => void run(), 30_000);
    };
    void run();
    const on = () => void run();
    window.addEventListener("glidepath-procs", on);
    return () => { stop = true; if (retry) clearTimeout(retry); window.removeEventListener("glidepath-procs", on); };
  }, [dep, arr]);
}
