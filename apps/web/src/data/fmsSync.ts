/**
 * Mirrors what the pilot put in the aircraft's MCDU / CDU (read by the Bridge from Fenix,
 * FlyByWire or PMDG) into Glidepath's runway and procedure choices, so the map, charts and
 * Flight Setup show the same SID, STAR, approach and transitions as the aircraft.
 */
import { useEffect } from "react";
import { store, useApp } from "./store";
import { loadChoice, navCached, saveChoice, type ProcChoice } from "../components/Procedures";

type Fms = { source: string; at: number; origin?: string; dest?: string; depRunway?: string; sid?: string; sidTrans?: string; arrRunway?: string; star?: string; starTrans?: string; approach?: string; appTrans?: string };

/** The MCDU writes approaches as "ILS23R" or "RNV23R-Z"; the sim's list as "ILS 23R" or "RNAV Z 23R". */
const family = (t: string) => (/^(RNV|RNAV|RNP|GPS|R)$/.test(t) ? "RNAV" : /^(VOR|VDM|VORDME|D)$/.test(t) ? "VOR" : /^(NDB|NDM|N)$/.test(t) ? "NDB" : /^(LOC|L)$/.test(t) ? "LOC" : /^(ILS|I)$/.test(t) ? "ILS" : t);
function parts(name: string): { fam: string; rw: string; sfx: string } | null {
  const n = name.toUpperCase().replace(/\s+/g, "");
  const m = /^(ILS|LOC|RNAV|RNV|RNP|GPS|VORDME|VOR|VDM|NDBDME|NDB|NDM|LDA|SDF|GLS|IGS|[A-Z]+?)(?:-?([A-Z]))?(\d{2}[LRC]?)(?:-?([A-Z]))?$/.exec(n);
  return m ? { fam: family(m[1]!), rw: m[3]!, sfx: m[2] ?? m[4] ?? "" } : null;
}
export function matchApproach(mcdu: string, list: string[]): string {
  const a = parts(mcdu);
  if (!a) return mcdu;
  const same = list.filter((x) => { const b = parts(x); return b && b.fam === a.fam && b.rw === a.rw; });
  return same.find((x) => (parts(x)!.sfx || "") === a.sfx) ?? same[0] ?? mcdu;
}

export function applyFms(f: Fms): void {
  if (!f.origin) return;
  const dep = f.origin;
  const prev = loadChoice(dep, f.dest ?? null);
  const patch: ProcChoice = { ...prev };
  if (f.dest) patch.arr = f.dest;
  const pick = <K extends keyof ProcChoice>(k: K, v: string | undefined) => { if (v) patch[k] = v as ProcChoice[K]; };
  pick("depRunway", f.depRunway); pick("sid", f.sid); pick("sidTrans", f.sidTrans);
  pick("arrRunway", f.arrRunway); pick("star", f.star); pick("starTrans", f.starTrans); pick("appTrans", f.appTrans);
  if (f.approach) {
    const list = f.dest ? (navCached<{ approaches?: Array<{ name: string }> }>(f.dest)?.approaches ?? []).map((x) => x.name) : [];
    patch.approach = matchApproach(f.approach, list);
  }
  if (JSON.stringify(patch) !== JSON.stringify(prev)) saveChoice(dep, patch);
}

/** Mounted once in the app: applies each new MCDU reading. */
export function useFmsSync(): void {
  const at = useApp((s) => (s.status as { fms?: Fms | null } | null)?.fms?.at ?? 0);
  useEffect(() => {
    if (!at) return;
    const f = (store.get().status as { fms?: Fms | null } | null)?.fms;
    if (f) applyFms(f);
  }, [at]);
}
