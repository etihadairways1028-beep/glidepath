/** Plays the cabin chimes while flying, when they're turned on (Copilot → Cabin chimes). */
import { useEffect, useRef } from "react";
import { useLive } from "../data/derive";
import { useSettings } from "../data/store";
import { chimeFor, playChime, type ChimeState } from "../data/chimes";

export function CabinChimes() {
  const on = useSettings().cabinChimes;
  const L = useLive();
  const prev = useRef<ChimeState | null>(null);
  const said = useRef(new Set<string>());
  useEffect(() => {
    if (!L.frame) return;
    const next: ChimeState = { phase: L.phase, altFt: L.frame.position.altMslFt, vsFpm: L.frame.speed.vsFpm };
    const c = chimeFor(prev.current, next, said.current);
    prev.current = next;
    if (c && on) playChime(c);
  }, [L.frame, L.phase, on]);
  return null;
}
