/**
 * Connect anywhere: sign this PC in to a Glidepath account once, and every device
 * signed in to the same account reaches it through the account's relay, on any
 * Wi-Fi or mobile data. No codes, no same-network rules, no router settings.
 *
 * - Signing in: email + password go to the accounts service once, over HTTPS, in
 *   exchange for a key for this PC. The password is never stored; the session
 *   used for it is signed out straight away. Only the key is kept (cloud.json).
 * - The relay only passes messages. Each device that connects gets its own
 *   connection to this Bridge on 127.0.0.1, marked as coming from the relay so
 *   it is treated like a paired iPad (never like someone sitting at this PC).
 * - Only /api/ requests and the live stream are passed on. Live frames go out at
 *   most twice a second per device to stay inside the free plan.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import type { Logger } from "./log.js";

export const CLOUD_BASES = (process.env.GLIDEPATH_CLOUD ?? "https://glidepath-ad9.pages.dev/acct,https://glidepath-accounts.webeyepagesdev.workers.dev")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

/** Header that marks loopback requests made for the relay (they are never "local"). */
export const RELAY_HEADER = "x-glidepath-relay";

interface Saved { key: string; email: string; name: string | null; base?: string }
export interface CloudLinkStatus { signedIn: boolean; email: string | null; name?: string | null; online: boolean; error: string | null; devices: number }

interface Device { local: WebSocket | null; queue: string[]; lastFrame: number; closed: boolean; authed: boolean; /** The key this device showed (pairing link): the Bridge applies that key's limits. */ key?: string }

const FRAME_GAP_MS = 450;
const CHUNK = 192 * 1024;

export class CloudLink {
  private saved: Saved | null = null;
  private ws: WebSocket | null = null;
  private online = false;
  private error: string | null = null;
  private retry = 2000;
  private timer: NodeJS.Timeout | null = null;
  private beat: NodeJS.Timeout | null = null;
  private alive = true;
  private stopped = false;
  private devices = new Map<string, Device>();
  private readonly file: string;

  /**
   * pc: pairing by code with no account. The Bridge keeps this link open all the time, posting only a
   * fingerprint of its code. Devices that join get nothing until they show the pairing key (or pair
   * with the code, which the Bridge checks itself, lockout included).
   */
  constructor(private readonly o: { dataDir: string; port: number; host: string; bridgeId: string; version: string; token: () => string; log: Logger; pc?: { code: () => string; onCodeTaken: () => void; /** Other keys the Bridge accepts (a First Officer's Second seat key). */ otherKey?: (t: string) => boolean } }) {
    this.file = join(o.dataDir, o.pc ? "pclink.json" : "cloud.json");
    try { if (existsSync(this.file)) this.saved = JSON.parse(readFileSync(this.file, "utf8")) as Saved; } catch { this.saved = null; }
    if (o.pc && !this.saved?.key) {
      this.saved = { key: randomBytes(24).toString("base64url"), email: "", name: null };
      try { writeFileSync(this.file, JSON.stringify(this.saved), { mode: 0o600 }); } catch { /* kept in memory */ }
    }
  }

  /** The code changed: post the new fingerprint. */
  codeChanged(): void { if (this.o.pc && !this.stopped) { this.ws?.terminate(); } }

  status(): CloudLinkStatus {
    return { signedIn: !!this.saved, email: this.saved?.email ?? null, name: this.saved?.name ?? null, online: this.online, error: this.error, devices: this.devices.size };
  }

