/**
 * Microsoft Flight Simulator 2020 / 2024 adapter (SimConnect).
 *
 * Uses node-simconnect, a pure-TypeScript SimConnect client: no DLL, nothing
 * installed in the Community folder. Connection details are auto-discovered
 * from the Windows registry once the sim is running.
 *
 * STATUS: written against the documented SimConnect API and simvar list.
 * It has NOT yet been run against a live simulator. Run
 * `pnpm bridge:probe` on the simulator PC to verify (Stage 4).
 *
 * Robustness:
 *  - Retries every 5 s until the sim starts; reconnects after the sim quits.
 *  - If the sim rejects a variable (SimConnect exception), that variable is
 *    marked unsupported, the data definition is rebuilt without it, and the
 *    value is sent as null. One bad variable never breaks the stream.
 */
import { EventEmitter } from "node:events";
import { collectLayout, LAYOUT_DEFINITION, type AirportLayout, type LayoutRecord } from "../layout.js";
import { APPROACH_PATH_DEFINITION, collectApproachPaths, collectSidStarPaths, SIDSTAR_PATH_DEFINITION, type ProcPath, collectProcedures, PROCEDURE_DEFINITION, type AirportProcedures, type ApproachPath, type FacilityRecord, type PathRecord } from "../procedures.js";
import {
  open,
  Protocol,
  RawBuffer,
  SimConnectConstants,
  SimConnectDataType,
  SimConnectPeriod,
  SimObjectType,
  type RecvEventFilename,
  type RecvException,
  type RecvSimObjectData,
  type SimConnectConnection,
} from "node-simconnect";
import type { AircraftInfo, SimulatorInfo } from "@glidepath/protocol";
import { emptyFrame } from "@glidepath/protocol";
import type { Logger } from "../log.js";
import { profileForTitle } from "../profiles.js";
import type { RawFrame, SimAdapter } from "./types.js";
import { ALL_EVENTS, type Step } from "../remote.js";

// AI traffic around the user (the sim's own AI, and traffic injected by tools like SayIntentions)
/** Extra simulator requests (AI traffic, procedure lists). Off by default: start the Bridge with --sim-extras to try them. */
const simExtras = () => process.env.GLIDEPATH_SIM_EXTRAS === "1";
/** Procedure, chart and airport data from the sim: on unless turned off (GLIDEPATH_SIM_PROCS=0). Asked one airport at a time. */
const simProcs = () => process.env.GLIDEPATH_SIM_PROCS !== "0";
const DEF_AI = 20001, REQ_AI = 20002, AI_RADIUS_M = 120_000, AI_EVERY_MS = 10_000;
/** Strings first, then numbers: the order is the data layout. */
const AI_STRINGS: Array<[string, "s32" | "s256"]> = [["ATC ID", "s32"], ["ATC AIRLINE", "s32"], ["ATC FLIGHT NUMBER", "s32"], ["ATC MODEL", "s32"], ["TITLE", "s256"]];
const AI_NUMBERS: Array<[string, string]> = [["PLANE LATITUDE", "degrees"], ["PLANE LONGITUDE", "degrees"], ["PLANE ALTITUDE", "feet"], ["GROUND VELOCITY", "knots"], ["PLANE HEADING DEGREES TRUE", "degrees"], ["SIM ON GROUND", "bool"]];
export interface SimTraffic { id: number; callsign: string; type: string | null; title: string | null; lat: number; lon: number; altFt: number; gsKt: number; hdg: number; onGround: boolean }

// Remote control ids
const EVT_REMOTE_BASE = 1000; // + index into ALL_EVENTS
// The copilot's push-to-talk: a key or joystick button, mapped through SimConnect so it works with the sim focused.
const INPUT_PTT = 70, INPUT_LEARN = 71, GROUP_PTT = 72, EVT_PTT_DOWN = 73, EVT_PTT_UP = 74, EVT_LEARN_BASE = 4000;
const LEARN_STICKS = 6, LEARN_BUTTONS = 32;
const DEF_CAMERA = 3;
const GROUP_PRIORITY_HIGHEST = 1;
const FLAG_GROUPID_IS_PRIORITY = 16;

const LB_TO_KG = 0.45359237;

/** [simvar, unit, key]. Order defines the data layout. */
type VarDef = readonly [name: string, unit: string, key: string];

const ENGINE_VARS = (i: number): VarDef[] => [
  [`GENERAL ENG COMBUSTION:${i}`, "bool", `eng${i}.running`],
  [`TURB ENG N1:${i}`, "percent", `eng${i}.n1`],
  [`TURB ENG N2:${i}`, "percent", `eng${i}.n2`],
  [`GENERAL ENG EXHAUST GAS TEMPERATURE:${i}`, "celsius", `eng${i}.egt`],
  [`ENG FUEL FLOW PPH:${i}`, "pounds per hour", `eng${i}.ffLbH`],
];

