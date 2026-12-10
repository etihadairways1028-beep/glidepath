/**
 * Glidepath accounts (Cloudflare Workers + D1, see cloud/cloudflare). Optional:
 * with no cloud config, everything here reports "not set up" and the app works
 * exactly as before.
 *
 *  - Config is public (just the service address). It's read from ./cloud.json,
 *    falling back to the hosted site's copy so the app inside the Bridge finds it too.
 *  - Several accounts can be signed in on one device; each keeps its own
 *    session token. One is active at a time.
 *  - Completed flight summaries are copied to the account (no telemetry),
 *    and paired Bridges are remembered so other signed-in devices find them.
 */
import { useSyncExternalStore } from "react";
import type { FlightSummary } from "@glidepath/protocol";

const HOSTED_CONFIG = "https://etihadairways1028-beep.github.io/glidepath/cloud.json";
/** The live accounts service. Used when no cloud.json can be read (offline at start, or a blocked network), so the app never claims accounts are off. */
const BUILT_IN_API = "https://glidepath-accounts.webeyepagesdev.workers.dev";
/** The website on Cloudflare Pages forwards /acct to the accounts service. Some networks block *.workers.dev, so try this first. */
export const SITE = "https://glidepath-ad9.pages.dev";
const PROXY = `${SITE}/acct`;
let bases: string[] = [];

export interface CloudAccount { slot: string; userId: string; email: string; name: string | null }
export interface EmailPrefs { debrief: boolean; inflight: boolean; signin: boolean }
export interface CloudProfile { email: string; display_name: string | null; monthly_email: boolean; email_prefs?: EmailPrefs }
export interface SavedBridge { bridge_id: string; name: string | null; addresses: string[]; port: number; token: string; updated_at: string }

interface CloudState {
  status: "loading" | "off" | "ready";
  accounts: CloudAccount[];
  active: string | null;
  profile: CloudProfile | null;
  lastSync: number | null;
  syncError: string | null;
}

