/** "Follow my flight": a link friends open to watch your plane on a map, live. */
import { useEffect, useState } from "react";
import { useCloud } from "../data/cloud";
import { liveLink, startSharing, stopSharing, useLive } from "../data/live";

const ago = (t: number | null) => { if (!t) return "waiting for your sim"; const s = Math.round((Date.now() - t) / 1000); return s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`; };

export function ShareLive({ compact }: { compact?: boolean }) {
  const c = useCloud();
  const live = useLive();
  const [copied, setCopied] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { if (!live.on) return; const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, [live.on]);
  const link = liveLink();

  const [seatCopied, setSeatCopied] = useState(false);
  // The passenger seat: the same link, opened as a seatback screen with cabin announcements.
  const seatLink = link ? `${link}&seat=1` : null;
  const shareUrl = async (url: string, title: string, text: string, done: (v: boolean) => void) => {
    try {
      if (navigator.share) { await navigator.share({ title, text, url }); return; }
    } catch { /* cancelled */ }
    try { await navigator.clipboard.writeText(url); done(true); setTimeout(() => done(false), 2000); } catch { /* ignore */ }
  };
  const share = async () => { if (link) await shareUrl(link, "Follow my flight", "Follow my flight live on Glidepath", setCopied); };
  const shareSeat = async () => { if (seatLink) await shareUrl(seatLink, "Fly with me", "Take a seat on my flight: a live seatback screen with cabin announcements", setSeatCopied); };

  return (
    <section className={`glass share-live${compact ? " compact" : ""}`} aria-label="Follow my flight">
      <div className="between" style={{ gap: 12 }}>
        <div>
          <h2 className="h2" style={{ margin: 0 }}>{live.on ? <><span className="live-dot" />Sharing your flight</> : "Follow my flight"}</h2>
          <p className="muted small" style={{ margin: "4px 0 0" }}>
            {live.on ? `Anyone with the link can watch your plane on a map. Last update ${ago(live.sentAt)}.` : "Send friends a link to watch your plane move on a map, live. No app or account needed for them."}
          </p>
        </div>
      </div>
      {!c.active ? (
        <a className="btn" href="#/account">Sign in to share (free)</a>
      ) : live.on && link ? (
        <>
          <div className="share-link data" title={link}>{link.replace("https://", "")}</div>
          <div className="row wrap">
            <button className={`btn primary${copied ? " ok" : ""}`} onClick={share}>{copied ? "✓ Copied" : "Share link"}</button>
            <button className={`btn${seatCopied ? " ok" : ""}`} onClick={shareSeat} title="Friends get a seatback screen with a moving map and cabin announcements">{seatCopied ? "✓ Copied" : "💺 Passenger seat link"}</button>
            <a className="btn" href={link} target="_blank" rel="noreferrer">Open</a>
            <button className="btn" onClick={() => void stopSharing()}>Stop sharing</button>
          </div>
        </>
      ) : (
        <button className={`btn primary${live.busy ? " busy" : ""}`} disabled={live.busy} aria-busy={live.busy} onClick={async () => { const u = await startSharing(c.profile?.display_name ?? null); if (u && navigator.clipboard) navigator.clipboard.writeText(u).catch(() => undefined); }}>
          {live.busy ? "Starting…" : "Start a live link"}
        </button>
      )}
      {live.error && <p className="form-err" style={{ margin: 0 }}>{live.error}</p>}
      {live.on && <p className="faint" style={{ fontSize: 12, margin: 0 }}>Only your position, speed, altitude and route are shared. It stops by itself 3 minutes after you land and park.</p>}
    </section>
  );
}
