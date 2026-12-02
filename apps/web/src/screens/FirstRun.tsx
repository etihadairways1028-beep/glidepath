/**
 * The first time Glidepath opens: two ways in.
 *   - Try the demo flight: a real flight plays from Heathrow to Manchester, with a checklist of
 *     things to try (live, map, charts, briefing, copilot, remote, logbook replay).
 *   - Set up Glidepath: a one-time guide. Home Screen (first on iPhone/iPad, because the Home Screen
 *     app has its own storage; the guide carries on there), account, profile, connect to the PC
 *     once (it reconnects by itself after that), notifications, then a short tour of the tabs.
 * Everything here is optional and skippable, and it's shown once (More → Settings → Run setup again).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { SignInCard } from "./Account";
import { Onboarding } from "./Home";
import { PfpPicker } from "../components/Avatar";
import { HOSTED } from "../components/InstallCard";
import { useCloud } from "../data/cloud";
import { enablePush, pushState, type PushState } from "../data/push";
import { isStandalone } from "../data/bridge";
import { startDemo } from "../data/demo";
import { settingsStore, useApp, useSettings } from "../data/store";
import { Icon } from "../components/ui";

const WELCOMED = "glidepath.welcomed";
const STEP_KEY = "glidepath.setupStep";
export const TOUR_KEY = "glidepath.tour";
export const DEMO_GUIDE = "glidepath.demoGuide";

type Step = "home" | "account" | "profile" | "connect" | "notify" | "tour";
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isTouch = () => navigator.maxTouchPoints > 0 && !!window.matchMedia?.("(pointer: coarse)").matches;
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } } };

/** "#/home?setup=account": the Home Screen icon opens the guide where it left off (iOS gives it fresh storage). */
function hashSetup(): Step | null {
  const h = location.hash; const i = h.indexOf("?");
  const v = i >= 0 ? new URLSearchParams(h.slice(i + 1)).get("setup") : null;
  return (["home", "account", "profile", "connect", "notify", "tour"] as const).find((s) => s === v) ?? null;
}
function setHashSetup(v: Step | null): void {
  const h = location.hash || "#/home"; const [path, q = ""] = h.split("?") as [string, string?];
  const sp = new URLSearchParams(q); if (v) sp.set("setup", v); else sp.delete("setup");
  const qs = sp.toString();
  history.replaceState(history.state, "", `${location.pathname}${location.search}${path}${qs ? `?${qs}` : ""}`);
}

/** Should the first-open screens show? (Not inside the PC's own window, an embed, or a ?demo=1 link.) */
export function needsFirstRun(): boolean {
  if (window.top !== window.self || new URLSearchParams(location.search).get("demo") === "1") return false;
  if (hashSetup()) return true;
  return ls.get(WELCOMED) !== "1";
}
/** Mark first-run as finished (also used by the old Welcome). */
export function finishFirstRun(): void { ls.set(WELCOMED, "1"); ls.set(STEP_KEY, null); setHashSetup(null); }

export function FirstRun({ onDone, startIn }: { onDone: () => void; startIn?: "setup" }) {
  const resume = hashSetup() ?? (ls.get(STEP_KEY) as Step | null);
  const [mode, setMode] = useState<"choose" | "setup">(startIn === "setup" || resume ? "setup" : "choose");
  const tryDemo = () => { finishFirstRun(); ls.set(DEMO_GUIDE, "on"); startDemo(); location.hash = "#/home"; onDone(); };
  if (mode === "choose") return (
    <div className="fr">
      <div className="fr-in">
        <img className="fr-logo" src="icons/icon-192.png" alt="" width={76} height={76} />
        <h1 className="fr-title">Welcome to Glidepath</h1>
        <p className="fr-sub">The free companion for Microsoft Flight Simulator 2020 and 2024. How would you like to start?</p>
        <div className="fr-choices">
          <button className="fr-choice" onClick={tryDemo}>
            <span className="fr-ic demo" aria-hidden><Icon.flight /></span>
            <b>Try the demo flight</b>
            <span>No sim needed. A flight from Heathrow to Manchester plays live, and you can try everything: the map, charts, briefing, the copilot, the remote and the logbook replay.</span>
            <i>About 40 minutes, or jump around</i>
          </button>
          <button className="fr-choice primary" onClick={() => setMode("setup")}>
            <span className="fr-ic setup" aria-hidden><Icon.gear /></span>
            <b>Set up Glidepath</b>
            <span>A few quick steps, once: your account, your profile, connecting to your PC (only the first time), notifications, and a short tour.</span>
            <i>About 3 minutes</i>
          </button>
        </div>
        <button className="linkish fr-skip" onClick={() => { finishFirstRun(); onDone(); }}>Skip, I'll look around myself</button>
      </div>
    </div>
  );
  return <Setup resume={resume} onDone={onDone} />;
}

