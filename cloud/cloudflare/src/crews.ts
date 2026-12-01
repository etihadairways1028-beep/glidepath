/**
 * Crews: fly with friends. A pilot makes a crew and shares its 6-letter code; friends join with it.
 * While a member flies, the app sends a position every 15 seconds (only for pilots in a crew), and
 * crewmates see each other on the map. Each week the crew has one route to fly (the owner picks it,
 * or Glidepath suggests one), ranked by landing, and a shared logbook of the crew's recent flights.
 * Built only from what members sync; nothing is shown outside the crew.
 */
import { cleanLive, cleanName } from "./social";

type D1 = D1Database;
export const CREW_LIMIT = 10, MEMBER_LIMIT = 50, LIVE_FRESH_MS = 10 * 60_000;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function crewCode(): string {
  const a = new Uint8Array(6); crypto.getRandomValues(a);
  return [...a].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}
export const normCode = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  return /^[A-Z0-9]{6}$/.test(s) ? s : null;
};
const icao = (v: unknown): string | null => (typeof v === "string" && /^[A-Z0-9]{3,4}$/i.test(v.trim()) ? v.trim().toUpperCase() : null);

/** Monday 00:00 UTC to the next Monday, and a key like 2026-W49. */
export function weekRange(now = Date.now()): { from: number; to: number; key: string } {
  const d = new Date(now), day = (d.getUTCDay() + 6) % 7;
  const from = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  const thu = new Date(from + 3 * 86_400_000), jan1 = Date.UTC(thu.getUTCFullYear(), 0, 1);
  const wk = Math.floor((thu.getTime() - jan1) / (7 * 86_400_000)) + 1;
  return { from, to: from + 7 * 86_400_000, key: `${thu.getUTCFullYear()}-W${String(wk).padStart(2, "0")}` };
}

/** Short, well-known routes most sim pilots have the scenery and the aircraft for. */
export const SUGGESTED: Array<[string, string]> = [
  ["EGLL", "EHAM"], ["KJFK", "KBOS"], ["EDDF", "LOWW"], ["OMDB", "OOMS"], ["KSFO", "KLAX"], ["RJTT", "RJBB"],
  ["YSSY", "YMML"], ["LEMD", "LEBL"], ["LFPG", "LSZH"], ["KATL", "KMIA"], ["EGKK", "EIDW"], ["CYYZ", "KORD"],
  ["EDDM", "LIRF"], ["KDEN", "KLAS"], ["WSSS", "WMKK"], ["EKCH", "ENGM"], ["LTFM", "LGAV"], ["KSEA", "CYVR"],
];
export function suggestedEvent(crewId: string, weekKey: string): [string, string] {
  let h = 0; for (const c of crewId + weekKey) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SUGGESTED[h % SUGGESTED.length]!;
}

export interface CrewFlight { pilot: string; you?: boolean; callsign: string | null; dep: string | null; arr: string | null; aircraft: string | null; at: number; minutes: number | null; score: number | null; grade: string | null; fpm: number | null }

/** One synced flight, reduced to what crewmates see. */
export function crewFlight(summary: string, pilot: string, you: boolean): CrewFlight | null {
  let f: Record<string, unknown>;
  try { f = JSON.parse(summary); } catch { return null; }
  if ((f.simulator as { source?: string } | undefined)?.source === "replay") return null;
  const ls = Array.isArray(f.landings) ? (f.landings as Array<Record<string, unknown>>) : [];
  const best = ls.filter((l) => Number.isFinite(Number(l.score))).sort((a, b) => Number(b.score) - Number(a.score))[0];
  const plan = (f.plan ?? {}) as { origin?: { icao?: string }; destination?: { icao?: string } };
  const off = Number(f.offBlockAt ?? f.startedAt ?? 0), on = Number(f.onBlockAt ?? f.endedAt ?? 0);
  const fpm = best ? Number(best.touchdownVsFpm) : NaN;
  return {
    pilot, ...(you ? { you: true } : {}),
    callsign: typeof f.callsign === "string" ? f.callsign.slice(0, 12) : null,
    dep: icao(f.departureIcao) ?? icao(plan.origin?.icao), arr: icao(f.arrivalIcao) ?? icao(plan.destination?.icao),
    aircraft: typeof (f.aircraft as { icaoType?: unknown } | undefined)?.icaoType === "string" ? String((f.aircraft as { icaoType: string }).icaoType).slice(0, 8) : null,
    at: off || on, minutes: off && on && on > off ? Math.round((on - off) / 60_000) : null,
    score: best ? Math.round(Number(best.score)) : null, grade: best && typeof best.grade === "string" ? best.grade.slice(0, 3) : null,
    fpm: Number.isFinite(fpm) ? Math.round(Math.abs(fpm)) : null,
  };
}

