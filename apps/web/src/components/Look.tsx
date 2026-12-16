import { useEffect, useState } from "react";

export type LookId = "avionics" | "command" | "deck" | "glass" | "cockpit" | "sunset" | "neon";
/** Switched once to the new default, so the old default ("command") moves to Glass cockpit but a look you picked yourself stays. */
const MOVED = "glidepath.look.v2";
const KEY = "glidepath.look";

export const LOOKS: { id: LookId; label: string; note: string; swatch: string }[] = [
  { id: "avionics", label: "Glass cockpit", note: "Clean and flat, avionics colours", swatch: "linear-gradient(180deg,#0A0E13,#0F151C),radial-gradient(circle at 28% 62%,#22D3EE 0 6%,transparent 7%),radial-gradient(circle at 52% 62%,#34D058 0 6%,transparent 7%),radial-gradient(circle at 76% 62%,#E040FB 0 6%,transparent 7%)" },
  { id: "command", label: "Glidepath", note: "Night navy panels, blue accent", swatch: "radial-gradient(70% 60% at 75% 10%,rgba(47,140,255,.7),transparent 70%),linear-gradient(180deg,#0B1529,#050B18),radial-gradient(circle at 30% 70%,#2F8CFF 0 6%,transparent 7%)" },
  { id: "deck", label: "Flight deck", note: "Dusk glass, avionics numbers", swatch: "radial-gradient(60% 50% at 70% 40%,rgba(255,150,60,.55),transparent 70%),linear-gradient(180deg,#1a2238,#0B0F1A),radial-gradient(circle at 28% 70%,#3DF58A 0 5%,transparent 6%)" },
  { id: "glass", label: "Liquid glass", note: "Uses your background", swatch: "linear-gradient(160deg,#1E3A8A,#0A84FF 55%,#5E5CE6)" },
  { id: "cockpit", label: "Cockpit", note: "Avionics readouts", swatch: "linear-gradient(160deg,#0B0E12 40%,#1A1F26),radial-gradient(circle at 30% 60%,#3CFF6B 0 6%,transparent 7%),radial-gradient(circle at 70% 40%,#FFB340 0 6%,transparent 7%)" },
  { id: "sunset", label: "Sunset", note: "Warm and bright", swatch: "linear-gradient(170deg,#2A1B5C,#7A2E7E 38%,#E0566B 68%,#FFA34D)" },
  { id: "neon", label: "Neon night", note: "Glowing edges", swatch: "linear-gradient(120deg,#00E5FF,#090418 45%,#090418 55%,#FF2BD6)" },
];

function valid(v: string | null): LookId {
  return LOOKS.some((l) => l.id === v) ? (v as LookId) : "avionics";
}

export function currentLook(): LookId {
  try {
    const v = localStorage.getItem(KEY);
    if (!localStorage.getItem(MOVED)) { localStorage.setItem(MOVED, "1"); if (!v || v === "command") { localStorage.setItem(KEY, "avionics"); return "avionics"; } }
    return valid(v);
  } catch { return "avionics"; }
}
/** The liquid-glass effect scripts belong to the older looks; switching in or out of Glass cockpit reloads once. */
export const needsReload = (a: LookId, b: LookId) => (a === "avionics") !== (b === "avionics");

export function applyLook(id: LookId = currentLook()): void {
  const root = document.documentElement;
  if (id === "glass") delete root.dataset.look; else root.dataset.look = id;
  window.dispatchEvent(new Event("glidepath-look"));
}

export function LookPicker() {
  const [cur, setCur] = useState<LookId>(currentLook);
  const set = (id: LookId) => {
    try { localStorage.setItem(KEY, id); } catch { /* still applies for this visit */ }
    const was = cur;
    setCur(id);
    applyLook(id);
    if (needsReload(was, id)) location.reload();
  };
  return (
    <div className="wall-grid look-grid">
      {LOOKS.map((l) => (
        <button key={l.id} className={`wall-sw${cur === l.id ? " on" : ""}`} onClick={() => set(l.id)} aria-pressed={cur === l.id} title={l.note}>
          <span style={{ background: l.swatch }} />
          {l.label}
          <small className="faint" style={{ fontWeight: 500, fontSize: 11.5 }}>{l.note}</small>
        </button>
      ))}
    </div>
  );
}

/** The current look, kept up to date when it changes. */
export function useLook(): LookId {
  const [l, setL] = useState<LookId>(currentLook);
  useEffect(() => { const f = () => setL(currentLook()); addEventListener("glidepath-look", f); return () => removeEventListener("glidepath-look", f); }, []);
  return l;
}
