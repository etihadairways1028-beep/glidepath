/**
 * The copilot's hands in the app: do what the pilot asked ("flaps two", "gear up"…) through the
 * Bridge's remote controls, and say how it went, honestly: done, or sent but the aircraft didn't
 * react (study-level add-ons often ignore the sim's standard controls), or why it couldn't.
 */
import { isProblem, parseAction, type Action } from "@glidepath/flight-engine";
import { activeBridge } from "./bridge";
import { store } from "./store";

export { parseAction, isProblem };

/** The aircraft type, for flap settings said in degrees. */
export const aircraftType = (): string | null => { const s = store.get(); const f = s.flight ?? s.lastFlight; return f?.plan?.aircraftIcao ?? f?.aircraft?.icaoType ?? null; };

/** Do it, and return what the copilot says about it. */
export async function doAction(a: Action): Promise<{ ok: boolean; say: string }> {
  const s = store.get();
  if (s.mode === "demo") return { ok: false, say: `${a.say.replace(/\.$/, "")}: in the demo flight I can't reach a simulator. Connect your PC and I'll do it for real.` };
  const b = s.mode === "bridge" ? activeBridge() : null;
  if (!b) return { ok: false, say: "I can do that once your PC is connected." };
  // The pilot asked for it in so many words, which is the confirmation the gear and engines need.
  const r = await b.command(a.capability, a.value, true);
  if (r.state === "confirmed") return { ok: true, say: r.detail === "Already set." ? `${a.say.replace(/\.$/, "")}: already set.` : a.say };
  if (r.state === "timeout") return { ok: false, say: `${a.say.replace(/\.$/, "")}: I moved it, but the aircraft didn't show the change. Some add-ons (PMDG, Fenix, FSLabs) use their own systems and ignore the sim's standard controls, so check it in the cockpit.` };
  return { ok: false, say: r.detail ?? "I couldn't do that." };
}

/** One line in, the copilot's reply out, or null when it isn't a cockpit request. */
export async function handleRequest(text: string): Promise<{ ok: boolean; say: string } | null> {
  const a = parseAction(text, aircraftType());
  if (!a) return null;
  if (isProblem(a)) return { ok: false, say: a.problem };
  return doAction(a);
}
