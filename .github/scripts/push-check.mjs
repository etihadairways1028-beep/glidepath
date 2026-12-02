// End-to-end check that notifications really arrive: a real Chrome subscribes through the live app's
// service worker, the live accounts service sends (the test button, then the Bridge's flight
// notifications), and we wait for the notification to be shown. Uses a throwaway account.
import puppeteer from "puppeteer-core";
const SITE = "https://glidepath-ad9.pages.dev", API = process.env.API || "https://glidepath-accounts.webeyepagesdev.workers.dev";
const sleep = (t) => new Promise((r) => setTimeout(r, t));
const j = async (path, init = {}, token) => {
  const r = await fetch(API + path, { ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) } });
  const b = await r.json().catch(() => ({})); return { status: r.status, body: b };
};
let token = null, ok = true;
const fail = (m) => { ok = false; console.log("::error::" + m); };
try {
  const email = `ci-push-${Date.now()}@example.com`;
  const s = await j("/auth/signup", { method: "POST", body: JSON.stringify({ email, password: "test-password-123", name: "CI" }) });
  token = s.body.token; if (!token) throw new Error("sign-up failed " + JSON.stringify(s));
  const pc = await j("/relay/link", { method: "POST", body: JSON.stringify({ bridge_id: "ci-push", name: "CI PC" }) }, token);
  const pcKey = pc.body.key; if (!pcKey) throw new Error("no PC key");
  const vapid = (await j("/push/key")).body.key;

  for (const kind of (process.env.BROWSERS || "chrome").split(",")) {
    try {
    const b = kind === "chrome"
      ? await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] })
      : await puppeteer.launch({ browser: "firefox", executablePath: process.env.FIREFOX, headless: true, extraPrefsFirefox: { "permissions.default.desktop-notification": 1, "dom.push.enabled": true, "dom.serviceWorkers.enabled": true } });
    if (kind === "chrome") await b.defaultBrowserContext().overridePermissions(SITE, ["notifications"]);
    const pg = await b.newPage();
    await pg.goto(SITE + "/app/?demo=1", { waitUntil: "domcontentloaded" });
    const sub = await pg.evaluate(async (vapid) => {
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("no service worker")), 20000))]);
      const key = Uint8Array.from(atob(vapid.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((vapid.length + 3) % 4)), (c) => c.charCodeAt(0));
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      return { perm: Notification.permission, scope: reg.scope, sub: s.toJSON() };
    }, vapid);
    console.log(`[${kind}] Permission ${sub.perm}; service worker ${sub.scope}; push service ${new URL(sub.sub.endpoint).hostname}`);
    const r1 = await j("/push/subscribe", { method: "POST", body: JSON.stringify({ ...sub.sub, label: "CI " + kind }) }, token);
    if (r1.status !== 200) fail("subscribe: " + JSON.stringify(r1.body));

    const waitFor = async (tag, ms = 45000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const got = await pg.evaluate(async (tag) => { const reg = await navigator.serviceWorker.ready; return (await reg.getNotifications({ tag })).map((n) => ({ title: n.title, body: n.body, url: n.data && n.data.url })); }, tag);
        if (got.length) return got[0];
        await sleep(1000);
      }
      return null;
    };
    const check = async (name, send, tag) => {
      const t0 = Date.now(); const r = await send();
      if (r.status !== 200) return fail(`[${kind}] ${name}: the service said ${r.status} ${JSON.stringify(r.body)}`);
      const n = await waitFor(tag);
      if (n) console.log(`[${kind}] ${name}: shown in ${((Date.now() - t0) / 1000).toFixed(1)} s — "${n.title}" / "${n.body}" → ${n.url}`);
      else fail(`[${kind}] ${name}: sent (${JSON.stringify(r.body)}) but no notification within 45 s`);
    };
    await check("Test button", () => j("/push/test", { method: "POST", body: JSON.stringify({ endpoint: sub.sub.endpoint }) }, token), "gp-test");
    const flight = "ci-" + kind + "-" + Date.now();
    const notify = (what, title, body, url) => j("/relay/notify", { method: "POST", headers: { "x-relay-key": pcKey }, body: JSON.stringify({ kind: what, flight_id: flight, title, body, url }) });
    await check("Top of descent (from the Bridge)", () => notify("tod", "Top of descent in 2 min", "GPD1 · EGLL → EGCC. Descend to FL100.", "/app/#/flight"), "gp-tod");
    await check("Landed (from the Bridge)", () => notify("landed", "Landed at EGCC", "Touchdown 142 fpm, A grade.", "/app/#/logbook"), "gp-landed");
    await check("Flight on the lock screen (from the Bridge)", () => notify("progress", "GPD1 · EGLL → EGCC", "Cruising at FL350, 452 kt · 120 nm to EGCC · lands about 10:49Z", "/app/#/home"), "gp-progress");
    const soon = await notify("progress", "GPD1 · EGLL → EGCC", "again", "/app/#/home");
    console.log(`[${kind}] Lock-screen update again straight away: ${JSON.stringify(soon.body)}`);
    if (soon.body.sent) fail("the lock-screen flight updated more often than every 3 minutes");
    // Same kind again in the same flight: should not be sent twice.
    const again = await notify("tod", "Top of descent", "again", "/app/");
    console.log(`[${kind}] Second top-of-descent for the same flight: ${JSON.stringify(again.body)}`);
    if (again.body.sent) fail("sent the same notification twice for one flight");
    await b.close();
    } catch (e) { fail(`[${kind}] ${String(e && e.message || e)}`); }
  }
} catch (e) { fail(String(e && e.stack || e)); }
finally { if (token) { const d = await j("/me", { method: "DELETE" }, token); console.log("Cleanup:", d.status); } }
process.exit(ok ? 0 : 1);
