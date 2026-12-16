/**
 * LAN server: HTTP (status page, live page, REST) + WebSocket stream.
 *
 * Security model for Stage 1:
 *  - Every API and WebSocket request needs the Bridge's pairing token,
 *    compared in constant time. Requests from this PC (localhost) may read
 *    the status page, which displays the token so the user can pair.
 *  - Nothing listens on the public internet: the PC's firewall/router keeps
 *    port 4810 on the local network. Remote access will go through an
 *    outbound-only relay (Stage 5), never through port forwarding.
 *  - Stage 3 replaces the shared token with per-device tokens tied to the
 *    user's account, revocable from Settings.
 */
import { RECORDED_VOICES } from "./recorded.js";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { announce, secureHost, startAddonDoors, startSecure } from "./secure.js";
import { ADDON_DOORS, ADDONS, addonStatus } from "./addons.js";
import { networkInterfaces } from "node:os";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import { RELAY_HEADER, type CloudLink } from "./cloudlink.js";
import type { Updater } from "./updater.js";
import { FlightPlan as FlightPlanSchema, plnFileName, toPln, type FlightSummary } from "@glidepath/protocol";
import { homedir } from "node:os";

/** Documents\\Glidepath flight plans on Windows (where the world map's Load dialog can find it). */
export const plnFolder = (env = process.env) => join(env.GLIDEPATH_PLN_DIR ?? join(env.USERPROFILE ?? homedir(), "Documents"), env.GLIDEPATH_PLN_DIR ? "" : "Glidepath flight plans");
import { Bonjour } from "bonjour-service";
import {
  ClientMessage, PROTOCOL_VERSION,
  type BridgeStatus, type FlightPhase, type ServerMessage, type TelemetryFrame,
} from "@glidepath/protocol";
import { PrefsStore, type Prefs } from "./prefs.js";
import { bridgePage } from "./bridgeapp.js";
import { netInfo, openFirewall, setStartWithWindows, startsWithWindows } from "./netinfo.js";
import { saveIdentity, type BridgeConfig, type BridgeIdentity } from "./config.js";
import type { DiscordConfig, DiscordPresence } from "./discord.js";
import type { Logger } from "./log.js";
import type { Recorder } from "./recorder.js";
import type { FlightSession } from "./session.js";
import { livePage, liveRedirectPage, pairPage, statusPage } from "./pages.js";
import { HttpError, type AiConfig, type AiService, type ChatMessage } from "./ai.js";
import type { ExternalData } from "./external.js";
import type { AirportDb } from "@glidepath/aviation-data";
import { appAsset } from "./assets.js";
import { copilotPage } from "./copilotpage.js";
import { pmdgEnableCdu, describe as describeFms, type FmsReader } from "./fms.js";
import { Callouts, CopilotVoice, pttLabel, type VoiceSettings } from "./voice.js";
import { ScreenCapture } from "./screen.js";
import { isProblem, parseAction } from "@glidepath/flight-engine";
import { commandDone, planCommand, type Capability } from "./remote.js";
import type { SimAdapter } from "./adapters/types.js";
import type { ChartService } from "./charts.js";