export const TELEMETRY_VARS: VarDef[] = [
  ["PLANE LATITUDE", "degrees", "lat"],
  ["PLANE LONGITUDE", "degrees", "lon"],
  ["PLANE ALTITUDE", "feet", "altMsl"],
  ["PLANE ALT ABOVE GROUND", "feet", "altAgl"],
  ["SIM ON GROUND", "bool", "onGround"],
  ["PLANE PITCH DEGREES", "degrees", "pitch"],
  ["PLANE BANK DEGREES", "degrees", "bank"],
  ["PLANE HEADING DEGREES TRUE", "degrees", "hdgTrue"],
  ["PLANE HEADING DEGREES MAGNETIC", "degrees", "hdgMag"],
  ["AIRSPEED INDICATED", "knots", "ias"],
  ["AIRSPEED TRUE", "knots", "tas"],
  ["GROUND VELOCITY", "knots", "gs"],
  ["AIRSPEED MACH", "mach", "mach"],
  ["VERTICAL SPEED", "feet per minute", "vs"],
  ["AMBIENT WIND DIRECTION", "degrees", "windDir"],
  ["AMBIENT WIND VELOCITY", "knots", "windKt"],
  ["AMBIENT TEMPERATURE", "celsius", "oat"],
  ["SEA LEVEL PRESSURE", "millibars", "qnh"],
  ["G FORCE", "gforce", "g"],
  ["PLANE TOUCHDOWN NORMAL VELOCITY", "feet per second", "tdVelFps"],
  ["NUMBER OF ENGINES", "number", "engines"],
  ...ENGINE_VARS(1), ...ENGINE_VARS(2), ...ENGINE_VARS(3), ...ENGINE_VARS(4),
  ["FUEL TOTAL QUANTITY WEIGHT", "pounds", "fuelLb"],
  ["GEAR HANDLE POSITION", "bool", "gear"],
  ["FLAPS HANDLE INDEX", "number", "flapsIdx"],
  ["FLAPS HANDLE PERCENT", "percent", "flapsPct"],
  ["SPOILERS HANDLE POSITION", "percent", "spoilers"],
  ["BRAKE PARKING POSITION", "bool", "parkBrake"],
  ["PUSHBACK STATE", "enum", "pushback"],
  ["AUTOPILOT MASTER", "bool", "apMaster"],
  ["AUTOPILOT FLIGHT DIRECTOR ACTIVE", "bool", "fd"],
  ["AUTOPILOT HEADING LOCK", "bool", "hdgHold"],
  ["AUTOPILOT HEADING LOCK DIR", "degrees", "selHdg"],
  ["AUTOPILOT ALTITUDE LOCK VAR", "feet", "selAlt"],
  ["AUTOPILOT VERTICAL HOLD VAR", "feet per minute", "selVs"],
  ["AUTOPILOT AIRSPEED HOLD VAR", "knots", "selSpd"],
  ["AUTOPILOT MACH HOLD VAR", "number", "selMach"],
  ["AUTOPILOT NAV1 LOCK", "bool", "navHold"],
  ["AUTOPILOT APPROACH HOLD", "bool", "apprHold"],
  ["AUTOPILOT THROTTLE ARM", "bool", "athr"],
  ["LIGHT NAV", "bool", "lNav"],
  ["LIGHT BEACON", "bool", "lBeacon"],
  ["LIGHT STROBE", "bool", "lStrobe"],
  ["LIGHT LANDING", "bool", "lLanding"],
  ["LIGHT TAXI", "bool", "lTaxi"],
  ["LIGHT LOGO", "bool", "lLogo"],
  ["LIGHT WING", "bool", "lWing"],
  ["ELECTRICAL MASTER BATTERY", "bool", "battery"],
  ["EXTERNAL POWER ON", "bool", "extPower"],
  ["APU PCT RPM", "percent", "apuRpm"],
  ["COM ACTIVE FREQUENCY:1", "MHz", "com1a"],
  ["COM STANDBY FREQUENCY:1", "MHz", "com1s"],
  ["COM ACTIVE FREQUENCY:2", "MHz", "com2a"],
  ["COM STANDBY FREQUENCY:2", "MHz", "com2s"],
  ["NAV ACTIVE FREQUENCY:1", "MHz", "nav1a"],
  ["NAV STANDBY FREQUENCY:1", "MHz", "nav1s"],
  ["NAV ACTIVE FREQUENCY:2", "MHz", "nav2a"],
  ["NAV STANDBY FREQUENCY:2", "MHz", "nav2s"],
  ["SIMULATION RATE", "number", "simRate"],
  ["IS SLEW ACTIVE", "bool", "slew"],
];

const IDENT_VARS: VarDef[] = [
  ["TITLE", "", "title"],
  ["ATC TYPE", "", "atcType"],
  ["ATC MODEL", "", "atcModel"],
  ["ATC ID", "", "atcId"],
  ["ATC AIRLINE", "", "atcAirline"],
  ["ATC FLIGHT NUMBER", "", "atcFlightNumber"],
];

// SimConnect ids
const DEF_IDENT = 2;
const REQ_IDENT = 2;
const DEF_TELEMETRY_BASE = 100; // + generation
const EVT_PAUSE = 10;
const EVT_SIM = 11;
const EVT_AIRCRAFT_LOADED = 12;
const EVT_FLIGHT_LOADED = 13;
const EVT_PLAN_ACTIVATED = 14;
const EVT_CRASHED = 14;

export interface MsfsAdapterOptions {
  interval: number;
  maxHz: number;
  log: Logger;
}