let state: CloudState = { status: "loading", accounts: [], active: null, profile: null, lastSync: null, syncError: null };
const subs = new Set<() => void>();
const set = (p: Partial<CloudState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const cloudStore = { get: () => state, subscribe: (f: () => void) => { subs.add(f); return () => subs.delete(f); } };
export function useCloud(): CloudState {
  return useSyncExternalStore(cloudStore.subscribe, cloudStore.get, cloudStore.get);
}

let api: string | null = null;

const ls = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const tokenKey = (slot: string) => `gp-auth-${slot}`;
export const activeAccount = () => state.accounts.find((a) => a.slot === state.active) ?? null;

class CloudError extends Error {}
/** Call the accounts service as the given account (or none). Throws CloudError with a message for people. */
async function call<T>(path: string, init: { method?: string; body?: unknown; slot?: string | null } = {}): Promise<T> {
  if (!api) throw new CloudError("Accounts aren't set up yet.");
  const token = init.slot ? ls.get<string | null>(tokenKey(init.slot), null) : null;
  let r: Response | null = null;
  // Try the website's own address first, then the service directly; remember whichever works.
  for (const base of bases.length ? bases : [api]) {
    try {
      r = await fetch(`${base}${path}`, {
        method: init.method ?? "GET",
        headers: { ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
      // A site without the forwarder answers 404 with a web page; the service itself answers in JSON.
      if (r.status === 404 && base === PROXY && !(r.headers.get("content-type") ?? "").includes("json")) { r = null; continue; }
      if (bases[0] !== base) { bases = [base, ...bases.filter((b) => b !== base)]; ls.set("gp.cloudBase", base === api ? "direct" : "proxy"); }
      break;
    } catch { r = null; }
  }
  if (!r) throw new CloudError(unreachable());
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) {
    if (r.status === 401 && init.slot && path !== "/auth/login") dropAccount(init.slot);
    throw new CloudError(j.error ?? httpError(r.status));
  }
  return j;
}
/** No answer at all: offline, or (when Cloudflare's free daily limit is used up) an error page the browser can't read. */
export function unreachable(): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "You're offline. Glidepath online (accounts, sync, crews and AI) needs the internet; flying with your PC still works.";
  return "Couldn't reach Glidepath online. If your internet is working, the free service may be busy for today: try again in a few minutes. Flying with your PC, the map and charts still work.";
}
/** An error without a message from the service itself (Cloudflare's own pages). */
export function httpError(status: number): string {
  if (status === 429) return "Glidepath online is busy: today's free allowance is used up. It resets at midnight UTC. Flying with your PC, the map and charts still work.";
  if (status >= 500) return "Glidepath online had a problem. Try again in a moment.";
  return `The account service said ${status}.`;
}
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function readConfig(): Promise<string | null> {
  for (const src of ["cloud.json", `${SITE}/cloud.json`, HOSTED_CONFIG]) {
    try {
      const r = await fetch(src, { cache: "no-cache" });
      if (!r.ok) continue;
      const j = (await r.json()) as { provider?: string; api?: string };
      if (j.api && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(j.api)) return j.api.replace(/\/$/, "");
    } catch { /* try the next one */ }
  }
  return null;
}

export async function initCloud(): Promise<void> {
  api = (await readConfig()) ?? BUILT_IN_API;
  // The service directly first: through the website's forwarder every call counts twice against the
  // free plan's daily requests. The forwarder is the fallback for networks that block workers.dev,
  // and once it's the one that works on this device it stays first.
  const proxy = location.origin === SITE ? `${SITE}/acct` : PROXY;
  bases = /^http:\/\/(localhost|127\.0\.0\.1)/.test(api) ? [api] : ls.get<string | null>("gp.cloudBase", null) === "proxy" ? [proxy, api] : [api, proxy];
  const accounts = ls.get<CloudAccount[]>("gp.accounts", []).filter((a) => ls.get<string | null>(tokenKey(a.slot), null));
  const active = ls.get<string | null>("gp.activeAccount", accounts[0]?.slot ?? null);
  set({ status: "ready", accounts, active: accounts.some((a) => a.slot === active) ? active : accounts[0]?.slot ?? null });
  void loadProfile();
}

function saveAccounts(accounts: CloudAccount[], active: string | null) {
  ls.set("gp.accounts", accounts);
  ls.set("gp.activeAccount", active);
  set({ accounts, active, profile: null });
}
/** Session ended on the server (signed out elsewhere, or expired): forget it here. */
function dropAccount(slot: string) {
  ls.del(tokenKey(slot));
  const rest = state.accounts.filter((a) => a.slot !== slot);
  saveAccounts(rest, state.active === slot ? rest[0]?.slot ?? null : state.active);
}

interface AuthReply { token: string; user: { id: string; email: string; display_name: string | null; monthly_email: boolean } }
function addSignedIn(r: AuthReply, slot: string) {
  ls.set(tokenKey(slot), r.token);
  const acct: CloudAccount = { slot, userId: r.user.id, email: r.user.email, name: r.user.display_name };
  saveAccounts([...state.accounts.filter((a) => a.slot !== slot && a.userId !== r.user.id), acct], slot);
  set({ profile: { email: r.user.email, display_name: r.user.display_name, monthly_email: r.user.monthly_email } });
}

/** Sign in. Adds the account if it's new on this device and makes it active. */
export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    const existing = state.accounts.find((a) => a.email.toLowerCase() === email.trim().toLowerCase());
    const r = await call<AuthReply>("/auth/login", { method: "POST", body: { email: email.trim(), password } });
    addSignedIn(r, existing?.slot ?? newSlot());
    return null;
  } catch (e) { return msg(e); }
}

/** Create an account (signed in straight away). */
export async function signUp(name: string, email: string, password: string): Promise<{ error: string | null; confirm: boolean }> {
  try {
    const r = await call<AuthReply>("/auth/signup", { method: "POST", body: { name: name.trim(), email: email.trim(), password } });
    addSignedIn(r, newSlot());
    return { error: null, confirm: false };
  } catch (e) { return { error: msg(e), confirm: false }; }
}

