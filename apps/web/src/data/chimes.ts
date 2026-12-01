/**
 * Cabin chimes, made on the device (Web Audio, no sound files): the soft "ding" and "ding-dong" an
 * airliner cabin hears at the moments that matter. Off unless you turn them on.
 */
import type { FlightPhase } from "@glidepath/protocol";

export type Chime = "single" | "double" | "triple";
let ctx: AudioContext | null = null;

/** One bell tone: a sine with a quiet overtone and a long, soft decay. */
function bell(ac: AudioContext, at: number, hz: number, gain = 0.22) {
  for (const [mul, g] of [[1, 1], [2.76, 0.18], [5.4, 0.06]] as const) {
    const o = ac.createOscillator(), v = ac.createGain();
    o.type = "sine"; o.frequency.value = hz * mul;
    v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(gain * g, at + 0.012); v.gain.exponentialRampToValueAtTime(0.0001, at + 1.6);
    o.connect(v).connect(ac.destination); o.start(at); o.stop(at + 1.7);
  }
}

export function playChime(kind: Chime): boolean {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return false;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime + 0.03;
    if (kind === "single") bell(ctx, t, 830);
    else if (kind === "double") { bell(ctx, t, 830); bell(ctx, t + 0.55, 660); }
    else { bell(ctx, t, 830); bell(ctx, t + 0.42, 830); bell(ctx, t + 0.84, 830); }
    return true;
  } catch { return false; }
}

export interface ChimeState { phase: FlightPhase; altFt: number | null; vsFpm: number | null }

/**
 * Which chime (if any) the cabin hears as the flight goes from one moment to the next:
 * double before take-off, single passing 10,000 ft both ways, double at top of descent, single for
 * landing, double at the gate. Each plays once per flight; `said` remembers them.
 */
export function chimeFor(prev: ChimeState | null, next: ChimeState, said: Set<string>): Chime | null {
  if (!prev) return null;
  const once = (k: string, c: Chime) => (said.has(k) ? null : (said.add(k), c));
  if (next.phase === "PREFLIGHT" || next.phase === "PUSHBACK") said.clear();
  if (prev.phase === "TAXI_OUT" && next.phase === "TAKEOFF") return once("takeoff", "double");
  if (prev.altFt !== null && next.altFt !== null) {
    if (prev.altFt < 10_000 && next.altFt >= 10_000 && (next.vsFpm ?? 0) > 0 && next.phase === "CLIMB") return once("climb10k", "single");
    if (prev.altFt > 10_000 && next.altFt <= 10_000 && (next.vsFpm ?? 0) < 0 && (next.phase === "DESCENT" || next.phase === "APPROACH")) return once("desc10k", "single");
  }
  if (prev.phase === "CRUISE" && next.phase === "DESCENT") return once("tod", "double");
  if (prev.phase !== "APPROACH" && next.phase === "APPROACH") return once("landing", "single");
  if (prev.phase === "TAXI_IN" && next.phase === "COMPLETED") return once("gate", "double");
  return null;
}