  start(): void { this.stopped = false; if (this.saved) this.connect(); }
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.beat) clearInterval(this.beat);
    this.ws?.terminate(); this.ws = null; this.online = false;
    this.dropDevices();
  }

  private get ua(): string { return `GlidepathBridge/${this.o.version} (${process.platform === "win32" ? "Windows" : process.platform})`; }

  /** Calls the accounts service, trying the website's address first (some networks block workers.dev). */
  /**
   * Tell the pilot's devices (lock screen notifications) about the flight. Best effort: never throws.
   * The account sends each kind once per flight, so repeats are harmless.
   */
  async notify(kind: "tod" | "landed" | "review" | "cl-taxi" | "cl-approach" | "cl-parked" | "progress", flightId: string, title: string, body: string, url = "/app/"): Promise<void> {
    if (!this.saved?.key) return;
    try {
      const r = await this.call<{ sent?: number }>("/relay/notify", { method: "POST", headers: { "x-relay-key": this.saved.key }, body: { kind, flight_id: flightId, title, body, url } });
      this.o.log.info(`Notification "${title}": ${r.status === 200 ? `${r.data.sent ?? 0} device(s)` : `not sent (${r.data.error ?? r.status})`}`);
    } catch (e) { this.o.log.warn(`Notification "${title}" not sent: ${(e as Error).message}`); }
  }

  /** The copilot conversation in the account (the cockpit panel shows and adds to it). */
  async chat(after = 0): Promise<Array<{ id: number; at: number; who: "you" | "fo"; text: string; src: string | null }>> {
    if (!this.saved?.key || !this.saved.email) throw new Error("NOT_SIGNED_IN");
    const r = await this.call<{ lines?: Array<{ id: number; at: number; who: "you" | "fo"; text: string; src: string | null }> }>(`/relay/chat${after ? `?after=${after}` : ""}`, { headers: { "x-relay-key": this.saved.key } });
    if (r.status !== 200) throw new Error(r.data.error ?? `The account service said ${r.status}.`);
    return r.data.lines ?? [];
  }
  /** Returns the id of the last stored line (0 if not signed in or it failed). */
  async chatAdd(lines: Array<{ who: "you" | "fo"; text: string }>): Promise<number> {
    if (!this.saved?.key || !this.saved.email) return 0;
    const r = await this.call<{ lines?: Array<{ id: number }> }>("/relay/chat", { method: "POST", headers: { "x-relay-key": this.saved.key }, body: { lines: lines.map((l) => ({ ...l, src: "sim" })) } }).catch(() => null);
    return r?.data.lines?.at(-1)?.id ?? 0;
  }
  /** Whether this PC is signed in to a Glidepath account. */
  get signedIn(): boolean { return !!(this.saved?.key && this.saved.email); }
  /** Push-to-talk: what the captain said, from the account's free voice allowance. */
  async transcribe(wav: Buffer): Promise<string> {
    if (!this.saved?.key || !this.saved.email) throw new Error("NOT_SIGNED_IN");
    const bases = this.saved.base ? [this.saved.base, ...CLOUD_BASES.filter((b) => b !== this.saved!.base)] : CLOUD_BASES;
    let last: Error = new Error("Glidepath couldn't hear that just now.");
    for (const base of bases) {
      try {
        const r = await fetch(base + "/relay/transcribe", { method: "POST", headers: { "User-Agent": this.ua, "Content-Type": "audio/wav", "x-relay-key": this.saved.key }, body: wav, signal: AbortSignal.timeout(30_000) });
        if (r.status === 404 && !(r.headers.get("content-type") ?? "").includes("json")) continue;
        const j = (await r.json().catch(() => ({}))) as { text?: string; error?: string };
        if (r.status !== 200) throw new Error(j.error ?? "Glidepath couldn't hear that just now.");
        return (j.text ?? "").trim();
      } catch (e) { last = e as Error; if (!/fetch|network|abort|timeout/i.test(last.message)) throw last; }
    }
    throw last;
  }
  /** Glidepath AI for the cockpit panel, on the account this PC is signed in to. */
  async ai(messages: Array<{ role: "user" | "assistant"; content: string }>, facts: Record<string, unknown>, spoken = false): Promise<string> {
    if (!this.saved?.key || !this.saved.email) throw new Error("NOT_SIGNED_IN");
    const r = await this.call<{ answer?: string }>("/relay/ai", { method: "POST", headers: { "x-relay-key": this.saved.key }, body: { messages, facts, ...(spoken ? { spoken: true } : {}) } });
    if (r.status !== 200 || !r.data.answer) throw new Error(r.data.error ?? "Glidepath AI didn't answer just now.");
    return r.data.answer;
  }

  private async call<T>(path: string, init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> }): Promise<{ base: string; status: number; data: T & { error?: string } }> {
    let last: Error | null = null;
    const bases = this.saved?.base ? [this.saved.base, ...CLOUD_BASES.filter((b) => b !== this.saved!.base)] : CLOUD_BASES;
    for (const base of bases) {
      try {
        const r = await fetch(base + path, {
          method: init.method ?? "GET",
          headers: { "User-Agent": this.ua, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) },
          body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
          signal: AbortSignal.timeout(15_000),
        });
        if (r.status === 404 && !(r.headers.get("content-type") ?? "").includes("json")) continue;
        return { base, status: r.status, data: (await r.json().catch(() => ({}))) as T & { error?: string } };
      } catch (e) { last = e as Error; }
    }
    throw new Error(last ? "Glidepath could not be reached. Check that this PC is online." : "Glidepath could not be reached.");
  }

  async signIn(email: string, password: string): Promise<CloudLinkStatus> {
    email = String(email ?? "").trim();
    if (!email || !password) throw new Error("Type your email and password.");
    const login = await this.call<{ token?: string }>("/auth/login", { method: "POST", body: { email, password } });
    if (login.status !== 200 || !login.data.token) throw new Error(login.data.error ?? "That email and password don't match an account.");
    await this.linkWith(login.data.token, login.base, email);
    this.o.log.info(`Signed in for Connect anywhere`);
    this.error = null; this.retry = 2000; this.stopped = false;
    this.ws?.terminate();
    this.connect();
    return this.status();
  }

  /** Create a free account from the Bridge, then sign this PC in to it. */
  async signUp(name: string, email: string, password: string): Promise<CloudLinkStatus> {
    email = String(email ?? "").trim(); name = String(name ?? "").trim().slice(0, 60);
    if (!email || !password) throw new Error("Type your email and a password.");
    if (password.length < 8) throw new Error("Use a password of at least 8 characters.");
    const r = await this.call<{ token?: string }>("/auth/signup", { method: "POST", body: { name: name || undefined, email, password } });
    if ((r.status !== 200 && r.status !== 201) || !r.data.token) throw new Error(r.data.error ?? "Couldn't create the account. Try again in a minute.");
    await this.linkWith(r.data.token, r.base, email);
    this.o.log.info("Created an account and signed this PC in");
    this.error = null; this.retry = 2000; this.stopped = false;
    this.ws?.terminate();
    this.connect();
    return this.status();
  }

  /** Swap a short-lived session for this PC's own key, then end that session. */
  private async linkWith(token: string, base: string, email: string): Promise<void> {
    try {
      const link = await this.call<{ key?: string; user?: { email: string; display_name: string | null } }>("/relay/link", { method: "POST", token, body: { bridge_id: this.o.bridgeId, name: hostname() } });
      if (link.status !== 200 || !link.data.key) throw new Error(link.data.error ?? "Couldn't sign this PC in. Try again in a minute.");
      this.saved = { key: link.data.key, email: link.data.user?.email ?? email, name: link.data.user?.display_name ?? null, base };
      writeFileSync(this.file, JSON.stringify(this.saved, null, 2), { mode: 0o600 });
    } finally {
      // The password session was only needed to get this PC's key.
      void this.call("/auth/logout", { method: "POST", token }).catch(() => undefined);
    }
  }

  async signOut(): Promise<CloudLinkStatus> {
    const key = this.saved?.key;
    this.stop();
    this.saved = null; this.error = null;
    try { rmSync(this.file, { force: true }); } catch { /* ignore */ }
    if (key) await this.call("/relay/unlink", { method: "POST", body: { key } }).catch(() => undefined);
    this.o.log.info("Signed out of Connect anywhere");
    return this.status();
  }

  private connect(): void {
    if (this.stopped || !this.saved) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const bases = this.saved.base ? [this.saved.base, ...CLOUD_BASES.filter((b) => b !== this.saved!.base)] : CLOUD_BASES;
    const base = bases[(this.attempt++) % bases.length]!;
    const url = this.o.pc
      ? base.replace(/^http/, "ws") + `/relay/pc?bid=${encodeURIComponent(this.o.bridgeId)}&key=${encodeURIComponent(this.saved.key)}&code=${createHash("sha256").update(this.o.pc.code()).digest("hex")}`
      : base.replace(/^http/, "ws") + `/relay/bridge?key=${this.saved.key}`;
    const ws = new WebSocket(url, { headers: { "User-Agent": this.ua }, handshakeTimeout: 15_000, maxPayload: 4 * 1024 * 1024 });
    this.ws = ws;
    ws.on("open", () => {
      this.online = true; this.error = null; this.retry = 2000; this.alive = true;
      if (this.saved && this.saved.base !== base) { this.saved.base = base; try { writeFileSync(this.file, JSON.stringify(this.saved, null, 2), { mode: 0o600 }); } catch { /* ignore */ } }
      this.attempt = 0;
      this.o.log.info(this.o.pc ? "Pairing by code works from any network" : "Connect anywhere is on");
      if (this.beat) clearInterval(this.beat);
      // Protocol pings are free on the relay and tell us quickly if the line died.
      this.beat = setInterval(() => {
        if (!this.alive) { ws.terminate(); return; }
        this.alive = false;
        try { ws.ping(); } catch { /* closing */ }
      }, 30_000);
    });
    ws.on("pong", () => { this.alive = true; });
    ws.on("message", (data) => this.fromRelay(String(data)));
    ws.on("unexpected-response", (_req, res) => {
      if (this.o.pc) {
        if (res.statusCode === 409) { this.o.log.info("Another PC has this code; picking a new one"); this.o.pc.onCodeTaken(); }
        else if (res.statusCode === 401) { this.o.log.warn("The pairing link key was refused; making a new one"); this.saved = { key: randomBytes(24).toString("base64url"), email: "", name: null }; try { writeFileSync(this.file, JSON.stringify(this.saved), { mode: 0o600 }); } catch { /* memory */ } }
        this.error = `Glidepath answered ${res.statusCode}.`;
        return;
      }
      if (res.statusCode === 401) {
        this.error = "This PC was signed out of your account. Sign in again.";
        this.o.log.warn("Connect anywhere: the key was refused; signing out");
        void this.signOut().then(() => { this.error = "This PC was signed out of your account. Sign in again."; });
      } else this.error = `Glidepath answered ${res.statusCode}. Trying again…`;
    });
    ws.on("error", (e) => { if (!this.error) this.o.log.debug("Connect anywhere connection error", String(e)); });
    ws.on("close", (code) => {
      if (this.ws !== ws) return;
      this.online = false;
      if (this.beat) { clearInterval(this.beat); this.beat = null; }
      this.dropDevices();
      if (this.stopped || !this.saved) return;
      if (code === 4000) this.error = "Another PC signed in to this account and took over. Sign in again here to switch back.";
      else if (!this.error) this.error = "Reconnecting…";
      if (code === 4000) return; // don't fight the other PC
      this.timer = setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 60_000);
    });
  }
  private attempt = 0;

  private sendUp(cid: string, msg: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(`${cid}\n${msg}`);
  }

  private dropDevices(): void {
    for (const d of this.devices.values()) { d.closed = true; try { d.local?.close(); } catch { /* ignore */ } }
    this.devices.clear();
  }

  private get localHost(): string { return this.o.host === "0.0.0.0" || this.o.host === "::" || !this.o.host ? "127.0.0.1" : this.o.host; }

  private fromRelay(raw: string): void {
    const i = raw.indexOf("\n");
    if (i < 1) return;
    const cid = raw.slice(0, i), body = raw.slice(i + 1);
    if (!/^[a-z0-9]{1,32}$/i.test(cid)) return;
    if (body.startsWith('{"$"')) {
      let m: { $: string; id?: string; method?: string; path?: string; body?: unknown };
      try { m = JSON.parse(body); } catch { return; }
      if (m.$ === "open") { if (this.o.pc) this.pending(cid); else this.openDevice(cid); return; }
      if (m.$ === "auth" && this.o.pc) {
        const d = this.pending(cid);
        const t = (m as { token?: unknown }).token;
        d.authed = typeof t === "string" && t.length > 0 && (t === this.o.token() || !!this.o.pc.otherKey?.(t));
        if (d.authed) d.key = t as string;
        this.sendUp(cid, JSON.stringify({ $: "auth", ok: d.authed }));
        if (d.authed) this.openDevice(cid);
        return;
      }
      if (m.$ === "close") { const d = this.devices.get(cid); if (d) { d.closed = true; d.local?.close(); this.devices.delete(cid); } return; }
      if (m.$ === "req" && typeof m.id === "string") {
        // Pairing link: only pairing by code until the device shows its key.
        if (this.o.pc && !this.devices.get(cid)?.authed && !(m.method === "POST" && m.path === "/api/pair")) { this.sendUp(cid, JSON.stringify({ $: "res", id: m.id, status: 401, ct: "application/json", text: '{"error":"Pair with the code first."}' })); return; }
        void this.request(cid, m.id, m.method ?? "GET", m.path ?? "", m.body, this.o.pc ? !this.devices.get(cid)?.authed : false, this.devices.get(cid)?.key);
        return;
      }
      return;
    }
    // A live-stream message from the app (hello, command, rtc…).
    if (this.o.pc && !this.devices.get(cid)?.authed) return;
    let d = this.devices.get(cid);
    if (!d) d = this.openDevice(cid);
    if (d.local?.readyState === WebSocket.OPEN) d.local.send(body);
    else if (d.queue.length < 50) d.queue.push(body);
  }

  /** A device on the pairing link that hasn't shown its key yet: no connection to the Bridge. */
  private pending(cid: string): Device {
    const d = this.devices.get(cid);
    if (d) return d;
    const n: Device = { local: null, queue: [], lastFrame: 0, closed: false, authed: false };
    this.devices.set(cid, n);
    return n;
  }

  private openDevice(cid: string): Device {
    const old = this.devices.get(cid);
    if (old && !old.closed && old.local) return old;
    const d: Device = old && !old.closed ? old : { local: null, queue: [], lastFrame: 0, closed: false, authed: !this.o.pc };
    this.devices.set(cid, d);
    const ws = new WebSocket(`ws://${this.localHost}:${this.o.port}/ws?client=glidepath-relay&token=${encodeURIComponent(d.key ?? this.o.token())}`, { headers: { [RELAY_HEADER]: "1" } });
    d.local = ws;
    ws.on("open", () => { for (const q of d.queue.splice(0)) ws.send(q); });
    ws.on("message", (data) => {
      const s = String(data);
      if (s.startsWith('{"type":"frame"')) {
        const now = Date.now();
        if (now - d.lastFrame < FRAME_GAP_MS) return;
        d.lastFrame = now;
      }
      this.sendUp(cid, s);
    });
    ws.on("error", () => undefined);
    ws.on("close", () => { if (this.devices.get(cid) === d) this.devices.delete(cid); });
    return d;
  }

  /** An HTTP request from a device, made to this Bridge on its behalf. */
  private async request(cid: string, id: string, method: string, path: string, body: unknown, noKey = false, key?: string): Promise<void> {
    const reply = (m: Record<string, unknown>) => this.sendUp(cid, JSON.stringify({ $: m.$, id, ...m }));
    if (!path.startsWith("/api/") || path.includes("..") || !(["GET", "POST"].includes(method) || (method === "DELETE" && /^\/api\/flights\/[0-9a-f-]{36}$/.test(path)))) { reply({ $: "res", status: 403, ct: "application/json", text: '{"error":"Not available through Connect anywhere."}' }); return; }
    try {
      const r = await fetch(`http://${this.localHost}:${this.o.port}${path}`, {
        method,
        headers: { ...(noKey ? {} : { Authorization: `Bearer ${key ?? this.o.token()}` }), [RELAY_HEADER]: "1", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: method === "POST" && body !== undefined ? JSON.stringify(body) : undefined,
      });
      const ct = r.headers.get("content-type") ?? "application/octet-stream";
      if (ct.includes("text/event-stream") && r.body) {
        reply({ $: "res", status: r.status, ct, stream: true });
        const dec = new TextDecoder();
        for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) reply({ $: "chunk", t: dec.decode(chunk, { stream: true }) });
        reply({ $: "end" });
        return;
      }
      const buf = Buffer.from(await r.arrayBuffer());
      const textual = /json|text|javascript|xml|svg/.test(ct);
      if (buf.length <= CHUNK) { reply({ $: "res", status: r.status, ct, ...(textual ? { text: buf.toString("utf8") } : { b64: buf.toString("base64") }) }); return; }
      reply({ $: "res", status: r.status, ct, stream: true });
      for (let o = 0; o < buf.length; o += CHUNK) reply({ $: "chunk", b64: buf.subarray(o, o + CHUNK).toString("base64") });
      reply({ $: "end" });
    } catch (e) {
      reply({ $: "res", status: 502, ct: "application/json", text: JSON.stringify({ error: `The Bridge couldn't answer: ${(e as Error).message}` }) });
    }
  }
}
