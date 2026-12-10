/**
 * Your PC, found by your account: no codes, no addresses.
 *
 * Signed in here and on the Bridge with the same account, this device connects by itself:
 *  - straight across the Wi-Fi when it can (the app opened from the PC, or on the PC itself),
 *  - otherwise through the account's relay, which works on any Wi-Fi or mobile data.
 * This card only shows what's really happening; it never offers a code.
 */
import { useEffect, useState } from "react";
import { activeBridge } from "../data/bridge";
import { relayStatus, useCloud, type RelayStatus } from "../data/cloud";
import { tryRelay } from "../data/connect";
import { startDemo } from "../data/demo";
import { useApp } from "../data/store";

export const BRIDGE_DOWNLOAD = "https://glidepath-ad9.pages.dev/#download";

/** How this device reaches the PC right now, in a few words. */
export function useLinkKind(): { live: boolean; kind: "wifi" | "account" | "account-wifi" | null; pc: RelayStatus | null } {
  const conn = useApp((s) => s.conn);
  const mode = useApp((s) => s.mode);
  const cloud = useCloud();
  const signedIn = cloud.status === "ready" && !!cloud.active;
  const [pc, setPc] = useState<RelayStatus | null>(null);
  const live = mode === "bridge" && conn === "live";
  useEffect(() => {
    if (!signedIn) { setPc(null); return; }
    let stop = false;
    const look = () => void relayStatus().then((st) => {
      if (stop) return;
      setPc(st);
      if (st?.online && !activeBridge()) void tryRelay();
    });
    look();
    const t = window.setInterval(look, live ? 30_000 : 4000);
    return () => { stop = true; window.clearInterval(t); };
  }, [signedIn, cloud.active, live]);
  const b = activeBridge();
  const kind = !live || !b ? null : !b.isRelay ? "wifi" : pc?.sameNetwork ? "account-wifi" : "account";
  return { live, kind, pc };
}

export const linkLabel = (k: ReturnType<typeof useLinkKind>["kind"]): string =>
  k === "wifi" ? "On your Wi-Fi" : k === "account-wifi" ? "Same Wi-Fi, through your account" : k === "account" ? "Through your account" : "Not connected";

/** The card on Home (and in setup) until your PC is connected. */
export function FindYourPc({ compact = false, showDemo = true }: { compact?: boolean; showDemo?: boolean }) {
  const cloud = useCloud();
  const email = cloud.accounts.find((a) => a.slot === cloud.active)?.email ?? null;
  const { live, kind, pc } = useLinkKind();
  const conn = useApp((s) => s.conn);
  const step = live ? 3 : pc?.online ? 2 : pc?.linked ? 1 : 0;
  const head = live ? "Connected to your PC" : pc?.online ? "Found your PC" : pc?.linked ? "Your PC is asleep" : "Looking for your PC";
  const text = live
    ? `${linkLabel(kind)}. Everything is live.`
    : pc?.online ? `${pc.name ? `${pc.name} is` : "It's"} online. Connecting${conn === "connecting" || conn === "reconnecting" ? "…" : " now…"}`
    : pc?.linked ? `Your PC${pc.name ? ` (${pc.name})` : ""} is signed in, but Glidepath Bridge isn't running. Open it on the PC and this connects by itself.`
    : `Open Glidepath Bridge on your PC and sign in there as ${email ?? "you"}. This connects by itself, on the same Wi-Fi or anywhere else.`;
  return (
    <section className={`gp-find glass strong${live ? " ok" : ""}${compact ? " compact" : ""}`} aria-live="polite">
      <div className={`gp-radar${live ? " done" : ""}`} aria-hidden="true">
        <i /><i /><i />
        <span className="gp-radar-core">
          {live
            ? <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            : <svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="13" rx="2.5" /><path d="M8 21h8M12 17v4" /></svg>}
        </span>
      </div>
      <div className="gp-find-body">
        <div className="gp-find-k">{live ? "Connected" : "Your PC"}</div>
        <h2 className="gp-find-h">{head}</h2>
        <p className="gp-find-p">{text}</p>
        {!compact && (
          <ol className="gp-find-steps">
            <li className={step >= 0 && email ? "done" : ""}><b>Signed in here</b><span>{email}</span></li>
            <li className={step >= 1 ? "done" : step === 0 ? "now" : ""}><b>PC signed in</b><span>Same account in Glidepath Bridge</span></li>
            <li className={step >= 2 ? "done" : step === 1 ? "now" : ""}><b>Bridge running</b><span>{pc?.name ?? "On your PC"}</span></li>
            <li className={step >= 3 ? "done" : step === 2 ? "now" : ""}><b>Connected</b><span>{live ? linkLabel(kind) : "By itself"}</span></li>
          </ol>
        )}
        {!live && (
          <div className="gp-find-act">
            {!pc?.linked && <a className="btn primary" href={BRIDGE_DOWNLOAD} target="_blank" rel="noreferrer">Get Glidepath Bridge</a>}
            {showDemo && <button className="btn" onClick={() => startDemo()}>Watch a demo flight</button>}
          </div>
        )}
      </div>
    </section>
  );
}
