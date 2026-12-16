/**
 * The copilot's recorded voice: every line he says often, recorded once with a neural voice
 * (Kokoro, Apache-2.0, made on GitHub's servers by .github/workflows/voice-pack.yml) and shipped
 * with the app as small MP3s. Playing them costs nothing, needs no account and works offline.
 *
 * This file is shared by the app (to find a recording for a line) and by the generator (to know
 * what to record), so the two always agree.
 */
import { lists } from "./checklists";

export interface VoiceInfo { id: string; name: string; accent: string; kokoro: string; lang: "a" | "b"; speed: number }
/** The first officers you can pick. `kokoro` is the Kokoro voice, `lang` a = American, b = British. */
export const VOICES: VoiceInfo[] = [
  { id: "oliver", name: "Oliver", accent: "British", kokoro: "bm_george", lang: "b", speed: 1.08 },
  { id: "mike", name: "Mike", accent: "American", kokoro: "am_michael", lang: "a", speed: 1.08 },
  { id: "emma", name: "Emma", accent: "British", kokoro: "bf_emma", lang: "b", speed: 1.08 },
  { id: "sarah", name: "Sarah", accent: "American", kokoro: "af_heart", lang: "a", speed: 1.08 },
];
/** The aircraft's own synthetic voice (radio altitude, retard, minimums), like the real thing. */
export const AIRCRAFT_VOICE: VoiceInfo = { id: "aircraft", name: "Aircraft", accent: "", kokoro: "am_onyx", lang: "a", speed: 1.0 };
export const DEFAULT_VOICE = "oliver";

