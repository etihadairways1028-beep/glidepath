/**
 * Night cockpit: turns the whole screen deep red and dim, the way cockpit lighting keeps your
 * night vision when the room lights are off. Every pixel becomes a shade of red by its
 * brightness (maps and pictures too), dimmed as much as you choose. Toggle it from the moon button
 * at the top, or in Settings → Appearance.
 */
import { useEffect } from "react";
import { settingsStore, useSettings } from "../data/store";

/** The colour matrix: brightness → red (with a touch of orange), scaled by k (0..1). */
export function nightMatrix(k: number): string {
  const r = [0.3, 0.59, 0.11].map((v) => (v * k).toFixed(3)), g = [0.03, 0.06, 0.01].map((v) => (v * k).toFixed(3));
  return `${r.join(" ")} 0 0  ${g.join(" ")} 0 0  0 0 0 0 0  0 0 0 1 0`;
}

export function NightCockpit() {
  const s = useSettings();
  const on = !!s.nightRed;
  const k = 1 - Math.min(0.75, Math.max(0, (s.nightDim ?? 35) / 100));
  useEffect(() => {
    const root = document.documentElement;
    if (!on) { root.style.removeProperty("filter"); root.classList.remove("night-red"); return; }
    root.style.setProperty("filter", "url(#gp-night-red)"); root.classList.add("night-red");
    return () => { root.style.removeProperty("filter"); root.classList.remove("night-red"); };
  }, [on]);
  if (!on) return null;
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <filter id="gp-night-red" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values={nightMatrix(k)} /></filter>
    </svg>
  );
}

/** Lets the background airshow (public/flyover.js) know whether it may fly. */
export function AirshowSwitch() {
  const on = useSettings().airshow !== false;
  useEffect(() => { document.documentElement.dataset.airshow = on ? "on" : "off"; }, [on]);
  return null;
}

export function NightToggle() {
  const on = !!useSettings().nightRed;
  return (
    <button className={`v2-pill v2-night${on ? " on" : ""}`} aria-pressed={on} aria-label={on ? "Turn night cockpit off" : "Night cockpit: red, dim screen"} title={on ? "Night cockpit on" : "Night cockpit"} onClick={() => settingsStore.set({ nightRed: !on })}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
    </button>
  );
}