export function switchAccount(slot: string): void {
  if (!state.accounts.some((a) => a.slot === slot)) return;
  saveAccounts(state.accounts, slot);
  void loadProfile();
}

export async function signOut(slot: string): Promise<void> {
  try { await call("/auth/logout", { method: "POST", body: {}, slot }); } catch { /* already gone */ }
  ls.del(`gp.synced.${slot}`);
  dropAccount(slot);
  void loadProfile();
}

async function loadProfile(): Promise<void> {
  const a = activeAccount();
  if (!a) { set({ profile: null }); return; }
  try { set({ profile: await call<CloudProfile>("/me", { slot: a.slot }) }); } catch { set({ profile: null }); }
}

export async function setMonthlyEmail(on: boolean): Promise<string | null> {
  const a = activeAccount();
  if (!a) return "Sign in first.";
  try { set({ profile: await call<CloudProfile>("/me", { method: "PATCH", body: { monthly_email: on }, slot: a.slot }) }); return null; } catch (e) { return msg(e); }
}

/** Turn the debrief, in-flight and sign-in emails on or off. */
export async function setEmailPrefs(p: Partial<EmailPrefs>): Promise<string | null> {
  const a = activeAccount();
  if (!a) return "Sign in first.";
  try { set({ profile: await call<CloudProfile>("/me", { method: "PATCH", body: { email_prefs: p }, slot: a.slot }) }); return null; } catch (e) { return msg(e); }
}

/** Ask for a password reset link by email. Always answers the same way, account or not. */
export async function forgotPassword(email: string): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await call<{ message?: string }>("/auth/forgot", { method: "POST", body: { email: email.trim() } });
    return { ok: true, text: r.message ?? "If there's an account with that email, a reset link is on its way." };
  } catch (e) { return { ok: false, text: msg(e) }; }
}

/** Set a new password from an emailed link; signs in on this device. */
export async function resetPassword(token: string, password: string): Promise<string | null> {
  try {
    const r = await call<AuthReply>("/auth/reset", { method: "POST", body: { token, password } });
    const existing = state.accounts.find((a) => a.userId === r.user.id);
    addSignedIn(r, existing?.slot ?? newSlot());
    return null;
  } catch (e) { return msg(e); }
}

/** Email the pilot an in-flight heads-up (top of descent, 10 minutes to landing). Quietly does nothing when signed out or off. */
export async function notifyByEmail(kind: "tod" | "arrival", flightId: string, title: string, body: string): Promise<void> {
  const a = activeAccount();
  if (!a || state.profile?.email_prefs?.inflight === false) return;
  try { await call("/notify", { method: "POST", body: { kind, flight_id: flightId, title, body }, slot: a.slot }); } catch { /* best effort */ }
}

/** Copy completed flight summaries that this account doesn't have yet. */
export async function syncFlights(flights: FlightSummary[]): Promise<void> {
  const a = activeAccount();
  if (!a) return;
  const key = `gp.synced.${a.slot}`;
  const synced = ls.get<Record<string, string>>(key, {});
  const todo = flights.filter((f) => (f.status === "completed" || f.status === "incomplete") && synced[f.id] !== `${f.status}:${f.lastSeq}`);
  if (!todo.length) { set({ lastSync: Date.now(), syncError: null }); return; }
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    try {
      await call("/flights", { method: "PUT", slot: a.slot, body: batch.map((f) => ({ id: f.id, status: f.status, off_block_at: f.offBlockAt ?? f.startedAt, summary: f })) });
    } catch (e) { set({ syncError: msg(e) }); return; }
    for (const f of batch) synced[f.id] = `${f.status}:${f.lastSeq}`;
    ls.set(key, synced);
  }
  set({ lastSync: Date.now(), syncError: null });
}

