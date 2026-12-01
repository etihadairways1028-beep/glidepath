/**
 * Your SimBrief plan as an MSFS flight plan file (.PLN): with the Bridge connected it's saved on the
 * sim PC in Documents\Glidepath flight plans; on a computer without the Bridge it downloads.
 * In MSFS, open the world map and load it (2020: Load; 2024: Open flight plan).
 */
import { useState } from "react";
import { plnFileName, toPln, type FlightPlan } from "@glidepath/protocol";
import { activeBridge } from "../data/bridge";

export function SaveForMsfs({ plan }: { plan: FlightPlan }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg(null);
    const b = activeBridge();
    try {
      if (b) {
        const r = await b.post<{ path: string; folder: string; name: string }>("/api/plan/pln", { plan });
        setMsg(`Saved on your PC as ${r.name} in ${r.folder}. In MSFS, open the world map and load it.`);
      } else if (!/iPad|iPhone|Android/i.test(navigator.userAgent)) {
        const url = URL.createObjectURL(new Blob([toPln(plan)], { type: "application/xml" }));
        const a = document.createElement("a"); a.href = url; a.download = plnFileName(plan); a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setMsg(`Downloaded ${plnFileName(plan)}. In MSFS, open the world map and load it.`);
      } else setMsg("Connect to your PC first: the Bridge saves the file where MSFS can load it.");
    } catch (e) {
      setMsg(/Not found|405|Method/i.test(String((e as Error).message)) ? "Update the Bridge on your PC to save flight plans for MSFS." : (e as Error).message);
    }
    setBusy(false);
  };
  return (
    <span className="save-pln">
      <button className="btn small" onClick={() => void save()} disabled={busy} title="Save this plan as a .PLN file the MSFS world map can load">{busy ? "Saving…" : "Send to MSFS (.PLN)"}</button>
      {msg && <small className="muted" role="status">{msg}</small>}
    </span>
  );
}
