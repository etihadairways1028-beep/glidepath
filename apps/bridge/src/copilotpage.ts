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
  html, body { margin: 0; height: 100%; background: #0b1020; color: #fff; font: 15px/1.4 "Segoe UI", Roboto, Arial, sans-serif; }
  body { display: flex; flex-direction: column; }
  header { padding: 10px 14px; background: linear-gradient(180deg, #13204a, #0e1730); border-bottom: 1px solid rgba(255,255,255,.12); }
  .brand { display: flex; align-items: center; justify-content: space-between; font-weight: 700; }
  .brand span { font-size: 12px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: #64b5ff; }
  .flight { margin-top: 4px; color: rgba(255,255,255,.75); font-size: 13px; }
  #chat { flex: 1; overflow-y: auto; padding: 12px 14px; }
  .b { max-width: 88%; margin: 0 0 8px; padding: 8px 12px; border-radius: 14px; white-space: pre-wrap; }
  .you { margin-left: auto; background: #2f6bff; }
  .fo { background: rgba(255,255,255,.1); }
  .b small { display: block; font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; opacity: .6; margin-bottom: 2px; }
  .empty { color: rgba(255,255,255,.6); font-size: 13.5px; text-align: center; margin-top: 18px; }
  .pads { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 14px; border-top: 1px solid rgba(255,255,255,.1); }
  .pads button { flex: 1 1 22%; min-width: 74px; padding: 9px 6px; border-radius: 10px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.08); color: #fff; font: 600 12.5px "Segoe UI", Arial, sans-serif; cursor: pointer; }
  .pads button:hover { background: rgba(255,255,255,.16); }
  .pads button.on { background: #1f8a4c; border-color: #33c06e; }
  form { display: flex; gap: 8px; padding: 10px 14px 12px; }
  input { flex: 1; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.22); background: rgba(255,255,255,.08); color: #fff; font: inherit; }
  form button { padding: 10px 16px; border-radius: 12px; border: 0; background: #2f6bff; color: #fff; font: 700 14px "Segoe UI", Arial, sans-serif; cursor: pointer; }
  .note { padding: 0 14px 10px; font-size: 12px; color: rgba(255,255,255,.55); }
</style></head>
<body>
  <header><div class="brand">Glidepath Copilot <span id="phase">—</span></div><div class="flight" id="flight">Waiting for the sim…</div></header>
  <div id="chat"><div class="empty">Ask me anything about the flight, or tell me what to do: "flaps two", "gear up", "landing lights on", "heading two seven zero".</div></div>
  <div class="pads" id="pads">
    <button data-c="gear" data-v="false">Gear up</button><button data-c="gear" data-v="true">Gear down</button>
    <button data-c="flaps.up">Flaps −</button><button data-c="flaps.down">Flaps +</button>
    <button data-c="brake.parking" data-t="1" id="pb">Park brake</button><button data-c="lights.landing" data-t="1" id="ll">Landing lts</button>
    <button data-c="lights.strobe" data-t="1" id="st">Strobes</button><button data-c="lights.beacon" data-t="1" id="bc">Beacon</button>
    <button data-c="ap.master" data-t="1" id="ap">Autopilot</button><button data-c="lights.taxi" data-t="1" id="tx">Taxi light</button>
  </div>
  <form id="f"><input id="q" placeholder="Type to your copilot…" autocomplete="off"><button>Send</button></form>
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
      document.getElementById("phase").textContent = PH[j.phase] || "—";
      document.getElementById("flight").textContent = j.line || "Waiting for the sim…";
      state = j.toggles || {};
      var map = { pb: "brake.parking", ll: "lights.landing", st: "lights.strobe", bc: "lights.beacon", ap: "ap.master", tx: "lights.taxi" };
      for (var k in map) { var el = document.getElementById(k); if (el) el.className = state[map[k]] ? "on" : ""; }
    });
  }
  load(); status(); setInterval(load, 4000); setInterval(status, 1500);
})();
</script>
</body></html>`;
}