/** Every flight saved to the active account, newest first (for the logbook away from the PC). */
export async function cloudFlights(): Promise<FlightSummary[] | null> {
  const a = activeAccount();
  if (!a) return null;
  try { return await call<FlightSummary[]>("/flights", { slot: a.slot }); } catch { return null; }
}

/** Remember this Bridge on the account so other signed-in devices can find it. */
export async function saveBridge(b: { bridgeId: string; name: string; addresses: string[]; port: number; token: string }): Promise<void> {
  const a = activeAccount();
  if (!a) return;
  try { await call("/bridges", { method: "PUT", slot: a.slot, body: { bridge_id: b.bridgeId, name: b.name, addresses: b.addresses, port: b.port, token: b.token } }); } catch { /* best effort */ }
}

export async function savedBridges(): Promise<SavedBridge[]> {
  const a = activeAccount();
  if (!a) return [];
  try { return await call<SavedBridge[]>("/bridges", { slot: a.slot }); } catch { return []; }
}

export async function forgetBridge(bridgeId: string): Promise<void> {
  const a = activeAccount();
  if (!a) return;
  try { await call(`/bridges/${encodeURIComponent(bridgeId)}`, { method: "DELETE", slot: a.slot }); } catch { /* best effort */ }
}

/** Delete the active account and everything stored with it. */
export async function deleteAccount(): Promise<string | null> {
  const a = activeAccount();
  if (!a) return "Sign in first.";
  try { await call("/me", { method: "DELETE", slot: a.slot }); dropAccount(a.slot); void loadProfile(); return null; } catch (e) { return msg(e); }
}

/**
 * Try every saved Bridge address on this network and return the first that answers.
 * Browsers only allow this from a page that isn't https, or for localhost.
 */
export async function findBridgeOnNetwork(): Promise<{ url: string; token: string; name: string | null } | null> {
  const list = await savedBridges();
  const https = location.protocol === "https:";
  const tries = list.flatMap((b) => {
    const hosts = [...(https ? [] : b.addresses), "localhost"];
    return hosts.map((h) => ({ url: `http://${h}:${b.port}`, token: b.token, name: b.name }));
  });
  if (!tries.length) return null;
  return new Promise((resolve) => {
    let left = tries.length;
    const done = (v: { url: string; token: string; name: string | null } | null) => { if (v) { resolve(v); left = -1; } else if (--left === 0) resolve(null); };
    for (const t of tries) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 2500);
      fetch(`${t.url}/api/status`, { headers: { Authorization: `Bearer ${t.token}` }, signal: ctl.signal })
        .then((r) => done(r.ok ? t : null)).catch(() => done(null)).finally(() => clearTimeout(timer));
    }
  });
}

/** Ask the server to email this month's brief so far to the active account (at most once an hour). */
export async function sendBriefPreview(): Promise<string> {
  const a = activeAccount();
  if (!a) return "Sign in first.";
  try {
    const d = await call<{ sent?: boolean; reason?: string }>("/brief/preview", { method: "POST", body: {}, slot: a.slot });
    return d.sent ? `Sent to ${a.email}. Check your inbox (and spam, the first time).` : d.reason ?? "Nothing was sent.";
  } catch (e) { return msg(e); }
}

/** The Windows Bridge download, for signed-in accounts. */
export async function downloadLink(): Promise<{ url: string | null; error: string | null }> {
  const a = activeAccount();
  if (!a) return { url: null, error: "Sign in to download." };
  try { return { url: (await call<{ url: string }>("/download", { slot: a.slot })).url, error: null }; } catch (e) { return { url: null, error: msg(e) }; }
}

// ------------------------------------------------------------------ live link and challenge

