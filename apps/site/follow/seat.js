/* Passenger seat: the follow link as an airline seatback screen. Big moving map, flight facts,
   a progress line, and cabin announcements (chime + spoken, in the browser's own voice) as the flight
   goes from boarding to arrival. Turn it on with ?seat=1 or the "Passenger seat" button. Nothing is
   sent anywhere: it only reads the same live data as the follow page. */
(function () {
  "use strict";
  var $ = function (x) { return document.getElementById(x); };
  var qs = new URLSearchParams(location.search);
  var on = qs.get("seat") === "1";
  var boarded = false, muted = false, lastPhase = null, said = {}, last = null, cruiseTold = false;
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };
  var NM = function (la1, lo1, la2, lo2) {
    var r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
    var h = Math.pow(Math.sin(dLa / 2), 2) + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.pow(Math.sin(dLo / 2), 2);
    return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  var hm = function (min) { min = Math.max(0, Math.round(min)); return min < 60 ? min + " min" : Math.floor(min / 60) + " h " + String(min % 60).padStart(2, "0") + " min"; };
  var spokenTime = function (min) { min = Math.max(1, Math.round(min)); var h = Math.floor(min / 60), m = min % 60; return (h ? h + (h === 1 ? " hour" : " hours") + (m ? " and " : "") : "") + (m ? m + (m === 1 ? " minute" : " minutes") : ""); };
  var city = function (name, icao) { if (!name) return icao || "our destination"; return String(name).replace(/\b(International|Intl|Airport|Aeropuerto|Aéroport|Flughafen)\b.*$/i, "").replace(/\s*[-–\/].*$/, "").trim() || icao; };
  var level = function (alt) { return alt >= 18000 ? "flight level " + Math.round(alt / 100) : fmt(Math.round(alt / 500) * 500) + " feet"; };

  // ---- the seatback layout (built once, only in seat mode) ----
  function build() {
    if ($("seat")) return;
    document.body.classList.add("seat");
    var el = document.createElement("div");
    el.id = "seat";
    el.innerHTML =
      '<header class="s-top"><div class="s-brand"><img src="../assets/mark.svg" alt=""><b>Glidepath</b><span id="s-flt"></span></div>' +
      '<div class="s-clock"><span id="s-utc"></span><button id="s-mute" class="s-btn" aria-label="Mute announcements">🔊</button><button id="s-exit" class="s-btn">Normal view</button></div></header>' +
      '<div class="s-route"><div class="s-apt"><b id="s-dep">····</b><span id="s-depn"></span></div>' +
      '<div class="s-prog"><div class="s-line"><i id="s-fill"></i><span id="s-plane">✈</span></div><div class="s-phase" id="s-phase">Boarding</div></div>' +
      '<div class="s-apt r"><b id="s-arr">····</b><span id="s-arrn"></span></div></div>' +
      '<div class="s-facts"><div><span>Altitude</span><b id="s-alt">—</b></div><div><span>Ground speed</span><b id="s-gs">—</b></div>' +
      '<div><span>Distance to go</span><b id="s-togo">—</b></div><div><span>Time to destination</span><b id="s-ttd">—</b></div><div><span>Arrival (UTC)</span><b id="s-eta">—</b></div></div>' +
      '<div class="s-pa" id="s-pa" hidden><div class="s-pa-h"><span class="s-pa-ic">🔔</span>Cabin announcement</div><p id="s-pa-t"></p></div>' +
      '<div class="s-board" id="s-board"><div class="s-board-in"><img src="../assets/mark.svg" alt="" width="64" height="64"><h2>Welcome aboard</h2>' +
      '<p id="s-board-t">Take your seat. You\'ll hear the cabin announcements as the flight goes.</p>' +
      '<button id="s-go" class="s-go">Board the flight</button><button id="s-quiet" class="s-link">Board without sound</button></div></div>';
    document.body.appendChild(el);
    $("s-go").onclick = function () { board(true); };
    $("s-quiet").onclick = function () { board(false); };
    $("s-mute").onclick = function () { muted = !muted; $("s-mute").textContent = muted ? "🔇" : "🔊"; if (muted && window.speechSynthesis) speechSynthesis.cancel(); };
    $("s-exit").onclick = function () { setSeat(false); };
    setInterval(function () { $("s-utc").textContent = new Date().toISOString().slice(11, 16) + " UTC"; }, 1000);
  }
  function board(sound) {
    boarded = true; muted = !sound; $("s-mute").textContent = muted ? "🔇" : "🔊";
    $("s-board").hidden = true;
    if (sound) { chime(); if (window.speechSynthesis) { var u = new SpeechSynthesisUtterance(""); speechSynthesis.speak(u); } }
    if (last) update(last);
    // Boarded mid-flight: hear where we are now.
    if (sound && last && lastPhase) { var t = script(lastPhase, last, lastM); if (t) announce(t); }
  }

  // ---- the two-tone cabin chime, made in the browser ----
  var ac = null;
  function chime() {
    if (muted) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      [[659, 0], [523, 0.55]].forEach(function (n) {
        var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + n[1];
        o.type = "sine"; o.frequency.value = n[0]; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
        o.start(t); o.stop(t + 1.7);
      });
    } catch (e) { /* no sound */ }
  }
  function announce(text) {
    $("s-pa-t").textContent = text; $("s-pa").hidden = false;
    clearTimeout(announce.t); announce.t = setTimeout(function () { $("s-pa").hidden = true; }, 16000);
    if (!boarded || muted) return;
    chime();
    if (!window.speechSynthesis) return;
    setTimeout(function () {
      var u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 1;
      var v = speechSynthesis.getVoices().filter(function (x) { return /^en/i.test(x.lang); });
      u.voice = v.find(function (x) { return /Samantha|Serena|Daniel|Google UK English|Natural/i.test(x.name); }) || v[0] || null;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    }, 1300);
  }

  // ---- what the crew says at each phase (once each) ----
  function script(phase, d, m) {
    var i = d.info || {}, to = city(i.arrName, i.arr), from = city(i.depName, i.dep), flt = i.callsign ? "flight " + i.callsign.replace(/(\D)(\d)/, "$1 $2") : "this flight";
    switch (phase) {
      case "PREFLIGHT": return "Good day ladies and gentlemen, and welcome aboard " + flt + " to " + to + ". Please make sure your seatbelt is fastened and your seat back is upright. We'll be on our way shortly.";
      case "PUSHBACK": case "TAXI_OUT": return "Cabin crew, doors to automatic and cross-check. Ladies and gentlemen, please give your attention to the safety demonstration, and make sure your seatbelt is fastened.";
      case "TAKEOFF": return "Cabin crew, seats for take-off.";
      case "CLIMB": return "Ladies and gentlemen, we've just taken off from " + from + ". Please keep your seatbelt fastened while the sign is on." + (m.ttd ? " Our flight time to " + to + " is about " + spokenTime(m.ttd) + "." : "");
      case "CRUISE": return "Ladies and gentlemen, this is your captain speaking. We've reached our cruising altitude of " + level(d.pos.alt || 0) + (m.ttd ? ", and we'll be in " + to + " in about " + spokenTime(m.ttd) : "") + ". Sit back, relax and enjoy the flight.";
      case "DESCENT": return "Ladies and gentlemen, we've started our descent into " + to + (m.eta ? ", and we expect to land at about " + m.eta + " UTC" : "") + ". Please return to your seats, fasten your seatbelts, and make sure your tray tables are stowed.";
      case "APPROACH": return "Cabin crew, please take your seats for landing.";
      case "TAXI_IN": case "LANDING": return "Ladies and gentlemen, welcome to " + to + ". Please remain seated with your seatbelt fastened until the aircraft has come to a complete stop and the seatbelt sign is off.";
      case "COMPLETED": return "We've arrived at the gate in " + to + ". Thank you for flying with us today, and we hope to see you again soon.";
    }
    return null;
  }

  var lastM = {};
  function update(d) {
    last = d;
    if (!on) return;
    build();
    var i = d.info || {}, p = d.pos || null;
    $("s-flt").textContent = [i.callsign, i.aircraft].filter(Boolean).join(" · ");
    $("s-dep").textContent = i.dep || "····"; $("s-arr").textContent = i.arr || "····";
    $("s-depn").textContent = city(i.depName, ""); $("s-arrn").textContent = city(i.arrName, "");
    var PH = { PREFLIGHT: "Boarding", PUSHBACK: "Pushing back", TAXI_OUT: "Taxiing", TAKEOFF: "Taking off", CLIMB: "Climbing", CRUISE: "Cruising", DESCENT: "Descending", APPROACH: "On approach", LANDING: "Landing", TAXI_IN: "Taxiing to the gate", COMPLETED: "Arrived" };
    $("s-phase").textContent = d.ended ? "Flight ended" : PH[i.phase] || "Waiting for the flight";
    var m = { ttd: null, eta: null }; lastM = m;
    if (p) {
      $("s-alt").textContent = p.onGround ? "On the ground" : p.alt != null ? fmt(p.alt) + " ft" : "—";
      $("s-gs").textContent = p.gs != null ? fmt(p.gs) + " kt · " + fmt(p.gs * 1.852) + " km/h" : "—";
      var togo = i.distToGoNm != null ? i.distToGoNm : (i.arrLat != null ? NM(p.lat, p.lon, i.arrLat, i.arrLon) : null);
      $("s-togo").textContent = togo != null ? fmt(togo) + " nm · " + fmt(togo * 1.852) + " km" : "—";
      if (togo != null && p.gs > 60 && !p.onGround) { m.ttd = (togo / p.gs) * 60 + 6; m.eta = new Date(Date.now() + m.ttd * 60000).toISOString().slice(11, 16); }
      $("s-ttd").textContent = m.ttd ? hm(m.ttd) : "—";
      $("s-eta").textContent = m.eta || "—";
      // progress along the route
      if (i.depLat != null && i.arrLat != null) {
        var total = NM(i.depLat, i.depLon, i.arrLat, i.arrLon), left = togo != null ? togo : total;
        var f = i.phase === "COMPLETED" || i.phase === "TAXI_IN" ? 1 : total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0;
        $("s-fill").style.width = (f * 100).toFixed(1) + "%"; $("s-plane").style.left = (f * 100).toFixed(1) + "%";
      }
    }
    // announcements: when the phase changes (and once in cruise with the time left)
    var ph = i.phase;
    if (d.live && ph && ph !== lastPhase) {
      lastPhase = ph;
      var key = { PUSHBACK: "TAXI_OUT", LANDING: "TAXI_IN" }[ph] || ph;
      if (!said[key]) { said[key] = 1; var t = script(ph, d, m); if (t) announce(t); }
    }
    if (d.live && ph === "CRUISE" && !cruiseTold && m.ttd && m.ttd < 25 && m.ttd > 12) { cruiseTold = true; announce("Ladies and gentlemen, we're about " + spokenTime(m.ttd) + " from " + city(i.arrName, i.arr) + ". The cabin crew will be coming through the cabin shortly."); }
  }

  function setSeat(v) {
    on = v;
    var u = new URL(location.href); if (v) u.searchParams.set("seat", "1"); else u.searchParams.delete("seat"); history.replaceState(null, "", u);
    if (v) { build(); $("seat").hidden = false; document.body.classList.add("seat"); if (last) update(last); }
    else { if ($("seat")) $("seat").hidden = true; document.body.classList.remove("seat"); if (window.speechSynthesis) speechSynthesis.cancel(); }
    setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 50);
  }

  window.gpSeat = update;
  window.gpSeatToggle = function () { setSeat(!on); };
  if (on) document.addEventListener("DOMContentLoaded", build);
  if (on && document.readyState !== "loading") build();
})();
