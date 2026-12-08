/**
 * Taxi route to a gate, worked out on the simulator's own taxiway network (the same data as the
 * Taxi chart). Shortest path over taxiways and apron lanes; runways are only crossed, never
 * followed, and closed paths are never used. A suggestion for finding your way, not a clearance:
 * ATC's route always wins.
 */
type Pt = [number, number];
export interface LayoutLike {
  lat: number;
  paths: Array<{ kind: "taxi" | "runway" | "parking" | "path" | "closed"; a: Pt; b: Pt; name: string }>;
  parking: Array<{ p: Pt; name: string; kind: string }>;
}
export interface TaxiRoute { points: Pt[]; via: string[]; lengthM: number; crossesRunway: boolean }

const M = 111_320;
const key = (p: Pt) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;

/** Cost multiplier per kind of path: taxiways first, apron lanes fine near the gate, runways only to cross. */
const COST: Record<string, number> = { taxi: 1, path: 1.15, parking: 1.6, runway: 12 };

export function taxiRoute(l: LayoutLike, from: Pt, gateName: string): TaxiRoute | null {
  const gate = l.parking.find((g) => g.name === gateName);
  if (!gate) return null;
  return routeTo(l, from, gate.p, null);
}

/** A runway as the sim describes it: centre, true heading of its first end, length; ends named ["27R", "09L"]. */
export interface RunwayLike { lat: number; lon: number; hdg: number; lengthM: number; ends: [string, string] }

/** Where a runway end's threshold is (the start of the runway for an aircraft using that end). */
export function thresholdOf(r: RunwayLike, end: string): Pt | null {
  const i = r.ends.indexOf(end); if (i < 0) return null;
  const a = (r.hdg * Math.PI) / 180, half = r.lengthM / 2 * (i === 0 ? -1 : 1);
  const cl = Math.cos((r.lat * Math.PI) / 180) || 1;
  return [r.lat + (Math.cos(a) * half) / M, r.lon + (Math.sin(a) * half) / (M * cl)];
}

/**
 * Taxi route out to a departure runway: from where the aircraft is to the taxiway entry nearest the
 * threshold (a full-length departure), where you hold short. Runways on the way are only crossed.
 */
export function taxiToRunway(l: LayoutLike & { runways: RunwayLike[] }, from: Pt, end: string): (TaxiRoute & { entry: Pt }) | null {
  const r = l.runways.find((x) => x.ends.includes(end));
  const th = r ? thresholdOf(r, end) : null;
  if (!r || !th) return null;
  const res = routeTo(l, from, th, (pts, adj, dist) => {
    // Entries: points where a taxiway meets this runway, near its threshold; the closest to the threshold wins.
    let best: string | null = null, bd = Infinity;
    for (const [k, q] of pts) {
      const es = adj.get(k) ?? [];
      if (!es.some((e) => e.kind === "runway") || !es.some((e) => e.kind !== "runway")) continue;
      const d = dist(q, th);
      if (d < bd && d < Math.max(700, r.lengthM * 0.25)) { bd = d; best = k; }
    }
    if (best) return best;
    // No runway segments in this scenery's layout: the taxiway point nearest the threshold.
    for (const [k, q] of pts) { if (!(adj.get(k) ?? []).some((e) => e.kind !== "runway")) continue; const d = dist(q, th); if (d < bd && d < 450) { bd = d; best = k; } }
    return best;
  });
  return res ? { ...res, entry: res.points[res.points.length - 1]! } : null;
}

type Adj = Map<string, Array<{ to: string; w: number; name: string; kind: string; len: number }>>;
function routeTo(l: LayoutLike, from: Pt, to: Pt, pickEnd: ((pts: Map<string, Pt>, adj: Adj, dist: (a: Pt, b: Pt) => number) => string | null) | null): TaxiRoute | null {
  const cl = Math.cos((l.lat * Math.PI) / 180) || 1;
  const dist = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * M, (a[1] - b[1]) * M * cl);

  // Graph: path endpoints (snapped to about a metre) joined by each path.
  const pts = new Map<string, Pt>();
  const adj = new Map<string, Array<{ to: string; w: number; name: string; kind: string; len: number }>>();
  const add = (a: string, b: string, w: number, name: string, kind: string, len: number) => { (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, w, name, kind, len }); };
  for (const p of l.paths) {
    if (p.kind === "closed") continue;
    const ka = key(p.a), kb = key(p.b);
    if (ka === kb) continue;
    pts.set(ka, p.a); pts.set(kb, p.b);
    const len = dist(p.a, p.b), w = len * (COST[p.kind] ?? 1.5);
    add(ka, kb, w, p.name, p.kind, len); add(kb, ka, w, p.name, p.kind, len);
  }
  if (!pts.size) return null;
  const nearest = (p: Pt, ok?: (k: string) => boolean) => {
    let best: string | null = null, bd = Infinity;
    for (const [k, q] of pts) { if (ok && !ok(k)) continue; const d = dist(p, q); if (d < bd) { bd = d; best = k; } }
    return best ? { k: best, d: bd } : null;
  };
  // Start and end on taxiable nodes (not the middle of a runway).
  const notRunwayOnly = (k: string) => (adj.get(k) ?? []).some((e) => e.kind !== "runway");
  const s = nearest(from, notRunwayOnly);
  const endKey = pickEnd ? pickEnd(pts, adj, dist) : null;
  const t = endKey ? { k: endKey, d: 0 } : pickEnd ? null : nearest(to, notRunwayOnly);
  if (!s || !t || s.d > 600 || t.d > 250) return null;

  // Dijkstra (graphs here have a few thousand nodes; a simple binary heap keeps it instant).
  const d = new Map<string, number>([[s.k, 0]]), prev = new Map<string, { from: string; name: string; kind: string; len: number }>();
  const heap: Array<[number, string]> = [[0, s.k]];
  const push = (x: [number, number | string] & [number, string]) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
  const pop = () => { const top = heap[0]!; const last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && heap[a]![0] < heap[m]![0]) m = a; if (b < heap.length && heap[b]![0] < heap[m]![0]) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return top; };
  while (heap.length) {
    const [du, u] = pop();
    if (u === t.k) break;
    if (du > (d.get(u) ?? Infinity)) continue;
    for (const e of adj.get(u) ?? []) {
      const nd = du + e.w;
      if (nd < (d.get(e.to) ?? Infinity)) { d.set(e.to, nd); prev.set(e.to, { from: u, name: e.name, kind: e.kind, len: e.len }); push([nd, e.to]); }
    }
  }
  if (!d.has(t.k)) return null;

  const keys: string[] = [t.k]; const legs: Array<{ name: string; kind: string; len: number }> = [];
  for (let k = t.k; k !== s.k;) { const p = prev.get(k)!; legs.unshift({ name: p.name, kind: p.kind, len: p.len }); keys.unshift(p.from); k = p.from; }
  const points: Pt[] = [from, ...keys.map((k) => pts.get(k)!), ...(pickEnd ? [] : [to])];
  // Taxiway names in order, each once per stretch ("A, B2, K"). Unnamed and apron lanes are skipped.
  const via: string[] = [];
  for (const g of legs) if (g.kind === "taxi" && g.name && via.at(-1) !== g.name) via.push(g.name);
  return { points, via, lengthM: Math.round(s.d + t.d + legs.reduce((a, g) => a + g.len, 0)), crossesRunway: legs.some((g) => g.kind === "runway") };
}
