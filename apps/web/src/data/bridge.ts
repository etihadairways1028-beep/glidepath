/**
 * Live connection to a Glidepath Bridge.
 *
 * Where the Bridge is:
 *  - Opened from the Bridge itself (http://<pc>:4810/app/): same origin.
 *  - Opened from the hosted site on the sim PC: http://localhost:4810
 *    (browsers allow https pages to reach localhost).
 *  - Pairing links put `#bridge=<host:port>&token=<key>` in the URL once.
 *
 * Resilience: exponential reconnect, resume from the last sequence number
 * (the Bridge back-fills everything missed), reconnect when the tab becomes
 * visible again (iPad screen woke up).
 */
import { ServerMessage, type FlightSummary, type TelemetryFrame } from "@glidepath/protocol";
import { framesToTrail, loadSavedTrail, pushTrail, settingsStore, store, type TrailPoint } from "./store";

export function detectBridgeUrl(): string | null {
  const s = settingsStore.get();
  if (s.bridgeUrl) return s.bridgeUrl;
  if (location.protocol === "http:" && location.pathname.startsWith("/app")) return location.origin; // served by the Bridge
  return null;
}

/**
 * The app opened on the sim PC itself (localhost:4810/app, a bookmark, a desktop shortcut)
 * without a pairing key: the Bridge hands its key to this PC, so it connects with no code.
 */
export async function adoptLocalToken(): Promise<boolean> {
  if (!(location.protocol === "http:" && location.pathname.startsWith("/app"))) return false;
  if (settingsStore.get().token) return false;
  try {
    const r = await fetch("/api/local-token", { cache: "no-store" });
    if (!r.ok) return false;
    const j = (await r.json()) as { token?: string };
    if (!j.token) return false;
    settingsStore.set({ token: j.token, bridgeUrl: location.origin });
    return true;
  } catch { return false; }
}

/** Read `#bridge=…&token=…` pairing parameters, save them, and clean the URL. */
export function consumePairingLink(): boolean {
  keepPairingForHomeScreen();
  const h = location.hash;
  const q = h.includes("?") ? h.slice(h.indexOf("?") + 1) : h.startsWith("#bridge=") || h.startsWith("#token=") || h.startsWith("#pc=") ? h.slice(1) : "";
  if (!q) return false;
  const params = new URLSearchParams(q);
  const token = params.get("token");
  const bridge = params.get("bridge");
  const pc = params.get("pc");
  // Handed over from the PC: the newest app, connected through the Glidepath relay.
  if (pc && token && location.protocol === "https:") {
    settingsStore.set({ token, pcRelay: pc, bridgeUrl: "" });
    history.replaceState(null, "", location.pathname + location.search + "#/home");
    keepPairingForHomeScreen();
    return true;
  }
  if (!token && !bridge) return false;
  const patch: { token?: string; bridgeUrl?: string } = {};
  if (token) patch.token = token;
  if (bridge) patch.bridgeUrl = /^https?:\/\//.test(bridge) ? bridge : `http://${bridge}`;
  else if (location.protocol === "http:" && location.pathname.startsWith("/app")) patch.bridgeUrl = location.origin;
  settingsStore.set(patch);
  history.replaceState(null, "", location.pathname + location.search + "#/home");
  keepPairingForHomeScreen();
  return true;
}

/**
 * A Home Screen web app on iPad/iPhone gets its own storage and starts from the address
 * it was added from. So once this device is paired, the pairing goes in the address too
 * (?pair=… on the PC's own copy; ?pc=…&pair=… on the website when paired by code), and the
 * manifest's fixed start page is dropped: the Home Screen app opens already connected,
 * with no code to type. Unpairing remembers the old key so the address can't re-pair it.
 */
