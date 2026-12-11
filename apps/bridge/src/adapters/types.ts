import type { EventEmitter } from "node:events";
import type { AircraftInfo, SimConnectionState, SimulatorInfo, TelemetryFrame } from "@glidepath/protocol";

/** A frame as produced by an adapter: the session assigns the sequence number. */
export type RawFrame = Omit<TelemetryFrame, "seq">;

export interface AdapterEvents {
  state: (state: SimConnectionState, message: string | null) => void;
  simulator: (info: SimulatorInfo) => void;
  aircraft: (info: AircraftInfo) => void;
  frame: (frame: RawFrame) => void;
  /** The sim (or replay) ended the current session, e.g. returned to the main menu. */
  sessionEnd: () => void;
  /** The simulator activated a flight plan file (.PLN). */
  planFile: (file: string) => void;
  /** The copilot's push-to-talk went down (true) or up (false). */
  ptt: (down: boolean) => void;
  /** While learning, the first joystick button pressed. */
  pttLearned: (def: string) => void;
  /** A PMDG CDU screen (raw SDK cells), when the aircraft shares it. */
  cdu: (screen: Buffer) => void;
}

export interface SimAdapter extends EventEmitter {
  readonly id: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  /** Remote control: send steps to the simulator. Error message, or null when sent. Absent = not supported. */
  command?(steps: import("../remote.js").Step[]): string | null;
  /** Bind the copilot's push-to-talk ("" to unbind). Absent = not available (replay). */
  setPtt?(def: string): void;
  /** Listen for the next joystick button, for `ms`. Error message, or null when listening. */
  learnPtt?(ms: number): string | null;
  /** SIDs, STARs and approaches from the sim's navigation data. Absent = not available (replay). */
  procedures?(icao: string): Promise<import("../procedures.js").AirportProcedures>;
  approachPaths?(icao: string): Promise<import("../procedures.js").ApproachPath[]>;
  sidStarPaths?(icao: string): Promise<import("../procedures.js").ProcPath[]>;
  airportLayout?(icao: string): Promise<import("../layout.js").AirportLayout | null>;
  /** AI aircraft around the user, from the sim (absent = not available, e.g. replay). */
  readonly aiTraffic?: { at: number; list: import("./msfs.js").SimTraffic[] };
  on<E extends keyof AdapterEvents>(event: E, listener: AdapterEvents[E]): this;
  emit<E extends keyof AdapterEvents>(event: E, ...args: Parameters<AdapterEvents[E]>): boolean;
}
