/**
 * What the pilot put in the aircraft's MCDU / CDU: runways, SID, STAR, approach and their
 * transitions, read from the aircraft's own remote-display feed and mirrored into Glidepath.
 *
 * Every add-on keeps its own flight management computer; there is no simulator-wide way to read
 * it. These aircraft share their MCDU screen with other programs, so Glidepath reads the screen
 * while you use the departure and arrival pages:
 *  - Fenix A320 (v2): the built-in data service, 127.0.0.1:8083 (GraphQL, aircraft.mcduN.display)
 *  - FlyByWire A32NX: SimBridge's remote-MCDU socket, 127.0.0.1:8380/interfaces/v1/mcdu
 *  - PMDG 737 / 777: the CDU screen SimConnect client data (adapters/msfs.ts), once
 *    "EnableCDUBroadcast.0=1" is in the aircraft's options file (pmdgEnableCdu below).
 * Nothing here presses a key or changes the aircraft; Glidepath only reads.
 */
import WebSocket from "ws";
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Logger } from "./log.js";

export type Color = "w" | "g" | "y" | "a" | "c" | "m" | "r";
/** One screen: 14 rows of 24 characters (title, 6 label/value pairs, scratchpad), each with a colour. */
export interface CduScreen { rows: string[]; colors: Color[][] }

export interface FmsProcs {
  source: string;
  origin?: string; dest?: string;
  depRunway?: string; sid?: string; sidTrans?: string;
  arrRunway?: string; star?: string; starTrans?: string; approach?: string; appTrans?: string;
  /** When something last changed (ms). */
  at: number;
}

/* ---------------- screen helpers ---------------- */
const W = 24;
export function blankScreen(): CduScreen {
  return { rows: Array.from({ length: 14 }, () => " ".repeat(W)), colors: Array.from({ length: 14 }, () => Array<Color>(W).fill("w")) };
}
/** Write text into a row at a column (clipped to the screen). */
export function put(s: CduScreen, row: number, col: number, text: string, color: Color | Color[]): void {
  if (row < 0 || row >= s.rows.length) return;
  const r = s.rows[row]!.split("");
  for (let i = 0; i < text.length; i++) {
    const c = col + i;
    if (c < 0 || c >= W) continue;
    r[c] = text[i]!;
    s.colors[row]![c] = Array.isArray(color) ? (color[i] ?? "w") : color;
  }
  s.rows[row] = r.join("");
}