/** Calls that need the signed-in pilot. */
/** POST raw bytes (a voice recording) to the signed-in account. */
export async function authedBytes<T>(path: string, data: Blob): Promise<T> {
  const a = activeAccount();
  if (!a) throw new CloudError("Sign in first (More → Account). It's free.");
  if (!api) throw new CloudError("Accounts aren't set up yet.");
  const token = ls.get<string | null>(tokenKey(a.slot), null);
  let r: Response | null = null;
  for (const base of bases.length ? bases : [api]) {
    try {
      r = await fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": data.type || "application/octet-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: data });
      if (r.status === 404 && base === PROXY && !(r.headers.get("content-type") ?? "").includes("json")) { r = null; continue; }
      break;
    } catch { r = null; }
  }
  if (!r) throw new CloudError(unreachable());
  const j = await r.json().catch(() => ({})) as T & { error?: string };
  if (!r.ok) throw new CloudError(j.error ?? httpError(r.status));
  return j;
}

export async function authed<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const a = activeAccount();
  if (!a) throw new CloudError("Sign in first (More → Account). It's free.");
  return call<T>(path, { method, body, slot: a.slot });
}

export interface ChallengeEntry { name: string; score: number; fpm: number | null; grade: string | null; airport: string | null; aircraft: string | null; at: number; you?: boolean }
export interface Challenge { month: string; joined: boolean; name: string | null; entries: ChallengeEntry[]; you: (ChallengeEntry & { rank: number }) | null; pilots: number }
export const getChallenge = (month?: string) => authed<Challenge>(`/challenge${month ? `?month=${month}` : ""}`);
export const joinChallenge = (name: string) => authed<{ joined: boolean; name: string }>("/challenge/join", "POST", { name });
export const leaveChallenge = () => authed<{ joined: boolean }>("/challenge/leave", "POST", {});
/** The public follow page for a live link. */
export const followUrl = (id: string) => `${SITE}/follow/?f=${id}`;

/* ---------------- Connect anywhere ---------------- */

/** Where this device reaches the account relay, as the signed-in account (null when signed out). */
export function relayTarget(): { urls: string[]; token: string } | null {
  if (!api || !state.active) return null;
  const token = ls.get<string | null>(tokenKey(state.active), null);
  if (!token) return null;
  return { urls: [...(bases.length ? bases : [api])], token };
}

/** The Glidepath service addresses, website proxy first (some networks block workers.dev). */
export const cloudBases = (): string[] => bases.length ? [...bases] : api ? [api] : [];

export interface RelayStatus { linked: boolean; online: boolean; name: string | null; /** The PC and this device share a network (same public address). */ sameNetwork?: boolean }
/** Is a PC signed in to this account (linked), and is it connected now (online)? */
export async function relayStatus(): Promise<RelayStatus | null> {
  if (!state.active) return null;
  try { return await call<RelayStatus>("/relay/status", { slot: state.active }); } catch { return null; }
}