function Setup({ resume, onDone }: { resume: Step | null; onDone: () => void }) {
  const cloud = useCloud();
  const signedIn = cloud.status === "ready" && !!cloud.active;
  // The Home Screen step only where it helps, and first on iPhone/iPad (the icon gets fresh storage).
  const steps = useMemo<Step[]>(() => {
    const s: Step[] = ["account", "profile", "connect", "notify", "tour"];
    if (!isStandalone() && (isIos() || isTouch())) return isIos() ? ["home", ...s] : [...s.slice(0, 4), "home", "tour"];
    return s;
  }, []);
  const [i, setI] = useState(() => Math.max(0, resume ? steps.indexOf(resume) : 0));
  const step = steps[i] ?? "tour";
  useEffect(() => { ls.set(STEP_KEY, step); }, [step]);
  const next = () => setI((n) => Math.min(steps.length - 1, n + 1));
  const back = () => setI((n) => Math.max(0, n - 1));
  const finish = (tour: boolean) => { finishFirstRun(); if (tour) ls.set(TOUR_KEY, "on"); location.hash = "#/home"; onDone(); };

  let body: ReactNode = null;
  if (step === "home") body = <HomeScreenStep onNext={next} />;
  if (step === "account") body = (
    <>
      <StepHead n={i + 1} of={steps.length} title="Your Glidepath account" text="Free. It keeps your logbook, settings and crews on every device, lets your iPad reach your PC from anywhere, and turns on notifications and the AI copilot. You can also carry on without one." />
      {signedIn
        ? <div className="fr-ok"><span className="fr-tick">✓</span>Signed in as <b>{cloud.accounts.find((a) => a.slot === cloud.active)?.email}</b></div>
        : cloud.status === "off" ? <p className="muted">Sign-in isn't available here. Everything works without it.</p>
        : cloud.status === "loading" ? <div className="skeleton" style={{ height: 220, borderRadius: 22 }} />
        : <SignInCard onDone={next} canCancel={false} />}
      <Nav onBack={i > 0 ? back : undefined} onNext={next} nextLabel={signedIn ? "Continue" : "Continue without an account"} quiet={!signedIn} />
    </>
  );
  if (step === "profile") body = <ProfileStep n={i + 1} of={steps.length} onBack={back} onNext={next} />;
  if (step === "connect") body = <ConnectStep n={i + 1} of={steps.length} onBack={back} onNext={next} />;
  if (step === "notify") body = <NotifyStep n={i + 1} of={steps.length} signedIn={signedIn} onBack={back} onNext={next} />;
  if (step === "tour") body = (
    <>
      <StepHead n={i + 1} of={steps.length} title="You're all set" text="Want a quick look around? The tour points out each tab and what it's for. It takes under a minute." />
      <div className="fr-done-ic" aria-hidden>✓</div>
      <div className="fr-nav">
        <button className="btn" onClick={() => finish(false)}>Skip the tour</button>
        <button className="btn primary" onClick={() => finish(true)}>Show me around</button>
      </div>
    </>
  );
  return (
    <div className="fr">
      <div className="fr-in setup">
        <div className="fr-dots" aria-hidden>{steps.map((s, k) => <i key={s} className={k < i ? "done" : k === i ? "on" : ""} />)}</div>
        <section className="glass strong fr-card">{body}</section>
        {step !== "tour" && <button className="linkish fr-skip" onClick={() => finish(false)}>Finish later (More → Settings → Run setup again)</button>}
      </div>
    </div>
  );
}

