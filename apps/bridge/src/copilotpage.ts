/**
 * The Copilot page the Bridge serves at /copilot: shown inside MSFS by the Glidepath Copilot toolbar
 * panel (and usable in any browser on this PC). The same conversation as the app (through the
 * account), cockpit requests in words, and big buttons for the usual items. Written in plain,
 * older-style JavaScript (XMLHttpRequest, no optional chaining) because the sim's built-in browser
 * (Coherent GT) is older than a normal browser.
 */
export function copilotPage(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glidepath Copilot</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; color: #fff; font: 15px/1.4 "Segoe UI", Roboto, Arial, sans-serif; }
  /* The sky behind the glass: a deep blue gradient with soft clouds. */
  body { display: flex; flex-direction: column; gap: 10px; padding: 10px; position: relative; overflow: hidden;
    background: radial-gradient(120% 70% at 15% -10%, #7db4ff 0%, rgba(125,180,255,0) 55%), radial-gradient(80% 50% at 110% 20%, rgba(170,205,255,.55), rgba(170,205,255,0) 60%), linear-gradient(180deg, #2f66c4 0%, #1a3f86 48%, #0c1d46 100%); }
  body:before, body:after { content: ""; position: absolute; z-index: 0; border-radius: 50%; pointer-events: none;
    background: radial-gradient(closest-side, rgba(255,255,255,.55), rgba(255,255,255,0)); }
  body:before { width: 420px; height: 150px; left: -80px; top: 38%; }
  body:after { width: 360px; height: 130px; right: -90px; top: 64%; opacity: .7; }
  body > * { position: relative; z-index: 1; }
  /* Liquid glass: a light top-down tint, a bright rim and a shine along the top edge. */
  .glass { border-radius: 22px; border: 1px solid rgba(255,255,255,.42);
    background: linear-gradient(180deg, rgba(255,255,255,.30), rgba(255,255,255,.10) 55%, rgba(255,255,255,.14));
    box-shadow: inset 0 1px 0 rgba(255,255,255,.75), inset 0 -1px 0 rgba(255,255,255,.18), 0 12px 30px rgba(0,12,45,.35);
    -webkit-backdrop-filter: blur(18px) saturate(170%); backdrop-filter: blur(18px) saturate(170%); }
  header { padding: 12px 16px; }
  .brand { display: flex; align-items: center; justify-content: space-between; font-weight: 700; font-size: 16px; text-shadow: 0 1px 6px rgba(0,20,60,.35); }
  .brand span { font-size: 11.5px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; padding: 4px 9px; border-radius: 999px; color: #fff;
    background: linear-gradient(180deg, rgba(120,190,255,.7), rgba(60,130,255,.55)); border: 1px solid rgba(255,255,255,.5); box-shadow: inset 0 1px 0 rgba(255,255,255,.7); }
  .flight { margin-top: 4px; color: rgba(255,255,255,.85); font-size: 13px; }
  #chat { flex: 1; overflow-y: auto; padding: 12px; }
  .b { position: relative; max-width: 88%; margin: 0 0 9px; padding: 9px 13px; border-radius: 18px; white-space: pre-wrap; border: 1px solid rgba(255,255,255,.4);
    box-shadow: inset 0 1px 0 rgba(255,255,255,.65), 0 6px 16px rgba(0,12,45,.25); }
  .you { margin-left: auto; border-bottom-right-radius: 6px; background: linear-gradient(180deg, rgba(110,165,255,.95), rgba(45,105,240,.9)); }
  .fo { border-bottom-left-radius: 6px; background: linear-gradient(180deg, rgba(255,255,255,.32), rgba(255,255,255,.14)); }
  .b small { display: block; font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; opacity: .7; margin-bottom: 2px; }
  .empty { color: rgba(255,255,255,.85); font-size: 13.5px; text-align: center; margin: 18px 8px; }
  .pads { display: flex; flex-wrap: wrap; gap: 7px; padding: 10px; }
  .pads button, form button { transition: transform .35s cubic-bezier(.3,1.6,.4,1), background .2s; }
  .pads button { position: relative; flex: 1 1 22%; min-width: 74px; padding: 10px 6px; border-radius: 14px; color: #fff; cursor: pointer; font: 700 12.5px "Segoe UI", Arial, sans-serif; text-shadow: 0 1px 4px rgba(0,20,60,.35);
    border: 1px solid rgba(255,255,255,.45); background: linear-gradient(180deg, rgba(255,255,255,.30), rgba(255,255,255,.10));
    box-shadow: inset 0 1px 0 rgba(255,255,255,.75), 0 4px 12px rgba(0,12,45,.25); }
  .pads button:hover, form button:hover { transform: scale(1.14); z-index: 2; }
  .pads button:active, form button:active { transform: scale(.94); }
  .pads button.on { background: linear-gradient(180deg, rgba(110,235,160,.85), rgba(30,170,90,.8)); border-color: rgba(200,255,220,.7); }
  form { display: flex; gap: 8px; padding: 8px; }
  input { flex: 1; padding: 11px 14px; border-radius: 16px; border: 1px solid rgba(255,255,255,.45); color: #fff; font: inherit; outline: none;
    background: linear-gradient(180deg, rgba(255,255,255,.22), rgba(255,255,255,.08)); box-shadow: inset 0 2px 6px rgba(0,12,45,.25); }
  input::placeholder { color: rgba(255,255,255,.7); }
  form button { padding: 11px 18px; border-radius: 16px; color: #fff; cursor: pointer; font: 700 14px "Segoe UI", Arial, sans-serif;
    border: 1px solid rgba(255,255,255,.55); background: linear-gradient(180deg, rgba(110,165,255,1), rgba(40,100,240,.95)); box-shadow: inset 0 1px 0 rgba(255,255,255,.75), 0 6px 16px rgba(20,70,200,.45); }
  .note { padding: 0 6px 2px; font-size: 12px; color: rgba(255,255,255,.75); }
  .voice { padding: 10px 12px; }
  .vrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .vrow + .vrow { margin-top: 8px; }
  .vlabel { flex: 1; font-size: 13px; color: rgba(255,255,255,.9); }
  .vlabel b { color: #fff; }
  .chip { padding: 7px 11px; border-radius: 12px; color: #fff; cursor: pointer; font: 700 12px "Segoe UI", Arial, sans-serif; border: 1px solid rgba(255,255,255,.45);
    background: linear-gradient(180deg, rgba(255,255,255,.30), rgba(255,255,255,.10)); box-shadow: inset 0 1px 0 rgba(255,255,255,.75); transition: transform .35s cubic-bezier(.3,1.6,.4,1); }
  .chip:hover { transform: scale(1.14); }
  .chip.on { background: linear-gradient(180deg, rgba(110,235,160,.85), rgba(30,170,90,.8)); border-color: rgba(200,255,220,.7); }
  .vstate { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; padding: 4px 9px; border-radius: 999px; background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.35); }
  .vstate.listening { background: linear-gradient(180deg, rgba(255,120,120,.95), rgba(220,50,60,.9)); animation: pulse 1s ease-in-out infinite; }
  .vstate.thinking, .vstate.speaking { background: linear-gradient(180deg, rgba(120,190,255,.8), rgba(60,130,255,.7)); }
  @keyframes pulse { 50% { box-shadow: 0 0 0 6px rgba(255,80,90,.25); } }
  #more { display: none; } #more.open { display: block; }
  #talk { background: linear-gradient(180deg, rgba(255,140,140,.95), rgba(225,60,70,.9)); white-space: nowrap; }
  #talk.live { transform: scale(1.12); box-shadow: 0 0 0 6px rgba(255,80,90,.3), inset 0 1px 0 rgba(255,255,255,.75); }
  .err { color: #ffd0d0; font-size: 12.5px; margin-top: 6px; }
</style></head>
<body>
  <header class="glass"><div class="brand">Glidepath Copilot <span id="phase">—</span></div><div class="flight" id="flight">Waiting for the sim…</div></header>
  <div id="chat" class="glass"><div class="empty">Hold your push-to-talk and speak, or type. Ask me anything about the flight, or tell me what to do: "flaps two", "gear up", "landing lights on", "heading two seven zero".</div></div>
  <div class="pads glass" id="pads">
    <button data-c="gear" data-v="false">Gear up</button><button data-c="gear" data-v="true">Gear down</button>
    <button data-c="flaps.up">Flaps −</button><button data-c="flaps.down">Flaps +</button>
    <button data-c="brake.parking" data-t="1" id="pb">Park brake</button><button data-c="lights.landing" data-t="1" id="ll">Landing lts</button>
    <button data-c="lights.strobe" data-t="1" id="st">Strobes</button><button data-c="lights.beacon" data-t="1" id="bc">Beacon</button>
    <button data-c="ap.master" data-t="1" id="ap">Autopilot</button><button data-c="lights.taxi" data-t="1" id="tx">Taxi light</button>
  </div>
  <div class="voice glass" id="voice">
    <div class="vrow"><div class="vlabel">Push-to-talk: <b id="pttl">…</b></div><span class="vstate" id="vs">Ready</span><button class="chip" id="vmore" type="button">Voice ▾</button></div>
    <div id="more">
      <div class="vrow"><button class="chip" id="learn" type="button">Set PTT</button><button class="chip" id="mode" type="button">Hold to talk</button><button class="chip" id="clr" type="button">Clear</button></div>
      <div class="vrow"><button class="chip" id="t-speak" type="button">Voice replies</button><button class="chip" id="t-callouts" type="button">Callouts</button><button class="chip" id="t-headset" type="button">Headset sound</button></div>
      <div class="vrow"><div class="vlabel">Voice: <b id="vname">Windows default</b></div><button class="chip" id="vnext" type="button">Change voice</button></div>
    </div>
    <div class="err" id="verr"></div>
  </div>
  <form id="f" class="glass"><button id="talk" type="button">Hold to talk</button><input id="q" placeholder="Type to your copilot…" autocomplete="off"><button>Send</button></form>
  <div class="note" id="note"></div>
<script>
(function () {
  var chat = document.getElementById("chat"), last = 0, busy = false, history = [], state = {};
  var LABEL = { sim: "In the cockpit", ipad: "iPad", phone: "Phone", pc: "PC" };
  function req(method, path, body, cb) {
    var x = new XMLHttpRequest(); x.open(method, path, true);
    if (body) x.setRequestHeader("Content-Type", "application/json");
    x.onreadystatechange = function () { if (x.readyState !== 4) return; var j = null; try { j = JSON.parse(x.responseText); } catch (e) {} cb(x.status, j); };
    x.send(body ? JSON.stringify(body) : null);
  }
  function add(who, text, src) {
    var e = chat.querySelector(".empty"); if (e) e.parentNode.removeChild(e);
    var d = document.createElement("div"); d.className = "b " + who;
    if (src && LABEL[src] && src !== "sim") { var s = document.createElement("small"); s.textContent = LABEL[src]; d.appendChild(s); }
    d.appendChild(document.createTextNode(text)); chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
    history.push({ role: who === "you" ? "user" : "assistant", content: text }); if (history.length > 12) history.shift();
  }
  function load() {
    if (busy) return;
    req("GET", "/api/copilot/chat" + (last ? "?after=" + last : ""), null, function (st, j) {
      if (st !== 200 || !j) return;
      document.getElementById("note").textContent = j.signedIn ? "The same conversation as Glidepath on your iPad and phone." : "Sign this PC in to Glidepath (localhost:4810) to ask anything and keep the conversation on all your devices. Cockpit actions work anyway.";
      for (var i = 0; i < (j.lines || []).length; i++) { var l = j.lines[i]; add(l.who, l.text, l.src); last = Math.max(last, l.id); }
    });
  }
  document.getElementById("f").onsubmit = function (ev) {
    ev.preventDefault(); var q = document.getElementById("q"), t = q.value.replace(/^\\s+|\\s+$/g, ""); if (!t || busy) return;
    q.value = ""; add("you", t, "sim"); busy = true;
    var wait = document.createElement("div"); wait.className = "b fo"; wait.textContent = "…"; chat.appendChild(wait); chat.scrollTop = chat.scrollHeight;
    req("POST", "/api/copilot/say", { text: t, history: history.slice(0, -1) }, function (st, j) {
      chat.removeChild(wait); busy = false;
      add("fo", j && j.say ? j.say : "I couldn't answer just now.", "sim");
      // Our own two lines are already shown: skip them when the account sends them back.
      if (j && j.lastId) last = Math.max(last, j.lastId);
    });
  };
  var pads = document.querySelectorAll("#pads button");
  for (var i = 0; i < pads.length; i++) (function (b) {
    b.onclick = function () {
      var c = b.getAttribute("data-c"), v = b.getAttribute("data-v"), val = v === null ? null : v === "true";
      if (b.getAttribute("data-t")) val = !state[c];
      b.disabled = true;
      req("POST", "/api/command", { capability: c, value: val }, function (st, j) {
        b.disabled = false;
        if (j && j.state && j.state !== "confirmed") add("fo", b.textContent + ": " + (j.detail || (j.state === "timeout" ? "the aircraft didn't show the change (some add-ons ignore the sim's standard controls)." : "couldn't do that.")), "sim");
      });
    };
  })(pads[i]);
  var PH = { PREFLIGHT: "At the gate", PUSHBACK: "Pushback", TAXI_OUT: "Taxi", TAKEOFF: "Takeoff", CLIMB: "Climb", CRUISE: "Cruise", DESCENT: "Descent", APPROACH: "Approach", LANDING: "Landing", TAXI_IN: "Taxi in", COMPLETED: "Arrived" };
  function status() {
    req("GET", "/api/copilot/state", null, function (st, j) {
      if (st !== 200 || !j) return;
      showVoiceState(j.voice);
      document.getElementById("phase").textContent = PH[j.phase] || "—";
      document.getElementById("flight").textContent = j.line || "Waiting for the sim…";
      state = j.toggles || {};
      var map = { pb: "brake.parking", ll: "lights.landing", st: "lights.strobe", bc: "lights.beacon", ap: "ap.master", tx: "lights.taxi" };
      for (var k in map) { var el = document.getElementById(k); if (el) el.className = state[map[k]] ? "on" : ""; }
    });
  }

  // ---- Push-to-talk and the copilot's voice ----
  var vset = null, usingVoice = "", voices = [], labels = {}, seenTurn = -1, learnSince = 0, learnUntil = 0;
  var VS = { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Talking" };
  function el(id) { return document.getElementById(id); }
  function showVoice(j) {
    if (!j) return; if (j.settings) vset = j.settings; if (j.voices) voices = j.voices;
    if (j.pttLabel) el("pttl").textContent = j.pttLabel === "Not set" ? "not set (use Hold to talk, or Set PTT)" : j.pttLabel;
    if (!vset) return;
    el("mode").textContent = vset.mode === "toggle" ? "Press to talk, press to send" : "Hold to talk";
    el("t-speak").className = "chip" + (vset.speak ? " on" : ""); el("t-callouts").className = "chip" + (vset.callouts ? " on" : ""); el("t-headset").className = "chip" + (vset.headset ? " on" : "");
    if (j.using !== undefined) usingVoice = j.using;
    if (j.labels) labels = j.labels;
    el("vname").textContent = (labels[vset.voiceName] || vset.voiceName || usingVoice || "Windows default").replace(/^Microsoft /, "").replace(/ Desktop$/, "");
    if (j.supported === false) el("verr").textContent = "The copilot's voice and push-to-talk need the Bridge on Windows.";
  }
  function loadVoice() { req("GET", "/api/copilot/voice", null, function (st, j) { if (st === 200) showVoice(j); }); }
  function setVoice(patch) { req("POST", "/api/copilot/voice", patch, function (st, j) { if (st === 200) { el("verr").textContent = ""; showVoice(j); if (patch.voiceName !== undefined) loadVoice(); } else el("verr").textContent = j && j.error ? j.error : "Couldn't save that."; }); }
  el("vmore").onclick = function () { var m = el("more"); m.className = m.className === "open" ? "" : "open"; };
  el("mode").onclick = function () { if (vset) setVoice({ mode: vset.mode === "toggle" ? "hold" : "toggle" }); };
  el("clr").onclick = function () { setVoice({ ptt: "" }); };
  el("t-speak").onclick = function () { if (vset) setVoice({ speak: !vset.speak }); };
  el("t-callouts").onclick = function () { if (vset) setVoice({ callouts: !vset.callouts }); };
  el("t-headset").onclick = function () { if (vset) setVoice({ headset: !vset.headset }); };
  el("vnext").onclick = function () {
    if (!vset || !voices.length) { el("verr").textContent = "Windows didn't list any voices."; return; }
    var i = voices.indexOf(vset.voiceName || voices[0]); setVoice({ voiceName: i + 1 >= voices.length ? "" : voices[i + 1] });
  };
  el("learn").onclick = function () {
    el("verr").textContent = "";
    req("POST", "/api/copilot/learn", {}, function (st, j) {
      learnSince = Date.now(); learnUntil = learnSince + 10000;
      el("pttl").textContent = st === 200 ? "press a joystick button now (or Ctrl/Shift/Alt + a key)…" : "press Ctrl/Shift/Alt + a key now…";
      if (st !== 200 && j && j.error) el("verr").textContent = j.error + " You can still use a key.";
    });
  };
  // A key for push-to-talk, pressed while this panel is focused. It needs a modifier so it doesn't fight the sim's own keys.
  document.addEventListener("keydown", function (ev) {
    if (!learnUntil || Date.now() > learnUntil) return;
    var k = (ev.key || "").toLowerCase(); if (!/^[a-z0-9]$/.test(k)) return;
    if (!ev.ctrlKey && !ev.shiftKey && !ev.altKey) { el("verr").textContent = "Hold Ctrl, Shift or Alt with the key, so it doesn't clash with the sim's own keys."; return; }
    ev.preventDefault(); learnUntil = 0;
    setVoice({ ptt: (ev.shiftKey ? "shift+" : "") + (ev.ctrlKey ? "ctrl+" : "") + (ev.altKey ? "alt+" : "") + k });
  });
  var talk = el("talk"), holding = false;
  function pttSend(down) { req("POST", "/api/copilot/ptt", { down: down }, function (st, j) { if (j && j.error) el("verr").textContent = j.error; }); }
  talk.onmousedown = function (ev) { ev.preventDefault(); holding = true; talk.className = "live"; pttSend(true); };
  function release() { if (!holding) return; holding = false; talk.className = ""; pttSend(false); }
  talk.onmouseup = release; talk.onmouseleave = release;
  talk.ontouchstart = function (ev) { ev.preventDefault(); talk.onmousedown(ev); }; talk.ontouchend = release;
  function showVoiceState(v) {
    if (!v) return;
    var s = el("vs"); s.textContent = VS[v.state] || "Ready"; s.className = "vstate " + v.state;
    if (v.error) el("verr").textContent = v.error; else if (v.state === "listening") el("verr").textContent = "";
    if (learnSince && v.learnedAt && v.learnedAt >= learnSince - 2000) { learnSince = 0; learnUntil = 0; loadVoice(); }
    if (learnUntil && Date.now() > learnUntil) { learnUntil = 0; learnSince = 0; loadVoice(); }
    var t = v.turn || { n: 0 };
    if (seenTurn < 0) { seenTurn = t.n; return; }
    if (t.n !== seenTurn) {
      seenTurn = t.n;
      if (t.heard) add("you", t.heard, "sim");
      if (t.reply) add("fo", t.reply, "sim");
      if (t.lastId) last = Math.max(last, t.lastId);
    }
  }
  loadVoice();
  load(); status(); setInterval(load, 4000); setInterval(status, 700);
})();
</script>
</body></html>`;
}