const UNPAIRED = "glidepath.unpaired";
/** iPad or iPhone (iPadOS reports itself as a Mac with a touch screen). */
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const hashParams = () => new URLSearchParams(location.hash.includes("?") ? location.hash.slice(location.hash.indexOf("?") + 1) : "");
function setHashParam(k: string, v: string | null): void {
  const h = location.hash || "#/home";
  const [path, q = ""] = h.split("?") as [string, string?];
  const sp = new URLSearchParams(q);
  if (v === null) { if (!sp.has(k)) return; sp.delete(k); } else { if (sp.get(k) === v) return; sp.set(k, v); }
  const qs = sp.toString();
  history.replaceState(history.state, "", `${location.pathname}${location.search}${path}${qs ? `?${qs}` : ""}`);
}
export function keepPairingForHomeScreen(): void {
  const lan = location.protocol === "http:" && location.pathname.startsWith("/app");
  const hosted = location.protocol === "https:";
  if (!lan && !hosted) return;
  let dropped = ""; try { dropped = localStorage.getItem(UNPAIRED) ?? ""; } catch { /* private */ }
  if (lan) {
    // The PC's own copy: the key stays on your network, in the address as ?pair=….
    const sp = new URLSearchParams(location.search);
    const fromUrl = sp.get("pair");
    if (fromUrl && fromUrl !== dropped && !settingsStore.get().token) settingsStore.set({ token: fromUrl, bridgeUrl: location.origin });
    const token = settingsStore.get().token;
    if (token) sp.set("pair", token); else sp.delete("pair");
    const qs = sp.toString();
    if (qs !== new URLSearchParams(location.search).toString()) history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash || "#/home"}`);
    if (token) document.querySelector('link[rel="manifest"]')?.remove();
    return;
  }
  // The website, paired by code: the key rides after the # (never sent to the web server),
  // and only in Safari on iPad/iPhone, where "Add to Home Screen" saves the address.
  const gpk = hashParams().get("gpk");
  if (gpk && !settingsStore.get().token) {
    const [bid, key] = gpk.split("~");
    if (bid && key && key !== dropped) settingsStore.set({ token: key, pcRelay: bid, bridgeUrl: "" });
  }
  const { token, pcRelay } = settingsStore.get();
  const keep = !!(token && pcRelay && isIos() && !isStandalone());
  setHashParam("gpk", keep ? `${pcRelay}~${token}` : null);
  if (keep) document.querySelector('link[rel="manifest"]')?.remove();
}
if (typeof window !== "undefined") window.addEventListener("hashchange", () => { if (location.protocol === "https:") keepPairingForHomeScreen(); });
// Paired or unpaired while the app is open: keep the address in step.
let pairedAs = settingsStore.get().token;
settingsStore.subscribe(() => {
  const t = settingsStore.get().token;
  if (t === pairedAs) return;
  try { if (!t && pairedAs) localStorage.setItem(UNPAIRED, pairedAs); else if (t) localStorage.removeItem(UNPAIRED); } catch { /* private */ }
  pairedAs = t;
  keepPairingForHomeScreen();
});

/** Running as a Home Screen app (no Safari address bar). */
export const isStandalone = (): boolean => { try { return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true; } catch { return false; } };

/** Connect anywhere: reach the PC through the account's relay instead of the local network. */
export interface RelayTarget { urls: string[]; token: string; /** Paired by code: the PC's link id and the pairing key it checks. */ pc?: { bid: string; key: string } }

interface Pending { resolve: (r: Response) => void; reject: (e: Error) => void; ctrl?: ReadableStreamDefaultController<Uint8Array>; timer: number }

export class BridgeClient {
  private ws: WebSocket | null = null;
  private retry = 1000;
  private timer: number | null = null;
  private stopped = false;
  private lastSeq: number | null = null;
  private trailFor: string | null = null;

  constructor(readonly base: string, private readonly token: string, private readonly relay: RelayTarget | null = null) {}

  /** True when this connection goes through the account relay (any network). */
  get isRelay(): boolean { return !!this.relay; }
  private relayAt = 0;
  private relayOnline = false;
  private reqs = new Map<string, Pending>();
  private pingTimer: number | null = null;

  /** fetch() to the Bridge, directly or through the relay. */
  private fetchBridge(path: string, init: { method?: string; body?: string; signal?: AbortSignal } = {}): Promise<Response> {
    if (!this.relay) {
      return fetch(this.base + path, {
        method: init.method ?? "GET", signal: init.signal, body: init.body,
        headers: { Authorization: `Bearer ${this.token}`, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      }).catch((e: Error) => {
        if (e.name === "AbortError") throw e;
        // The browser's own "Failed to fetch" says nothing useful.
        throw new Error("Can't reach Glidepath on your PC. Check it's running (the Glidepath icon by the clock) and that this device is on the same network.");
      });
    }
    return new Promise<Response>((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.relayOnline) { reject(new Error("Your PC isn't connected right now.")); return; }
      const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const timer = window.setTimeout(() => { this.reqs.delete(id); reject(new Error("Your PC didn't answer in time.")); }, /^\/api\/(procedures|airport)\//.test(path) ? 200_000 : 30_000); // big airports take a while to read
      this.reqs.set(id, { resolve, reject, timer });
      init.signal?.addEventListener("abort", () => { const q = this.reqs.get(id); if (q) { window.clearTimeout(q.timer); this.reqs.delete(id); q.ctrl?.close(); reject(new DOMException("Aborted", "AbortError")); } });
      this.ws.send(JSON.stringify({ $: "req", id, method: init.method ?? "GET", path, body: init.body !== undefined ? JSON.parse(init.body) : undefined }));
    });
  }

  /** A relay control message (request answers, PC online/offline). */
  private onRelayControl(m: { $: string; id?: string; online?: boolean; status?: number; ct?: string; text?: string; b64?: string; t?: string; stream?: boolean }): void {
    if (m.$ === "bridge") {
      this.relayOnline = !!m.online;
      if (m.online) {
        // Paired by code: show the pairing key first; the PC ignores everything else until then.
        if (this.relay?.pc) this.ws?.send(JSON.stringify({ $: "auth", token: this.relay.pc.key }));
        this.ws?.send(JSON.stringify({ type: "hello", protocolVersion: 1, client: "glidepath-app", lastSeq: this.lastSeq, device: deviceName() }));
      } else {
        store.set({ conn: "unreachable", connMessage: "Your PC isn't online. Open Glidepath Bridge on the PC; it connects by itself once it's signed in to this account." });
        for (const [id, q] of this.reqs) { window.clearTimeout(q.timer); q.reject(new Error("Your PC went offline.")); this.reqs.delete(id); }
      }
      return;
    }
    if (m.$ === "auth") {
      if (!(m as { ok?: boolean }).ok) store.set({ conn: "unauthorised", connMessage: "Your PC didn't accept this device any more. Type the code from your PC again." });
      return;
    }
    const q = m.id ? this.reqs.get(m.id) : undefined;
    if (!q) return;
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (m.$ === "res") {
      window.clearTimeout(q.timer);
      const headers = { "Content-Type": m.ct ?? "application/octet-stream" };
      if (m.stream) {
        const body = new ReadableStream<Uint8Array>({ start: (c) => { q.ctrl = c; } });
        q.timer = window.setTimeout(() => { this.reqs.delete(m.id!); try { q.ctrl?.error(new Error("Your PC stopped answering.")); } catch { /* closed */ } }, 120_000);
        q.resolve(new Response(body, { status: m.status ?? 200, headers }));
      } else {
        this.reqs.delete(m.id!);
        q.resolve(new Response(m.b64 !== undefined ? bytes(m.b64) : (m.text ?? ""), { status: m.status ?? 200, headers }));
      }
      return;
    }
    if (m.$ === "chunk") { try { q.ctrl?.enqueue(m.b64 !== undefined ? bytes(m.b64) : new TextEncoder().encode(m.t ?? "")); } catch { /* reader gone */ } return; }
    if (m.$ === "end") { window.clearTimeout(q.timer); this.reqs.delete(m.id!); try { q.ctrl?.close(); } catch { /* closed */ } }
  }

  /** Something the browser should show itself (a chart PDF): a link on the local network, or a downloaded copy through the relay. */
  async viewUrl(path: string): Promise<string> {
    if (!this.relay) return this.authedUrl(path);
    const r = await this.fetchBridge(path);
    if (!r.ok) throw new Error(`Your PC answered ${r.status}`);
    return URL.createObjectURL(await r.blob());
  }

  /** A picture from the Bridge (the live screen), on the local network or through the relay. */
  async image(path: string): Promise<Blob> {
    const r = await this.fetchBridge(path);
    if (!r.ok) {
      const j = await r.json().catch(() => ({})) as { error?: string };
      throw new Error(j.error ?? (r.status === 404 ? "Update the Bridge on your PC to see the live screen (it updates itself while the sim is closed)." : `Your PC answered ${r.status}.`));
    }
    return r.blob();
  }

  /* ---- Remote control ---- */
  private cmdWaiters = new Map<string, (r: { state: string; detail: string | null }) => void>();
  /** Send a command; resolves with the final state (confirmed, timeout, rejected, …). */
  command(capability: string, value: number | boolean | null, confirmed = false): Promise<{ state: string; detail: string | null }> {
    const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) { resolve({ state: "rejected", detail: "Not connected to your PC." }); return; }
      const t = window.setTimeout(() => { this.cmdWaiters.delete(id); resolve({ state: "timeout", detail: "No answer from your PC." }); }, 8000);
      this.cmdWaiters.set(id, (r) => { window.clearTimeout(t); resolve(r); });
      this.ws.send(JSON.stringify({ type: "command", id, capability, value, confirmed }));
    });
  }

  /* ---- Live camera signalling ---- */
  rtcListeners = new Set<(m: { kind: string; from?: string; live?: boolean; data?: unknown }) => void>();
  cameraLive = false;
  rtc(kind: "host-on" | "host-off" | "watch" | "signal" | "leave", to?: string, data?: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: "rtc", kind, to, data }));
  }

  /** The address this device reaches the Bridge on. */
  get baseUrl(): string { return this.base; }

  start(): void {
    store.reset("bridge");
    this.stopped = false;
    this.connect();
    document.addEventListener("visibilitychange", this.onVisible);
  }

  stop(): void {
    this.stopped = true;
    document.removeEventListener("visibilitychange", this.onVisible);
    if (this.timer) clearTimeout(this.timer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close();
  }

  /** A Bridge address that carries the pairing key, for things the browser loads itself (like a chart in a frame). */
  authedUrl(path: string): string { return `${this.base}${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(this.token)}`; }

  async get<T>(path: string): Promise<T> {
    const res = await this.fetchBridge(path);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error ?? `Bridge returned HTTP ${res.status}`);
    return body as T;
  }

  /** POST and read a server-sent-event stream of {"t": text} chunks. */
  async stream(path: string, data: unknown, onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
    const res = await this.fetchBridge(path, { method: "POST", body: JSON.stringify(data), signal });
    if (!res.ok || !res.body) {
      let msg = `Bridge answered ${res.status}`;
      try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const ev = buf.slice(0, i).trim();
        buf = buf.slice(i + 2);
        if (!ev.startsWith("data:")) continue;
        const payload = ev.slice(5).trim();
        if (payload === "[DONE]") return;
        try { onText((JSON.parse(payload) as { t: string }).t); } catch { /* ignore */ }
      }
    }
  }

  async del<T>(path: string): Promise<T> {
    const res = await this.fetchBridge(path, { method: "DELETE" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error ?? `Bridge returned HTTP ${res.status}`);
    return body as T;
  }

  async post<T>(path: string, data: unknown): Promise<T> {
    const res = await this.fetchBridge(path, { method: "POST", body: JSON.stringify(data) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error ?? `Bridge returned HTTP ${res.status}`);
    return body as T;
  }

  private onVisible = () => {
    if (document.visibilityState === "visible" && (!this.ws || this.ws.readyState > 1)) {
      if (this.timer) clearTimeout(this.timer);
      this.retry = 1000;
      this.connect();
    }
  };

  private connect(): void {
    if (this.stopped) return;
    store.set({ conn: store.get().conn === "live" ? "reconnecting" : "connecting", connMessage: null });
    if (this.relay) { this.connectRelay(); return; }
    const url = this.base.replace(/^http/, "ws") + `/ws?client=glidepath-app&token=${encodeURIComponent(this.token)}`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      store.set({ conn: "unreachable", connMessage: "This address can't be opened from this page." });
      return;
    }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.retry = 1000;
      ws.send(JSON.stringify({ type: "hello", protocolVersion: 1, client: "glidepath-app", lastSeq: this.lastSeq, device: deviceName() }));
    };
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onclose = () => {
      if (this.stopped) return;
      if (!opened) {
        // Distinguish "wrong key" from "not running" with a plain HTTP check.
        fetch(this.base + "/api/status", { headers: { Authorization: `Bearer ${this.token}` } })
          .then((r) => store.set(r.status === 401
            ? { conn: "unauthorised", connMessage: "The Bridge rejected the pairing key. Open the link from the Bridge's page again." }
            : { conn: "unreachable", connMessage: "Bridge reachable but the live connection failed." }))
          .catch(() => store.set({ conn: "unreachable", connMessage: "Can't reach the Bridge. Is it running, and is this device on the same Wi-Fi?" }));
      } else {
        store.set({ conn: "reconnecting", connMessage: "Connection dropped. Reconnecting…" });
      }
      this.timer = window.setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 15000);
    };
  }

  private connectRelay(): void {
    const r = this.relay!;
    const base = r.urls[this.relayAt % r.urls.length]!;
    let ws: WebSocket;
    try { ws = new WebSocket(r.pc ? `${base.replace(/^http/, "ws")}/relay/pcapp?bid=${encodeURIComponent(r.pc.bid)}` : `${base.replace(/^http/, "ws")}/relay/app?token=${encodeURIComponent(r.token)}`); }
    catch { store.set({ conn: "unreachable", connMessage: "Couldn't reach Glidepath. Check your internet connection." }); return; }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.retry = 1000;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send("ping"); }, 25_000);
    };
    ws.onmessage = (ev) => {
      const d = String(ev.data);
      if (d === "pong") return;
      if (d.startsWith('{"$"')) { try { this.onRelayControl(JSON.parse(d)); } catch { /* ignore */ } return; }
      this.onMessage(d);
    };
    ws.onclose = (ev) => {
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
      this.relayOnline = false;
      for (const [id, q] of this.reqs) { window.clearTimeout(q.timer); q.reject(new Error("Connection dropped.")); this.reqs.delete(id); }
      if (this.stopped) return;
      if (!opened) this.relayAt++; // try the other address next time (some networks block one)
      store.set(opened
        ? { conn: "reconnecting", connMessage: "Connection dropped. Reconnecting…" }
        : { conn: "unreachable", connMessage: ev.code === 1006 && this.relayAt >= r.urls.length ? "Couldn't reach Glidepath. Check your internet connection." : "Connecting through your account…" });
      this.timer = window.setTimeout(() => this.connect(), opened ? 1000 : this.retry);
      this.retry = Math.min(this.retry * 2, 15000);
    };
  }

  private onMessage(raw: string): void {
    let msg: ServerMessage;
    try {
      msg = ServerMessage.parse(JSON.parse(raw));
    } catch {
      return; // ignore anything that doesn't match the protocol
    }
    switch (msg.type) {
      case "welcome":
        store.set({ conn: "live", connMessage: null, status: msg.status });
        // Every (re)connection reloads the whole path, so a gap while the app was closed fills in.
        this.trailFor = null;
        if (msg.flight) this.setFlight(msg.flight);
        break;
      case "status":
        store.set({ status: msg.status });
        break;
      case "frame": {
        const f = msg.frame;
        this.lastSeq = f.seq;
        store.set((s) => ({ frame: f, phase: msg.phase, trail: pushTrail(s.trail, f), lastFrameAt: Date.now(), conn: "live" }));
        break;
      }
      case "backfill":
        if (msg.frames.length) {
          this.lastSeq = msg.frames[msg.frames.length - 1]!.seq;
          store.set((s) => {
            let t = s.trail;
            for (const f of msg.frames) t = pushTrail(t, f);
            return { trail: t };
          });
        }
        break;
      case "event":
        store.set((s) => ({ events: [...s.events, msg.event] }));
        break;
      case "flight":
        this.setFlight(msg.flight);
        break;
      case "landing":
        store.set({ landing: msg.landing });
        break;
      case "error":
        if (msg.code === "protocol_mismatch") store.set({ connMessage: msg.message });
        break;
      case "commandState": {
        if (msg.state === "pending") break;
        const w = this.cmdWaiters.get(msg.id);
        if (w) { this.cmdWaiters.delete(msg.id); w({ state: msg.state, detail: msg.detail }); }
        break;
      }
      case "rtc":
        if (msg.kind === "host-state") this.cameraLive = !!msg.live;
        this.rtcListeners.forEach((f) => f(msg));
        break;
    }
  }

  private setFlight(f: FlightSummary): void {
    const s = store.get();
    // The summary arrives every 10 s with a fresh copy of the same plan: keep the plan already
    // held, so maps and route views don't redraw the whole route each time.
    const had = (s.flight ?? s.lastFlight)?.plan;
    if (had && f.plan && had !== f.plan && JSON.stringify(had) === JSON.stringify(f.plan)) f = { ...f, plan: had };
    if (f.status === "completed") {
      store.set({ flight: f, lastFlight: f, landing: f.landings.at(-1) ?? s.landing });
      return;
    }
    // A new, not-yet-departed flight replaces a completed one only once it leaves the gate.
    if (s.lastFlight && s.lastFlight.id !== f.id && !f.offBlockAt) {
      store.set({ flight: f });
      return;
    }
    const isNew = s.flight?.id !== f.id;
    // Reopening the app: show the path saved on this device straight away, then the Bridge's full one.
    store.set({ flight: f, ...(isNew ? { events: [], landing: f.landings.at(-1) ?? null, trail: loadSavedTrail(f.id), lastFlight: null } : {}) });
    if (this.trailFor !== f.id) {
      this.trailFor = f.id;
      const merge = (path: TrailPoint[]) => {
        if (!path.length) return;
        const end = path[path.length - 1]!.t;
        store.set((st) => st.flight?.id === f.id ? { trail: path.concat(st.trail.filter((p) => p.t > end)) } : {});
      };
      // The whole path from the gate, recorded by the Bridge even while the app was closed. Retried, so a slow
      // first connection (or Connect anywhere still waking up) doesn't leave the trail starting mid-flight.
      const load = (attempt: number): void => {
        this.get<Array<[number, number, number, number, number]>>(`/api/flights/${f.id}/trail`)
          .then((rows) => merge(rows.map(([t, lat, lon, alt, gs]) => ({ t, lat, lon, alt, gs }))))
          // Older Bridges: the raw frames instead.
          .catch(() => this.get<TelemetryFrame[]>(`/api/flights/${f.id}/frames`).then((frames) => merge(framesToTrail(frames))))
          .catch(() => { if (attempt < 4 && this.trailFor === f.id) window.setTimeout(() => load(attempt + 1), [2000, 5000, 10000, 20000][attempt]); });
      };
      load(0);
      this.get<import("@glidepath/protocol").FlightEvent[]>(`/api/flights/${f.id}/events`).then((events) => store.set({ events })).catch(() => undefined);
    }
  }
}

let active: BridgeClient | null = null;
export function activeBridge(): BridgeClient | null {
  return active;
}
export function setActiveBridge(c: BridgeClient | null): void {
  active?.stop();
  active = c;
  c?.start();
}


/** What this device is, for the list of devices in the Bridge window on the PC. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows PC";
  if (/CrOS/.test(ua)) return "Chromebook";
  return "Browser";
}
