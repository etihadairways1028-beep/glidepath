// Live check: the copilot conversation is the same from a device (account sign-in) and from the PC
// (its key, as the cockpit panel uses through the Bridge). Throwaway account, deleted at the end.
const API = process.env.API || "https://glidepath-accounts.webeyepagesdev.workers.dev";
let failed = false, token = null;
const ok = (n, p, d = "") => { console.log(`${p ? "PASS" : "FAIL"}  ${n}${d ? `  (${d})` : ""}`); if (!p) failed = true; };
const j = async (path, init = {}, t, extra = {}) => { const r = await fetch(API + path, { ...init, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}), ...extra } }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
try {
  const su = await j("/auth/signup", { method: "POST", body: JSON.stringify({ email: `ci-chat-${Date.now()}@example.com`, password: "test-password-123", name: "CI" }) });
  token = su.b.token; ok("Throwaway account", !!token);
  const pc = await j("/relay/link", { method: "POST", body: JSON.stringify({ bridge_id: "ci-chat", name: "CI PC" }) }, token);
  const key = pc.b.key; ok("PC key", !!key);
  const a = await j("/copilot/chat", { method: "POST", body: JSON.stringify({ lines: [{ who: "you", text: "Flaps two", src: "ipad" }, { who: "fo", text: "Flaps 2.", src: "ipad" }] }) }, token);
  ok("iPad saves two lines", a.s === 200 && a.b.lines?.length === 2);
  const fromPc = await j("/relay/chat", {}, null, { "x-relay-key": key });
  ok("The cockpit (PC key) sees the iPad's lines", fromPc.s === 200 && fromPc.b.lines?.map((l) => l.text).join("|") === "Flaps two|Flaps 2.");
  const add = await j("/relay/chat", { method: "POST", body: JSON.stringify({ lines: [{ who: "you", text: "When do we start down?" }] }) }, null, { "x-relay-key": key });
  ok("The cockpit adds a line", add.s === 200 && add.b.lines?.[0]?.src === "sim");
  const after = await j(`/copilot/chat?after=${a.b.lines[1].id}`, {}, token);
  ok("The iPad gets the cockpit's line, marked as from the cockpit", after.b.lines?.length === 1 && after.b.lines[0].src === "sim", JSON.stringify(after.b.lines?.[0] ?? {}));
  const ai = await j("/relay/ai", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "In one short sentence: what does V1 mean?" }], facts: { phase: "PREFLIGHT" } }) }, null, { "x-relay-key": key });
  ok("Glidepath AI answers the cockpit (PC key)", ai.s === 200 && typeof ai.b.answer === "string" && ai.b.answer.length > 5, (ai.b.answer ?? ai.b.error ?? "").slice(0, 90));
  const viaSite = await fetch("https://glidepath-ad9.pages.dev/acct/relay/chat", { headers: { "x-relay-key": key } });
  ok("The PC's key also works through the website's forwarder (as the Bridge uses it)", viaSite.status === 200, String(viaSite.status));
  ok("A wrong PC key gets nothing", (await j("/relay/chat", {}, null, { "x-relay-key": "f".repeat(64) })).s === 401);
  await j("/copilot/chat", { method: "DELETE" }, token);
  ok("Clear empties it everywhere", (await j("/relay/chat", {}, null, { "x-relay-key": key })).b.lines?.length === 0);
} catch (e) { ok("Check ran to the end", false, String(e)); }
finally { if (token) await j("/me", { method: "DELETE" }, token); }
process.exit(failed ? 1 : 0);