/** One spelling for matching: lower case, words only. "Before start checklist." → "before start checklist". */
export function norm(t: string): string {
  return t.toLowerCase().replace(/\s*\/\s*/g, " or ").replace(/&/g, " and ").replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
}
/** A short stable file name for a line (FNV-1a). */
export function clipId(t: string): string {
  let h = 0x811c9dc5;
  for (const ch of norm(t)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/* ------------------------------------------------------------------ what he says */

const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "niner"];
const UNDER20 = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ALPHA = ["alfa", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliett", "kilo", "lima", "mike", "november", "oscar", "papa", "quebec", "romeo", "sierra", "tango", "uniform", "victor", "whiskey", "x-ray", "yankee", "zulu"];

/** Lines the aircraft says (synthetic voice). */
export const AIRCRAFT_LINES = [
  "Twenty five hundred", "One thousand", "Five hundred", "Four hundred", "Three hundred", "Two hundred", "One hundred",
  "Fifty", "Forty", "Thirty", "Twenty", "Ten", "Five", "Retard", "Retard, retard", "Hundred above", "Minimums", "Approaching minimums",
  "Sink rate", "Pull up", "Too low, gear", "Too low, flaps", "Too low, terrain", "Glideslope", "Bank angle", "Don't sink", "Terrain, terrain",
  "Windshear", "Altitude", "Autopilot", "V1", "Rotate", "Speed, speed, speed", "Stall, stall", "Traffic, traffic", "Climb, climb", "Descend, descend", "Clear of conflict",
];

/** The first officer's own lines: standard callouts and replies. */
const FO_LINES = [
  // take-off
  "Thrust set.", "Power set.", "Eighty knots.", "One hundred knots.", "One hundred knots, checked.", "V1.", "Rotate.", "V1, rotate.", "V2.", "V2 plus ten.",
  "Positive rate.", "Positive climb.", "Positive rate. Gear up.", "Positive climb. Gear up.", "Gear up.", "Gear up, lights off.", "Gear down.", "Gear down, three green.",
  "Speed checked.", "Flaps up.", "Flaps up, no lights.", "Flaps full.", "Flaps zero.", "Flaps one.", "Flaps two.", "Flaps three.", "Flaps five.", "Flaps ten.", "Flaps fifteen.", "Flaps twenty.", "Flaps twenty five.", "Flaps thirty.", "Flaps forty.",
  "Speed checked, flaps one.", "Speed checked, flaps two.", "Speed checked, flaps three.", "Speed checked, flaps full.", "Speed checked, flaps up.",
  "Thrust reduction.", "Acceleration altitude.", "Climb thrust.", "Autopilot on.", "Autopilot off.", "Autopilot one engaged.", "Autothrust off.",
  "Passing ten thousand.", "Ten thousand.", "Ten thousand. Landing lights off.", "Ten thousand. Landing lights on.",
  "Transition altitude. Standard set.", "Transition level. QNH set.", "Altimeters standard, crosschecked.", "One thousand to go.", "Altitude, one thousand to go.", "Altitude alert.",
  "Cruise altitude.", "Top of descent in two minutes.", "Top of descent.", "Descent started.", "Approach.",
  // approach
  "Localizer alive.", "Localizer captured.", "Glideslope alive.", "Glideslope captured.", "Final approach fix.", "Established.",
  "One thousand. Stable.", "One thousand. Unstable.", "Five hundred.", "Five hundred. Stable.", "Five hundred. Unstable, go around.", "One hundred.",
  "Approaching minimums.", "Minimums.", "Continue.", "Go around.", "Go around, flaps.", "Runway in sight.", "Landing.",
  "Glidepath. Too low.", "High on glidepath.", "Right of centreline.", "Left of centreline.", "Sink rate.", "Speed.", "Speed low.", "Speed high.",
  // landing
  "Spoilers.", "No spoilers.", "Speedbrakes up.", "Reverse green.", "No reverse.", "Decel.", "No decel.", "Autobrakes.", "Seventy knots.", "Sixty knots.", "Manual braking.",
  "Touchdown.", "Nice landing.", "Smooth one, captain.", "Bit firm, but we're down.", "Welcome in.", "On blocks. Welcome in.", "Taxi to the gate.", "After landing items.",
  "Strobes off.", "Strobes on.", "Landing lights off.", "Landing lights on.", "Taxi lights on.", "Taxi lights off.", "Beacon on.", "Beacon off.",
  "Nav lights on.", "Nav lights off.", "Logo lights on.", "Logo lights off.", "Wing lights on.", "Wing lights off.", "Seat belt signs on.", "Seat belt signs off.",
  "Parking brake set.", "Parking brake released.", "Flight directors on.", "Flight directors off.", "Autothrottle on.", "Autothrottle off.", "Autothrust on.",
  "Takeoff roll", "Takeoff roll.", "Positive climb", "Cruise altitude", "Descent started", "Approach", "Taxi to the gate", "On blocks. Welcome in.", "Top of descent in two minutes",
  // talking
  "Checked.", "Set.", "Check.", "Roger.", "Copy that.", "Standing by.", "Say again?", "Say again, captain?", "Go ahead.", "Will do.", "Done.", "Wilco.", "Affirm.", "Negative.", "Stand by.", "Working on it.",
  "Checklist stopped.", "Checklist complete.", "Which checklist? For example, before start checklist.", "Your controls.", "My controls.", "I have control.", "You have control.",
  "I can't set that one from here. Set it, then say checked.", "I can do that once your PC is connected.", "I couldn't reach Glidepath AI just now.",
  "I can do checklists, fuel, top of descent, arrival time, weather, runway and your landing. Sign in to ask me anything else.",
  "Glidepath callouts are on.", "First Officer here. Tap the microphone to talk to me.", "This is your device's own voice.", "Callouts on", "Callouts on.", "Copilot ready.", "Good morning, captain. Ready when you are.", "Hi captain, I'm your first officer today. Ready when you are.",
  "One minute", "Two minutes", "Three minutes", "Four minutes", "Five minutes",
  // building blocks for lines with numbers
  "Flight level", "Heading", "Speed", "Altitude", "feet", "feet set", "set", "knots", "miles", "minutes", "Flaps", "QNH", "Runway", "left", "right", "centre", "thousand", "hundred", "and",
  "Expect runway", "Vertical speed", "feet per minute", "Mach point", "point", "kilos", "tonnes", "degrees", "on", "off", "checklist", "checklist complete", "items left open", "item left open",
];

/** Every checklist line, for both Airbus and Boeing, the way the First Officer reads them. */
function checklistLines(): string[] {
  const out: string[] = [];
  for (const fam of ["airbus", "boeing"] as const) for (const l of lists(fam)) {
    out.push(`${l.title} checklist.`, `${l.title} checklist complete.`);
    for (const it of l.items) out.push(it.text, it.value, `Check. ${it.text} doesn't show ${it.value.toLowerCase()}.`);
  }
  return out;
}
/** Numbers and letters, said the way pilots say them. */
function wordLines(): string[] {
  return [...DIGITS, ...UNDER20, ...TENS.filter(Boolean), ...ALPHA, "nine"];
}

/** Everything to record for the first officers, without duplicates. */
export function foLines(): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const l of [...FO_LINES, ...checklistLines(), ...wordLines()]) { const k = norm(l); if (k && !seen.has(k)) { seen.add(k); out.push(l); } }
  return out;
}