/** A short random id. crypto.randomUUID only exists on https pages, and the app also runs from the PC's http address. */
function newSlot(): string {
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// ------------------------------------------------------------------ Glidepath AI (Copilot)

export interface AiReply { answer: string; model: string; left: number }
/** Ask Glidepath AI (Cloudflare Workers AI through the account service). Needs a signed-in pilot. */
export const askGlidepathAi = (messages: Array<{ role: "user" | "assistant"; content: string }>, facts: unknown) => authed<AiReply>("/ai/chat", "POST", { messages, facts });
/**
 * Ask Glidepath AI and get the answer word by word (server-sent events: data: {"t":"…"} … data: [DONE]).
 * Resolves with the questions left today.
 */
export async function streamGlidepathAi(messages: Array<{ role: "user" | "assistant"; content: string }>, facts: unknown, onText: (t: string) => void): Promise<{ left: number | null }> {
  const a = activeAccount();
  if (!a) throw new CloudError("Sign in first (More → Account). It's free.");
  if (!api) throw new CloudError("Accounts aren't set up yet.");
  const token = ls.get<string | null>(tokenKey(a.slot), null);
  let r: Response | null = null;
  for (const base of bases.length ? bases : [api]) {
    try {
      r = await fetch(`${base}/ai/chat`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ messages, facts, stream: true }) });
      if (r.status === 404 && base === PROXY && !(r.headers.get("content-type") ?? "").includes("json")) { r = null; continue; }
      break;
    } catch { r = null; }
  }
  if (!r) throw new CloudError(unreachable());
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("event-stream") || !r.body) {
    const j = await r.json().catch(() => ({})) as { error?: string };
    if (r.status === 401) dropAccount(a.slot);
    throw new CloudError(j.error ?? httpError(r.status));
  }
  const reader = r.body.getReader(); const dec = new TextDecoder();
  let buf = "", left: number | null = null, got = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
      if (!ev.startsWith("data:")) continue;
      const payload = ev.slice(5).trim();
      if (payload === "[DONE]") return { left };
      try { const j = JSON.parse(payload) as { t?: string; left?: number }; if (j.t) { got = true; onText(j.t); } if (typeof j.left === "number") left = j.left; } catch { /* partial or keep-alive */ }
    }
  }
  if (!got) throw new CloudError("Glidepath AI stopped before answering. Try again.");
  return { left };
}
export const glidepathAiStatus = () => authed<{ available: boolean; left: number; perDay: number }>("/ai/status");
export const signedIn = () => !!activeAccount();

/** A public read from the Glidepath service (no account needed), e.g. live weather. Tries each address in turn. */
export async function publicGet<T>(path: string): Promise<T> {
  const list = bases.length ? bases : [api ?? BUILT_IN_API];
  let last: Error = new Error("The Glidepath service couldn't be reached.");
  for (const b of list) {
    try {
      const r = await fetch(b + path, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (r.ok) return j as T;
      last = new Error((j as { error?: string } | null)?.error ?? `HTTP ${r.status}`);
      if (r.status < 500 && r.status !== 404) break;
    } catch (e) { last = e as Error; }
  }
  throw last;
}

/** Remove a flight from the active account's logbook. */
export async function deleteCloudFlight(id: string): Promise<void> {
  const a = activeAccount();
  if (!a) return;
  await call(`/flights/${encodeURIComponent(id)}`, { method: "DELETE", slot: a.slot });
}

/** Send a message to Glidepath Support. Signed in: sent with the account (the email is filled in). */
export async function sendSupport(msg: { topic: string; email: string; message: string; meta: Record<string, string> }): Promise<string> {
  if (activeAccount()) { const r = await authed<{ ref: string }>("/support", "POST", msg); return r.ref; }
  const list = bases.length ? bases : [api ?? BUILT_IN_API];
  let last: Error = new Error("Support couldn't be reached just now. Try again in a minute.");
  for (const b of list) {
    try {
      const r = await fetch(b + "/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg) });
      const j = (await r.json().catch(() => ({}))) as { ref?: string; error?: string };
      if (r.ok && j.ref) return j.ref;
      last = new Error(j.error ?? `HTTP ${r.status}`);
      if (r.status !== 404) break;
    } catch (e) { last = e as Error; }
  }
  throw last;
}

/* ---------- The copilot conversation in the account (the same on every device and in the cockpit) ---------- */
export interface ChatLine { id: number; at: number; who: "you" | "fo"; text: string; src: string | null }
/** Which kind of device this is, shown next to lines in the conversation. */
export const deviceSource = (): string => (/iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "ipad" : /iPhone|Android/.test(navigator.userAgent) ? "phone" : "pc");
export const copilotChat = (after = 0) => authed<{ lines: ChatLine[] }>(`/copilot/chat${after ? `?after=${after}` : ""}`).then((r) => r.lines);
export const addCopilotLines = (lines: Array<{ who: "you" | "fo"; text: string }>) => authed<{ lines: ChatLine[] }>("/copilot/chat", "POST", { lines: lines.map((l) => ({ ...l, src: deviceSource() })) }).then((r) => r.lines);
export const clearCopilotChat = () => authed("/copilot/chat", "DELETE");