export class MsfsAdapter extends EventEmitter implements SimAdapter {
  readonly id = "msfs";
  private handle: SimConnectConnection | null = null;
  /** Procedure lists from the sim's navdata: one definition per connection, requests by id. */
  private procDefined = false;
  private procReq = 9500;
  private procWaiting = new Map<number, { icao: string; records: FacilityRecord[]; done: (r: AirportProcedures | Error) => void }>();
  private pathDefined = false;
  private layoutDefined = false;
  private ssDefined = false;
  private ssWaiting = new Map<number, { records: PathRecord[]; done: (r: ProcPath[] | Error) => void }>();
  private layoutWaiting = new Map<number, { icao: string; records: LayoutRecord[]; done: (r: AirportLayout | null | Error) => void }>();
  /** When each facility request last received a record: big hubs stream thousands, so time out on silence, not on total time. */
  private facSeen = new Map<number, number>();
  /** Sim data requests run one at a time, a moment apart, so a big airport never floods MSFS; the same request already waiting is shared. */
  private facQueue: Array<{ key: string; first: boolean; go: () => void }> = [];
  private facBusy = false;
  private facPending = new Map<string, Promise<unknown>>();
  private oneAtATime<T>(run: () => Promise<T>, key: string): Promise<T> {
    const same = this.facPending.get(key);
    if (same) return same as Promise<T>;
    // SID/STAR/approach lists jump ahead of chart and taxi drawings, so the pickers fill quickly.
    const first = key.startsWith("procs:");
    const p = new Promise<T>((resolve, reject) => {
      const job = { key, first, go: () => { run().then(resolve, reject).finally(() => { this.facBusy = false; setTimeout(() => this.facNext(), 150); }); } };
      if (first) { const i = this.facQueue.findIndex((j) => !j.first); if (i < 0) this.facQueue.push(job); else this.facQueue.splice(i, 0, job); } else this.facQueue.push(job);
    });
    this.facPending.set(key, p);
    void p.finally(() => this.facPending.delete(key)).catch(() => undefined);
    this.facNext();
    return p;
  }
  private facNext(): void {
    if (this.facBusy) return;
    const j = this.facQueue.shift();
    if (!j) return;
    this.facBusy = true; j.go();
  }
  private facTimer(id: number, idleMs: number, capMs: number, fail: () => void): { clear: () => void } {
    const t0 = Date.now(); this.facSeen.set(id, t0);
    const iv = setInterval(() => {
      const now = Date.now(), last = this.facSeen.get(id) ?? t0;
      if (now - last > idleMs || now - t0 > capMs) { clearInterval(iv); this.facSeen.delete(id); fail(); }
    }, 1000);
    return { clear: () => { clearInterval(iv); this.facSeen.delete(id); } };
  }
  private pathWaiting = new Map<number, { records: PathRecord[]; done: (r: ApproachPath[] | Error) => void }>();
  private stopped = false;
  private retryTimer: NodeJS.Timeout | null = null;
  private generation = 0;
  private activeVars: VarDef[] = [];
  private unsupported = new Set<string>();
  /** sendId of each AddToDataDefinition call → var name, to map exceptions back. */
  private sendIdToVar = new Map<number, string>();
  private rebuildTimer: NodeJS.Timeout | null = null;
  private paused = false;
  private lastEmit = 0;
  private aircraftTitle = "";
  private aiTimer: NodeJS.Timeout | null = null;
  private aiBatch: SimTraffic[] = [];
  /** The latest AI aircraft around the user, refreshed every 10 s while the sim is connected. */
  aiTraffic: { at: number; list: SimTraffic[] } = { at: 0, list: [] };
  private readonly log: Logger;

  constructor(private readonly opts: MsfsAdapterOptions) {
    super();
    this.log = opts.log.child("msfs");
  }

  async start(): Promise<void> {
    this.stopped = false;
    void this.connectLoop();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    try {
      this.handle?.close();
    } catch {
      /* already closed */
    }
    this.handle = null;
  }