/** How the recording engine should pronounce a line (abbreviations pilots say letter by letter). */
export function pronounce(t: string): string {
  return t
    .replace(/\bV1\b/gi, "V one").replace(/\bVR\b/gi, "V R").replace(/\bV2\b/gi, "V two")
    .replace(/\bQNH\b/g, "Q N H").replace(/\bADIRS\b/g, "ay-dirs").replace(/\bIRS\b/g, "I R S").replace(/\bMCDU\b/g, "M C D U").replace(/\bFMC\b/g, "F M C")
    .replace(/\bAPU\b/g, "A P U").replace(/\bRTO\b/g, "R T O").replace(/\bTA\/RA\b/g, "T A, R A").replace(/\bATIS\b/g, "ay-tis").replace(/\bCL\b/g, "climb")
    .replace(/\bFLEX\b/g, "flex").replace(/\bMAX\b/g, "max").replace(/\bPC\b/g, "P C").replace(/\bAI\b/g, "A I")
    .replace(/10,000 ft/g, "ten thousand feet").replace(/\bniner\b/g, "niner")
    .replace(/\s*\/\s*/g, " or ").replace(/&/g, " and ");
}

/* ------------------------------------------------------------- lines with numbers */

const numWords = (n: number): string[] => {
  if (n < 20) return [UNDER20[n]!];
  if (n < 100) return [TENS[Math.floor(n / 10)]!, ...(n % 10 ? [UNDER20[n % 10]!] : [])];
  return String(n).split("").map((d) => DIGITS[Number(d)]!);
};
const digitWords = (s: string) => s.split("").map((d) => DIGITS[Number(d)] ?? d);
/** 12,000 → "one two thousand"; 2,500 → "two thousand five hundred"; 800 → "eight hundred". */
function altitudeWords(n: number): string[] {
  const th = Math.floor(n / 1000), hu = Math.round((n % 1000) / 100);
  const out: string[] = [];
  if (th) out.push(...(th < 10 ? [DIGITS[th]!] : digitWords(String(th))), "thousand");
  if (hu) out.push(DIGITS[hu]!, "hundred");
  return out.length ? out : ["zero"];
}

/** A line in pilots' words, numbers spelled the way they're said ("Flight level 350 set." → "flight level three five zero set"). */
export function pilotWords(t: string): string {
  let s = ` ${t} `;
  s = s.replace(/\bFL\s?(\d{2,3})\b/gi, (_m, n: string) => ` flight level ${digitWords(n.padStart(3, "0")).join(" ")} `)
    .replace(/\bflight level (\d{2,3})\b/gi, (_m, n: string) => ` flight level ${digitWords(n.padStart(3, "0")).join(" ")} `)
    .replace(/\b(heading|course|runway|squawk|qnh|speed|mach point)\s+(\d{1,4})\b/gi, (_m, w: string, n: string) => ` ${w} ${digitWords(w.toLowerCase() === "heading" ? n.padStart(3, "0") : n).join(" ")} `)
    .replace(/\b(\d{1,2}),?(\d)00\s*(feet|ft)\b/gi, (_m, a: string, b: string) => ` ${altitudeWords(Number(a) * 1000 + Number(b) * 100).join(" ")} feet `)
    .replace(/\b(\d{3,5})\s*(feet|ft)\b/gi, (_m, n: string) => ` ${altitudeWords(Number(n)).join(" ")} feet `)
    .replace(/\b(\d{1,3})\s*(kt|knots)\b/gi, (_m, n: string) => ` ${numWords(Number(n)).join(" ")} knots `)
    .replace(/\b(\d{1,3})\s*(nm|miles)\b/gi, (_m, n: string) => ` ${numWords(Number(n)).join(" ")} miles `)
    .replace(/\b(\d{1,2})([LRC])\b/g, (_m, n: string, side: string) => ` ${digitWords(n).join(" ")} ${side === "L" ? "left" : side === "R" ? "right" : "centre"} `)
    .replace(/\b\d+\b/g, (m) => ` ${numWords(Number(m)).join(" ")} `);
  return norm(s);
}