/** Websites allowed to call this Bridge from a browser (the hosted Glidepath app). */
const ALLOWED_ORIGINS = [/^coui:\/\//, /^https:\/\/etihadairways1028-beep\.github\.io$/, /^https:\/\/([a-z0-9-]+\.)?glidepath-ad9\.pages\.dev$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];

const HOSTED_APP = "https://glidepath-ad9.pages.dev/app/";

/** A rough device name from a browser's user agent (Safari on iPad says "Macintosh"; the app's hello corrects it). */
function deviceFromUa(ua: string): string | null {
  if (/iPad/.test(ua)) return "iPad";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  if (/Macintosh/.test(ua)) return "Mac or iPad";
  if (/Windows/.test(ua)) return "Windows PC";
  if (/CrOS/.test(ua)) return "Chromebook";
  return null;
}

interface Client {
  ws: WebSocket;
  name: string;
  lastFrameSent: number;
  queued: { frame: TelemetryFrame; phase: FlightPhase } | null;
  /** Messages per 10 s window, for rate limiting. */
  msgCount: number;
  /** Short random id, used to route camera signalling. */
  id: string;
  /** "fo": joined with the captain's Second seat invite (limited controls). */
  role: "captain" | "fo";
  /** Glidepath open on this PC itself (not an iPad or phone). */
  atPc: boolean;
  /** How it reached the Bridge: this PC, straight over the Wi-Fi, or through the account. */
  route: "pc" | "wifi" | "account";
  since: number;
  /** What the device says it is ("iPad"), when it says. */
  device: string | null;
}

/**
 * Second seat: what a First Officer (a friend the captain invited) may do. They see everything live
 * and fly the cockpit controls; the captain keeps engines, pause, the camera, the plan, the settings,
 * the logbook and the account.
 */
const FO_CAN = new Set(["ap.master", "ap.fd", "ap.athr", "ap.heading", "ap.altitude", "ap.speed", "ap.vs",
  "lights.landing", "lights.taxi", "lights.beacon", "lights.strobe", "lights.nav", "lights.logo", "lights.wing",
  "brake.parking", "gear", "flaps.up", "flaps.down", "flaps.set"]);
/** Read-only things a First Officer may load (GET only). */
const FO_READ = [/^\/api\/status$/, /^\/api\/flight$/, /^\/api\/plan$/, /^\/api\/seat$/, /^\/api\/airports?\//, /^\/api\/ext\/(?!simtraffic)/, /^\/api\/charts?\//, /^\/api\/procedures?\//];
export const foMayRead = (method: string, path: string) => method === "GET" && FO_READ.some((r) => r.test(path));
export const foMayCommand = (capability: string) => FO_CAN.has(capability);

/** A flight summary without the heavy parts, for lists. */
export function liteFlight(f: FlightSummary): FlightSummary {
  if (!f.plan) return f;
  const { fixes, ...rest } = f.plan;
  return { ...f, plan: { ...rest, fixes: [], fixCount: fixes.length } as unknown as FlightSummary["plan"] };
}

export class LanServer {
  private prefs: PrefsStore | null = null;
  /** Procedures and approach paths read from the sim, kept on disk so they work with the sim closed. */
  /** A saved copy younger than maxAgeMs, so big airports open instantly; the sim refreshes it in the background. */
  private navFresh(name: string, maxAgeMs: number): unknown | null {
    try { const f = join(this.cfg.dataDir, "navcache", `${name}.json`); return Date.now() - statSync(f).mtimeMs < maxAgeMs ? this.navLoad(name) : null; } catch { return null; }
  }
  private navSave(name: string, data: unknown): void { try { const d = join(this.cfg.dataDir, "navcache"); mkdirSync(d, { recursive: true }); writeFileSync(join(d, `${name}.json`), JSON.stringify(data)); } catch { /* memory only */ } }
  private navLoad(name: string): unknown { try { return JSON.parse(readFileSync(join(this.cfg.dataDir, "navcache", `${name}.json`), "utf8")); } catch { return null; } }
  private pathCache = new Map<string, { at: number; paths: import("./procedures.js").ApproachPath[] }>();
  private clients = new Set<Client>();
  private http = createServer((req, res) => this.route(req, res));
  private wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  private bonjour: Bonjour | null = null;
  /** Six-digit code shown on the PC; typing it on an iPad hands over the pairing key. The same every time the Bridge starts. */
  get pairCode(): string { return this.identity.pairCode ?? (this.identity.pairCode = newPairCode()); }
  /** Called when the code changes (the Desktop file and window title follow it). */
  onPairCode: ((code: string) => void) | null = null;
  private pairFails = 0;
  private pairLockedUntil = 0;
  /** A fresh code: from "New code" on this PC, or after too many wrong guesses. */
  newPairCode(): string {
    this.identity.pairCode = newPairCode();
    try { saveIdentity(this.cfg.dataDir, this.identity); } catch (e) { this.log.warn(`Couldn't save the new code: ${(e as Error).message}`); }
    this.pairFails = 0;
    this.onPairCode?.(this.identity.pairCode);
    // Post the new code's address straight away, so the website can find this PC with it.
    if (this.secureUrl) { try { const u = new URL(this.secureUrl); void announce(this.identity.pairCode, u.hostname, Number(u.port), this.log); } catch { /* no secure link */ } }
    return this.identity.pairCode;
  }
  private flushTimer: NodeJS.Timeout | null = null;
  private rateTimer: NodeJS.Timeout | null = null;
  private readonly log: Logger;

  constructor(
    private readonly cfg: BridgeConfig,
    private readonly identity: BridgeIdentity,
    private readonly session: FlightSession,
    private readonly recorder: Recorder,
    private readonly getStatus: () => BridgeStatus,
    log: Logger,
    private readonly external: ExternalData | null = null,
    private readonly airports: AirportDb | null = null,
    private readonly ai: AiService | null = null,
  ) {
    this.log = log.child("lan");
    this.http.on("upgrade", this.onUpgrade);
    this.voice = new CopilotVoice(cfg.dataDir, this.log);
    this.voice.onSpeech = (wav) => void this.heard(wav);
  }

  /** The aircraft MCDU reader (set by index.ts). */
  fms: FmsReader | null = null;
  /** Bridge updates (set by index.ts). */
  updater: Updater | null = null;
  /** Connect anywhere (set by index.ts). */
  cloud: CloudLink | null = null;
  /** The always-on pairing link (code pairing from any network). */
  pcLink: CloudLink | null = null;
  /** The newest Glidepath app, already paired with this PC through the relay (when the link is up). */
  hostedApp(token: string): string | null {
    if (!this.pcLink?.status().online) return null;
    return `https://glidepath-ad9.pages.dev/app/#pc=${encodeURIComponent(this.identity.bridgeId)}&token=${encodeURIComponent(token)}`;
  }
  /** Discord status (set by index.ts). */
  discord: DiscordPresence | null = null;
  /** The Bridge window's buttons: open the full app on this PC, and quit. Set by index.ts. */
  onOpenApp: (() => void) | null = null;
  /** The flight in progress, for the Bridge window. Set by index.ts. */
  flightInfo: (() => { phase: string; dep: string | null; arr: string | null; callsign: string | null }) | null = null;
  private readonly startedAt = Date.now();
  onQuit: (() => void) | null = null;
  onRelaunch: (() => void) | null = null;
  private uiFile(): string { return join(this.cfg.dataDir, "bridge-ui.json"); }
  uiPrefs(): { setupDone: boolean; openAppOnStart: boolean } {
    try { const j = JSON.parse(readFileSync(this.uiFile(), "utf8")) as { setupDone?: unknown; openAppOnStart?: unknown }; return { setupDone: j.setupDone === true, openAppOnStart: j.openAppOnStart === true }; }
    catch { return { setupDone: false, openAppOnStart: false }; }
  }
  private setUiPrefs(p: Partial<{ setupDone: boolean; openAppOnStart: boolean }>): void {
    try { writeFileSync(this.uiFile(), JSON.stringify({ ...this.uiPrefs(), ...p })); } catch { /* read-only data folder */ }
  }
  /** Secure (https) address for this PC, when the secure link is running. */
  secureUrl: string | null = null;
  /** Secure ports for add-on pages, by add-on id. */
  addonDoors: Record<string, number> = {};
  private secure: import("node:https").Server | null = null;
  private announceTimer?: NodeJS.Timeout;

  private onUpgrade = (req: IncomingMessage, socket: import("node:stream").Duplex, head: Buffer) => {
      const url = new URL(req.url ?? "/", "http://x");
      const t = url.searchParams.get("token");
      const role = this.tokenOk(t) ? "captain" : this.seatOk(t) ? "fo" : null;
      if (url.pathname !== "/ws" || !role) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, url.searchParams.get("client") ?? "unknown", role, isLocal(req) && !req.headers[RELAY_HEADER], !!req.headers[RELAY_HEADER], deviceFromUa(String(req.headers["user-agent"] ?? ""))));
  };

  async start(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.http.once("error", reject);
      this.http.listen(this.cfg.port, this.cfg.host, () => resolve());
    });
    this.log.info(`Listening on ${this.cfg.host}:${this.cfg.port}`);
    for (const ip of lanAddresses()) this.log.info(`  LAN address: http://${ip}:${this.cfg.port}`);
    if (this.cfg.mdns) {
      try {
        this.bonjour = new Bonjour();
        this.bonjour.publish({
          name: `Glidepath Bridge ${this.identity.bridgeId.slice(0, 6)}`,
          type: "glidepath",
          port: this.cfg.port,
          txt: { id: this.identity.bridgeId, pv: String(PROTOCOL_VERSION) },
        });
        // Lets an iPad on the same Wi-Fi open http://glidepath.local:4810 instead of the PC's numbers.
        this.bonjour.publish({ name: "Glidepath", type: "http", port: this.cfg.port, host: "glidepath.local" });
        this.log.info("Advertising _glidepath._tcp on the local network");
      } catch (e) {
        this.log.warn("mDNS advertising failed; apps can still connect by address", e);
      }
    }
    // Secure link so the Glidepath website (https) can reach this PC too.
    const ip = lanAddresses()[0];
    if (ip && this.cfg.secureLink !== false) {
      const port = this.cfg.port + 1;
      void startSecure({ dataDir: this.cfg.dataDir, host: this.cfg.host, port, log: this.log, handler: (req, res) => this.route(req, res), upgrade: this.onUpgrade }).then((srv) => {
        if (!srv) return;
        this.secure = srv;
        const host = secureHost(ip);
        this.secureUrl = `https://${host}:${port}`;
        void startAddonDoors({ dataDir: this.cfg.dataDir, host: this.cfg.host, log: this.log, doors: Object.entries(ADDON_DOORS).map(([id, listen]) => ({ id, listen, target: ADDONS.find((a) => a.id === id)!.port })) }).then((d) => { this.addonDoors = d; });
        this.log.info(`Secure address: ${this.secureUrl}`);
        const post = () => void announce(this.pairCode, host, port, this.log);
        post();
        this.announceTimer = setInterval(post, 30 * 60_000);
      });
    }
    // Frames are throttled per client: the newest frame wins, sent at streamHz.
    this.flushTimer = setInterval(() => this.flushFrames(), 1000 / this.cfg.streamHz);
    this.rateTimer = setInterval(() => this.clients.forEach((c) => (c.msgCount = 0)), 10_000);

    this.session.on("frame", (frame: TelemetryFrame, phase: FlightPhase) => {
      for (const c of this.clients) c.queued = { frame, phase };
    });
    this.session.on("event", (event) => this.broadcast({ type: "event", event }));
    this.session.on("landing", (landing) => this.broadcast({ type: "landing", landing }));
    this.session.on("flight", (flight) => this.broadcast({ type: "flight", flight }));
  }

  get clientCount(): number {
    return this.clients.size;
  }
  /** iPads, phones and laptops connected now (on the Wi-Fi or through the account), not this PC's own window. */
  get deviceCount(): number {
    let n = 0; for (const c of this.clients) if (!c.atPc) n++; return n;
  }

  broadcastStatus(): void {
    this.broadcast({ type: "status", status: this.getStatus() });
  }

  async stop(): Promise<void> {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.announceTimer) clearInterval(this.announceTimer);
    this.secure?.close();
    if (this.rateTimer) clearInterval(this.rateTimer);
    for (const c of this.clients) c.ws.close(1001, "Bridge shutting down");
    this.bonjour?.unpublishAll();
    this.bonjour?.destroy();
    await new Promise<void>((r) => this.http.close(() => r()));
  }

  /* ---------------- WebSocket ---------------- */

  private onConnection(ws: WebSocket, name: string, role: "captain" | "fo" = "captain", atPc = false, relayed = false, device: string | null = null): void {
    const client: Client = { ws, name: name.slice(0, 64), lastFrameSent: 0, queued: null, msgCount: 0, id: randomInt(1e9, 9e9).toString(36), role, atPc, route: atPc ? "pc" : relayed ? "account" : "wifi", since: Date.now(), device: atPc ? "This PC" : device };
    if (role === "fo") this.log.info("First Officer joined (Second seat)");
    this.clients.add(client);
    this.log.info(`Client connected: ${client.name} (${this.clients.size} total)`);
    this.send(client, { type: "welcome", status: this.getStatus(), flight: this.session.activeFlight });
    this.send(client, { type: "rtc", kind: "host-state", live: !!this.cameraHost });

    ws.on("message", (data) => {
      if (++client.msgCount > 240) {
        this.send(client, { type: "error", code: "rate_limited", message: "Too many messages" });
        return;
      }
      let msg: ClientMessage;
      try {
        msg = ClientMessage.parse(JSON.parse(String(data)));
      } catch {
        this.send(client, { type: "error", code: "bad_message", message: "Message did not match the protocol" });
        return;
      }
      this.onMessage(client, msg);
    });
    ws.on("close", () => {
      this.clients.delete(client);
      if (this.cameraHost === client) { this.cameraHost = null; this.broadcast({ type: "rtc", kind: "host-state", live: false }); }
      else if (this.cameraHost) this.send(this.cameraHost, { type: "rtc", kind: "leave", from: client.id });
      this.log.info(`Client disconnected: ${client.name} (${this.clients.size} left)`);
    });
    ws.on("error", (e) => this.log.warn(`Client ${client.name} error`, e.message));
  }

  private onMessage(client: Client, msg: ClientMessage): void {
    switch (msg.type) {
      case "hello":
        if (msg.device && !client.atPc) client.device = msg.device.slice(0, 32);
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          this.send(client, { type: "error", code: "protocol_mismatch", message: `Bridge speaks protocol v${PROTOCOL_VERSION}; please update the app` });
        }
        if (msg.lastSeq !== null) this.backfill(client, msg.lastSeq);
        break;
      case "resume":
        this.backfill(client, msg.fromSeq);
        break;
      case "ping":
        this.send(client, { type: "pong", t: msg.t });
        break;
      case "command":
        this.runCommand(client, msg);
        break;
      case "rtc":
        this.onRtc(client, msg);
        break;
    }
  }

  private charts: ChartService | null = null;
  setCharts(c: ChartService): void { this.charts = c; }

  /* ---------- Live camera (WebRTC signalling only) ---------- */
  private cameraHost: Client | null = null;
  private onRtc(client: Client, msg: Extract<ClientMessage, { type: "rtc" }>): void {
    switch (msg.kind) {
      case "host-on":
        if (client.role === "fo") return; // only the captain shares the camera
        this.cameraHost = client;
        this.log.info(`Live camera shared from ${client.name}`);
        this.broadcast({ type: "rtc", kind: "host-state", live: true });
        break;
      case "host-off":
        if (this.cameraHost === client) { this.cameraHost = null; this.broadcast({ type: "rtc", kind: "host-state", live: false }); }
        break;
      case "watch":
        if (this.cameraHost) this.send(this.cameraHost, { type: "rtc", kind: "watch", from: client.id });
        else this.send(client, { type: "rtc", kind: "host-state", live: false });
        break;
      case "leave":
        if (this.cameraHost && this.cameraHost !== client) this.send(this.cameraHost, { type: "rtc", kind: "leave", from: client.id });
        break;
      case "signal": {
        const to = client === this.cameraHost ? [...this.clients].find((c) => c.id === msg.to) : this.cameraHost;
        if (to) this.send(to, { type: "rtc", kind: "signal", from: client.id, data: msg.data });
        break;
      }
    }
  }

  /* ---------- The copilot's voice (push-to-talk, spoken replies, callouts) ---------- */
  readonly voice: CopilotVoice;
  private readonly callouts = new Callouts();
  private voiceHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
  /** The last push-to-talk exchange, for the panel (n counts them). */
  private voiceTurn = { n: 0, heard: "", reply: "", lastId: 0 };
  private learnedAt = 0;

  /** The captain let go of push-to-talk: work out what he said, do it or answer it, and say the reply. */
  private async heard(wav: Buffer): Promise<void> {
    let text = "";
    try {
      if (this.cloud?.signedIn) text = await this.cloud.transcribe(wav).catch(async (e: Error) => { this.log.warn(`PTT: ${e.message}; using Windows recognition`); return this.voice.recognizeOffline(wav); });
      else text = await this.voice.recognizeOffline(wav);
    } catch (e) { this.log.warn(`PTT: ${(e as Error).message}`); }
    text = text.replace(/\s+/g, " ").trim().slice(0, 600);
    if (!text || /^[.\s]*$/.test(text)) { this.voice.idle(); this.voice.say("Say again?"); this.voiceTurn = { n: this.voiceTurn.n + 1, heard: "", reply: "Say again?", lastId: 0 }; return; }
    const reply = await this.copilotReply(text, this.voiceHistory.slice(-8), true);
    this.voice.idle();
    this.voice.say(reply.say);
    this.voiceHistory.push({ role: "user", content: text }, { role: "assistant", content: reply.say });
    if (this.voiceHistory.length > 16) this.voiceHistory.splice(0, this.voiceHistory.length - 16);
    const lastId = (await this.cloud?.chatAdd([{ who: "you", text }, { who: "fo", text: reply.say }])) ?? 0;
    this.voiceTurn = { n: this.voiceTurn.n + 1, heard: text, reply: reply.say, lastId };
    this.log.info(`Copilot heard: "${text.slice(0, 80)}"`);
  }

  /* ---------- Remote control ---------- */
  private remoteAdapter: SimAdapter | null = null;
  private lastFrame: TelemetryFrame | null = null;
  private waiting: Array<{ client: Client; id: string; cap: Capability; value: number | boolean | null; until: number }> = [];

  /** Give the server the adapter, so the app can send commands to the sim. */
  setRemote(adapter: SimAdapter): void {
    this.remoteAdapter = adapter;
    if (adapter.setPtt) {
      adapter.setPtt(this.voice.settings.ptt);
      adapter.on("ptt", (down) => this.voice.ptt(down));
      adapter.on("pttLearned", (def) => { this.voice.apply({ ptt: def }); adapter.setPtt?.(def); this.learnedAt = Date.now(); this.log.info(`Copilot push-to-talk set to ${pttLabel(def)}`); });
      this.voice.warm();
    }
    adapter.on("frame", (f) => {
      this.lastFrame = { ...f, seq: 0 } as TelemetryFrame;
      if (this.voice.settings.callouts && this.voice.settings.speak) { const c = this.callouts.update(f); if (c) this.voice.say(c); }
      if (!this.waiting.length) return;
      const now = Date.now();
      this.waiting = this.waiting.filter((w) => {
        if (commandDone(w.cap, w.value, this.lastFrame!)) { this.send(w.client, { type: "commandState", id: w.id, state: "confirmed", detail: null }); return false; }
        if (now > w.until) { this.send(w.client, { type: "commandState", id: w.id, state: "timeout", detail: `Sent to the sim, but ${w.cap.label.toLowerCase()} didn't change. This aircraft may use its own systems for it.` }); return false; }
        return true;
      });
    });
  }

  /** Run a control for something at this PC (the cockpit panel), waiting for the sim to show it. */
  async execCommand(capability: string, value: number | boolean | null): Promise<{ state: string; detail: string | null }> {
    const a = this.remoteAdapter;
    if (!a?.command) return { state: "unsupported", detail: "That works with Microsoft Flight Simulator, not the demo replay." };
    const plan = planCommand(capability, value, true, this.lastFrame);
    if (!plan.ok) return { state: plan.state, detail: plan.detail };
    if (plan.already) return { state: "confirmed", detail: "Already set." };
    const err = a.command(plan.steps);
    if (err) return { state: "rejected", detail: err };
    this.log.info(`Copilot: ${plan.cap.label}${value !== null ? ` → ${String(value)}` : ""}`);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 100));
      if (this.lastFrame && commandDone(plan.cap, value, this.lastFrame)) return { state: "confirmed", detail: null };
    }
    return { state: "timeout", detail: null };
  }

  /** What the copilot says (and does) for one line from the cockpit panel. */
  private async copilotReply(text: string, history: Array<{ role: "user" | "assistant"; content: string }>, spoken = false): Promise<{ say: string; did?: string; ok: boolean }> {
    const flight = this.session.activeFlight, plan = this.session.currentPlan;
    const act = parseAction(text, plan?.aircraftIcao ?? flight?.aircraft?.icaoType ?? null);
    if (act && isProblem(act)) return { say: act.problem, ok: false };
    if (act) {
      const r = await this.execCommand(act.capability, act.value);
      // Out loud, a first officer checks the speed before he moves the flaps in flight.
      const done = spoken && act.capability === "flaps.set" && this.lastFrame?.position.onGround === false ? `Speed checked. ${act.say}` : act.say;
      if (r.state === "confirmed") return { say: r.detail === "Already set." ? `${act.say.replace(/\.$/, "")}: already set.` : done, did: act.capability, ok: true };
      if (r.state === "timeout") return { say: `${act.say.replace(/\.$/, "")}: I moved it, but the aircraft didn't show the change. Some add-ons (PMDG, Fenix, FSLabs) use their own systems and ignore the sim's standard controls, so check it in the cockpit.`, ok: false };
      return { say: r.detail ?? "I couldn't do that.", ok: false };
    }
    if (!this.cloud) return { say: "I can do cockpit actions here, like \"flaps two\" or \"gear up\". To ask me anything else, sign this PC in to Glidepath.", ok: false };
    const f = this.lastFrame;
    const facts: Record<string, unknown> = {
      phase: this.session.phase, callsign: plan?.callsign ?? flight?.callsign ?? null, aircraft: plan?.aircraftIcao ?? flight?.aircraft?.icaoType ?? flight?.aircraft?.title ?? null,
      departure: flight?.departureIcao ?? plan?.origin.icao ?? null, arrival: plan?.destination.icao ?? flight?.arrivalIcao ?? null, route: plan?.route ?? null,
      ...(f ? {
        altitudeFt: f.position.altMslFt, heightAboveGroundFt: f.position.altAglFt, onGround: f.position.onGround, groundSpeedKt: f.speed.gsKt, indicatedKt: f.speed.iasKt, verticalSpeedFpm: f.speed.vsFpm,
        headingDeg: f.attitude.headingMagDeg ?? f.attitude.headingTrueDeg, gearDown: f.controls.gearDown, flapsLever: f.controls.flapsIndex, parkingBrake: f.controls.parkingBrake,
        autopilot: f.autopilot, lights: f.lights,
        distanceToGoNm: plan?.destination.lat != null && f.position.lat != null ? Math.round(gcNm(f.position.lat, f.position.lon, plan.destination.lat, plan.destination.lon)) : null,
      } : {}),
    };
    try {
      const answer = await this.cloud.ai([...history, { role: "user", content: text }], facts, spoken);
      return { say: answer.replace(/[*#_`]/g, ""), ok: true };
    } catch (e) {
      if (spoken && (e as Error).message === "NOT_SIGNED_IN") return { say: "I can do cockpit actions like flaps, gear and lights. For anything else, sign this PC in to Glidepath.", ok: false };
      return { say: (e as Error).message === "NOT_SIGNED_IN" ? "I can do cockpit actions here, like \"flaps two\", \"gear up\" or \"landing lights on\". To ask me anything else and keep our conversation on all your devices, sign this PC in to Glidepath at localhost:4810." : (e as Error).message, ok: false };
    }
  }

  private runCommand(client: Client, msg: Extract<ClientMessage, { type: "command" }>): void {
    if (client.role === "fo" && !foMayCommand(msg.capability)) { this.send(client, { type: "commandState", id: msg.id, state: "rejected", detail: "Only the captain can do that." }); return; }
    const a = this.remoteAdapter;
    if (!a?.command) { this.send(client, { type: "commandState", id: msg.id, state: "unsupported", detail: "Remote control works with Microsoft Flight Simulator, not the demo replay." }); return; }
    const plan = planCommand(msg.capability, msg.value, msg.confirmed, this.lastFrame);
    if (!plan.ok) { this.send(client, { type: "commandState", id: msg.id, state: plan.state, detail: plan.detail }); return; }
    if (plan.already) { this.send(client, { type: "commandState", id: msg.id, state: "confirmed", detail: "Already set." }); return; }
    const err = a.command(plan.steps);
    if (err) { this.send(client, { type: "commandState", id: msg.id, state: "rejected", detail: err }); return; }
    this.log.info(`Remote${client.role === "fo" ? " (First Officer)" : ""}: ${plan.cap.label}${msg.value !== null ? ` → ${String(msg.value)}` : ""}`);
    this.send(client, { type: "commandState", id: msg.id, state: "pending", detail: null });
    this.waiting.push({ client, id: msg.id, cap: plan.cap, value: msg.value, until: Date.now() + 4000 });
    // If frames stop (paused, disconnected), still answer.
    setTimeout(() => {
      const w = this.waiting.find((x) => x.id === msg.id);
      if (!w) return;
      this.waiting = this.waiting.filter((x) => x !== w);
      this.send(client, { type: "commandState", id: msg.id, state: commandDone(w.cap, w.value, this.lastFrame ?? ({} as TelemetryFrame)) ? "confirmed" : "timeout", detail: "No reply from the sim in time." });
    }, 5000);
  }

  /** Send every frame after `seq`, in chunks, from memory or disk. */
  private backfill(client: Client, seq: number): void {
    let from = seq;
    for (let i = 0; i < 50; i++) {
      const frames = this.session.framesAfter(from, 500);
      const complete = frames.length < 500;
      if (frames.length) this.send(client, { type: "backfill", frames, complete });
      if (complete) {
        if (!frames.length) this.send(client, { type: "backfill", frames: [], complete: true });
        return;
      }
      from = frames[frames.length - 1]!.seq;
    }
  }

  private flushFrames(): void {
    for (const c of this.clients) {
      if (!c.queued) continue;
      // Back-pressure: skip a frame rather than queue megabytes for a slow client.
      if (c.ws.bufferedAmount > 1_000_000) continue;
      this.send(c, { type: "frame", frame: c.queued.frame, phase: c.queued.phase });
      c.queued = null;
    }
  }

  private broadcast(msg: ServerMessage): void {
    for (const c of this.clients) this.send(c, msg);
  }

  private send(c: Client, msg: ServerMessage): void {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(msg));
  }

  /* ---------------- HTTP ---------------- */

  private route(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? "/", "http://x");
    // Requests the Bridge makes for Connect anywhere come from 127.0.0.1 but stand for a remote device.
    const local = isLocal(req) && !req.headers[RELAY_HEADER];
    const origin = req.headers.origin;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (origin && ALLOWED_ORIGINS.some((r) => r.test(origin))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
      // Chrome's Private Network Access: lets the hosted app reach this Bridge on localhost.
      res.setHeader("Access-Control-Allow-Private-Network", "true");
    }
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
    // A request from the hosted app on this PC must still carry the token: being "local" is not enough when a website made the request.
    // The Glidepath Copilot panel inside MSFS (coui://) runs on this PC too.
    const fromWebsite = !!origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && !/^coui:\/\//.test(origin) && origin !== `http://${req.headers.host}`;
    const given = url.searchParams.get("token") ?? bearer(req);
    let authed = (local && !fromWebsite) || this.tokenOk(given);
    // A First Officer's key opens a few read-only things; everything else stays the captain's.
    if (!authed && this.seatOk(given)) {
      if (!foMayRead(req.method ?? "GET", url.pathname)) { json(res, 403, { error: "Only the captain can do that." }); return; }
      authed = true;
    }
    void this.handle(req, res, url, local, authed, local && !fromWebsite).catch((e) => {
      this.log.error(`HTTP ${url.pathname} failed`, e);
      if (!res.headersSent) json(res, 500, { error: "Internal error" });
    });
  }

  /** The Bridge window's own calls (setup and home). Only reached from this PC. */
  private async bridgeApi(req: IncomingMessage, res: ServerResponse, p: string): Promise<void> {
    if (p === "/api/bridge/state" && req.method === "GET") {
      const st = this.getStatus();
      this.prefs ??= new PrefsStore(this.cfg.dataDir);
      const ac = st.aircraft as { title?: string | null; name?: string | null } | null;
      return json(res, 200, {
        ...this.uiPrefs(),
        startWithWindows: await startsWithWindows(),
        simbriefUser: this.prefs.get().simbriefUser,
        cloud: this.cloud?.status() ?? { signedIn: false, email: null, name: null, online: false, error: "Not available in this Bridge.", devices: 0 },
        sim: { state: st.simState, name: st.simulator?.name ?? null, aircraft: ac?.title ?? ac?.name ?? null, flying: !!st.activeFlightId },
        devices: this.deviceCount,
      });
    }
    if (p === "/api/bridge/live" && req.method === "GET") {
      const st = this.getStatus(), f = this.lastFrame, fresh = !!f && !!st.lastFrameAt && Date.now() - st.lastFrameAt < 5000;
      return json(res, 200, {
        sim: st.simState, simName: st.simulator?.name ?? null, aircraft: (st.aircraft as { title?: string | null } | null)?.title ?? null, fps: st.framesPerSecond,
        flight: this.flightInfo?.() ?? null, uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
        frame: fresh && f ? { altFt: f.position.altMslFt, aglFt: f.position.altAglFt, onGround: f.position.onGround, lat: f.position.lat, lon: f.position.lon, iasKt: f.speed.iasKt, gsKt: f.speed.gsKt, mach: f.speed.mach, vsFpm: f.speed.vsFpm, hdg: f.attitude.headingMagDeg ?? f.attitude.headingTrueDeg, windDir: f.environment.windDirDeg, windKt: f.environment.windKt, oatC: f.environment.oatC } : null,
      });
    }
    if (p === "/api/bridge/devices" && req.method === "GET") {
      return json(res, 200, [...this.clients].map((c) => ({ id: c.id, device: c.device, route: c.route, since: c.since, role: c.role })).sort((a, b) => a.since - b.since));
    }
    if (p === "/api/bridge/activity" && req.method === "GET") return json(res, 200, this.log.recent().slice(-200));
    if (p === "/api/bridge/network" && req.method === "GET") return json(res, 200, { ...(await netInfo()), lanListening: this.cfg.host !== "127.0.0.1" });
    if (p === "/api/bridge/network/allow" && req.method === "POST") {
      const r = await openFirewall(this.cfg.dataDir, this.cfg.port);
      // Was on this PC only: start again on the Wi-Fi too (the window reconnects by itself).
      const restart = r.firewall === "open" && this.cfg.host === "127.0.0.1" && !!this.onRelaunch;
      json(res, 200, { ...r, restarting: restart });
      if (restart) setTimeout(() => this.onRelaunch?.(), 600);
      return;
    }
    if (p === "/api/bridge/signup" && req.method === "POST") {
      if (!this.cloud) return json(res, 503, { error: "Accounts aren't available in this Bridge." });
      const b = (await readBody(req, 2_000)) as { name?: string; email?: string; password?: string };
      return json(res, 200, await this.cloud.signUp(String(b?.name ?? ""), String(b?.email ?? ""), String(b?.password ?? "")));
    }
    if (p === "/api/bridge/options" && req.method === "POST") {
      const b = (await readBody(req, 2_000)) as { setupDone?: unknown; openAppOnStart?: unknown; startWithWindows?: unknown; simbriefUser?: unknown };
      const patch: Partial<{ setupDone: boolean; openAppOnStart: boolean }> = {};
      if (typeof b?.setupDone === "boolean") patch.setupDone = b.setupDone;
      if (typeof b?.openAppOnStart === "boolean") patch.openAppOnStart = b.openAppOnStart;
      if (Object.keys(patch).length) this.setUiPrefs(patch);
      if (typeof b?.simbriefUser === "string") {
        this.prefs ??= new PrefsStore(this.cfg.dataDir);
        const err = this.prefs.set({ simbriefUser: b.simbriefUser });
        if (err) return json(res, 400, { error: err });
      }
      const boot = typeof b?.startWithWindows === "boolean" ? await setStartWithWindows(b.startWithWindows) : await startsWithWindows();
      return json(res, 200, { ...this.uiPrefs(), startWithWindows: boot });
    }
    if (p === "/api/bridge/open-app" && req.method === "POST") { this.onOpenApp?.(); return json(res, 200, { ok: !!this.onOpenApp }); }
    if (p === "/api/bridge/quit" && req.method === "POST") { json(res, 200, { ok: true }); setTimeout(() => this.onQuit?.(), 300); return; }
    return json(res, 404, { error: "Not found" });
  }

  private async handle(req: IncomingMessage, res: ServerResponse, url: URL, local: boolean, authed: boolean, atThisPc = false): Promise<void> {
    const p = url.pathname;
    if (p === "/api/pair/new" && req.method === "POST") {
      if (!local) return json(res, 403, { error: "Only on the PC itself." });
      return json(res, 200, { code: this.newPairCode() });
    }
    const POSTS = ["/api/copilot/say", "/api/copilot/voice", "/api/copilot/ptt", "/api/copilot/learn", "/api/copilot/say-test", "/api/fms/pmdg", "/api/command", "/api/seat/invite", "/api/seat/end", "/api/prefs", "/api/plan", "/api/plan/pln", "/api/ai/config", "/api/ai/chat", "/api/pair", "/api/discord", "/api/cloud/login", "/api/cloud/logout", "/api/update/check", "/api/update/install", "/api/flight/complete", "/api/flight/unload", "/api/bridge/signup", "/api/bridge/network/allow", "/api/bridge/options", "/api/bridge/open-app", "/api/bridge/quit"];
    const DELETABLE = /^\/api\/flights\/[0-9a-f-]{36}$/.test(p);
    if (req.method !== "GET" && !(req.method === "POST" && POSTS.includes(p)) && !(req.method === "DELETE" && DELETABLE)) return text(res, 405, "Method not allowed");
    // The Bridge window (setup and home): only for someone at this PC. Anyone else goes to the app, where they sign in.
    if (p === "/" || p === "/bridge") {
      if (!atThisPc) { res.writeHead(302, { Location: HOSTED_APP }); res.end(); return; }
      if (p === "/") { res.writeHead(302, { Location: "/bridge" }); res.end(); return; }
      return html(res, bridgePage());
    }
    if (p.startsWith("/api/bridge/")) {
      if (!atThisPc) return json(res, 403, { error: "Only on the PC itself." });
      try { return await this.bridgeApi(req, res, p); } catch (e) { return json(res, 400, { error: (e as Error).message }); }
    }
    if (p === "/status") {
      if (!local) { res.writeHead(302, { Location: HOSTED_APP }); res.end(); return; }
      return html(res, statusPage({ update: this.updater?.status() ?? null, cloud: this.cloud?.status() ?? null, local, pairCode: this.pairCode, status: this.getStatus(), token: local ? this.identity.pairingToken : null, addresses: lanAddresses(), port: this.cfg.port, hosted: local ? this.hostedApp(this.identity.pairingToken) : null, logs: local ? this.log.recent().slice(-60) : [], live: this.lastFrame ? { altFt: this.lastFrame.position.altMslFt, gsKt: this.lastFrame.speed.gsKt, hdg: this.lastFrame.attitude.headingMagDeg ?? this.lastFrame.attitude.headingTrueDeg, vsFpm: this.lastFrame.speed.vsFpm, onGround: this.lastFrame.position.onGround } : null }));
    }
    // The app opened on this PC (typed address, bookmark, desktop shortcut) pairs itself: no code needed.
    if (p === "/api/local-token") {
      const host = String(req.headers.host ?? "");
      if (!atThisPc || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return json(res, 403, { error: "Only on this PC" });
      return json(res, 200, { token: this.identity.pairingToken, code: this.pairCode });
    }
    if (p === "/api/pair" && req.method === "POST") {
      if (Date.now() < this.pairLockedUntil) return json(res, 429, { error: "Too many wrong codes. Pairing is paused for a few minutes; the code on your PC has changed." });
      const body = (await readBody(req, 500)) as { code?: unknown };
      const code = String(body?.code ?? "").replace(/\D/g, "");
      if (code.length === 6 && code === this.pairCode) {
        this.pairFails = 0;
        this.log.info(`Paired a device by code (${req.socket.remoteAddress ?? "?"})`);
        // On this PC's own pairing page, send the device to the newest app rather than this Bridge's copy.
        return json(res, 200, { token: this.identity.pairingToken, app: req.headers[RELAY_HEADER] ? null : this.hostedApp(this.identity.pairingToken) });
      }
      this.pairFails++;
      this.log.warn(`Wrong pairing code from ${req.socket.remoteAddress ?? "?"}`);
      // Guessing a permanent code: after 10 wrong tries, pause pairing for 15 minutes and change the code.
      if (this.pairFails >= 10) { this.pairLockedUntil = Date.now() + 15 * 60_000; this.newPairCode(); this.log.warn("Too many wrong codes: pairing paused for 15 minutes and the code changed."); }
      return json(res, 403, { error: "That code doesn't match. Check the code on your PC." });
    }
    if (p === "/live") return html(res, liveRedirectPage());
    if (p === "/lite") return html(res, livePage());
    // The Copilot page, for the Glidepath Copilot panel inside MSFS (and any browser on this PC).
    if (p === "/copilot") return html(res, copilotPage());
    if (p === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    if (p === "/healthz") return json(res, 200, { ok: true, bridgeId: this.identity.bridgeId, protocolVersion: PROTOCOL_VERSION });
    if (p === "/app") { res.writeHead(302, { Location: "/app/" }); res.end(); return; }
    if (p.startsWith("/app/")) return this.serveApp(res, p.slice(5) || "index.html");
    if (p === "/api/update" || p.startsWith("/api/update/")) {
      // Paired devices and the PC itself can check and start an update; Windows still asks on the PC.
      if (!authed && !atThisPc) return json(res, 401, { error: "Pairing token required" });
      if (!this.updater) return json(res, 503, { error: "Updates aren't available in this Bridge." });
      if (p === "/api/update" && req.method === "GET") return json(res, 200, this.updater.status());
      if (p === "/api/update/check" && req.method === "POST") return json(res, 200, await this.updater.check());
      if (p === "/api/update/install" && req.method === "POST") return json(res, 200, await this.updater.install());
      return json(res, 404, { error: "Not found" });
    }
    if (p.startsWith("/api/cloud")) {
      // Signing this PC in or out is only for someone sitting at this PC.
      if (!atThisPc) return json(res, 403, { error: "Sign in on the PC itself, at localhost:4810." });
      if (!this.cloud) return json(res, 503, { error: "Connect anywhere isn't available in this Bridge." });
      try {
        if (p === "/api/cloud") return json(res, 200, this.cloud.status());
        if (p === "/api/cloud/login" && req.method === "POST") {
          const b = (await readBody(req, 2_000)) as { email?: string; password?: string };
          return json(res, 200, await this.cloud.signIn(String(b?.email ?? ""), String(b?.password ?? "")));
        }
        if (p === "/api/cloud/logout" && req.method === "POST") return json(res, 200, await this.cloud.signOut());
      } catch (e) { return json(res, 400, { error: (e as Error).message }); }
      return json(res, 404, { error: "Not found" });
    }
    if (!authed) return json(res, 401, { error: "Pairing token required" });

    if (p === "/api/status") return json(res, 200, this.getStatus());
    // Second seat: the captain invites a First Officer (a link with a limited key), sees who's on, ends it.
    // Live screen: a picture of the MSFS window, captured by the Bridge itself (captain only: a First
    // Officer's key can't reach this, see foMayRead). ?w= width (320-1920), ?q= JPEG quality (30-85).
    if (p === "/api/screen") {
      if (!this.screen.supported) return json(res, 503, { error: "The live screen works with the Bridge on Windows." });
      const w = Math.min(1920, Math.max(320, Number(url.searchParams.get("w")) || 1280));
      const q = Math.min(85, Math.max(30, Number(url.searchParams.get("q")) || 60));
      const shot = await this.screen.grab(w, q);
      if (!shot.jpeg) return json(res, 409, { error: shot.error ?? "Couldn't capture the sim window." });
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "Content-Length": shot.jpeg.length });
      res.end(shot.jpeg);
      return;
    }
    // The Glidepath Copilot panel inside MSFS (and anything at this PC): the shared conversation,
    // cockpit requests the copilot does himself, and questions for Glidepath AI.
    if (p === "/api/copilot/chat" && req.method === "GET") {
      if (!this.cloud) return json(res, 503, { error: "This Bridge can't reach your account." });
      try { return json(res, 200, { lines: await this.cloud.chat(Number(url.searchParams.get("after")) || 0), signedIn: true }); }
      catch (e) { return (e as Error).message === "NOT_SIGNED_IN" ? json(res, 200, { lines: [], signedIn: false }) : json(res, 502, { error: (e as Error).message }); }
    }
    if (p === "/api/copilot/say" && req.method === "POST") {
      const b = (await readBody(req, 4_000)) as { text?: unknown; history?: unknown };
      const text = typeof b?.text === "string" ? b.text.replace(/\s+/g, " ").trim().slice(0, 600) : "";
      if (!text) return json(res, 400, { error: "Say something first." });
      const hist = (Array.isArray(b?.history) ? b.history : []).filter((m): m is { role: "user" | "assistant"; content: string } => !!m && typeof m === "object" && ((m as { role?: unknown }).role === "user" || (m as { role?: unknown }).role === "assistant") && typeof (m as { content?: unknown }).content === "string").slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
      const reply = await this.copilotReply(text, hist);
      const lastId = (await this.cloud?.chatAdd([{ who: "you", text }, { who: "fo", text: reply.say }])) ?? 0;
      return json(res, 200, { ...reply, lastId });
    }
    // Push-to-talk and the copilot's voice, set from the panel in the cockpit.
    if (p === "/api/copilot/voice" && req.method === "GET") {
      const voices = await this.voice.listVoices().catch(() => []);
      const rec = this.voice.recordedVoice();
      const labels: Record<string, string> = Object.fromEntries(RECORDED_VOICES.map((v) => [`rec:${v.id}`, `${v.name}, recorded`]));
      const using = rec ? labels[`rec:${rec}`] ?? rec : this.voice.supported ? await this.voice.voiceToUse().catch(() => "") : "";
      return json(res, 200, { using, labels, supported: this.voice.supported, settings: this.voice.settings, pttLabel: pttLabel(this.voice.settings.ptt), voices: [...Object.keys(labels), ...voices.map((v) => v.name)], canBind: !!this.remoteAdapter?.setPtt, signedIn: !!this.cloud?.signedIn });
    }
    if (p === "/api/copilot/voice" && req.method === "POST") {
      const b = (await readBody(req, 2_000)) as Partial<VoiceSettings> | null;
      const err = this.voice.apply(b ?? {});
      if (err) return json(res, 400, { error: err });
      if (b && typeof b.ptt === "string") this.remoteAdapter?.setPtt?.(this.voice.settings.ptt);
      return json(res, 200, { settings: this.voice.settings, pttLabel: pttLabel(this.voice.settings.ptt) });
    }
    if (p === "/api/copilot/ptt" && req.method === "POST") {
      const b = (await readBody(req, 200)) as { down?: unknown } | null;
      this.voice.ptt(b?.down === true);
      return json(res, 200, { state: this.voice.state, error: this.voice.lastError });
    }
    if (p === "/api/fms" && req.method === "GET") {
      const cur = this.fms?.state.cur ?? null;
      return json(res, 200, { procs: cur, text: cur ? describeFms(cur) : null, live: this.fms?.live ?? { fenix: false, fbw: false, pmdg: false } });
    }
    if (p === "/api/fms/pmdg" && req.method === "POST") {
      if (!atThisPc) return json(res, 403, { error: "Only on the PC itself." });
      try {
        const r = pmdgEnableCdu();
        if (!r.found) return json(res, 404, { error: "No PMDG options file found yet. Fly the PMDG 737 or 777 once, then try again." });
        this.log.info(`PMDG CDU sharing on in ${r.changed.length} of ${r.found} options files`);
        return json(res, 200, { ...r, restart: r.changed.length > 0 });
      } catch (e) { return json(res, 500, { error: `Couldn't change the PMDG options: ${(e as Error).message}` }); }
    }
    if (p === "/api/copilot/say-test" && req.method === "POST") {
      if (!atThisPc) return json(res, 403, { error: "Only on the PC itself." });
      if (!this.voice.supported) return json(res, 409, { error: "The copilot's voice needs Windows." });
      this.voice.say("Radio check. Reading you five by five, captain.");
      return json(res, 200, { ok: true });
    }
    if (p === "/api/copilot/learn" && req.method === "POST") {
      const err = this.remoteAdapter?.learnPtt ? this.remoteAdapter.learnPtt(10_000) : "Binding a joystick button works with Microsoft Flight Simulator.";
      this.learnedAt = 0;
      return err ? json(res, 409, { error: err }) : json(res, 200, { ok: true, since: Date.now() });
    }
    if (p === "/api/copilot/state") {
      const f = this.lastFrame, fl = this.session.activeFlight, plan = this.session.currentPlan;
      const dep = fl?.departureIcao ?? plan?.origin.icao ?? null, arr = plan?.destination.icao ?? fl?.arrivalIcao ?? null;
      const alt = f?.position.altMslFt ?? null;
      const line = !f ? null : [plan?.callsign ?? fl?.callsign, dep && arr ? `${dep} → ${arr}` : dep ? `From ${dep}` : arr ? `To ${arr}` : null,
        f.position.onGround ? "on the ground" : alt != null ? (alt >= 18000 ? `FL${String(Math.round(alt / 100)).padStart(3, "0")}` : `${Math.round(alt).toLocaleString("en-US")} ft`) : null,
        f.speed.gsKt != null ? `${Math.round(f.speed.gsKt)} kt` : null].filter(Boolean).join(" · ");
      return json(res, 200, { voice: { state: this.voice.state, error: this.voice.lastError, turn: this.voiceTurn, ptt: pttLabel(this.voice.settings.ptt), learnedAt: this.learnedAt }, phase: this.session.phase, line, toggles: f ? { "brake.parking": f.controls.parkingBrake === true, "lights.landing": f.lights.landing === true, "lights.strobe": f.lights.strobe === true, "lights.beacon": f.lights.beacon === true, "lights.taxi": f.lights.taxi === true, "ap.master": f.autopilot.master === true } : {} });
    }
    if (p === "/api/command" && req.method === "POST") {
      const b = (await readBody(req, 2_000)) as { capability?: unknown; value?: unknown };
      const cap = typeof b?.capability === "string" ? b.capability : "";
      const val = typeof b?.value === "number" || typeof b?.value === "boolean" ? b.value : null;
      return json(res, 200, await this.execCommand(cap, val));
    }
    if (p === "/api/seat" && req.method === "GET") {
      const fo = [...this.clients].filter((c) => c.role === "fo").length;
      return json(res, 200, { active: !!this.seat && this.seat.until > Date.now(), until: this.seat?.until ?? null, connected: fo, bid: this.identity.bridgeId, online: !!this.pcLink?.status().online });
    }
    if (p === "/api/seat/invite" && req.method === "POST") {
      if (!this.pcLink) return json(res, 503, { error: "Second seat needs the PC's online link, which is off in this Bridge." });
      this.seat = { token: randomBytes(24).toString("base64url"), until: Date.now() + 12 * 3600_000 };
      this.log.info("Second seat: invite created (ends in 12 hours or when the captain ends it)");
      return json(res, 200, { token: this.seat.token, bid: this.identity.bridgeId, until: this.seat.until, online: !!this.pcLink.status().online });
    }
    if (p === "/api/seat/end" && req.method === "POST") {
      this.seat = null;
      for (const c of this.clients) if (c.role === "fo") { try { c.ws.close(4001, "The captain ended Second seat"); } catch { /* gone */ } }
      this.log.info("Second seat ended");
      return json(res, 200, { active: false });
    }
    if (p === "/api/addons") {
      const extra = (url.searchParams.get("extra") ?? "").split(",").map(Number).filter(Boolean).slice(0, 6);
      const sh = this.secureUrl ? new URL(this.secureUrl).hostname : null;
      return json(res, 200, await addonStatus(lanAddresses(), extra, undefined, sh ? { host: sh, doors: this.addonDoors } : null));
    }
    if (p === "/api/lan") return json(res, 200, { bridgeId: this.identity.bridgeId, addresses: lanAddresses(), port: this.cfg.port });
    // AI aircraft around you in the sim (its own AI and traffic from tools like SayIntentions), shaped like a network feed.
    if (p === "/api/ext/simtraffic") {
      const t = this.remoteAdapter?.aiTraffic;
      const fresh = t && Date.now() - t.at < 60_000 ? t.list : [];
      return json(res, 200, { network: "sim", updatedAt: new Date(t?.at || Date.now()).toISOString(), controllers: [],
        pilots: fresh.map((a) => ({ callsign: a.callsign, lat: a.lat, lon: a.lon, altFt: a.altFt, gsKt: a.gsKt, hdg: a.hdg, type: a.type, dep: null, arr: null, network: "sim", title: a.title, onGround: a.onGround })) });
    }
    const sm = /^\/api\/procedures\/([A-Za-z0-9]{3,4})\/sidstar$/.exec(p);
    if (sm && req.method === "GET") {
      const a = this.remoteAdapter, key = sm[1]!.toUpperCase();
      try {
        if (!a?.sidStarPaths) throw new Error("Procedure charts come from Microsoft Flight Simulator. Start the sim with the Bridge running once and Glidepath keeps them.");
        const hit = this.navFresh(`${key}.sidstar`, 7 * 864e5);
        if (hit) { a.sidStarPaths(key).then((ss) => this.navSave(`${key}.sidstar`, ss)).catch(() => { /* keep the saved copy */ }); return json(res, 200, hit); }
        const ss = await a.sidStarPaths(key); this.navSave(`${key}.sidstar`, ss); return json(res, 200, ss);
      } catch (e) {
        const saved = this.navLoad(`${key}.sidstar`);
        return saved ? json(res, 200, saved) : json(res, 502, { error: (e as Error).message });
      }
    }
    const lm = /^\/api\/airport\/([A-Za-z0-9]{3,4})\/layout$/.exec(p);
    if (lm && req.method === "GET") {
      const a = this.remoteAdapter, key = lm[1]!.toUpperCase();
      try {
        if (!a?.airportLayout) throw new Error("Taxi charts come from Microsoft Flight Simulator. Start the sim with the Bridge running once and Glidepath keeps the airport.");
        const hit = this.navFresh(`${key}.layout`, 7 * 864e5);
        if (hit) { a.airportLayout(key).then((l) => { if (l && (l.paths.length || l.runways.length)) this.navSave(`${key}.layout`, l); }).catch(() => { /* keep the saved copy */ }); return json(res, 200, hit); }
        const lay = await a.airportLayout(key);
        if (!lay || (!lay.paths.length && !lay.runways.length)) throw new Error(`The sim has no taxiway data for ${key}.`);
        this.navSave(`${key}.layout`, lay); return json(res, 200, lay);
      } catch (e) {
        const saved = this.navLoad(`${key}.layout`);
        return saved ? json(res, 200, saved) : json(res, 502, { error: (e as Error).message });
      }
    }
    const pp = /^\/api\/procedures\/([A-Za-z0-9]{3,4})\/paths$/.exec(p);
    if (pp && req.method === "GET") {
      const a = this.remoteAdapter, key = pp[1]!.toUpperCase(), hit = this.pathCache.get(key);
      if (hit && Date.now() - hit.at < 30 * 60_000) return json(res, 200, hit.paths);
      try {
        if (!a?.approachPaths) throw new Error("Approach paths come from Microsoft Flight Simulator. Start the sim with the Bridge running once and Glidepath keeps them.");
        const paths = await a.approachPaths(key); this.pathCache.set(key, { at: Date.now(), paths }); this.navSave(`${key}.paths`, paths); return json(res, 200, paths);
      } catch (e) {
        const saved = this.navLoad(`${key}.paths`);
        return saved ? json(res, 200, saved) : json(res, 502, { error: (e as Error).message });
      }
    }
    const pm = /^\/api\/procedures\/([A-Za-z0-9]{3,4})$/.exec(p);
    if (pm && req.method === "GET") {
      const a = this.remoteAdapter, key = pm[1]!.toUpperCase();
      try {
        if (!a?.procedures) throw new Error("Procedure lists come from Microsoft Flight Simulator. Start the sim with the Bridge running once and Glidepath keeps them for next time.");
        const procs = await a.procedures(key); this.navSave(key, procs); return json(res, 200, procs);
      } catch (e) {
        // Read before from the sim: still good when the sim is closed.
        const saved = this.navLoad(key) as Record<string, unknown> | null;
        return saved ? json(res, 200, { ...saved, cached: true }) : json(res, 502, { error: (e as Error).message });
      }
    }
    if (p === "/api/flight") return json(res, 200, this.session.activeFlight);
    if (p === "/api/flight/unload" && req.method === "POST") {
      const b = (await readBody(req, 500).catch(() => ({}))) as { id?: unknown; at?: unknown };
      const f = this.session.unloadNow(typeof b.id === "string" ? b.id : undefined, typeof b.at === "number" ? b.at : undefined);
      return f ? json(res, 200, f) : json(res, 409, { error: "There's no flight loaded to unload." });
    }
    if (p === "/api/flight/complete" && req.method === "POST") {
      const f = this.session.completeNow();
      return f ? json(res, 200, f) : json(res, 409, { error: "The flight can be completed once you've landed." });
    }
    if (p === "/api/flights") {
      const list = this.recorder.listFlights(Number(url.searchParams.get("limit") ?? 50));
      // The logbook list doesn't need every waypoint of every plan: that made it megabytes over the relay.
      if (url.searchParams.get("lite") === "1") return json(res, 200, list.map(liteFlight));
      return json(res, 200, list);
    }
    const m = /^\/api\/flights\/([0-9a-f-]{36})(\/frames|\/events|\/trail)?$/.exec(p);
    if (m) {
      const flight = this.recorder.getFlight(m[1]!);
      if (!flight) return json(res, 404, { error: "Flight not found" });
      if (req.method === "DELETE" && !m[2]) {
        if (this.session.activeFlight?.id === flight.id && flight.status === "active") return json(res, 409, { error: "This flight is still in progress. Finish it first, then delete it." });
        this.recorder.deleteFlight(flight.id);
        this.log.info(`Flight ${flight.id.slice(0, 8)} deleted from the logbook`);
        return json(res, 200, { ok: true });
      }
      if (m[2] === "/trail") return json(res, 200, this.recorder.trail(flight.id));
      if (m[2] === "/frames") return json(res, 200, this.recorder.framesSince(flight.id, Number(url.searchParams.get("after") ?? 0), 20000));
      if (m[2] === "/events") return json(res, 200, this.recorder.events(flight.id));
      return json(res, 200, flight);
    }

    if (p === "/api/prefs") {
      this.prefs ??= new PrefsStore(this.cfg.dataDir);
      if (req.method === "GET") return json(res, 200, this.prefs.get());
      if (req.method === "POST") {
        const err = this.prefs.set((await readBody(req, 1_000)) as Partial<Prefs>);
        return err ? json(res, 400, { error: err }) : json(res, 200, this.prefs.get());
      }
    }
    if (p === "/api/pclink") return json(res, 200, { online: !!this.pcLink?.status().online, bid: this.identity.bridgeId });
    if (p === "/api/plan" && req.method === "GET") return json(res, 200, { plan: this.session.currentPlan });
    // Save the current flight plan (SimBrief or one the app sent) as a .PLN the MSFS world map can load.
    if (p === "/api/plan/pln" && req.method === "POST") {
      const sent = FlightPlanSchema.safeParse(((await readBody(req, 600_000)) as { plan?: unknown } | null)?.plan);
      const plan = sent.success ? sent.data : this.session.currentPlan;
      if (!plan) return json(res, 409, { error: "No flight plan yet. Load your SimBrief flight first." });
      try {
        const dir = plnFolder();
        mkdirSync(dir, { recursive: true });
        const file = join(dir, plnFileName(plan));
        writeFileSync(file, toPln(plan), "utf8");
        this.log.info(`Saved the flight plan for MSFS: ${file}`);
        return json(res, 200, { path: file, folder: dir, name: plnFileName(plan) });
      } catch (e) { return json(res, 500, { error: `Couldn't save the file: ${(e as Error).message}` }); }
    }
    if (p === "/api/plan" && req.method === "POST") {
      if (!this.external) return json(res, 503, { error: "External data is disabled" });
      const body = await readBody(req);
      const user = String((body as { user?: unknown }).user ?? "");
      try {
        const plan = await this.external.simbrief(user);
        this.session.setPlan(plan);
        return json(res, 200, plan);
      } catch (e) {
        return json(res, 502, { error: (e as Error).message });
      }
    }
    if (p === "/api/discord") {
      if (!this.discord) return json(res, 503, { error: "Discord status isn't available in this Bridge." });
      try {
        if (req.method === "POST") return json(res, 200, this.discord.setConfig((await readBody(req, 2_000)) as Partial<DiscordConfig>));
        return json(res, 200, this.discord.status());
      } catch (e) { return json(res, 400, { error: (e as Error).message }); }
    }
    if (p.startsWith("/api/ai/")) {
      if (!this.ai) return json(res, 503, { error: "AI is disabled" });
      try {
        if (p === "/api/ai/status") return json(res, 200, await this.ai.status());
        if (p === "/api/ai/config" && req.method === "POST") {
          this.ai.setConfig((await readBody(req, 4_000)) as Partial<AiConfig>);
          return json(res, 200, await this.ai.status());
        }
        if (p === "/api/ai/chat" && req.method === "POST") {
          const body = (await readBody(req, 64_000)) as { messages?: ChatMessage[]; facts?: unknown };
          return await this.ai.chat(Array.isArray(body.messages) ? body.messages : [], body.facts, res);
        }
      } catch (e) {
        if (res.headersSent) { res.end(); return; }
        return json(res, e instanceof HttpError ? e.status : 400, { error: (e as Error).message });
      }
      return json(res, 404, { error: "Not found" });
    }
    if (p === "/api/ext/chartpdf") {
      // Shown inside the app, so errors come back as a small readable page, not JSON.
      const page = (msg: string) => { res.writeHead(502, { "Content-Type": "text/html; charset=utf-8" }); res.end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;display:grid;place-items:center;height:100vh;font:15px -apple-system,Segoe UI,sans-serif;background:#0b1220;color:#e8eefa;text-align:center;padding:20px"><div><p style="font-size:17px;font-weight:600;margin:0 0 6px">This chart didn't load</p><p style="margin:0;opacity:.7">${msg.replace(/[<>&]/g, "")}<br>Try "Open full screen", or try again in a minute.</p></div>`); };
      if (!this.charts) return page("Charts aren't available in this Bridge.");
      try {
        const buf = await this.charts.pdf(url.searchParams.get("cycle") ?? "", url.searchParams.get("file") ?? "");
        res.writeHead(200, { "Content-Type": "application/pdf", "Content-Length": buf.length, "Cache-Control": "private, max-age=86400" });
        res.end(buf);
      } catch (e) { page((e as Error).message); }
      return;
    }
    if (p.startsWith("/api/ext/")) {
      if (!this.external) return json(res, 503, { error: "External data is disabled" });
      const ids = (url.searchParams.get("ids") ?? "").split(",");
      try {
        switch (p) {
          case "/api/ext/vatsim": return json(res, 200, await this.external.vatsim());
          case "/api/ext/ivao": return json(res, 200, await this.external.ivao());
          case "/api/ext/stands": {
            const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json(res, 400, { error: "lat and lon required" });
            return json(res, 200, await this.external.stands(lat, lon));
          }
          case "/api/ext/sayintentions": return json(res, 200, await this.external.sayintentions());
          case "/api/ext/track": {
            const n = url.searchParams.get("network") ?? "", cs = url.searchParams.get("callsign") ?? "";
            if (!/^(vatsim|ivao|sayintentions)$/.test(n) || !/^[A-Za-z0-9_-]{2,12}$/.test(cs)) return json(res, 400, { error: "network and callsign required" });
            return json(res, 200, { points: this.external.traffic.track(n, cs) });
          }
          case "/api/ext/pilot": {
            const d = await this.external.pilot(url.searchParams.get("network") ?? "", url.searchParams.get("callsign") ?? "");
            return d ? json(res, 200, d) : json(res, 404, { error: "That aircraft isn't on the network any more." });
          }
          case "/api/ext/metar": return json(res, 200, await this.external.metar(ids));
          case "/api/ext/metarbox": return json(res, 200, await this.external.metarBox(url.searchParams.get("bbox") ?? ""));
          case "/api/ext/taf": return json(res, 200, await this.external.taf(ids));
          case "/api/ext/simbrief": return json(res, 200, await this.external.simbrief(url.searchParams.get("user") ?? ""));
          case "/api/ext/charts": {
            if (!this.charts) return json(res, 503, { error: "Charts are not available in this Bridge" });
            const c = await this.charts.forAirport(url.searchParams.get("icao") ?? "");
            return c ? json(res, 200, c) : json(res, 404, { error: "No FAA charts for this airport (the FAA publishes US airports only)." });
          }
        }
      } catch (e) {
        return json(res, 502, { error: (e as Error).message });
      }
      return json(res, 404, { error: "Not found" });
    }
    if (p === "/api/airports/search" && this.airports) return json(res, 200, this.airports.search(url.searchParams.get("q") ?? "", 25));
    const a = /^\/api\/airports\/([A-Za-z0-9]{2,7})$/.exec(p);
    if (a && this.airports) {
      const apt = this.airports.get(a[1]!);
      if (!apt) return json(res, 404, { error: "Airport not found" });
      return json(res, 200, { ...apt, runways: this.airports.runwaysAt(apt.code), frequencies: this.airports.frequencies(apt.code) });
    }
    return json(res, 404, { error: "Not found" });
  }

  private serveApp(res: ServerResponse, path: string): void {
    const clean = path.split("?")[0]!.replace(/\.\.+/g, "").replace(/^\/+/, "");
    let file = appAsset(clean);
    let name = clean;
    if (!file && !/\.[a-z0-9]+$/i.test(clean)) { file = appAsset("index.html"); name = "index.html"; } // SPA fallback
    if (!file) return text(res, 404, "Not found");
    const ext = name.split(".").pop()!.toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": name === "index.html" || name.endsWith(".webmanifest") ? "no-cache" : "public, max-age=31536000, immutable",
    });
    res.end(file);
  }

  private seat: { token: string; until: number } | null = null;
  private screenCap: ScreenCapture | null = null;
  get screen(): ScreenCapture { return (this.screenCap ??= new ScreenCapture(this.log.child("screen"))); }
  /** For the PC's relay link: is this a valid First Officer key right now? */
  isSeatKey(token: string): boolean { return this.seatOk(token); }
  private seatOk(token: string | null | undefined): boolean {
    const s = this.seat;
    if (!token || !s || s.until < Date.now()) return false;
    const a = Buffer.from(token), b = Buffer.from(s.token);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private tokenOk(token: string | null | undefined): boolean {
    if (!token) return false;
    const a = Buffer.from(token);
    const b = Buffer.from(this.identity.pairingToken);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

/**
 * Addresses an iPad on the same Wi-Fi can reach, best first. Virtual adapters
 * (Hyper-V, WSL, VirtualBox, VPNs) and self-assigned 169.254 addresses are
 * left out: showing those is the usual reason "the link doesn't open".
 */
export function lanAddresses(): string[] {
  const skip = /vethernet|virtualbox|vmware|hyper-v|wsl|loopback|bluetooth|tailscale|zerotier|npcap|docker|vbox|hamachi|radmin|vpn|tap-|tun/i;
  const rank = (ip: string) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  const good: string[] = [], other: string[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== "IPv4" || ni.internal || ni.address.startsWith("169.254.")) continue;
      (skip.test(name) ? other : good).push(ni.address);
    }
  }
  const pick = good.length ? good : other;
  return [...new Set(pick)].sort((a, b) => rank(a) - rank(b));
}

function newPairCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function isLocal(req: IncomingMessage): boolean {
  const a = req.socket.remoteAddress ?? "";
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}
function bearer(req: IncomingMessage): string | null {
  const h = req.headers.authorization;
  return h?.startsWith("Bearer ") ? h.slice(7) : null;
}
function json(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
function html(res: ServerResponse, body: string): void {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}
const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json; charset=utf-8",
  svg: "image/svg+xml", png: "image/png", webmanifest: "application/manifest+json", woff2: "font/woff2", ico: "image/x-icon", txt: "text/plain; charset=utf-8",
};
function readBody(req: IncomingMessage, limit = 10_000): Promise<unknown> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > limit) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(data || "{}")); } catch { resolve({}); } });
  });
}
function text(res: ServerResponse, code: number, body: string): void {
  res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(body);
}

/** Great-circle distance in nautical miles. */
function gcNm(la1: number, lo1: number, la2: number, lo2: number): number {
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}
