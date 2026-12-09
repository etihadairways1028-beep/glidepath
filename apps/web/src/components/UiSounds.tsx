import { useEffect, useRef } from "react";
import { useSettings } from "../data/store";
import { useLive } from "../data/derive";

/**
 * Interface sounds (off unless you turn them on in Settings): a soft tick when you tap a button,
 * tab or menu item, and two event chimes, one at top of descent and one at touchdown.
 * Made on the device with Web Audio: no sound files, nothing to download.
 */
let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch { return null; }
}
function tone(a: AudioContext, at: number, hz: number, dur: number, gain: number, type: OscillatorType = "sine") {
  const o = a.createOscillator(), v = a.createGain();
  o.type = type; o.frequency.setValueAtTime(hz, at);
  v.gain.setValueAtTime(0, at); v.gain.linearRampToValueAtTime(gain, at + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(v).connect(a.destination); o.start(at); o.stop(at + dur + 0.02);
}
/** A short, soft tick, like a good switch. */
export function tick() { const a = ac(); if (!a) return; const t = a.currentTime + 0.005; tone(a, t, 1850, 0.035, 0.035, "triangle"); tone(a, t, 920, 0.05, 0.02); }
/** Two rising notes: top of descent. */
export function chimeTod() { const a = ac(); if (!a) return; const t = a.currentTime + 0.02; tone(a, t, 660, 0.6, 0.12); tone(a, t + 0.18, 880, 0.9, 0.12); }
/** Three falling notes: touchdown. */
export function chimeLanding() { const a = ac(); if (!a) return; const t = a.currentTime + 0.02; tone(a, t, 988, 0.5, 0.11); tone(a, t + 0.16, 784, 0.5, 0.11); tone(a, t + 0.32, 659, 1.0, 0.11); }

export function UiSounds() {
  const on = !!useSettings().uiSounds;
  const L = useLive();
  const pastTod = !!L.tod?.pastTod;
  const landings = L.flight?.landings.length ?? 0;
  const flightId = L.flight?.id ?? null;
  const seen = useRef<{ id: string | null; tod: boolean; landings: number }>({ id: flightId, tod: pastTod, landings });

  // Ticks on taps (not on map drags or text fields).
  useEffect(() => {
    if (!on) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || !t.closest) return;
      if (t.closest(".maplibregl-canvas, input, textarea, select")) return;
      if (t.closest("button, a[href], [role=button], [role=tab], .tab, .nav-a")) tick();
    };
    addEventListener("pointerdown", down, { passive: true });
    return () => removeEventListener("pointerdown", down);
  }, [on]);

  // Event chimes: once when you pass top of descent, once when the wheels touch.
  useEffect(() => {
    const s = seen.current;
    if (s.id !== flightId) { seen.current = { id: flightId, tod: pastTod, landings }; return; }
    if (on && pastTod && !s.tod) chimeTod();
    if (on && landings > s.landings) chimeLanding();
    s.tod = pastTod; s.landings = landings;
  }, [on, pastTod, landings, flightId]);
  return null;
}