function StepHead({ n, of, title, text }: { n: number; of: number; title: string; text: string }) {
  return <><div className="fr-step">Step {n} of {of}</div><h2 className="fr-h">{title}</h2><p className="fr-p">{text}</p></>;
}
function Nav({ onBack, onNext, nextLabel = "Continue", quiet = false }: { onBack?: () => void; onNext: () => void; nextLabel?: string; quiet?: boolean }) {
  return (
    <div className="fr-nav">
      {onBack ? <button className="btn" onClick={onBack}>Back</button> : <span />}
      <button className={`btn${quiet ? "" : " primary"}`} onClick={onNext}>{nextLabel}</button>
    </div>
  );
}

function HomeScreenStep({ onNext }: { onNext: () => void }) {
  const ios = isIos();
  // When the icon is added from this page, it opens at the next step.
  useEffect(() => { if (ios) setHashSetup("account"); return () => setHashSetup(null); }, [ios]);
  const hosted = location.protocol === "https:";
  return (
    <>
      <div className="fr-step">First</div>
      <h2 className="fr-h">Put Glidepath on your Home Screen</h2>
      <p className="fr-p">It opens full screen like an app, keeps working when your PC is off, and it's the only way {ios ? "iPhone and iPad allow" : "your device allows"} notifications. {ios ? "Do this first: the Home Screen app keeps its own sign-in, so the rest of setup carries on there." : ""}</p>
      {ios ? (
        <ol className="fr-list">
          <li>In <b>Safari</b>, tap <b>Share</b> <span className="fr-share" aria-hidden>⬆︎</span> at the top.</li>
          <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open <b>Glidepath</b> from its new icon. Setup carries on there.</li>
        </ol>
      ) : <p className="fr-p">Use your browser's menu: <b>Install app</b> or <b>Add to Home screen</b>.</p>}
      {!hosted && <p className="faint small">Tip: add it from <a href={HOSTED}>{HOSTED.replace("https://", "")}</a> so the icon opens even when your PC is off.</p>}
      <Nav onNext={onNext} nextLabel={ios ? "I'll do it later" : "Continue"} quiet={ios} />
    </>
  );
}

function ProfileStep({ n, of, onBack, onNext }: { n: number; of: number; onBack: () => void; onNext: () => void }) {
  const s = useSettings();
  const [sb, setSb] = useState(s.simbriefUser);
  return (
    <>
      <StepHead n={n} of={of} title="Make it yours" text="Pick a picture, a look and your SimBrief name. Change any of it later in Settings." />
      <PfpPicker />
      <div className="fr-row">
        <span className="fr-lbl">Look</span>
        <div className="seg" role="radiogroup" aria-label="Look">
          {(["system", "light", "dark"] as const).map((t) => <button key={t} role="radio" aria-checked={s.theme === t} className={s.theme === t ? "on" : ""} onClick={() => settingsStore.set({ theme: t })}>{t === "system" ? "Automatic" : t === "light" ? "Light" : "Dark"}</button>)}
        </div>
      </div>
      <div className="fr-row">
        <span className="fr-lbl">Colour</span>
        <div className="seg" role="radiogroup" aria-label="Colour">
          {(["glideslope", "aurora", "ice"] as const).map((a) => <button key={a} role="radio" aria-checked={s.accent === a} className={s.accent === a ? "on" : ""} onClick={() => settingsStore.set({ accent: a })}>{a === "glideslope" ? "Glideslope blue" : a === "aurora" ? "Aurora" : "Ice"}</button>)}
        </div>
      </div>
      <label className="fr-row">
        <span className="fr-lbl">SimBrief username</span>
        <input className="fr-in-text" value={sb} placeholder="Optional" autoCapitalize="none" autoCorrect="off" onChange={(e) => setSb(e.target.value)} onBlur={() => settingsStore.set({ simbriefUser: sb.trim() })} />
      </label>
      <Nav onBack={onBack} onNext={() => { settingsStore.set({ simbriefUser: sb.trim() }); onNext(); }} />
    </>
  );
}

function ConnectStep({ n, of, onBack, onNext }: { n: number; of: number; onBack: () => void; onNext: () => void }) {
  const conn = useApp((st) => st.conn);
  const mode = useApp((st) => st.mode);
  const live = mode === "bridge" && conn === "live";
  return (
    <>
      <StepHead n={n} of={of} title="Connect to your PC, once" text="Install Glidepath Bridge on the PC with MSFS and open it. You only connect once: after that this device remembers your PC and connects by itself whenever the Bridge is running, straight into the app, no codes and no extra pages." />
      {live
        ? <div className="fr-ok"><span className="fr-tick">✓</span>Connected to your PC. Next time it connects by itself.</div>
        : <Onboarding inSetup />}
      <p className="faint small" style={{ margin: "10px 0 0" }}>No Bridge yet? Get it free at <a href="https://glidepath-ad9.pages.dev" target="_blank" rel="noreferrer">glidepath-ad9.pages.dev</a> (Windows 10 and 11).</p>
      <Nav onBack={onBack} onNext={onNext} nextLabel={live ? "Continue" : "I'll connect later"} quiet={!live} />
    </>
  );
}

function NotifyStep({ n, of, signedIn, onBack, onNext }: { n: number; of: number; signedIn: boolean; onBack: () => void; onNext: () => void }) {
  const [st, setSt] = useState<PushState | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void pushState().then(setSt); }, []);
  const on = async () => { setBusy(true); const e = await enablePush(); setMsg(e); setSt(await pushState()); setBusy(false); };
  return (
    <>
      <StepHead n={n} of={of} title="Notifications" text="Your flight on the lock screen (it updates itself), top of descent, your landing grade and your flight review, even with Glidepath closed." />
      {st === "on" ? <div className="fr-ok"><span className="fr-tick">✓</span>Notifications are on for this device.</div>
        : !signedIn ? <p className="fr-p">Notifications come through your account. Sign in (Step 1) to turn them on; you can do it later in Settings.</p>
        : st === "needs-home-screen" ? <p className="fr-p">On iPhone and iPad, Apple allows notifications only in the Home Screen app. Add Glidepath to your Home Screen, open it from there, and turn them on in Settings.</p>
        : st === "unsupported" ? <p className="fr-p">This browser can't show notifications from websites.</p>
        : st === "blocked" ? <p className="fr-p">Notifications are blocked for Glidepath. Allow them in your device or browser settings.</p>
        : <button className="btn primary fr-big" disabled={busy || st === null} onClick={on}>{busy ? "Turning on…" : "Turn on notifications"}</button>}
      {msg && <p className="pair-msg">{msg}</p>}
      <Nav onBack={onBack} onNext={onNext} nextLabel={st === "on" ? "Continue" : "Not now"} quiet={st !== "on"} />
    </>
  );
}

