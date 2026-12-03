/**
 * The copilot's hands: what the pilot asked him to do, in words ("flaps two", "gear up",
 * "parking brake set", "landing lights on", "heading two seven zero"), turned into one of the
 * Bridge's remote controls. Used the same way by the app, the talking First Officer and the cockpit
 * panel in MSFS. Plain rules, no AI, so it's instant and never invents a control.
 */

export interface Action {
  /** The Bridge's control name (see the Bridge's remote.ts). */
  capability: string;
  value: number | boolean | null;
  /** What the copilot says while doing it. */
  say: string;
}
/** Couldn't be done as asked, with the reason to tell the pilot. */
export interface ActionProblem { problem: string }

const WORDS: Record<string, number> = { zero: 0, oh: 0, o: 0, one: 1, two: 2, to: 2, too: 2, three: 3, tree: 3, four: 4, for: 4, five: 5, fife: 5, six: 6, seven: 7, eight: 8, nine: 9, niner: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40 };
const norm = (t: string) => t.toLowerCase().replace(/[^\w\s.-]/g, " ").replace(/\s+/g, " ").trim();

/** "two seven zero" → 270, "270" → 270, "flight level three five zero" → 350. */
export function spokenNumber(t: string): number | null {
  const parts = t.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  if (parts.length === 1 && /^\d+(\.\d+)?$/.test(parts[0]!)) return Number(parts[0]);
  let digits = "";
  for (const p of parts) {
    if (/^\d+$/.test(p)) digits += p;
    else if (p in WORDS && WORDS[p]! < 10) digits += String(WORDS[p]);
    else if (p in WORDS) return digits ? null : WORDS[p]!;
    else if (p === "thousand" && digits) digits += "000";
    else if (p === "hundred" && digits) digits += "00";
    else return digits ? Number(digits) : null;
  }
  return digits ? Number(digits) : null;
}

/**
 * Flap detents for common aircraft, in the units pilots say them (Boeing: degrees). The lever
 * position is the index in this list. Airbus and most others are said as positions (1, 2, 3, full).
 */
const FLAP_DEGREES: Array<[RegExp, number[]]> = [
  [/^B73|^B38M|^B39M|^B37M/, [0, 1, 2, 5, 10, 15, 25, 30, 40]],
  [/^B77|^B78/, [0, 1, 5, 15, 20, 25, 30]],
  [/^B74/, [0, 1, 5, 10, 20, 25, 30]],
  [/^B75|^B76/, [0, 1, 5, 15, 20, 25, 30]],
];

function flapsFor(word: string, aircraft: string | null): Action | ActionProblem {
  // What speech recognition writes for the numbers pilots say ("flaps too", "flaps tree", "flaps fife").
  const w = word.trim().replace(/[.!]+$/, "").replace(/^(too|to)$/, "two").replace(/^(won)$/, "one").replace(/^(tree)$/, "three").replace(/^(fife)$/, "five");
  if (/^(up|zero|0|retract(ed)?)$/.test(w)) return { capability: "flaps.set", value: 0, say: "Flaps up." };
  if (/^(full|fully|all the way|down|max(imum)?)$/.test(w)) return { capability: "flaps.set", value: -1, say: "Flaps full." };
  const n = spokenNumber(w);
  if (n === null) return { problem: "Which flap setting? Say for example \"flaps two\", \"flaps up\" or \"flaps full\"." };
  const table = aircraft ? FLAP_DEGREES.find(([r]) => r.test(aircraft.toUpperCase()))?.[1] : undefined;
  if (table) {
    const i = table.indexOf(n);
    if (i < 0) return { problem: `Flaps ${n} isn't a setting on this aircraft. The settings are ${table.slice(1).join(", ")}.` };
    return { capability: "flaps.set", value: i === table.length - 1 ? -1 : i, say: `Flaps ${n}.` };
  }
  if (n > 5) return { problem: `I don't know this aircraft's flap settings in degrees. Say the lever position instead, like "flaps two", or "flaps full".` };
  return { capability: "flaps.set", value: n, say: `Flaps ${n}.` };
}

const LIGHTS: Array<[RegExp, string, string]> = [
  [/\blanding\b/, "lights.landing", "Landing lights"], [/\btaxi\b/, "lights.taxi", "Taxi light"], [/\bbeacon\b/, "lights.beacon", "Beacon"],
  [/\bstrobes?\b/, "lights.strobe", "Strobes"], [/\bnav(igation)?\b/, "lights.nav", "Nav lights"], [/\blogo\b/, "lights.logo", "Logo lights"],
  [/\bwing\b/, "lights.wing", "Wing lights"],
];
const ON = /\b(on|set|engage|engaged|apply|applied|armed?)\b/, OFF = /\b(off|release|released|disengage|disengaged|disconnect)\b/;

