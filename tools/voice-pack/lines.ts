/** Writes lines.json: every line to record, per voice. Run with tsx from the repo root. */
import { writeFileSync } from "node:fs";
import { AIRCRAFT_LINES, AIRCRAFT_VOICE, VOICES, clipId, foLines, pronounce } from "../../apps/web/src/data/voicePack";

const fo = foLines().map((t) => ({ id: clipId(t), text: t, say: pronounce(t) }));
const ac = AIRCRAFT_LINES.map((t) => ({ id: clipId(t), text: t, say: pronounce(t) }));
const jobs = [...VOICES.map((v) => ({ voice: v, lines: fo })), { voice: AIRCRAFT_VOICE, lines: ac }];
writeFileSync(process.argv[2] ?? "lines.json", JSON.stringify(jobs, null, 1));
console.log(`${fo.length} first-officer lines x ${VOICES.length} voices, ${ac.length} aircraft lines`);
