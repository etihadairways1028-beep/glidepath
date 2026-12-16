/** Writes lines.json: every line to record, per voice. Run with tsx from the repo root. */
import { writeFileSync } from "node:fs";
import { lists } from "../../apps/web/src/data/checklists";
import { AIRCRAFT_LINES, AIRCRAFT_VOICE, VOICES, clipId, foLines, pronounce } from "../../apps/web/src/data/voicePack";

/** Every checklist line, for both Airbus and Boeing, the way the First Officer reads them. */
const checklist: string[] = [];
for (const fam of ["airbus", "boeing"] as const) for (const l of lists(fam)) {
  checklist.push(`${l.title} checklist.`, `${l.title} checklist complete.`);
  for (const it of l.items) checklist.push(it.text, it.value, `Check. ${it.text} doesn't show ${it.value.toLowerCase()}.`);
}
const fo = foLines(checklist).map((t) => ({ id: clipId(t), text: t, say: pronounce(t) }));
const ac = AIRCRAFT_LINES.map((t) => ({ id: clipId(t), text: t, say: pronounce(t) }));
const jobs = [...VOICES.map((v) => ({ voice: v, lines: fo })), { voice: AIRCRAFT_VOICE, lines: ac }];
writeFileSync(process.argv[2] ?? "lines.json", JSON.stringify(jobs, null, 1));
console.log(`${fo.length} first-officer lines x ${VOICES.length} voices, ${ac.length} aircraft lines`);