interface Tok { text: string; start: number; end: number; color: Color }
/** Words on a row (a single space joins words, two or more split them), with their colour. */
function tokens(s: CduScreen, row: number): Tok[] {
  const line = s.rows[row] ?? "", out: Tok[] = [];
  const re = /\S+(?: \S+)*/g;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const cols = s.colors[row]!.slice(m.index, m.index + m[0].length);
    const count = new Map<Color, number>(); for (const c of cols) count.set(c, (count.get(c) ?? 0) + 1);
    const color = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "w";
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length, color });
  }
  return out;
}
/** Split a token on wide gaps the joiner kept ("27R  BPK7G" never; "NO SID" stays one). */
const NONE = /^(-+|_+|#+|□+|NONE|NO( SID| STAR| TRANS| VIA)?|N\/A)$/;
const clean = (t: string) => t.replace(/[<>*{}\[\]]/g, "").trim();
const isRwy = (t: string) => /^(RW)?\d{2}[LRC]?$/.test(t);
const rwy = (t: string) => t.replace(/^RW/, "");
const isProc = (t: string) => /^[A-Z0-9]{2,7}$/.test(t) && !NONE.test(t);
const isAppr = (t: string) => /\d{2}[LRC]?(-?[A-Z])?$/.test(t.replace(/\s+/g, "")) && /^[A-Z]/.test(t) && !NONE.test(t);

/** Assign the value row's words to the label row's headings by nearest column. */
function byHeading(s: CduScreen, labelRow: number, heads: string[]): Record<string, Tok | undefined> {
  const label = s.rows[labelRow] ?? "", vals = tokens(s, labelRow + 1).flatMap((t) => splitWide(t));
  const pos: Array<[string, number]> = [];
  for (const h of heads) { const i = label.indexOf(h); if (i >= 0) pos.push([h, i + h.length / 2]); }
  const out: Record<string, Tok | undefined> = {};
  for (const v of vals) {
    const mid = (v.start + v.end) / 2;
    const best = pos.map(([h, c]) => [h, Math.abs(c - mid)] as const).sort((a, b) => a[1] - b[1])[0];
    if (best && !out[best[0]]) out[best[0]] = v;
  }
  return out;
}
/** "ILS27L  OCK1A" can arrive as one token if only single spaces sit between; split words that look like two values. */
function splitWide(t: Tok): Tok[] {
  if (!/ /.test(t.text) || /^NO /.test(t.text) || /^(ILS|LOC|RNAV|RNP|VOR|NDB|GLS|GPS|LDA|SDF) \d/.test(t.text)) return [t];
  const out: Tok[] = []; let at = t.start;
  for (const w of t.text.split(" ")) { out.push({ ...t, text: w, start: at, end: at + w.length }); at += w.length + 1; }
  return out;
}

/* ---------------- page readers ---------------- */
export interface PageRead {
  page: "airbus-dep" | "airbus-arr" | "boeing-dep" | "boeing-arr" | "other";
  airport?: string;
  /** Values on the page, and whether each is already in the active plan (green / ACT) or still temporary. */
  values: Partial<Record<keyof Omit<FmsProcs, "source" | "at" | "origin" | "dest">, { v: string; active: boolean }>>;
}

export function readPage(s: CduScreen): PageRead {
  const title = (s.rows[0] ?? "").replace(/\s+/g, " ").trim();
  const values: PageRead["values"] = {};
  const set = (k: keyof PageRead["values"], t: Tok | undefined, ok: (x: string) => boolean, map = (x: string) => x) => {
    if (!t) return; const v = clean(t.text); if (!ok(v)) return;
    values[k] = { v: map(v), active: t.color === "g" };
  };
  // Airbus (Fenix, FlyByWire): DEPARTURES FROM EGLL / ARRIVAL TO EGCC
  let m = /^DEPARTURES? (?:FROM )?([A-Z]{4})\b/.exec(title) ?? /DEPARTURES? FROM ([A-Z]{4})/.exec(title);
  if (m) {
    const lr = findRow(s, (r) => /RWY/.test(r) && /SID/.test(r));
    if (lr >= 0) {
      const h = byHeading(s, lr, ["RWY", "SID", "TRANS"]);
      set("depRunway", h.RWY, isRwy, rwy); set("sid", h.SID, isProc); set("sidTrans", h.TRANS, isProc);
    }
    return { page: "airbus-dep", airport: m[1], values };
  }
  m = /ARRIVALS? (?:TO )?([A-Z]{4})\b/.exec(title);
  if (m && !/\b[A-Z]{4} ARRIVALS\b/.test(title)) {
    const lr = findRow(s, (r) => /APPR/.test(r) && /STAR/.test(r));
    if (lr >= 0) {
      const h = byHeading(s, lr, ["APPR", "VIA", "STAR"]);
      set("approach", h.APPR, isAppr, (x) => x.replace(/\s+/g, ""));
      set("appTrans", h.VIA, isProc); set("star", h.STAR, isProc);
      const tr = findRow(s, (r) => /TRANS\s*$/.test(r.trimEnd()) || /\bTRANS\b/.test(r), lr + 2);
      if (tr >= 0) { const t = tokens(s, tr + 1).filter((x) => x.start >= 12).pop(); set("starTrans", t, isProc); }
      const rw = values.approach && /(\d{2}[LRC]?)(-?[A-Z])?$/.exec(values.approach.v)?.[1];
      if (rw && values.approach) values.arrRunway = { v: rw, active: values.approach.active };
    }
    return { page: "airbus-arr", airport: m[1], values };
  }
  // Boeing (PMDG): EGLL DEPARTURES / EGCC ARRIVALS, the chosen line marked <SEL> or <ACT>
  m = /^([A-Z]{4}) (DEPARTURES|ARRIVALS)\b/.exec(title);
  if (m) {
    const dep = m[2] === "DEPARTURES";
    let left = dep ? "sid" : "star", right = dep ? "runway" : "approach";
    for (let r = 1; r <= 12; r++) {
      const row = s.rows[r] ?? "", L = row.slice(0, 12), R = row.slice(12);
      if (r % 2 === 1) { // label row: which list each side is showing
        if (/TRANS/.test(L)) left = dep ? "sidTrans" : "starTrans";
        else if (/SIDS|STARS/.test(L)) left = dep ? "sid" : "star";
        if (/TRANS/.test(R)) right = dep ? "runway" : "appTrans";
        else if (/RUNWAYS|APPROACHES/.test(R)) right = dep ? "runway" : "approach";
        continue;
      }
      // Words with their columns; a <SEL>/<ACT> marker belongs to the word beside it on its own half.
      const ws = [...row.matchAll(/\S+/g)].map((x) => ({ t: x[0], start: x.index!, end: x.index! + x[0].length }));
      let rm: [string, string] | null = null;
      ws.forEach((w, i) => {
        const mk = /^<(SEL|ACT)>$/.exec(w.t); if (!mk) return;
        const prev = ws[i - 1], next = ws[i + 1], next2 = ws[i + 2];
        if (prev && prev.start < 12 && w.start < 16 && !/^</.test(prev.t)) { if (/^[A-Z0-9]{2,7}$/.test(prev.t)) values[left as "sid"] = { v: prev.t, active: mk[1] === "ACT" }; return; }
        if (next && next.end > 12) { const two = next2 && /^\d{2}[LRC]?$/.test(next2.t) && /^[A-Z]{2,5}$/.test(next.t) ? `${next.t} ${next2.t}` : next.t; rm = [mk[1]!, two]; return; }
        if (prev && prev.start >= 12) rm = [mk[1]!, prev.t];
      });
      if (rm) {
        const [mk, raw] = rm as [string, string];
        const v = raw.trim(), act = mk === "ACT";
        if (right === "runway") { if (isRwy(v)) values.depRunway = { v: rwy(v), active: act }; }
        else if (right === "approach") { if (isAppr(v)) { values.approach = { v: v.replace(/\s+/g, ""), active: act }; const rw = /(\d{2}[LRC]?)$/.exec(v)?.[1]; if (rw) values.arrRunway = { v: rw, active: act }; } else if (isRwy(v)) values.arrRunway = { v: rwy(v), active: act }; }
        else if (right === "appTrans" && isProc(v)) values.appTrans = { v, active: act };
      }
    }
    return { page: dep ? "boeing-dep" : "boeing-arr", airport: m[1], values };
  }
  return { page: "other", values };
}
function findRow(s: CduScreen, f: (r: string) => boolean, from = 1): number {
  for (let r = from; r <= 12; r++) if (r % 2 === 1 && f(s.rows[r] ?? "")) return r;
  return -1;
}

/* ---------------- what the FMS holds, built up from the pages seen ---------------- */
export class FmsState {
  cur: FmsProcs | null = null;
  /** Temporary (yellow / SEL) values, kept until they show as active or appear on the flight plan pages. */
  private pending: PageRead | null = null;
  constructor(private onChange: (p: FmsProcs) => void) {}

  screen(source: string, s: CduScreen): void {
    const p = readPage(s);
    if (p.page === "other") {
      // After INSERT (Airbus) or EXEC (Boeing) the procedure names show on the flight plan pages.
      if (this.pending && !/TMPY|MOD /.test(s.rows[0] ?? "")) {
        const text = s.rows.join("\n");
        const named = Object.values(this.pending.values).some((x) => x && x.v.length >= 4 && text.includes(x.v));
        if (named) { this.apply(source, this.pending, true); this.pending = null; }
      }
      return;
    }
    const active = { ...p, values: Object.fromEntries(Object.entries(p.values).filter(([, x]) => x?.active)) } as PageRead;
    if (Object.keys(active.values).length) this.apply(source, active, true);
    const temp = Object.entries(p.values).filter(([, x]) => x && !x.active);
    // PMDG: <SEL> on DEP/ARR is the route as entered; Boeing pilots EXEC straight after.
    if (temp.length && p.page.startsWith("boeing")) this.apply(source, p, true);
    else this.pending = temp.length ? { ...p, values: Object.fromEntries(temp) } as PageRead : this.pending;
  }

  private apply(source: string, p: PageRead, _commit: boolean): void {
    const dep = p.page.endsWith("dep");
    const base: FmsProcs = this.cur && this.cur.source === source ? { ...this.cur } : { source, at: 0 };
    // A different airport on this page: that half of the plan starts again.
    if (dep && p.airport && base.origin && base.origin !== p.airport) { delete base.depRunway; delete base.sid; delete base.sidTrans; }
    if (!dep && p.airport && base.dest && base.dest !== p.airport) { delete base.arrRunway; delete base.star; delete base.starTrans; delete base.approach; delete base.appTrans; }
    if (p.airport) { if (dep) base.origin = p.airport; else base.dest = p.airport; }
    let changed = false;
    for (const [k, x] of Object.entries(p.values)) {
      if (!x) continue;
      const key = k as keyof FmsProcs;
      if (base[key] !== x.v) { (base as unknown as Record<string, unknown>)[key] = x.v; changed = true; }
    }
    if (!changed && this.cur) return;
    base.at = Date.now();
    this.cur = base;
    this.onChange(base);
  }
}

/* ---------------- Fenix A320: XML screens with one-letter colour codes ---------------- */
const XML_ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = (t: string) => t.replace(/&(amp|lt|gt|quot|apos|#\d+);/g, (_, e: string) => (e[0] === "#" ? String.fromCharCode(Number(e.slice(1))) : XML_ENT[e]!));
const FENIX_COLORS = new Set(["a", "c", "g", "m", "w", "y"]);
/** Fenix display XML → screen. Lowercase letters are colour (a c g m w y) or size (s l) codes; text is upper case. */
export function fenixScreen(xml: string): CduScreen {
  const s = blankScreen();
  const title = /<title>([\s\S]*?)<\/title>/.exec(xml)?.[1];
  const lines = [...xml.matchAll(/<line>([\s\S]*?)<\/line>/g)].map((m) => m[1]!);
  const row = (r: number, raw: string) => {
    let color: Color = "w"; let text = ""; const cols: Color[] = [];
    for (const ch of unxml(raw)) {
      if (FENIX_COLORS.has(ch)) { color = ch as Color; continue; }
      if (ch === "s" || ch === "l") continue;
      text += ch === "#" ? "□" : ch; cols.push(color);
    }
    put(s, r, 0, text.slice(0, W), cols);
  };
  if (title !== undefined) row(0, title);
  lines.slice(0, 12).forEach((l, i) => row(i + 1, l));
  return s;
}

/* ---------------- FlyByWire: [left, right, centre] cells with {colour} markup ---------------- */
const FBW_COLORS: Record<string, Color> = { green: "g", yellow: "y", amber: "a", cyan: "c", magenta: "m", white: "w", red: "r", inop: "w" };
function fbwCell(raw: string): { text: string; cols: Color[] } {
  let color: Color = "w"; let text = ""; const cols: Color[] = [];
  const parts = (raw ?? "").replace(/\{sp\}/g, " ").split(/(\{[a-z]+\})/);
  for (const p of parts) {
    const m = /^\{([a-z]+)\}$/.exec(p);
    if (m) { if (FBW_COLORS[m[1]!]) color = FBW_COLORS[m[1]!]!; else if (m[1] === "end") color = "w"; continue; }
    for (const ch of p.replace(/\[color\][a-z]+/g, "")) { text += ch === "\xa0" ? " " : ch; cols.push(color); }
  }
  return { text, cols };
}
/** FlyByWire's update JSON (one side) → screen. */
export function fbwScreen(side: { title?: string; lines?: Array<string[] | string> } | undefined): CduScreen | null {
  if (!side?.lines?.length) return null;
  const s = blankScreen();
  const t = fbwCell(side.title ?? "");
  put(s, 0, Math.max(0, Math.floor((W - t.text.length) / 2)), t.text, t.cols);
  side.lines.slice(0, 12).forEach((cells, i) => {
    const [l = "", r = "", c = ""] = Array.isArray(cells) ? cells : [cells];
    const L = fbwCell(l), R = fbwCell(r), C = fbwCell(c);
    put(s, i + 1, 0, L.text, L.cols);
    put(s, i + 1, W - R.text.length, R.text, R.cols);
    if (C.text.trim()) put(s, i + 1, Math.max(0, Math.floor((W - C.text.length) / 2)), C.text, C.cols);
  });
  return s;
}

/* ---------------- PMDG: 24 x 14 cells (symbol, colour, flags), column by column ---------------- */
const PMDG_COLORS: Color[] = ["w", "c", "g", "m", "a", "r"];
export function pmdgScreen(buf: Buffer): CduScreen | null {
  if (buf.length < W * 14 * 3) return null;
  const s = blankScreen();
  for (let col = 0; col < W; col++) for (let row = 0; row < 14; row++) {
    const o = (col * 14 + row) * 3, sym = buf[o]!, color = PMDG_COLORS[buf[o + 1]!] ?? "w";
    const ch = sym >= 32 && sym < 127 ? String.fromCharCode(sym) : sym === 0xea ? "□" : " ";
    put(s, row, col, ch, color);
  }
  return s;
}

/** Turn on PMDG's CDU screen sharing in every PMDG options file found (a backup is kept). */
export function pmdgEnableCdu(env = process.env): { changed: string[]; found: number } {
  const roots = [
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Packages", "Microsoft.FlightSimulator_8wekyb3d8bbwe", "LocalState", "packages"),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Packages", "Microsoft.Limitless_8wekyb3d8bbwe", "LocalState", "WASM", "MSFS2024"),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Packages", "Microsoft.Limitless_8wekyb3d8bbwe", "LocalState", "packages"),
    env.APPDATA && join(env.APPDATA, "Microsoft Flight Simulator", "Packages"),
    env.APPDATA && join(env.APPDATA, "Microsoft Flight Simulator 2024", "WASM", "MSFS2024"),
    env.APPDATA && join(env.APPDATA, "Microsoft Flight Simulator 2024", "Packages"),
  ].filter((x): x is string => !!x && existsSync(x));
  const changed: string[] = []; let found = 0;
  for (const root of roots) {
    let dirs: string[] = [];
    try { dirs = readdirSync(root).filter((d) => /^pmdg-aircraft-/i.test(d)); } catch { continue; }
    for (const d of dirs) {
      const work = join(root, d, "work");
      let files: string[] = [];
      try { files = readdirSync(work).filter((f) => /_Options\.ini$/i.test(f)); } catch { continue; }
      for (const f of files) {
        found++;
        const file = join(work, f);
        const txt = readFileSync(file, "utf8");
        const next = withSdk(txt);
        if (next === txt) continue;
        const bak = file + ".glidepath-backup";
        if (!existsSync(bak)) copyFileSync(file, bak);
        writeFileSync(file, next, "utf8");
        changed.push(file);
      }
    }
  }
  return { changed, found };
}
/** The options file with [SDK] EnableDataBroadcast=1 and EnableCDUBroadcast.0=1 (other lines untouched). */
export function withSdk(txt: string): string {
  const want: Record<string, string> = { EnableDataBroadcast: "1", "EnableCDUBroadcast.0": "1" };
  const nl = txt.includes("\r\n") ? "\r\n" : "\n";
  const lines = txt.split(/\r?\n/);
  let i = lines.findIndex((l) => /^\s*\[SDK\]\s*$/i.test(l));
  if (i < 0) { while (lines.length && lines[lines.length - 1] === "") lines.pop(); lines.push("", "[SDK]", ...Object.entries(want).map(([k, v]) => `${k}=${v}`), ""); return lines.join(nl); }
  let end = i + 1; while (end < lines.length && !/^\s*\[/.test(lines[end]!)) end++;
  for (const [k, v] of Object.entries(want)) {
    const at = lines.slice(i + 1, end).findIndex((l) => new RegExp(`^\\s*${k.replace(".", "\\.")}\\s*=`, "i").test(l));
    if (at >= 0) lines[i + 1 + at] = `${k}=${v}`;
    else { lines.splice(end, 0, `${k}=${v}`); end++; }
  }
  return lines.join(nl);
}

/* ---------------- the live readers ---------------- */
export interface FmsSourceState { fenix: boolean; fbw: boolean; pmdg: boolean }
export class FmsReader {
  readonly state: FmsState;
  readonly live: FmsSourceState = { fenix: false, fbw: false, pmdg: false };
  private stopped = false;
  private sockets: WebSocket[] = [];
  private timers: NodeJS.Timeout[] = [];
  constructor(private log: Logger, onChange: (p: FmsProcs) => void) {
    this.state = new FmsState((p) => { this.log.info(`MCDU (${p.source}): ${describe(p)}`); onChange(p); });
  }
  start(): void { this.fenix(); this.fbw(); }
  stop(): void { this.stopped = true; for (const t of this.timers) clearTimeout(t); for (const s of this.sockets) { try { s.close(); } catch { /* gone */ } } }
  /** A PMDG CDU screen from SimConnect client data. */
  pmdg(buf: Buffer): void { const s = pmdgScreen(buf); if (s) { this.live.pmdg = true; this.state.screen("PMDG CDU", s); } }

  private later(f: () => void, ms: number): void { if (!this.stopped) this.timers.push(setTimeout(f, ms)); }

  private fenix(): void {
    if (this.stopped) return;
    // 127.0.0.1, not localhost: Fenix's service listens on IPv4 only.
    const ws = new WebSocket("ws://127.0.0.1:8083/graphql", "graphql-transport-ws", { handshakeTimeout: 4000 });
    this.sockets.push(ws);
    ws.on("open", () => ws.send(JSON.stringify({ type: "connection_init" })));
    ws.on("message", (raw) => {
      let m: { type?: string; payload?: { data?: { dataRefs?: { name?: string; value?: unknown } } } };
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.type === "connection_ack") {
        ws.send(JSON.stringify({ id: "1", type: "subscribe", payload: { query: "subscription ($names: [String!]!) { dataRefs(names: $names) { name value } }", variables: { names: ["aircraft.mcdu1.display", "aircraft.mcdu2.display"] } } }));
        if (!this.live.fenix) this.log.info("MCDU: reading the Fenix A320's MCDU");
        this.live.fenix = true;
      } else if (m.type === "ping") ws.send(JSON.stringify({ type: "pong" }));
      else if (m.type === "next") {
        const v = m.payload?.data?.dataRefs?.value;
        if (typeof v === "string" && v.includes("<")) this.state.screen("Fenix MCDU", fenixScreen(v));
      }
    });
    ws.on("error", () => { /* not running: try again later */ });
    ws.on("close", () => { this.sockets = this.sockets.filter((x) => x !== ws); this.live.fenix = false; this.later(() => this.fenix(), 10_000); });
  }

  private fbw(): void {
    if (this.stopped) return;
    const ws = new WebSocket("ws://127.0.0.1:8380/interfaces/v1/mcdu", { handshakeTimeout: 4000 });
    this.sockets.push(ws);
    let poll: NodeJS.Timeout | null = null;
    ws.on("open", () => { ws.send("requestUpdate"); poll = setInterval(() => { try { ws.send("requestUpdate"); } catch { /* closing */ } }, 15_000); });
    ws.on("message", (raw) => {
      const t = String(raw);
      if (!t.startsWith("update:")) return;
      let u: { left?: { title?: string; lines?: string[][] }; right?: { title?: string; lines?: string[][] } };
      try { u = JSON.parse(t.slice(7)); } catch { return; }
      for (const side of [u.left, u.right]) {
        const s = fbwScreen(side);
        if (s) { if (!this.live.fbw) this.log.info("MCDU: reading the FlyByWire MCDU through SimBridge"); this.live.fbw = true; this.state.screen("FlyByWire MCDU", s); break; }
      }
    });
    ws.on("error", () => { /* SimBridge not running */ });
    ws.on("close", () => { if (poll) clearInterval(poll); this.sockets = this.sockets.filter((x) => x !== ws); this.live.fbw = false; this.later(() => this.fbw(), 10_000); });
  }
}

export function describe(p: Omit<FmsProcs, "at" | "source">): string {
  const dep = [p.origin, p.depRunway && `RWY ${p.depRunway}`, p.sid, p.sidTrans && `(${p.sidTrans})`].filter(Boolean).join(" ");
  const arr = [p.dest, p.starTrans && `(${p.starTrans})`, p.star, p.approach, p.appTrans && `via ${p.appTrans}`].filter(Boolean).join(" ");
  return [dep, arr].filter(Boolean).join(" → ") || "nothing yet";
}
