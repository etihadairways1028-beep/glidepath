/* The sky behind Glidepath: real aircraft types cross it now and then, one at a time.
   Airliners (777-300ER, A350-1000, 787-9, 737-800, A321neo) cruise high and slow, laying
   contrails; a pair of F-22s or F-15s goes by fast; and every few minutes the Glidepath display
   team flies through trailing blue and white smoke and finishes with a bomb burst, the airshow
   celebration. The aircraft are pictures rendered from 3D models (assets/planes). At night they
   show navigation lights, beacons and strobes. One canvas behind everything; idle between
   passes; skips "reduce motion" and hidden tabs. The app can turn it off: <html data-airshow="off">. */
(function () {
  "use strict";
  if (!window.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var root = document.documentElement;
  var BASE = (function () { try { return new URL("assets/planes/", (document.currentScript && document.currentScript.src) || location.href).href; } catch (e) { return "assets/planes/"; } })();
  var META = {"777-300ER-d":{"f":"777-300ER-d.webp","w":560,"h":129,"eng":[[0.5207,0.8457],[0.5641,0.7161]],"tipNear":[0.2738,0.7671],"tipFar":[0.4467,0.3889],"tail":[0.0585,0.6102],"beacon":[0.517,0.8224]},"777-300ER-n":{"f":"777-300ER-n.webp","w":560,"h":129,"eng":[[0.5207,0.8457],[0.5641,0.7161]],"tipNear":[0.2738,0.7671],"tipFar":[0.4467,0.3889],"tail":[0.0585,0.6102],"beacon":[0.517,0.8224]},"A350-1000-d":{"f":"A350-1000-d.webp","w":560,"h":124,"eng":[[0.5085,0.864],[0.5539,0.7248]],"tipNear":[0.2718,0.7996],"tipFar":[0.4448,0.4029],"tail":[0.061,0.6392],"beacon":[0.5182,0.8519]},"A350-1000-n":{"f":"A350-1000-n.webp","w":560,"h":124,"eng":[[0.5085,0.864],[0.5539,0.7248]],"tipNear":[0.2718,0.7996],"tipFar":[0.4448,0.4029],"tail":[0.061,0.6392],"beacon":[0.5182,0.8519]},"787-9-d":{"f":"787-9-d.webp","w":560,"h":137,"eng":[[0.514,0.8596],[0.5612,0.7257]],"tipNear":[0.2386,0.7832],"tipFar":[0.4304,0.3952],"tail":[0.0686,0.6273],"beacon":[0.5224,0.853]},"787-9-n":{"f":"787-9-n.webp","w":560,"h":137,"eng":[[0.514,0.8596],[0.5612,0.7257]],"tipNear":[0.2386,0.7832],"tipFar":[0.4304,0.3952],"tail":[0.0686,0.6273],"beacon":[0.5224,0.853]},"737-800-d":{"f":"737-800-d.webp","w":560,"h":145,"eng":[[0.4953,0.8856],[0.5385,0.7704]],"tipNear":[0.262,0.822],"tipFar":[0.4363,0.4736],"tail":[0.0923,0.6497],"beacon":[0.5347,0.8737]},"737-800-n":{"f":"737-800-n.webp","w":560,"h":145,"eng":[[0.4953,0.8856],[0.5385,0.7704]],"tipNear":[0.262,0.822],"tipFar":[0.4363,0.4736],"tail":[0.0923,0.6497],"beacon":[0.5347,0.8737]},"A321neo-d":{"f":"A321neo-d.webp","w":560,"h":138,"eng":[[0.4782,0.8607],[0.5205,0.7468]],"tipNear":[0.2849,0.7996],"tipFar":[0.4392,0.4731],"tail":[0.0826,0.6289],"beacon":[0.5295,0.8386]},"A321neo-n":{"f":"A321neo-n.webp","w":560,"h":138,"eng":[[0.4782,0.8607],[0.5205,0.7468]],"tipNear":[0.2849,0.7996],"tipFar":[0.4392,0.4731],"tail":[0.0826,0.6289],"beacon":[0.5295,0.8386]},"F-22-d":{"f":"F-22-d.webp","w":380,"h":159,"eng":[[0.0791,0.5129],[0.0952,0.4533]],"tipNear":[0.2414,0.9663],"tipFar":[0.426,0.1217],"tail":[0.1298,0.2162],"beacon":null},"F-22-n":{"f":"F-22-n.webp","w":380,"h":159,"eng":[[0.0791,0.5129],[0.0952,0.4533]],"tipNear":[0.2414,0.9663],"tipFar":[0.426,0.1217],"tail":[0.1298,0.2162],"beacon":null},"F-15-d":{"f":"F-15-d.webp","w":380,"h":165,"eng":[[0.0667,0.5049],[0.0827,0.4472]],"tipNear":[0.2291,0.9433],"tipFar":[0.4138,0.1259],"tail":[0.1175,0.2197],"beacon":null},"F-15-n":{"f":"F-15-n.webp","w":380,"h":165,"eng":[[0.0667,0.5049],[0.0827,0.4472]],"tipNear":[0.2291,0.9433],"tipFar":[0.4138,0.1259],"tail":[0.1175,0.2197],"beacon":null}};
  var LINERS = [["777-300ER", 73.9], ["A350-1000", 73.8], ["787-9", 62.8], ["737-800", 39.5], ["A321neo", 44.5]], FIGHTERS = ["F-22", "F-15"];
  var imgs = {};
  function plane(type, night) {
    var k = type + (night ? "-n" : "-d"), m = META[k];
    if (!imgs[k]) { var im = new Image(); im.decoding = "async"; im.src = BASE + m.f; imgs[k] = im; }
    return { img: imgs[k], m: m };
  }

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

  var cv, ctx, W = 0, H = 0, dpr = 1, raf = 0, puffs = [];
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

  // ---------- what flies, and when ----------
  var TEAM = [[0, 0, "255,255,255"], [-1, -1, "91,141,239"], [-1, 1, "91,141,239"], [-2, -2, "255,255,255"], [-2, 2, "255,255,255"]];
  var actors = [], trails = [], seq = 0, nextTimer = 0;
  var PLAN = ["liner", "liner", "fighters", "liner", "team", "liner", "liner", "fighters", "liner", "team"];
  function night() { return root.dataset.theme !== "light"; }
  function sprites(n) {
    var key = n ? "n" : "d";
    if (!sprites[key]) sprites[key] = { jet: makeJet(n), puffs: { "255,255,255": makePuff(n ? "190,200,225" : "255,255,255"), "91,141,239": makePuff(n ? "70,105,190" : "91,141,239") } };
    return sprites[key];
  }
  function schedule(ms) { clearTimeout(nextTimer); nextTimer = setTimeout(next, ms != null ? ms : 14000 + Math.random() * 16000); }
  function next(kind) {
    if (!cv || !cv.isConnected) mount();
    if (!allowed()) return schedule();
    size();
    kind = kind || PLAN[seq++ % PLAN.length];
    var n = night(), ltr = Math.random() < 0.5, now = performance.now(), u = Math.max(0.6, Math.min(1.3, W / 1440));
    if (kind === "liner") {
      var L = LINERS[Math.floor(Math.random() * LINERS.length)], p = plane(L[0], n);
      var depth = 0.55 + Math.random() * 0.45, len = 150 * u * depth * (L[1] / 74);
      actors.push({ kind: "liner", type: L[0], p: p, ltr: ltr, n: n, t0: now, dur: (42000 + Math.random() * 16000) / Math.max(0.7, depth), len: len,
        y0: H * (0.08 + (1 - depth) * 0.14 + Math.random() * 0.06), dy: (Math.random() - 0.5) * H * 0.03, depth: depth, trails: [[], []] });
    } else if (kind === "fighters") {
      var T = FIGHTERS[Math.floor(Math.random() * 2)], fp = plane(T, n), fy = H * (0.18 + Math.random() * 0.1);
      for (var k = 0; k < 2; k++) actors.push({ kind: "fighter", type: T, p: fp, ltr: ltr, n: n, t0: now + k * 220, dur: 5200 + Math.random() * 1200, len: 76 * u, y0: fy + k * 20 * u, dy: -H * 0.04, off: k * 70 * u });
    } else {
      actors.push({ kind: "team", ltr: ltr, n: n, t0: now, dur: 9000, sp: sprites(n), jet: plane("F-15", n), scale: Math.max(0.32, Math.min(0.6, W / 2600)), y0: H * (0.2 + Math.random() * 0.08), last: 0 });
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }

  // ---------- drawing ----------
  function drawPlane(a, x, y, ang) {
    var img = a.p.img; if (!img.complete || !img.naturalWidth) return null;
    var m = a.p.m, w = a.len, h = w * m.h / m.w;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); if (!a.ltr) ctx.scale(-1, 1);
    // a touch of haze on the far ones, so they sit in the sky rather than on it
    ctx.globalAlpha = a.kind === "liner" ? 0.72 + a.depth * 0.28 : 1;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.globalAlpha = 1; ctx.restore();
    var c = Math.cos(ang), s = Math.sin(ang), dir = a.ltr ? 1 : -1;
    return function (pt) { if (!pt) return null; var px = (pt[0] - 0.5) * w * dir, py = (pt[1] - 0.5) * h; return [x + px * c - py * s, y + px * s + py * c]; };
  }
  function lights(a, at, now) {
    if (!a.n || !at) return;
    var near = at(a.p.m.tipNear), far = at(a.p.m.tipFar), tail = at(a.p.m.tail), bea = at(a.p.m.beacon);
    var dot = function (p, col, r) { if (!p) return; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill(); };
    // flying right we see the left side: red on the near tip; flying left, green
    dot(near, a.ltr ? "rgba(255,60,50,.95)" : "rgba(60,255,120,.95)", 1.6); dot(far, a.ltr ? "rgba(60,255,120,.7)" : "rgba(255,60,50,.7)", 1.3);
    dot(tail, "rgba(255,255,255,.75)", 1.3);
    if (bea && (now / 1000) % 1.1 < 0.1) dot(bea, "rgba(255,40,30,1)", 2.2);
    var st = (now / 1000) % 1.3; if (st < 0.06 || (st > 0.16 && st < 0.22)) { dot(near, "rgba(255,255,255,1)", 3); dot(far, "rgba(255,255,255,.8)", 2.4); }
  }
  function frame(now) {
    raf = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    var dt = 16, i, j;
    // contrails: thin, bright, slowly spreading and fading
    for (i = trails.length - 1; i >= 0; i--) {
      var tr = trails[i], pts = tr.pts;
      while (pts.length && now - pts[0][2] > tr.life) pts.shift();
      if (!pts.length && tr.done) { trails.splice(i, 1); continue; }
      ctx.lineCap = "round";
      for (j = 1; j < pts.length; j++) {
        var age = (now - pts[j][2]) / tr.life, born = Math.min(1, (now - pts[j][2]) / 500);
        ctx.strokeStyle = tr.col; ctx.globalAlpha = tr.a * born * Math.pow(1 - age, 1.4); ctx.lineWidth = tr.w * (1 + age * 3);
        ctx.beginPath(); ctx.moveTo(pts[j - 1][0], pts[j - 1][1] + age * 2); ctx.lineTo(pts[j][0], pts[j][1] + age * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // smoke from the display team
    for (j = puffs.length - 1; j >= 0; j--) {
      var p = puffs[j], pa = (now - p.t) / 1000;
      if (pa > p.life) { puffs.splice(j, 1); continue; }
      p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000;
      var r = p.r0 + pa * p.grow; ctx.globalAlpha = p.a0 * Math.pow(1 - pa / p.life, 1.6);
      ctx.drawImage(p.img, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    for (i = actors.length - 1; i >= 0; i--) {
      var a = actors[i], k = (now - a.t0) / a.dur;
      if (k < 0) continue;
      if (k > 1.05) { if (a.trails) a.trails.forEach(function (t) { if (t.ref) t.ref.done = true; }); actors.splice(i, 1); if (!actors.length) schedule(); continue; }
      if (a.kind === "team") { team(a, k, now); continue; }
      var span = W + a.len * 2, x = -a.len + span * k - (a.off || 0), y = a.y0 + a.dy * k;
      if (!a.ltr) x = W - x;
      var ang = Math.atan2(a.dy / a.dur, span / a.dur) * (a.ltr ? 1 : -1);
      var at = drawPlane(a, x, y, ang);
      lights(a, at, now);
      if (a.kind === "liner" && at) {
        // contrails from both engines, the far one a little fainter
        for (var e = 0; e < 2; e++) {
          if (!a.trails[e].ref) { a.trails[e].ref = { pts: [], life: 16000, w: Math.max(1, a.len / 110), a: a.n ? 0.22 : 0.62 - e * 0.12, col: a.n ? "rgba(190,205,235,1)" : "rgba(255,255,255,1)" }; trails.push(a.trails[e].ref); }
          var ep = at(a.p.m.eng[e]); if (ep) a.trails[e].ref.pts.push([ep[0], ep[1], now]);
        }
      }
      if (a.kind === "fighter" && a.n && at) { var nz = at(a.p.m.eng[0]); if (nz) { ctx.fillStyle = "rgba(255,170,80,.75)"; ctx.beginPath(); ctx.arc(nz[0], nz[1], 2.2, 0, 7); ctx.fill(); } }
    }
    if (actors.length || puffs.length || trails.length) raf = requestAnimationFrame(frame);
  }

  // The display team: in formation with smoke on, then the bomb burst, each jet pulling up and away.
  var BURST = [-1.35, -0.95, -0.55, -2.15, -1.75];   // climb-out directions (radians, screen up is negative)
  function team(a, k, now) {
    var s = a.scale, split = 0.5, span = W + 520 * s * 2, emit = now - a.last > 28;
    if (emit) a.last = now;
    var lead = -260 * s + span * Math.min(k, split);
    var sx = a.ltr ? lead : W - lead, sy = a.y0;
    for (var i = 0; i < TEAM.length; i++) {
      var m = TEAM[i], fx = m[0] * 135 * s * (a.ltr ? 1 : -1), fy = m[1] * 36 * s, x, y, ang;
      if (k <= split) { x = sx + fx; y = sy + fy; ang = 0; }
      else {
        // a smooth turn from level into the burst direction, then straight out
        var u = (k - split) / (1 - split), d = a.ltr ? BURST[i] : Math.PI - BURST[i], turn = Math.min(1, u * 2.2);
        var heading = (a.ltr ? 0 : Math.PI) + (d - (a.ltr ? 0 : Math.PI)) * (turn * turn * (3 - 2 * turn));
        var dist = u * span * 0.34;
        x = sx + fx + Math.cos(heading) * dist; y = sy + fy + Math.sin(heading) * dist;
        ang = heading - (a.ltr ? 0 : Math.PI);
      }
      var jet = a.jet, jw = 150 * s * 1.15, jh = jet && jet.img.naturalWidth ? jw * jet.m.h / jet.m.w : 0;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); if (!a.ltr) ctx.scale(-1, 1);
      if (jh) ctx.drawImage(jet.img, -jw / 2, -jh / 2, jw, jh); else ctx.drawImage(a.sp.jet, -110 * s, -40 * s, 220 * s, 80 * s);
      if (a.n) { ctx.fillStyle = "rgba(255,60,50,.95)"; ctx.beginPath(); ctx.arc(-jw * 0.12, jh * 0.3, 1.6, 0, 7); ctx.fill(); }
      ctx.restore();
      if (emit && k > 0.02 && k < 1) {
        var back = 82 * s, c = Math.cos(ang), sn = Math.sin(ang), dir = a.ltr ? -1 : 1;
        puffs.push({ x: x + dir * back * c, y: y + dir * back * sn + 2 * s, vx: (Math.random() - 0.5) * 8, vy: 2 + Math.random() * 4, t: now, life: 6 + Math.random() * 1.5,
          r0: 10 * s, grow: 18 * s + Math.random() * 4, a0: a.n ? 0.32 : 0.55, img: a.sp.puffs[m[2]] });
      }
    }
  }

  function boot() { schedule(window.GP_AIRSHOW_FIRST != null ? window.GP_AIRSHOW_FIRST : 5000); }
  // call one up on demand: the app's "Show me" button (and tests): gpAirshow("liner" | "fighters" | "team")
  window.gpAirshow = function (kind) { if (!cv || !cv.isConnected) mount(); var off = root.dataset.airshow; root.dataset.airshow = "on"; next(kind || "team"); if (off === "off") root.dataset.airshow = off; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