/**
 * What the pilot asked for, or null if it isn't a cockpit action (then it's a question for the
 * copilot). `aircraft` is the ICAO type, for flap settings said in degrees.
 */
export function parseAction(raw: string, aircraft: string | null = null): Action | ActionProblem | null {
  const t = norm(raw).replace(/^(please|can you|could you|would you)\s+/, "").replace(/\s+please$/, "");
  let m: RegExpMatchArray | null;
  // Flaps
  if ((m = t.match(/^(?:set |select )?flaps? (?:to )?(.+)$/))) return flapsFor(m[1]!, aircraft);
  // Gear
  if (/^(?:gear|landing gear) up$|^(?:raise|retract) (?:the )?gear$/.test(t)) return { capability: "gear", value: false, say: "Gear up." };
  if (/^(?:gear|landing gear) down$|^(?:lower|extend|drop) (?:the )?gear$/.test(t)) return { capability: "gear", value: true, say: "Gear down." };
  // Parking brake
  if (/\bparking brakes?\b/.test(t)) {
    if (OFF.test(t)) return { capability: "brake.parking", value: false, say: "Parking brake released." };
    if (ON.test(t)) return { capability: "brake.parking", value: true, say: "Parking brake set." };
  }
  // Lights ("landing lights on", "strobes off", "turn on the beacon")
  if (/\b(lights?|beacon|strobes?)\b/.test(t) && (ON.test(t) || OFF.test(t))) {
    const on = !OFF.test(t);
    const hit = LIGHTS.find(([r]) => r.test(t));
    if (hit) return { capability: hit[1], value: on, say: `${hit[2]} ${on ? "on" : "off"}.` };
  }
  // Autopilot
  if (/^(?:autopilot|a ?p|auto pilot)\b/.test(t) || /\bautopilot (?:on|off)\b/.test(t)) {
    if (OFF.test(t)) return { capability: "ap.master", value: false, say: "Autopilot off." };
    if (ON.test(t) || /\b(one|1|in)\b/.test(t)) return { capability: "ap.master", value: true, say: "Autopilot on." };
  }
  if (/\bflight directors?\b/.test(t) && (ON.test(t) || OFF.test(t))) { const on = !OFF.test(t); return { capability: "ap.fd", value: on, say: `Flight director ${on ? "on" : "off"}.` }; }
  if (/\b(auto ?thrust|auto ?throttle|a ?thr)\b/.test(t) && (ON.test(t) || OFF.test(t))) { const on = !OFF.test(t); return { capability: "ap.athr", value: on, say: `Autothrottle ${on ? "on" : "off"}.` }; }
  // Autopilot targets
  if ((m = t.match(/^(?:set |turn |fly )?(?:heading|hdg) (?:to )?(.+)$/))) {
    const n = spokenNumber(m[1]!.replace(/\bdegrees?\b/, ""));
    if (n === null || n > 360) return { problem: "Which heading? Say three digits, like \"heading two seven zero\"." };
    return { capability: "ap.heading", value: n % 360, say: `Heading ${String(n % 360 || 360).padStart(3, "0")}.` };
  }
  if ((m = t.match(/^(?:set |climb (?:to )?|descend (?:to )?|climb and maintain |descend and maintain )?(?:altitude (?:to )?)?(?:flight level|fl) ?(.+)$/))) {
    const n = spokenNumber(m[1]!);
    if (n === null || n < 10 || n > 500) return { problem: "Which flight level? For example \"flight level three five zero\"." };
    return { capability: "ap.altitude", value: n * 100, say: `Flight level ${String(n).padStart(3, "0")} set.` };
  }
  if ((m = t.match(/^(?:set |climb (?:to )?|descend (?:to )?)?altitude (?:to )?(.+?)(?: feet| ft)?$/)) || (m = t.match(/^(?:climb|descend) (?:to |and maintain )?(.+?)(?: feet| ft)$/))) {
    const n = spokenNumber(m[1]!);
    if (n === null || n < 100 || n > 50000) return { problem: "Which altitude? For example \"altitude five thousand\"." };
    return { capability: "ap.altitude", value: Math.round(n / 100) * 100, say: `${(Math.round(n / 100) * 100).toLocaleString("en-US")} feet set.` };
  }
  if ((m = t.match(/^(?:set )?speed (?:to )?(.+?)(?: knots| kts| kt)?$/))) {
    const n = spokenNumber(m[1]!);
    if (n === null || n < 60 || n > 400) return { problem: "Which speed? For example \"speed two five zero\"." };
    return { capability: "ap.speed", value: n, say: `Speed ${n}.` };
  }
  return null;
}

export const isProblem = (a: Action | ActionProblem | null): a is ActionProblem => !!a && "problem" in a;