/** Best event landing per pilot: flights that week from dep to arr, highest score, then softest. */
export function eventBoard(flights: Array<CrewFlight & { uid: string }>, dep: string, arr: string): Array<CrewFlight & { rank: number }> {
  const best = new Map<string, CrewFlight & { uid: string }>();
  for (const f of flights) {
    if (f.dep !== dep || f.arr !== arr || f.score === null) continue;
    const cur = best.get(f.uid);
    if (!cur || f.score > cur.score! || (f.score === cur.score && (f.fpm ?? 9999) < (cur.fpm ?? 9999))) best.set(f.uid, f);
  }
  return [...best.values()].sort((a, b) => b.score! - a.score! || (a.fpm ?? 9999) - (b.fpm ?? 9999) || a.at - b.at)
    .map(({ uid, ...f }, i) => ({ ...f, rank: i + 1 }));
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Max-Age": "86400" };
/** Airline ranks by flights flown on the airline's network. */
export const RANKS: Array<[number, string]> = [[0, "Cadet"], [5, "Second Officer"], [15, "First Officer"], [35, "Senior First Officer"], [60, "Captain"], [100, "Senior Captain"], [200, "Chief Pilot"]];
export function rankFor(flights: number): { rank: string; next: string | null; toNext: number | null } {
  let i = 0; for (let k = 0; k < RANKS.length; k++) if (flights >= RANKS[k]![0]) i = k;
  const nx = RANKS[i + 1];
  return { rank: RANKS[i]![1], next: nx ? nx[1] : null, toNext: nx ? nx[0] - flights : null };
}
/** A flight counts for the airline when it flies one of its routes, either way round. */
export function onNetwork(f: { dep: string | null; arr: string | null }, routes: Array<{ dep: string; arr: string }>): boolean {
  return !!f.dep && !!f.arr && routes.some((r) => (r.dep === f.dep && r.arr === f.arr) || (r.dep === f.arr && r.arr === f.dep));
}
export function cleanMessage(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").replace(/\s+\n/g, "\n").trim().slice(0, 400);
  return t.length ? t : null;
}

const json = (status: number, b: unknown) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const fail = (status: number, error: string) => json(status, { error });

interface User { id: string; display_name: string | null }

/** Handles /crews... and /crew/pos for a signed-in user. Returns null for other paths. */
export async function crewRoute(p: string, req: Request, db: D1, user: User, readBody: () => Promise<Record<string, unknown> | null>): Promise<Response | null> {
  const myName = () => cleanName(user.display_name) ?? `Pilot ${user.id.slice(0, 4).toUpperCase()}`;
  const memberOf = (id: string) => db.prepare("SELECT 1 AS x FROM crew_members WHERE crew_id = ? AND user_id = ?").bind(id, user.id).first<{ x: number }>();

  if (p === "/crew/pos" && req.method === "POST") {
    const inCrew = await db.prepare("SELECT 1 AS x FROM crew_members WHERE user_id = ? LIMIT 1").bind(user.id).first();
    if (!inCrew) return json(200, { ok: true, skipped: true });
    const clean = cleanLive(await readBody());
    if (!clean) return fail(400, "No position yet.");
    const prev = await db.prepare("SELECT updated_at FROM crew_live WHERE user_id = ?").bind(user.id).first<{ updated_at: number }>();
    if (prev && Date.now() - prev.updated_at < 8000) return json(200, { ok: true, skipped: true });
    await db.prepare("INSERT OR REPLACE INTO crew_live (user_id, data, updated_at) VALUES (?, ?, ?)").bind(user.id, JSON.stringify(clean), Date.now()).run();
    return json(200, { ok: true });
  }
  if (p === "/crew/pos" && req.method === "DELETE") {
    await db.prepare("DELETE FROM crew_live WHERE user_id = ?").bind(user.id).run();
    return json(200, { ok: true });
  }

  if (p === "/crews" && req.method === "GET") {
    const { results } = await db.prepare(
      "SELECT c.id, c.name, c.code, c.owner_id, (SELECT COUNT(*) FROM crew_members m2 WHERE m2.crew_id = c.id) AS members, " +
      "(SELECT COUNT(*) FROM crew_members m3 JOIN crew_live l ON l.user_id = m3.user_id WHERE m3.crew_id = c.id AND l.updated_at > ?) AS flying " +
      "FROM crews c JOIN crew_members m ON m.crew_id = c.id WHERE m.user_id = ? ORDER BY m.joined_at",
    ).bind(Date.now() - LIVE_FRESH_MS, user.id).all<{ id: string; name: string; code: string; owner_id: string; members: number; flying: number }>();
    return json(200, { crews: results.map((c) => ({ id: c.id, name: c.name, code: c.code, owner: c.owner_id === user.id, members: c.members, flying: c.flying })) });
  }
  if (p === "/crews" && req.method === "POST") {
    const b = await readBody();
    const name = cleanName(b?.name);
    if (!name) return fail(400, "Give the crew a name (2 to 24 characters).");
    const n = await db.prepare("SELECT COUNT(*) AS n FROM crew_members WHERE user_id = ?").bind(user.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= CREW_LIMIT) return fail(400, `You're in ${CREW_LIMIT} crews already. Leave one first.`);
    const id = crypto.randomUUID();
    for (let i = 0; i < 5; i++) {
      const code = crewCode();
      try {
        await db.batch([
          db.prepare("INSERT INTO crews (id, name, code, owner_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, name, code, user.id, Date.now()),
          db.prepare("INSERT INTO crew_members (crew_id, user_id, name, joined_at) VALUES (?, ?, ?, ?)").bind(id, user.id, cleanName(b?.pilot) ?? myName(), Date.now()),
        ]);
        return json(200, { id, name, code });
      } catch (e) { if (!String(e).includes("UNIQUE")) throw e; }
    }
    return fail(500, "Couldn't make a code. Try again.");
  }
  if (p === "/crews/join" && req.method === "POST") {
    const b = await readBody();
    const code = normCode(b?.code);
    if (!code) return fail(400, "A crew code is 6 letters and numbers.");
    const crew = await db.prepare("SELECT id, name FROM crews WHERE code = ?").bind(code).first<{ id: string; name: string }>();
    if (!crew) return fail(404, "No crew has that code. Check it with whoever sent it.");
    if (await memberOf(crew.id)) return json(200, { id: crew.id, name: crew.name, already: true });
    const [mine, size] = await Promise.all([
      db.prepare("SELECT COUNT(*) AS n FROM crew_members WHERE user_id = ?").bind(user.id).first<{ n: number }>(),
      db.prepare("SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = ?").bind(crew.id).first<{ n: number }>(),
    ]);
    if ((mine?.n ?? 0) >= CREW_LIMIT) return fail(400, `You're in ${CREW_LIMIT} crews already. Leave one first.`);
    if ((size?.n ?? 0) >= MEMBER_LIMIT) return fail(400, `That crew is full (${MEMBER_LIMIT} pilots).`);
    await db.prepare("INSERT INTO crew_members (crew_id, user_id, name, joined_at) VALUES (?, ?, ?, ?)").bind(crew.id, user.id, cleanName(b?.pilot) ?? myName(), Date.now()).run();
    return json(200, { id: crew.id, name: crew.name });
  }

  // Everyone flying in any of my crews, for the map (one entry per pilot, not me).
  if (p === "/crews/live" && req.method === "GET") {
    const { results } = await db.prepare(
      "SELECT DISTINCT l.user_id AS uid, l.data AS data, l.updated_at AS seen, (SELECT m2.name FROM crew_members m2 WHERE m2.user_id = l.user_id AND m2.crew_id = m.crew_id) AS name, " +
      "(SELECT c.name FROM crews c WHERE c.id = m.crew_id) AS crew FROM crew_members me JOIN crew_members m ON m.crew_id = me.crew_id JOIN crew_live l ON l.user_id = m.user_id " +
      "WHERE me.user_id = ? AND m.user_id != ? AND l.updated_at > ?",
    ).bind(user.id, user.id, Date.now() - LIVE_FRESH_MS).all<{ uid: string; data: string; seen: number; name: string; crew: string }>();
    const seen = new Set<string>(), pilots: unknown[] = [];
    for (const r of results) {
      if (seen.has(r.uid)) continue; seen.add(r.uid);
      try { pilots.push({ ...JSON.parse(r.data), name: r.name, crew: r.crew, seenAgoS: Math.round((Date.now() - r.seen) / 1000) }); } catch { /* skip */ }
    }
    return json(200, { pilots });
  }

  const m = /^\/crews\/([0-9a-f-]{36})(\/[a-z]+)?$/.exec(p);
  if (!m) return null;
  const id = m[1]!, sub = m[2] ?? "";
  const crew = await db.prepare("SELECT id, name, code, owner_id, event_dep, event_arr, event_week FROM crews WHERE id = ?").bind(id).first<{ id: string; name: string; code: string; owner_id: string; event_dep: string | null; event_arr: string | null; event_week: string | null }>();
  if (!crew || !(await memberOf(id))) return fail(404, "You're not in that crew.");
  const owner = crew.owner_id === user.id;
  const week = weekRange();

  if (sub === "/leave" && req.method === "POST") {
    await db.prepare("DELETE FROM crew_members WHERE crew_id = ? AND user_id = ?").bind(id, user.id).run();
    const left = await db.prepare("SELECT user_id FROM crew_members WHERE crew_id = ? ORDER BY joined_at LIMIT 1").bind(id).first<{ user_id: string }>();
    if (!left) await db.prepare("DELETE FROM crews WHERE id = ?").bind(id).run();
    else if (owner) await db.prepare("UPDATE crews SET owner_id = ? WHERE id = ?").bind(left.user_id, id).run();
    return json(200, { ok: true });
  }
  if (sub === "/event" && req.method === "POST") {
    if (!owner) return fail(403, "Only the crew's owner picks the route.");
    const b = await readBody();
    const dep = icao(b?.dep), arr = icao(b?.arr);
    if (!dep || !arr || dep === arr) return fail(400, "Use two different ICAO codes, like EGLL and EHAM.");
    await db.prepare("UPDATE crews SET event_dep = ?, event_arr = ?, event_week = ? WHERE id = ?").bind(dep, arr, week.key, id).run();
    return json(200, { ok: true });
  }
  if (sub === "/name" && req.method === "POST") {
    const name = cleanName((await readBody())?.name);
    if (!name) return fail(400, "Names are 2 to 24 characters.");
    await db.prepare("UPDATE crew_members SET name = ? WHERE crew_id = ? AND user_id = ?").bind(name, id, user.id).run();
    return json(200, { ok: true });
  }
  if (sub === "/remove" && req.method === "POST") {
    if (!owner) return fail(403, "Only the crew's owner can remove pilots.");
    const uid = await memberByRef(db, id, String((await readBody())?.member ?? ""));
    if (!uid || uid === user.id) return fail(400, "Pick a pilot to remove.");
    await db.prepare("DELETE FROM crew_members WHERE crew_id = ? AND user_id = ?").bind(id, uid).run();
    return json(200, { ok: true });
  }
  if (sub === "/chat" && req.method === "GET") {
    const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
    const { results } = await db.prepare(
      "SELECT id, user_id AS uid, name, body, at FROM crew_messages WHERE crew_id = ? AND id > ? ORDER BY id DESC LIMIT 80",
    ).bind(id, after).all<{ id: number; uid: string; name: string; body: string; at: number }>();
    return json(200, { messages: results.reverse().map((r) => ({ id: r.id, name: r.name, body: r.body, at: r.at, you: r.uid === user.id, mine: r.uid === user.id || owner })) });
  }
  if (sub === "/chat" && req.method === "POST") {
    const b = await readBody();
    const body = cleanMessage(b?.body);
    if (!body) return fail(400, "Write a message first.");
    const last = await db.prepare("SELECT at FROM crew_messages WHERE crew_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1").bind(id, user.id).first<{ at: number }>();
    if (last && Date.now() - last.at < 1500) return fail(429, "One moment between messages.");
    const me = await db.prepare("SELECT name FROM crew_members WHERE crew_id = ? AND user_id = ?").bind(id, user.id).first<{ name: string }>();
    await db.batch([
      db.prepare("INSERT INTO crew_messages (crew_id, user_id, name, body, at) VALUES (?, ?, ?, ?, ?)").bind(id, user.id, me?.name ?? "Pilot", body, Date.now()),
      db.prepare("DELETE FROM crew_messages WHERE crew_id = ? AND at < ?").bind(id, Date.now() - 30 * 86_400_000),
    ]);
    return json(200, { ok: true });
  }
  if (sub === "/unsend" && req.method === "POST") {
    const mid = Number((await readBody())?.id);
    if (!Number.isInteger(mid)) return fail(400, "Pick a message.");
    await db.prepare(`DELETE FROM crew_messages WHERE crew_id = ? AND id = ?${owner ? "" : " AND user_id = ?"}`).bind(...(owner ? [id, mid] : [id, mid, user.id])).run();
    return json(200, { ok: true });
  }
  if (sub === "/airline" && req.method === "POST") {
    if (!owner) return fail(403, "Only the crew's owner sets up the airline.");
    const b = await readBody();
    if (b?.off === true) { await db.batch([db.prepare("DELETE FROM crew_airline WHERE crew_id = ?").bind(id), db.prepare("DELETE FROM crew_routes WHERE crew_id = ?").bind(id)]); return json(200, { ok: true }); }
    const code = typeof b?.code === "string" && /^[A-Z]{3}$/i.test(b.code.trim()) ? b.code.trim().toUpperCase() : null;
    if (!code) return fail(400, "An airline code is three letters, like GLX.");
    const hub = b?.hub == null || b.hub === "" ? null : icao(b.hub);
    if (b?.hub && !hub) return fail(400, "The hub is an ICAO code, like OMDB.");
    await db.prepare("INSERT OR REPLACE INTO crew_airline (crew_id, code, hub, updated_at) VALUES (?, ?, ?, ?)").bind(id, code, hub, Date.now()).run();
    return json(200, { ok: true });
  }
  if (sub === "/routes" && req.method === "POST") {
    if (!owner) return fail(403, "Only the crew's owner changes the routes.");
    const b = await readBody();
    const dep = icao(b?.dep), arr = icao(b?.arr);
    if (!dep || !arr || dep === arr) return fail(400, "Use two different ICAO codes, like OMDB and EGLL.");
    if (b?.remove === true) { await db.prepare("DELETE FROM crew_routes WHERE crew_id = ? AND ((dep = ? AND arr = ?) OR (dep = ? AND arr = ?))").bind(id, dep, arr, arr, dep).run(); return json(200, { ok: true }); }
    const n = await db.prepare("SELECT COUNT(*) AS n FROM crew_routes WHERE crew_id = ?").bind(id).first<{ n: number }>();
    if ((n?.n ?? 0) >= 80) return fail(400, "An airline can have up to 80 routes.");
    await db.prepare("INSERT OR IGNORE INTO crew_routes (crew_id, dep, arr) VALUES (?, ?, ?)").bind(id, dep, arr).run();
    return json(200, { ok: true });
  }
  if (sub !== "" || req.method !== "GET") return fail(404, "Not found.");

  const { results: members } = await db.prepare(
    "SELECT m.user_id AS uid, m.name AS name, l.data AS live, l.updated_at AS seen FROM crew_members m LEFT JOIN crew_live l ON l.user_id = m.user_id WHERE m.crew_id = ? ORDER BY m.joined_at",
  ).bind(id).all<{ uid: string; name: string; live: string | null; seen: number | null }>();
  const names = new Map(members.map((r) => [r.uid, r.name]));
  // A member key that isn't the account id: lets the owner remove someone without exposing ids.
  const ref = async (uid: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${id}:${uid}`)))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  const outMembers = await Promise.all(members.map(async (r) => {
    let live: unknown = null;
    if (r.live && r.seen && now - r.seen < LIVE_FRESH_MS) { try { live = { ...JSON.parse(r.live), seenAgoS: Math.round((now - r.seen) / 1000) }; } catch { live = null; } }
    return { ref: await ref(r.uid), name: r.name, you: r.uid === user.id, owner: r.uid === crew.owner_id, live };
  }));

  const ids = members.map((r) => r.uid);
  const ph = ids.map(() => "?").join(",");
  const since = Math.min(week.from, now - 30 * 86_400_000);
  const { results: rows } = ids.length ? await db.prepare(
    `SELECT user_id AS uid, summary FROM flights WHERE status = 'completed' AND off_block_at >= ? AND user_id IN (${ph}) ORDER BY off_block_at DESC LIMIT 400`,
  ).bind(since, ...ids).all<{ uid: string; summary: string }>() : { results: [] as Array<{ uid: string; summary: string }> };
  const flights = rows.map((r) => { const f = crewFlight(r.summary, names.get(r.uid) ?? "Pilot", r.uid === user.id); return f ? { ...f, uid: r.uid } : null; }).filter((f): f is CrewFlight & { uid: string } => !!f);

  // Airline mode: the network, and each pilot's flights on it since they joined.
  const airlineRow = await db.prepare("SELECT code, hub FROM crew_airline WHERE crew_id = ?").bind(id).first<{ code: string; hub: string | null }>();
  let airline: unknown = null;
  if (airlineRow) {
    const { results: routes } = await db.prepare("SELECT dep, arr FROM crew_routes WHERE crew_id = ? ORDER BY dep, arr").bind(id).all<{ dep: string; arr: string }>();
    const { results: joined } = await db.prepare("SELECT user_id AS uid, joined_at FROM crew_members WHERE crew_id = ?").bind(id).all<{ uid: string; joined_at: number }>();
    const since = Math.min(...joined.map((j) => j.joined_at), now);
    const { results: all } = ids.length ? await db.prepare(
      `SELECT user_id AS uid, summary FROM flights WHERE status = 'completed' AND off_block_at >= ? AND user_id IN (${ph}) ORDER BY off_block_at DESC LIMIT 3000`,
    ).bind(since, ...ids).all<{ uid: string; summary: string }>() : { results: [] as Array<{ uid: string; summary: string }> };
    const joinedAt = new Map(joined.map((j) => [j.uid, j.joined_at]));
    const per = new Map<string, { flights: number; minutes: number; scores: number[] }>();
    for (const r of all) {
      const f = crewFlight(r.summary, "", false);
      if (!f || f.at < (joinedAt.get(r.uid) ?? 0) || !onNetwork(f, routes)) continue;
      const p = per.get(r.uid) ?? { flights: 0, minutes: 0, scores: [] };
      p.flights++; p.minutes += f.minutes ?? 0; if (f.score !== null) p.scores.push(f.score);
      per.set(r.uid, p);
    }
    const roster = members.map((m) => {
      const p = per.get(m.uid) ?? { flights: 0, minutes: 0, scores: [] };
      return { name: m.name, you: m.uid === user.id, flights: p.flights, hours: Math.round(p.minutes / 6) / 10, avgScore: p.scores.length ? Math.round(p.scores.reduce((a, b) => a + b, 0) / p.scores.length) : null, ...rankFor(p.flights) };
    }).sort((a, b) => b.flights - a.flights || b.hours - a.hours);
    airline = { code: airlineRow.code, hub: airlineRow.hub, routes, roster, totalFlights: roster.reduce((a, r) => a + r.flights, 0) };
  }

  const [dep, arr] = crew.event_week === week.key && crew.event_dep && crew.event_arr ? [crew.event_dep, crew.event_arr] : suggestedEvent(id, week.key);
  const inWeek = flights.filter((f) => f.at >= week.from && f.at < week.to);
  return json(200, {
    id, name: crew.name, code: crew.code, owner,
    members: owner ? outMembers : outMembers.map(({ ref: _r, ...m }) => m),
    event: { week: week.key, endsAt: week.to, dep, arr, picked: crew.event_week === week.key, board: eventBoard(inWeek, dep, arr) },
    logbook: flights.slice(0, 40).map(({ uid: _u, ...f }) => f),
    airline,
    stats: { flightsThisWeek: inWeek.length, hoursThisWeek: Math.round(inWeek.reduce((s, f) => s + (f.minutes ?? 0), 0) / 6) / 10 },
  });
}

/** Owner removal uses a member ref; turn it back into the account id. */
export async function memberByRef(db: D1, crewId: string, refHex: string): Promise<string | null> {
  const { results } = await db.prepare("SELECT user_id FROM crew_members WHERE crew_id = ?").bind(crewId).all<{ user_id: string }>();
  for (const r of results) {
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${crewId}:${r.user_id}`)))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
    if (h === refHex) return r.user_id;
  }
  return null;
}