  private scheduleRetry(ms = 5000): void {
    if (this.stopped) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connectLoop(), ms);
  }

  private async connectLoop(): Promise<void> {
    this.procDefined = false;
    this.pathDefined = false;
    this.layoutDefined = false;
    this.ssDefined = false;
    if (this.stopped || this.handle) return;
    this.emit("state", "searching", "Waiting for Microsoft Flight Simulator…");
    try {
      const { recvOpen, handle } = await open("Glidepath Bridge", Protocol.KittyHawk);
      this.handle = handle;
      const sim = detectSimulator(recvOpen.applicationName, recvOpen.applicationVersionMajor, recvOpen.applicationVersionMinor);
      this.log.info("Connected to simulator", { app: recvOpen.applicationName, version: `${recvOpen.applicationVersionMajor}.${recvOpen.applicationVersionMinor}`, detected: sim.id });
      this.emit("simulator", sim);
      this.emit("state", "connected", null);
      this.wire(handle);
      this.subscribe(handle);
      this.buildTelemetryDefinition(handle);
      this.requestIdent(handle);
      this.watchPmdgCdu(handle);
      // Off unless switched on: asking MSFS for every AI aircraft is untested and may destabilise the sim.
      if (simExtras()) this.startAiTraffic(handle);
    } catch (err) {
      this.log.debug("SimConnect not available yet", err instanceof Error ? err.message : String(err));
      this.handle = null;
      this.scheduleRetry();
    }
  }

  /**
   * PMDG 737 / 777 CDU screens (only sent once "EnableCDUBroadcast.0=1" is in the aircraft's
   * options file). Read-only: 24 x 14 cells of symbol, colour and flags, plus a "powered" byte.
   * The data area IDs are ours; only the names come from PMDG's SDK.
   */
  private watchPmdgCdu(h: SimConnectConnection): void {
    const SIZE = 24 * 14 * 3 + 1;
    [["PMDG_NG3_CDU_0", 0x47504431], ["PMDG_777X_CDU_0", 0x47504432]].forEach(([name, id], i) => {
      try {
        h.mapClientDataNameToID(name as string, id as never);
        h.addToClientDataDefinition((0x47504441 + i) as never, 0, SIZE);
        h.requestClientData(id as never, (0x47504451 + i) as never, (0x47504441 + i) as never, 3 /* ON_SET */, 1 /* CHANGED */);
      } catch (e) { this.log.debug(`PMDG CDU (${name as string}) not available`, (e as Error).message); }
    });
  }

  private wire(h: SimConnectConnection): void {
    h.on("quit", () => this.onDisconnected("Simulator closed"));
    h.on("close", () => this.onDisconnected("Connection closed"));
    h.on("error", (e: Error) => {
      this.log.warn("SimConnect socket error", e.message);
      this.onDisconnected("Connection error");
    });
    h.on("exception", (ex: RecvException) => this.onException(ex));
    h.on("event", (ev) => {
      if (ev.clientEventId === EVT_PAUSE) this.paused = ev.data !== 0;
      if (ev.clientEventId === EVT_SIM && ev.data === 0) this.emit("sessionEnd");
      if (ev.clientEventId === EVT_CRASHED) this.log.info("Simulator reported a crash");
      if (ev.clientEventId === EVT_PTT_DOWN) this.emit("ptt", true);
      if (ev.clientEventId === EVT_PTT_UP) this.emit("ptt", false);
      const li = (ev.clientEventId as number) - EVT_LEARN_BASE;
      if (this.learning && li >= 0 && li < LEARN_STICKS * LEARN_BUTTONS) {
        this.stopLearning();
        this.emit("pttLearned", `joystick:${Math.floor(li / LEARN_BUTTONS)}:button:${li % LEARN_BUTTONS}`);
      }
    });
    h.on("eventFilename", (ev: RecvEventFilename) => {
      if (ev.clientEventId === EVT_PLAN_ACTIVATED && ev.fileName) { this.emit("planFile", ev.fileName); return; }
      if (ev.clientEventId === EVT_AIRCRAFT_LOADED || ev.clientEventId === EVT_FLIGHT_LOADED) {
        this.log.info("Aircraft/flight loaded", ev.fileName);
        this.requestIdent(h);
      }
    });
    h.on("simObjectData", (d: RecvSimObjectData) => this.onData(d));
    h.on("clientData", (d: RecvSimObjectData) => {
      const r = d.requestID as number;
      if (r === 0x47504451 || r === 0x47504452) { try { this.emit("cdu", d.data.readBytes(24 * 14 * 3 + 1)); } catch { /* short packet */ } }
    });
    h.on("simObjectDataByType", (d: RecvSimObjectData) => { if ((d.requestID as number) === REQ_AI) this.onAiData(d); });
    h.on("facilityData", (d) => {
      this.facSeen.set(d.userRequestId as number, Date.now());
      const sw = this.ssWaiting.get(d.userRequestId as number);
      if (sw) { sw.records.push({ type: d.type as number, id: d.uniqueRequestId as number, parent: d.parentUniqueRequestId as number, data: d.data as unknown as PathRecord["data"] }); return; }
      const lw = this.layoutWaiting.get(d.userRequestId as number);
      if (lw) { lw.records.push({ type: d.type as number, data: d.data as unknown as LayoutRecord["data"] }); return; }
      const pw = this.pathWaiting.get(d.userRequestId as number);
      if (pw) { pw.records.push({ type: d.type as number, id: d.uniqueRequestId as number, parent: d.parentUniqueRequestId as number, data: d.data as unknown as PathRecord["data"] }); return; }
      const w = this.procWaiting.get(d.userRequestId as number);
      if (w) w.records.push({ type: d.type as number, id: d.uniqueRequestId as number, parent: d.parentUniqueRequestId as number, data: d.data });
    });
    h.on("facilityDataEnd", (d) => {
      const id = d.userRequestId as number;
      const sw = this.ssWaiting.get(id);
      if (sw) { this.ssWaiting.delete(id); try { sw.done(collectSidStarPaths(sw.records)); } catch (e) { sw.done(e as Error); } return; }
      const lw = this.layoutWaiting.get(id);
      if (lw) { this.layoutWaiting.delete(id); try { lw.done(collectLayout(lw.icao, lw.records)); } catch (e) { lw.done(e as Error); } return; }
      const pw = this.pathWaiting.get(id);
      if (pw) { this.pathWaiting.delete(id); try { pw.done(collectApproachPaths(pw.records)); } catch (e) { pw.done(e as Error); } return; }
      const w = this.procWaiting.get(id);
      if (!w) return;
      this.procWaiting.delete(id);
      try { w.done(collectProcedures(w.icao, w.records)); } catch (e) { w.done(e as Error); }
    });
  }

  /** SIDs, STARs and approaches for an airport, from the simulator's own navigation data. */
  procedures(icao: string): Promise<AirportProcedures> {
    if (!simProcs()) return Promise.reject(new Error("Reading procedures from the simulator is switched off in Glidepath Bridge settings."));
    const h = this.handle;
    if (!h) return Promise.reject(new Error("Procedure lists come from Microsoft Flight Simulator. Start the sim, then try again."));
    const code = icao.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(code)) return Promise.reject(new Error("That isn't an airport code."));
    const DEF = 9400;
    if (!this.procDefined) {
      for (const f of PROCEDURE_DEFINITION) h.addToFacilityDefinition(DEF as never, f);
      this.procDefined = true;
    }
    const id = ++this.procReq;
    return this.oneAtATime(() => new Promise<AirportProcedures>((resolve, reject) => {
      const timer = this.facTimer(id, 12_000, 60_000, () => { this.procWaiting.delete(id); reject(new Error(`The simulator didn't send procedures for ${code}.`)); });
      this.procWaiting.set(id, { icao: code, records: [], done: (r) => { timer.clear(); if (r instanceof Error) reject(r); else if (!r.departures.length && !r.arrivals.length && !r.approaches.length) reject(new Error(`The simulator has no procedures for ${code}.`)); else resolve(r); } });
      try { h.requestFacilityData(DEF as never, id as never, code); }
      catch (e) { timer.clear(); this.procWaiting.delete(id); reject(e as Error); }
    }), `procs:${code}`);
  }

  /** Every SID and STAR with its legs, fix positions and restrictions (a separate request). */
  sidStarPaths(icao: string): Promise<ProcPath[]> {
    if (!simProcs()) return Promise.reject(new Error("Procedure data from the simulator is switched off."));
    const h = this.handle;
    if (!h) return Promise.reject(new Error("Procedure charts come from Microsoft Flight Simulator. Start the sim, then try again."));
    const code = icao.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(code)) return Promise.reject(new Error("That isn't an airport code."));
    const DEF = 9404;
    if (!this.ssDefined) { for (const f of SIDSTAR_PATH_DEFINITION) h.addToFacilityDefinition(DEF as never, f); this.ssDefined = true; }
    const id = ++this.procReq;
    return this.oneAtATime(() => new Promise<ProcPath[]>((resolve, reject) => {
      const timer = this.facTimer(id, 20_000, 120_000, () => { this.ssWaiting.delete(id); reject(new Error(`The simulator didn't send the SIDs and STARs of ${code}.`)); });
      this.ssWaiting.set(id, { records: [], done: (r) => { timer.clear(); if (r instanceof Error) reject(r); else resolve(r); } });
      try { h.requestFacilityData(DEF as never, id as never, code); }
      catch (e) { timer.clear(); this.ssWaiting.delete(id); reject(e as Error); }
    }), `sidstar:${code}`);
  }

  /** The airport's runways, taxiways, hold-shorts and gates from the sim's scenery (a separate request). */
  airportLayout(icao: string): Promise<AirportLayout | null> {
    if (!simProcs()) return Promise.reject(new Error("Airport data from the simulator is switched off."));
    const h = this.handle;
    if (!h) return Promise.reject(new Error("Taxi charts come from Microsoft Flight Simulator. Start the sim, then try again."));
    const code = icao.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(code)) return Promise.reject(new Error("That isn't an airport code."));
    const DEF = 9403;
    if (!this.layoutDefined) { for (const f of LAYOUT_DEFINITION) h.addToFacilityDefinition(DEF as never, f); this.layoutDefined = true; }
    const id = ++this.procReq;
    return this.oneAtATime(() => new Promise<AirportLayout | null>((resolve, reject) => {
      const timer = this.facTimer(id, 20_000, 180_000, () => { this.layoutWaiting.delete(id); reject(new Error(`The simulator didn't send the layout of ${code}.`)); });
      this.layoutWaiting.set(id, { icao: code, records: [], done: (r) => { timer.clear(); if (r instanceof Error) reject(r); else resolve(r); } });
      try { h.requestFacilityData(DEF as never, id as never, code); }
      catch (e) { timer.clear(); this.layoutWaiting.delete(id); reject(e as Error); }
    }), `layout:${code}`);
  }

  /** Each approach's fixes with positions, from the simulator's navigation data (a separate request). */
  approachPaths(icao: string): Promise<ApproachPath[]> {
    if (!simProcs()) return Promise.reject(new Error("Procedure data from the simulator is switched off."));
    const h = this.handle;
    if (!h) return Promise.reject(new Error("Approach paths come from Microsoft Flight Simulator. Start the sim, then try again."));
    const code = icao.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(code)) return Promise.reject(new Error("That isn't an airport code."));
    const DEF = 9401;
    if (!this.pathDefined) {
      for (const f of APPROACH_PATH_DEFINITION) h.addToFacilityDefinition(DEF as never, f);
      this.pathDefined = true;
    }
    const id = ++this.procReq;
    return this.oneAtATime(() => new Promise<ApproachPath[]>((resolve, reject) => {
      const timer = this.facTimer(id, 12_000, 90_000, () => { this.pathWaiting.delete(id); reject(new Error(`The simulator didn't send approach paths for ${code}.`)); });
      this.pathWaiting.set(id, { records: [], done: (r) => { timer.clear(); if (r instanceof Error) reject(r); else resolve(r); } });
      try { h.requestFacilityData(DEF as never, id as never, code); }
      catch (e) { timer.clear(); this.pathWaiting.delete(id); reject(e as Error); }
    }), `paths:${code}`);
  }

  private subscribe(h: SimConnectConnection): void {
    h.subscribeToSystemEvent(EVT_PAUSE, "Pause");
    h.subscribeToSystemEvent(EVT_SIM, "Sim");
    h.subscribeToSystemEvent(EVT_AIRCRAFT_LOADED, "AircraftLoaded");
    h.subscribeToSystemEvent(EVT_FLIGHT_LOADED, "FlightLoaded");
    h.subscribeToSystemEvent(EVT_PLAN_ACTIVATED, "FlightPlanActivated");
    h.subscribeToSystemEvent(EVT_CRASHED, "Crashed");
    // Remote control: map each key event once, plus a definition for the camera.
    ALL_EVENTS.forEach((name, i) => h.mapClientEventToSimEvent(EVT_REMOTE_BASE + i, name));
    // Push-to-talk events (ours, not the sim's), heard only by this client.
    h.mapClientEventToSimEvent(EVT_PTT_DOWN); h.mapClientEventToSimEvent(EVT_PTT_UP);
    h.addClientEventToNotificationGroup(GROUP_PTT, EVT_PTT_DOWN, false); h.addClientEventToNotificationGroup(GROUP_PTT, EVT_PTT_UP, false);
    h.setNotificationGroupPriority(GROUP_PTT, GROUP_PRIORITY_HIGHEST);
    this.learnMapped = false;
    this.bindPtt(h);
    h.clearDataDefinition(DEF_CAMERA);
    h.addToDataDefinition(DEF_CAMERA, "CAMERA STATE", "number", SimConnectDataType.INT32);
  }

  /* ---------- Copilot push-to-talk ---------- */
  private ptt = "";
  private learning: NodeJS.Timeout | null = null;
  private learnMapped = false;

  setPtt(def: string): void { this.ptt = def; if (this.handle) this.bindPtt(this.handle); }

  private bindPtt(h: SimConnectConnection): void {
    try {
      h.setInputGroupState(INPUT_PTT, false);
      h.clearInputGroup(INPUT_PTT);
      if (!this.ptt) return;
      h.mapInputEventToClientEvent(INPUT_PTT, this.ptt, EVT_PTT_DOWN, 0, EVT_PTT_UP, 0, false);
      h.setInputGroupState(INPUT_PTT, true);
      this.log.info(`Copilot push-to-talk on ${this.ptt}`);
    } catch (e) { this.log.warn("Couldn't bind push-to-talk", (e as Error).message); }
  }

  learnPtt(ms: number): string | null {
    const h = this.handle;
    if (!h) return "Start a flight in MSFS first: the sim tells the Bridge which button you press.";
    try {
      if (!this.learnMapped) {
        for (let j = 0; j < LEARN_STICKS; j++) for (let b = 0; b < LEARN_BUTTONS; b++) {
          const id = EVT_LEARN_BASE + j * LEARN_BUTTONS + b;
          h.mapClientEventToSimEvent(id);
          h.addClientEventToNotificationGroup(GROUP_PTT, id, false);
          h.mapInputEventToClientEvent(INPUT_LEARN, `joystick:${j}:button:${b}`, id);
        }
        this.learnMapped = true;
      }
      h.setInputGroupState(INPUT_LEARN, true);
    } catch (e) { return (e as Error).message; }
    if (this.learning) clearTimeout(this.learning);
    this.learning = setTimeout(() => this.stopLearning(), ms);
    return null;
  }
  private stopLearning(): void {
    if (this.learning) { clearTimeout(this.learning); this.learning = null; }
    try { this.handle?.setInputGroupState(INPUT_LEARN, false); } catch { /* disconnected */ }
  }

  /** Send remote-control steps. Returns an error message, or null when sent. */
  command(steps: Step[]): string | null {
    const h = this.handle;
    if (!h) return "The simulator isn't connected.";
    try {
      for (const st of steps) {
        if (st.kind === "event") {
          const i = ALL_EVENTS.indexOf(st.event);
          if (i < 0) return `Unknown event ${st.event}`;
          h.transmitClientEvent(SimConnectConstants.OBJECT_ID_USER, EVT_REMOTE_BASE + i, st.data ?? 0, GROUP_PRIORITY_HIGHEST, FLAG_GROUPID_IS_PRIORITY);
        } else {
          const buf = new RawBuffer(4);
          buf.writeInt32(st.state);
          h.setDataOnSimObject(DEF_CAMERA, SimConnectConstants.OBJECT_ID_USER, { buffer: buf, arrayCount: 0, tagged: false });
        }
      }
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  /** Ask for every aircraft within ~65 nm every 10 s. Strings and numbers only: widely supported simvars. */
  private startAiTraffic(h: SimConnectConnection): void {
    if (this.aiTimer) clearInterval(this.aiTimer);
    try {
      h.clearDataDefinition(DEF_AI);
      for (const [name, kind] of AI_STRINGS) h.addToDataDefinition(DEF_AI, name, null, kind === "s32" ? SimConnectDataType.STRING32 : SimConnectDataType.STRING256);
      for (const [name, unit] of AI_NUMBERS) h.addToDataDefinition(DEF_AI, name, unit, SimConnectDataType.FLOAT64);
    } catch (e) { this.log.warn("AI traffic isn't available from this simulator", (e as Error).message); return; }
    const ask = () => {
      if (this.handle !== h) return;
      // Whatever arrived for the last request is the current picture (a request with no aircraft sends nothing).
      this.aiTraffic = { at: Date.now(), list: this.aiBatch };
      this.aiBatch = [];
      try { h.requestDataOnSimObjectType(REQ_AI, DEF_AI, AI_RADIUS_M, SimObjectType.AIRCRAFT); } catch (e) { this.log.debug("AI traffic request failed", (e as Error).message); }
    };
    ask();
    this.aiTimer = setInterval(ask, AI_EVERY_MS);
    this.aiTimer.unref?.();
  }

  private onAiData(d: RecvSimObjectData): void {
    // Object 1 is the user's own aircraft.
    if ((d.objectID as number) === 1) return;
    try {
      const b = d.data;
      const [atcId, airline, flightNo, model, title] = AI_STRINGS.map(([, k]) => (k === "s32" ? b.readString32() : b.readString256()).trim());
      const [lat, lon, alt, gs, hdg, ground] = AI_NUMBERS.map(() => b.readFloat64());
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || (Math.abs(lat!) < 0.01 && Math.abs(lon!) < 0.01)) return;
      const type = model?.match(/AC_MODEL[_ ]?([A-Z0-9]{2,4})/i)?.[1]?.toUpperCase() ?? (/^[A-Z0-9]{3,4}$/i.test(model ?? "") ? model!.toUpperCase() : null);
      const callsign = airline && flightNo ? `${airline} ${flightNo}` : atcId || `AI${d.objectID as number}`;
      this.aiBatch.push({ id: d.objectID as number, callsign: callsign.slice(0, 24), type, title: title || null, lat: lat!, lon: lon!, altFt: Math.round(alt!), gsKt: Math.round(gs!), hdg: Math.round(hdg!), onGround: ground! > 0.5 });
      if (d.entryNumber === d.outOf) { this.aiTraffic = { at: Date.now(), list: this.aiBatch }; this.aiBatch = []; }
    } catch (e) { this.log.debug("Couldn't read an AI aircraft", (e as Error).message); }
  }

  private requestIdent(h: SimConnectConnection): void {
    h.clearDataDefinition(DEF_IDENT);
    for (const [name] of IDENT_VARS) h.addToDataDefinition(DEF_IDENT, name, null, SimConnectDataType.STRING256);
    h.requestDataOnSimObject(REQ_IDENT, DEF_IDENT, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.ONCE);
  }

  private buildTelemetryDefinition(h: SimConnectConnection): void {
    const old = DEF_TELEMETRY_BASE + this.generation;
    if (this.generation > 0) {
      try {
        h.requestDataOnSimObject(old, old, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.NEVER);
        h.clearDataDefinition(old);
      } catch {
        /* ignore */
      }
    }
    this.generation++;
    const def = DEF_TELEMETRY_BASE + this.generation;
    this.activeVars = TELEMETRY_VARS.filter(([name]) => !this.unsupported.has(name));
    this.sendIdToVar.clear();
    for (const [name, unit] of this.activeVars) {
      const sendId = h.addToDataDefinition(def, name, unit, SimConnectDataType.FLOAT64);
      this.sendIdToVar.set(sendId, name);
    }
    h.requestDataOnSimObject(def, def, SimConnectConstants.OBJECT_ID_USER, SimConnectPeriod.SIM_FRAME, 0, 0, this.opts.interval, 0);
    this.log.debug(`Telemetry definition #${this.generation} with ${this.activeVars.length} variables`);
  }

  private onException(ex: RecvException): void {
    const varName = this.sendIdToVar.get(ex.sendId);
    if (varName) {
      this.log.warn(`Simulator rejected variable "${varName}" (${ex.exceptionName}); it will be reported as unavailable`);
      this.unsupported.add(varName);
      if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
      this.rebuildTimer = setTimeout(() => this.handle && this.buildTelemetryDefinition(this.handle), 250);
      return;
    }
    this.log.warn("SimConnect exception", { name: ex.exceptionName, sendId: ex.sendId, index: ex.index });
  }

  private onDisconnected(reason: string): void {
    if (!this.handle) return;
    this.log.info(`Disconnected: ${reason}`);
    this.handle = null;
    if (this.aiTimer) { clearInterval(this.aiTimer); this.aiTimer = null; }
    this.aiTraffic = { at: 0, list: [] }; this.aiBatch = [];
    this.emit("state", "disconnected", reason);
    this.emit("sessionEnd");
    this.scheduleRetry(3000);
  }

  private onData(d: RecvSimObjectData): void {
    if (d.requestID === REQ_IDENT) {
      const v: Record<string, string> = {};
      for (const [, , key] of IDENT_VARS) v[key] = d.data.readString256().trim();
      this.aircraftTitle = v.title ?? "";
      const profile = profileForTitle(this.aircraftTitle);
      const info: AircraftInfo = {
        title: this.aircraftTitle || "Unknown aircraft",
        icaoType: cleanIcao(v.atcModel) ?? cleanIcao(v.atcType),
        registration: v.atcId || null,
        airline: v.atcAirline || null,
        engineCount: null,
        profileId: profile.id,
      };
      this.log.info("Aircraft detected", { title: info.title, type: info.icaoType, profile: profile.id });
      this.emit("aircraft", info);
      return;
    }
    if (d.requestID !== DEF_TELEMETRY_BASE + this.generation) return; // stale generation

    const now = Date.now();
    const values = new Map<string, number>();
    for (const [, , key] of this.activeVars) values.set(key, d.data.readFloat64());
    if (now - this.lastEmit < 1000 / this.opts.maxHz) return;
    this.lastEmit = now;
    this.emit("frame", toFrame(values, now, this.paused));
  }
}