/* ---------------- after setup: a short tour of the tabs ---------------- */
const TOUR: Array<{ id: string; t: string; d: string }> = [
  { id: "home", t: "Home", d: "Your flight at a glance: where you are, times against the plan, and the logbook as you fly." },
  { id: "map", t: "Live map", d: "Your aircraft, route, weather, VATSIM and IVAO traffic, in 2D or 3D." },
  { id: "flight", t: "Flight", d: "Load your SimBrief plan, then the OFP, fuel, timings and top of descent." },
  { id: "remote", t: "Remote", d: "Autopilot, lights, engines and a live camera on the sim PC, from your sofa." },
  { id: "logbook", t: "Logbook", d: "Every flight kept, with replays, landing grades and your reviews." },
  { id: "charts", t: "Charts", d: "Airport diagrams, taxi routes to your gate, and approach charts." },
  { id: "settings", t: "More", d: "The copilot, briefing, checklists, weather, crews, tools and Settings." },
];
export function Tour() {
  const [k, setK] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [on, setOn] = useState(() => ls.get(TOUR_KEY) === "on");
  const item = TOUR[k];
  useEffect(() => {
    if (!on || !item) return;
    const find = () => {
      const el = [...document.querySelectorAll<HTMLElement>(`.tabbar a[href="#/${item.id}"], .side a[href="#/${item.id}"]`)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      setRect(el ? el.getBoundingClientRect() : null);
    };
    find();
    const t = window.setTimeout(find, 300);
    addEventListener("resize", find);
    return () => { window.clearTimeout(t); removeEventListener("resize", find); };
  }, [on, k, item]);
  if (!on || !item) return null;
  const end = () => { ls.set(TOUR_KEY, null); setOn(false); };
  const go = () => (k + 1 >= TOUR.length ? end() : setK(k + 1));
  // Skip tabs that aren't on screen at this size.
  if (!rect) { if (k + 1 < TOUR.length) window.setTimeout(() => setK((x) => x + 1), 0); else window.setTimeout(end, 0); return null; }
  const below = rect.top < innerHeight / 2;
  const left = Math.min(innerWidth - 300, Math.max(12, rect.left + rect.width / 2 - 140));
  return (
    <div className="tour" role="dialog" aria-label={`Tour: ${item.t}`}>
      <div className="tour-spot" style={{ left: rect.left - 8, top: rect.top - 8, width: rect.width + 16, height: rect.height + 16 }} />
      <div className={`tour-tip${below ? "" : " up"}`} style={{ left, top: below ? rect.bottom + 16 : rect.top - 16 }}>
        <div className="tour-n">{k + 1} of {TOUR.length}</div>
        <b>{item.t}</b>
        <p>{item.d}</p>
        <div className="tour-nav">
          <button className="btn small" onClick={end}>End tour</button>
          <button className="btn small primary" onClick={go}>{k + 1 >= TOUR.length ? "Done" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- the demo: things to try ---------------- */
const TRY: Array<{ id: string; t: string; href: string }> = [
  { id: "home", t: "Watch the flight live", href: "#/home" },
  { id: "map", t: "Follow it on the map", href: "#/map" },
  { id: "briefing", t: "Read the briefing", href: "#/briefing" },
  { id: "charts", t: "Open the charts", href: "#/charts" },
  { id: "copilot", t: "Talk to the copilot", href: "#/copilot" },
  { id: "remote", t: "Try the remote", href: "#/remote" },
  { id: "logbook", t: "Replay a flight in the logbook", href: "#/logbook" },
];
export function DemoGuide() {
  const mode = useApp((st) => st.mode);
  const [on, setOn] = useState(() => ls.get(DEMO_GUIDE) === "on");
  const [open, setOpen] = useState(true);
  const [seen, setSeen] = useState<string[]>(() => { try { return JSON.parse(ls.get("glidepath.demoSeen") ?? "[]") as string[]; } catch { return []; } });
  useEffect(() => {
    const mark = () => { const id = (location.hash.replace(/^#\//, "").split(/[/?]/)[0] || "home"); setSeen((s) => { if (s.includes(id)) return s; const n = [...s, id]; ls.set("glidepath.demoSeen", JSON.stringify(n)); return n; }); };
    mark(); addEventListener("hashchange", mark); return () => removeEventListener("hashchange", mark);
  }, []);
  if (!on || mode !== "demo") return null;
  const done = TRY.filter((x) => seen.includes(x.id)).length;
  const close = () => { ls.set(DEMO_GUIDE, null); setOn(false); };
  return (
    <aside className={`demo-guide glass strong${open ? "" : " min"}`} aria-label="Things to try in the demo">
      <button className="dg-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dg-ring" style={{ ["--p" as string]: done / TRY.length } as React.CSSProperties}>{done}/{TRY.length}</span>
        <b>Try everything</b>
        <span className="dg-chev" aria-hidden>{open ? "–" : "+"}</span>
      </button>
      {open && (
        <>
          <ul className="dg-list">
            {TRY.map((x) => <li key={x.id} className={seen.includes(x.id) ? "done" : ""}><a href={x.href}><i aria-hidden>{seen.includes(x.id) ? "✓" : ""}</i>{x.t}</a></li>)}
          </ul>
          <div className="dg-foot">
            <button className="btn small" onClick={close}>Hide</button>
            <a className="btn small primary" href="#/setup">Set up Glidepath</a>
          </div>
        </>
      )}
    </aside>
  );
}
