/* Airshow over the clouds: every minute or so a five-ship display team in Glidepath colours
   crosses the sky in the background, trailing blue and white smoke that drifts and fades.
   At night they show their navigation lights and strobes. Drawn on one canvas behind
   everything; does nothing between passes, skips "reduce motion" and hidden tabs.
   The app can switch it off with <html data-airshow="off">. */
(function () {
  "use strict";
  if (!window.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var root = document.documentElement;

  // ---------- the jet, drawn once (side view, facing right) ----------
  function makeJet(night) {
    var W = 220, H = 80, c = document.createElement("canvas"); c.width = W; c.height = H;
    var g = c.getContext("2d");
    var body = g.createLinearGradient(0, 18, 0, 58);
    if (night) { body.addColorStop(0, "#5d6880"); body.addColorStop(1, "#1b2233"); }
    else { body.addColorStop(0, "#ffffff"); body.addColorStop(0.55, "#e6ebf2"); body.addColorStop(1, "#9aa6b8"); }
    // far wing (behind the fuselage)
    g.fillStyle = night ? "#161c2a" : "#8592a6";
    g.beginPath(); g.moveTo(118, 44); g.lineTo(84, 31); g.lineTo(70, 31); g.lineTo(92, 45); g.closePath(); g.fill();
    // tail fin
    g.fillStyle = night ? "#22304d" : "#2f6bff";
    g.beginPath(); g.moveTo(40, 38); g.lineTo(18, 8); g.lineTo(30, 8); g.lineTo(62, 36); g.closePath(); g.fill();
    // fuselage
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(206, 44);                       // nose tip
    g.bezierCurveTo(190, 33, 160, 31, 128, 32);
    g.lineTo(40, 34); g.lineTo(16, 38); g.lineTo(14, 46); g.lineTo(40, 50);
    g.lineTo(130, 53);
    g.bezierCurveTo(165, 53, 192, 50, 206, 44);
    g.closePath(); g.fill();
    // Glidepath blue stripe along the side
    g.fillStyle = night ? "rgba(80,120,220,.55)" : "#2f6bff";
    g.beginPath(); g.moveTo(196, 45); g.bezierCurveTo(170, 47, 140, 48, 40, 46); g.lineTo(40, 43); g.bezierCurveTo(140, 44, 172, 43, 198, 42); g.closePath(); g.fill();
    // canopy
    var cg = g.createLinearGradient(0, 22, 0, 36);
    cg.addColorStop(0, night ? "#7f9ccc" : "#bfe0ff"); cg.addColorStop(1, night ? "#1d2a44" : "#2b4a78");
    g.fillStyle = cg;
    g.beginPath(); g.moveTo(178, 35); g.bezierCurveTo(166, 22, 140, 22, 128, 33); g.closePath(); g.fill();
    // near wing and tailplane
    g.fillStyle = night ? "#2a3550" : "#d3dae5";
    g.beginPath(); g.moveTo(122, 49); g.lineTo(80, 64); g.lineTo(66, 64); g.lineTo(92, 49); g.closePath(); g.fill();
    g.fillStyle = night ? "#2a3550" : "#2f6bff";
    g.beginPath(); g.moveTo(42, 46); g.lineTo(20, 56); g.lineTo(12, 56); g.lineTo(26, 45); g.closePath(); g.fill();
    // engine nozzle
    g.fillStyle = "#2a2d33"; g.fillRect(10, 39, 8, 8);
    return c;
  }
  // soft smoke puff sprite
  function makePuff(rgb) {
    var s = 64, c = document.createElement("canvas"); c.width = c.height = s;
    var g = c.getContext("2d"), r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, "rgba(" + rgb + ",1)"); r.addColorStop(0.45, "rgba(" + rgb + ",.55)"); r.addColorStop(1, "rgba(" + rgb + ",0)");
    g.fillStyle = r; g.fillRect(0, 0, s, s); return c;
  }

  var cv, ctx, W = 0, H = 0, dpr = 1, raf = 0, show = null, puffs = [], sprites = {};
  function mount() {
    cv = document.createElement("canvas");
    cv.className = "gp-airshow"; cv.setAttribute("aria-hidden", "true");
    var sky = document.querySelector(".sky");
    cv.style.cssText = "display:block !important;position:" + (sky ? "absolute" : "fixed") + ";inset:0;width:100%;height:100%;pointer-events:none;z-index:" + (sky ? "1" : "-1");
    (sky || document.body).appendChild(cv);
    ctx = cv.getContext("2d");
    size(); addEventListener("resize", size);
  }
  function size() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function allowed() {
    if (document.hidden || root.dataset.airshow === "off") return false;
    if (root.dataset.look) return false;                         // other designs have their own scenery
    var wall = root.dataset.wall; if (wall && wall !== "flight") return false;
    return true;
  }

  // ---------- one pass of the team ----------
  var TEAM = [[0, 0, "255,255,255"], [-1, -1, "91,141,239"], [-1, 1, "91,141,239"], [-2, -2, "255,255,255"], [-2, 2, "255,255,255"]];
  function start() {
    if (!cv || !cv.isConnected) mount();
    if (!allowed()) return schedule();
    size();
    var night = root.dataset.theme !== "light";
    var key = night ? "n" : "d";
    if (!sprites[key]) sprites[key] = { jet: makeJet(night), puffs: { "255,255,255": makePuff(night ? "190,200,225" : "255,255,255"), "91,141,239": makePuff(night ? "70,105,190" : "91,141,239") } };
    var ltr = Math.random() < 0.6;
    var scale = Math.max(0.32, Math.min(0.6, W / 2600));          // jets ~70-130 px long
    show = {
      t0: performance.now(), dur: 9000 + Math.random() * 3000, ltr: ltr, night: night, scale: scale, sp: sprites[key],
      y0: H * (0.14 + Math.random() * 0.12), climb: H * (0.03 + Math.random() * 0.05), bank: (Math.random() - 0.5) * 0.06,
      lastEmit: 0,
    };
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function schedule(ms) { setTimeout(start, ms != null ? ms : 45000 + Math.random() * 30000); }

  function jetPos(s, i, k) {
    // lead runs from just off one edge to just off the other; wingmen sit back and to the sides
    var span = W + 520 * s.scale * 2, x = -260 * s.scale + span * k;
    var y = s.y0 - s.climb * Math.sin(k * Math.PI * 0.9);
    var m = TEAM[i], dx = m[0] * 135 * s.scale, dy = m[1] * 36 * s.scale;
    if (!s.ltr) x = W - x;
    return { x: x + (s.ltr ? dx : -dx), y: y + dy, a: s.bank - Math.cos(k * Math.PI * 0.9) * s.climb / W * 2.2 };
  }

  function frame(now) {
    raf = 0;
    var s = show;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var dt = 16;
    // smoke first, jets on top
    for (var j = puffs.length - 1; j >= 0; j--) {
      var p = puffs[j], age = (now - p.t) / 1000;
      if (age > p.life) { puffs.splice(j, 1); continue; }
      p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000;
      var r = p.r0 + age * p.grow, a = p.a0 * Math.pow(1 - age / p.life, 1.6);
      ctx.globalAlpha = a;
      ctx.drawImage(p.img, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    if (s) {
      var k = (now - s.t0) / s.dur;
      if (k >= 1.12) { show = null; schedule(); }
      else {
        var emit = now - s.lastEmit > 28;
        if (emit) s.lastEmit = now;
        for (var i = 0; i < TEAM.length; i++) {
          var q = jetPos(s, i, Math.min(1.12, k)), jw = 220 * s.scale, jh = 80 * s.scale;
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(s.ltr ? q.a : -q.a); if (!s.ltr) ctx.scale(-1, 1);
          ctx.drawImage(s.sp.jet, -jw / 2, -jh / 2, jw, jh);
          if (s.night) {
            // red light on the near wingtip, white tail light, a white strobe now and then
            ctx.fillStyle = "rgba(255,60,50,.95)"; ctx.beginPath(); ctx.arc(-34 * s.scale, 22 * s.scale, 2.2, 0, 7); ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); ctx.arc(-100 * s.scale, -2 * s.scale, 1.6, 0, 7); ctx.fill();
            if (((now / 900) + i * 0.17) % 1 < 0.08) { ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(-40 * s.scale, 22 * s.scale, 4, 0, 7); ctx.fill(); }
          }
          ctx.restore();
          if (emit && k > 0.02 && k < 1.08) {
            var tail = 100 * s.scale;
            var tx = q.x + (s.ltr ? -tail : tail), ty = q.y + 2 * s.scale;
            puffs.push({ x: tx, y: ty, vx: (s.ltr ? -1 : 1) * 12 + (Math.random() - 0.5) * 6, vy: 2 + Math.random() * 4, t: now, life: 5.5 + Math.random() * 1.5,
              r0: 5 * s.scale * 2, grow: 9 * s.scale * 2 + Math.random() * 4, a0: s.night ? 0.32 : 0.55, img: s.sp.puffs[TEAM[i][2]] });
          }
        }
      }
    }
    if (s || puffs.length) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  }

  function boot() { schedule(window.GP_AIRSHOW_FIRST != null ? window.GP_AIRSHOW_FIRST : 7000); }
  // a pass you can call up on demand (the app's "Show me" button and tests)
  window.gpAirshow = function () { if (show) return; if (!cv || !cv.isConnected) mount(); var off = root.dataset.airshow; root.dataset.airshow = "on"; start(); if (off === "off") root.dataset.airshow = off; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
