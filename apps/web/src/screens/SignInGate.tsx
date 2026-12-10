/**
 * Glidepath needs an account: it's how this device finds your PC (the Bridge signs in
 * with the same one), keeps your logbook everywhere and sends notifications.
 * The demo flight is the one way in without signing in.
 */
import { useState } from "react";
import { signIn, signUp } from "../data/cloud";
import { startDemo } from "../data/demo";

export function SignInGate({ onDemo }: { onDemo?: () => void }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "err" | "ok"; text: string } | null>(null);
  const [shake, setShake] = useState(0);

  const fail = (text: string) => { setMsg({ kind: "err", text }); setShake((n) => n + 1); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg(null);
    if (mode === "in") {
      const err = await signIn(email, pw);
      setBusy(false);
      if (err) fail(err);
    } else {
      if (pw.length < 8) { setBusy(false); fail("Use a password of at least 8 characters."); return; }
      const r = await signUp(name, email, pw);
      setBusy(false);
      if (r.error) fail(r.error);
      else if (r.confirm) { setMsg({ kind: "ok", text: `Nearly there. We've emailed ${email.trim()} a link: tap it, then sign in here.` }); setMode("in"); }
    }
  };
  const demo = () => { startDemo(); location.hash = "#/home"; onDemo?.(); };

  return (
    <div className="signin-gate">
      <div className="gate-in">
        <div className="gate-hero">
          <img className="gate-mark" src="icons/mark.svg" alt="" width={84} height={84} />
          <div className="gate-k">Glidepath</div>
          <h1 className="gate-h">Your flight,<br />on your iPad.</h1>
          <p className="gate-p">Sign in with the same account as Glidepath Bridge on your PC. This device finds your PC by itself, on the same Wi-Fi or anywhere else. No codes.</p>
          <ul className="gate-steps" aria-label="How it works">
            <li><span>1</span>Sign in here</li>
            <li><span>2</span>Sign in on the Bridge on your PC</li>
            <li><span>3</span>Fly. It connects by itself</li>
          </ul>
        </div>
        <form key={shake} className={`gate-card glass strong${shake ? " shake" : ""}`} onSubmit={(e) => void submit(e)}>
          <div className="seg gate-seg" role="tablist" aria-label="Sign in or create account">
            <button type="button" role="tab" aria-selected={mode === "in"} className={mode === "in" ? "on" : ""} onClick={() => { setMode("in"); setMsg(null); }}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === "up"} className={mode === "up" ? "on" : ""} onClick={() => { setMode("up"); setMsg(null); }}>Create account</button>
          </div>
          <h2 className="gate-card-h">{mode === "in" ? "Welcome back" : "Create your free account"}</h2>
          {mode === "up" && <label className="field"><span>Your name</span><input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" /></label>}
          <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Password</span><input className="input" type="password" required minLength={mode === "up" ? 8 : undefined} autoComplete={mode === "in" ? "current-password" : "new-password"} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          {msg && <p className={msg.kind === "err" ? "form-err" : "form-ok"} role="status">{msg.text}</p>}
          <button className="btn primary gate-go" type="submit" disabled={busy}>{busy ? "One moment…" : mode === "in" ? "Sign in" : "Create account"}</button>
          <div className="gate-links">
            {mode === "in" ? <a href="#/forgot">Forgot password?</a> : <span>Free. No card, no ads.</span>}
            <button type="button" className="linkish" onClick={demo}>Try the demo flight</button>
          </div>
        </form>
      </div>
    </div>
  );
}