/** MSFS 2020 reports application version 11.x; MSFS 2024 reports 12.x ("SunRise"). Verified by the probe in Stage 4. */
export function detectSimulator(appName: string, major: number, minor: number): SimulatorInfo {
  const is2024 = /sunrise/i.test(appName) || major >= 12;
  return {
    id: is2024 ? "msfs2024" : "msfs2020",
    name: is2024 ? "Microsoft Flight Simulator 2024" : "Microsoft Flight Simulator 2020",
    version: `${major}.${minor}`,
    source: "live",
  };
}

function cleanIcao(s: string | undefined): string | null {
  if (!s) return null;
  // ATC MODEL is often a localisation key like "TT:ATCCOM.AC_MODEL_A20N.0.text".
  const m = /AC_MODEL[_ ]([A-Z0-9]{2,4})/i.exec(s) ?? /^([A-Z][A-Z0-9]{1,3})$/i.exec(s.trim());
  return m ? m[1]!.toUpperCase() : null;
}

function toFrame(v: Map<string, number>, t: number, paused: boolean): RawFrame {
  const n = (k: string): number | null => {
    const x = v.get(k);
    return x === undefined || !Number.isFinite(x) ? null : x;
  };
  const b = (k: string): boolean | null => {
    const x = n(k);
    return x === null ? null : x !== 0;
  };
  const lat = n("lat") ?? 0;
  const lon = n("lon") ?? 0;
  const f = emptyFrame(0, t, clamp(lat, -90, 90), clamp(lon, -180, 180));
  const { seq: _seq, ...frame } = f;
  frame.position.altMslFt = n("altMsl");
  frame.position.altAglFt = n("altAgl");
  frame.position.onGround = b("onGround") ?? false;
  // SimConnect: PLANE PITCH DEGREES is positive nose-DOWN; we publish positive nose-up.
  const pitch = n("pitch");
  frame.attitude.pitchDeg = pitch === null ? null : -pitch;
  // SimConnect: PLANE BANK DEGREES is positive left-wing-down; we publish positive right-wing-down. (Verify with probe.)
  const bank = n("bank");
  frame.attitude.bankDeg = bank === null ? null : -bank;
  frame.attitude.headingTrueDeg = n("hdgTrue");
  frame.attitude.headingMagDeg = n("hdgMag");
  frame.speed = { iasKt: n("ias"), tasKt: n("tas"), gsKt: n("gs"), mach: n("mach"), vsFpm: n("vs") };
  frame.environment = { windDirDeg: n("windDir"), windKt: n("windKt"), oatC: n("oat"), qnhHpa: n("qnh") };
  const td = n("tdVelFps");
  frame.loads = { gForce: n("g"), touchdownVsFpm: td === null ? null : Math.abs(td) * 60 };
  const count = Math.max(0, Math.min(4, Math.round(n("engines") ?? 0)));
  frame.engines = [];
  for (let i = 1; i <= count; i++) {
    const ff = n(`eng${i}.ffLbH`);
    frame.engines.push({ running: b(`eng${i}.running`), n1Pct: n(`eng${i}.n1`), n2Pct: n(`eng${i}.n2`), egtC: n(`eng${i}.egt`), fuelFlowKgH: ff === null ? null : ff * LB_TO_KG });
  }
  const fuel = n("fuelLb");
  const flows = frame.engines.map((e) => e.fuelFlowKgH).filter((x): x is number => x !== null);
  frame.fuel = { totalKg: fuel === null ? null : fuel * LB_TO_KG, totalFlowKgH: flows.length ? flows.reduce((a, c) => a + c, 0) : null };
  const push = n("pushback");
  frame.controls = {
    gearDown: b("gear"), flapsIndex: n("flapsIdx"), flapsPct: n("flapsPct"), spoilersPct: n("spoilers"), parkingBrake: b("parkBrake"),
    pushbackActive: push === null ? null : push !== 3, // 3 = no pushback
  };
  frame.autopilot = {
    master: b("apMaster"), flightDirector: b("fd"), headingHold: b("hdgHold"), selectedHeadingDeg: n("selHdg"), selectedAltitudeFt: n("selAlt"),
    selectedVsFpm: n("selVs"), selectedSpeedKt: n("selSpd"), selectedMach: n("selMach"), navHold: b("navHold"), approachHold: b("apprHold"), autothrottle: b("athr"),
  };
  frame.lights = { nav: b("lNav"), beacon: b("lBeacon"), strobe: b("lStrobe"), landing: b("lLanding"), taxi: b("lTaxi"), logo: b("lLogo"), wing: b("lWing") };
  frame.electrical = { battery: b("battery"), externalPower: b("extPower"), apuRpmPct: n("apuRpm") };
  frame.radios = {
    com1ActiveMhz: n("com1a"), com1StandbyMhz: n("com1s"), com2ActiveMhz: n("com2a"), com2StandbyMhz: n("com2s"),
    nav1ActiveMhz: n("nav1a"), nav1StandbyMhz: n("nav1s"), nav2ActiveMhz: n("nav2a"), nav2StandbyMhz: n("nav2s"),
  };
  frame.sim = { paused, simRate: n("simRate"), slew: b("slew") };
  return frame;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
