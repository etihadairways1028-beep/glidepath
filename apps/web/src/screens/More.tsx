/** More: everything that isn't Plan, Fly, Map or Logbook, in a calm list, plus the app's look. */
import { useEffect, useState } from "react";
import { Icon } from "../components/ui";
import { applyLook, currentLook, needsReload, LOOKS, type LookId } from "../components/Look";

const GROUPS: Array<{ title: string; items: Array<[string, string, string, () => React.ReactNode]> }> = [
  { title: "Cockpit", items: [
    ["cockpit", "EFB", "Tablet pages for the flight deck", Icon.panel],
    ["glance", "Glance mode", "Big numbers for a tablet by the yoke", Icon.expand],
    ["tools", "Pilot tools", "Conversions, winds, descent and fuel", Icon.calc],
    ["scratchpad", "Scratchpad", "Notes and clearances", Icon.pencil],
  ] },
  { title: "Community", items: [
    ["crews", "Crews", "Fly with friends", Icon.crew],
  ] },
  { title: "You", items: [
    ["account", "Account", "Your profile and devices", Icon.person],
    ["settings", "Settings", "Units, voice, Bridge and more", Icon.gear],
    ["updates", "What's new", "Recent changes to Glidepath", Icon.spark],
    ["support", "Help", "Questions and support", Icon.headset],
  ] },
];

export function MoreScreen() {
  const [look, setL] = useState<LookId>(currentLook);
  useEffect(() => { const f = () => setL(currentLook()); addEventListener("glidepath-look", f); return () => removeEventListener("glidepath-look", f); }, []);
  const pick = (id: LookId) => { const was = look; try { localStorage.setItem("glidepath.look", id); } catch { /* private */ } setL(id); applyLook(id); if (needsReload(was, id)) location.reload(); };
  return (
    <div className="more-page">
      <h1 className="more-h">More</h1>
      {GROUPS.map((g) => (
        <section key={g.title} className="more-group">
          <h2>{g.title}</h2>
          <div className="more-list">
            {g.items.map(([id, label, sub, I]) => (
              <a key={id} className="more-row" href={`#/${id}`}>
                <span className={`more-ic ic-${id}`}><I /></span>
                <span className="more-t"><b>{label}</b><small>{sub}</small></span>
                <span className="more-go" aria-hidden="true">›</span>
              </a>
            ))}
          </div>
        </section>
      ))}
      <section className="more-group">
        <h2>Look</h2>
        <div className="more-list">
          <div className="more-row static">
            <span className="more-t"><b>App look</b><small>{LOOKS.find((l) => l.id === look)?.note}</small></span>
            <div className="seg" role="radiogroup" aria-label="App look">
              <button role="radio" aria-checked={look !== "avionics"} className={look !== "avionics" ? "on" : ""} onClick={() => { if (look === "avionics") pick("command"); }}>Liquid glass</button>
              <button role="radio" aria-checked={look === "avionics"} className={look === "avionics" ? "on" : ""} onClick={() => pick("avionics")}>Glass cockpit</button>
            </div>
          </div>
          <a className="more-row" href="#/settings"><span className="more-t"><b>All looks</b><small>Flight deck, Liquid glass, Sunset and more, in Settings</small></span><span className="more-go" aria-hidden="true">›</span></a>
        </div>
      </section>
    </div>
  );
}
