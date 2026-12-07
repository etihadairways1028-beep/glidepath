/* The sky behind Glidepath: real aircraft types cross it now and then, one at a time.
   Airliners (777-300ER, A350-1000, 787-9, 737-800, A321neo) cruise high and slow, laying
   contrails; a pair of F-22s or F-15s goes by fast; an airliner flies past with a fighter on each
   wing; and the six-ship Glidepath display team flies through trailing blue and white smoke,
   either finishing with a bomb burst or looping in formation and leaving a smoke ring. The aircraft are pictures rendered from 3D models (assets/planes). At night they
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
  // colour: an optional paint scheme (jets), keeping the rendered shading; night: a moonlit wash
  function plane(type, night, colour) {
    var k = type + "-d", m = META[k];
    if (!imgs[k]) { var im = new Image(); im.decoding = "async"; im.src = BASE + m.f; imgs[k] = im; }
    if (!night && !colour) return { img: imgs[k], m: m };
    var nk = k + ":" + (colour || "") + (night ? ":moon" : "");
    if (!imgs[nk]) {
      var c = document.createElement("canvas"), box = { img: c, ready: false }; imgs[nk] = box;
      var paint = function () {
        var src = imgs[k]; c.width = src.naturalWidth; c.height = src.naturalHeight; var g = c.getContext("2d"); g.drawImage(src, 0, 0);
        if (colour) {
          g.globalCompositeOperation = "multiply"; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height);
          g.globalCompositeOperation = "screen"; g.globalAlpha = 0.18; g.drawImage(src, 0, 0); g.globalAlpha = 1;   // keep the highlights
          g.globalCompositeOperation = "destination-in"; g.drawImage(src, 0, 0);                                   // and the outline
        }
        if (night) { g.globalCompositeOperation = "source-atop"; g.fillStyle = "rgba(18,28,58,.38)"; g.fillRect(0, 0, c.width, c.height); }
        box.ready = true;
      };
      if (imgs[k].complete && imgs[k].naturalWidth) paint(); else imgs[k].addEventListener("load", paint, { once: true });
    }
    return { img: imgs[nk].img, m: m, moon: imgs[nk] };
  }
  // display liveries for the fast jets: Glidepath blue for the team, the others pick one
  var TEAM_PAINT = "#3f7bff", PAINTS = ["#3f7bff", "#e8403a", "#ff8a1f", "#7c4dff"];
  function paint() { return PAINTS[Math.floor(Math.random() * PAINTS.length)]; }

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
    // inside <main> when it is its own layer, so the planes fly over the hero film but under the content
    var main = !sky && document.querySelector("body > main");
    var host = sky || (main && getComputedStyle(main).zIndex !== "auto" ? main : document.body);
    host.insertBefore(cv, host.firstChild);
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
  var TEAM = [[0, 0, "255,255,255"], [-1, -1, "91,141,239"], [-1, 1, "91,141,239"], [-2, -2, "255,255,255"], [-2, 2, "255,255,255"], [-2, 0, "91,141,239"]];
  var actors = [], trails = [], seq = 0, nextTimer = 0;
  var PLAN = ["team", "liner", "escort", "fighters", "loop", "liner", "cross", "liner", "team", "escort", "fighters", "liner", "loop", "cross"];
  // launch celebration: for Glidepath's first month the sky is a full display, one act after another
  var CELEBRATE_UNTIL = Date.UTC(2027, 0, 2);
  var SHOW = ["team", "cross", "loop", "escort", "team", "cross", "loop", "fighters", "cross", "escort"];
  function celebrating() { return Date.now() < CELEBRATE_UNTIL; }
  function night() { return root.dataset.theme !== "light"; }
  function sprites(n) {
    var key = n ? "n" : "d";
    if (!sprites[key]) sprites[key] = { jet: makeJet(n), puffs: { "255,255,255": makePuff(n ? "190,200,225" : "255,255,255"), "91,141,239": makePuff(n ? "70,105,190" : "91,141,239") } };
    return sprites[key];
  }
  function schedule(ms) { clearTimeout(nextTimer); nextTimer = setTimeout(next, ms != null ? ms : celebrating() ? 1800 + Math.random() * 2200 : 6000 + Math.random() * 7000); }
  function next(kind) {
    if (!cv || !cv.isConnected) mount();
    if (!allowed()) return schedule();
    size();
    kind = kind || (celebrating() ? SHOW[seq++ % SHOW.length] : PLAN[seq++ % PLAN.length]);
    var n = night(), ltr = Math.random() < 0.5, now = performance.now(), u = Math.max(0.6, Math.min(1.3, W / 1440));
    if (kind === "liner") {
      var L = LINERS[Math.floor(Math.random() * LINERS.length)], p = plane(L[0], n);
      var depth = 0.7 + Math.random() * 0.3, len = 240 * u * depth * (L[1] / 74);
      actors.push({ kind: "liner", type: L[0], p: p, ltr: ltr, n: n, t0: now, dur: (42000 + Math.random() * 16000) / Math.max(0.7, depth), len: len,
        y0: Math.max(110, H * (0.16 + (1 - depth) * 0.12 + Math.random() * 0.1)), dy: (Math.random() - 0.5) * H * 0.03, depth: depth, trails: [[], []] });
    } else if (kind === "fighters") {
      var T = FIGHTERS[Math.floor(Math.random() * 2)], fp = plane(T, n, paint()), fy = Math.max(130, H * (0.22 + Math.random() * 0.12));
      for (var k = 0; k < 2; k++) actors.push({ kind: "fighter", type: T, p: fp, ltr: ltr, n: n, t0: now + k * 220, dur: 5200 + Math.random() * 1200, len: 110 * u, y0: fy + k * 20 * u, dy: -H * 0.04, off: k * 70 * u });
    } else if (kind === "escort") {
      // a flypast: an airliner low and slow with a fighter on each wing
      var EL = LINERS[Math.floor(Math.random() * 3)], el = 300 * u, EF = FIGHTERS[Math.floor(Math.random() * 2)], ef = plane(EF, n, paint());
      actors.push({ kind: "escort", ltr: ltr, n: n, t0: now, dur: 21000, len: el, y0: Math.max(150, H * 0.3), dy: -H * 0.02,
        liner: { kind: "liner", depth: 1, p: plane(EL[0], n), len: el * (EL[1] / 74), ltr: ltr, n: n },
        wing: [{ kind: "fighter", p: ef, len: el * 0.36, ltr: ltr, n: n, ox: -0.06, oy: -0.24 }, { kind: "fighter", p: ef, len: el * 0.4, ltr: ltr, n: n, ox: -0.14, oy: 0.2 }] });
    } else if (kind === "cross") {
      // the synchro pair: one from each side, smoke on, crossing head-on in the middle (an X or a level cross)
      var cs = Math.max(0.5, Math.min(0.85, W / 1700)), cy = Math.max(160, H * (0.3 + Math.random() * 0.08)), X = Math.random() < 0.65;
      var cj = plane("F-15", n, TEAM_PAINT), csp = sprites(n);
      for (var q = 0; q < 2; q++) actors.push({ kind: "cross", ltr: q === 0, n: n, t0: now, dur: 5200, scale: cs, jet: cj, sp: csp, i: q,
        y0: cy + (X ? H * 0.11 : (q ? 14 : -14) * cs), dy: X ? -H * 0.22 : 0, last: 0 });
    } else if (kind === "loop") {
      // the team loops in formation, smoke on, and leaves a ring hanging in the sky
      var ls = Math.max(0.45, Math.min(0.8, W / 1800)), R = Math.max(90, Math.min(210, H * 0.18)), x0 = -320 * ls;
      var L1 = W * (0.36 + Math.random() * 0.12) - x0, total = L1 + 2 * Math.PI * R + W * 0.64 + 520 * ls;
      actors.push({ kind: "loop", ltr: ltr, n: n, t0: now, dur: total / (0.27 * u), total: total, L1: L1, R: R, x0: x0, y0: Math.min(H * 0.74, Math.max(H * 0.42, 2 * R + 160 + 200 * ls)),
        sp: sprites(n), jet: plane("F-15", n, TEAM_PAINT), scale: ls, last: 0 });
    } else {
      actors.push({ kind: "team", ltr: ltr, n: n, t0: now, dur: 11000, sp: sprites(n), jet: plane("F-15", n, TEAM_PAINT), scale: Math.max(0.45, Math.min(0.8, W / 1800)), y0: Math.max(150, H * (0.27 + Math.random() * 0.08)), last: 0 });
    }
    if (!raf) raf = requestAnimationFrame(frame);
  }

  // ---------- drawing ----------
  function drawPlane(a, x, y, ang) {
    var img = a.p.img; if (a.p.moon ? !a.p.moon.ready : (!img.complete || !img.naturalWidth)) return null;
    var m = a.p.m, w = a.len, h = w * m.h / m.w;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); if (!a.ltr) ctx.scale(-1, 1);
    // a touch of haze on the far ones, so they sit in the sky rather than on it
    ctx.globalAlpha = a.kind === "liner" ? 0.85 + a.depth * 0.15 : 1;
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
    dot(near, a.ltr ? "rgba(255,60,50,1)" : "rgba(60,255,120,1)", 2.2); dot(far, a.ltr ? "rgba(60,255,120,.8)" : "rgba(255,60,50,.8)", 1.7);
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
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = tr.col;
      // Drawn in short runs of a few points, each run with the fade and width of its middle: looks the same, a few times fewer strokes.
      for (j = 1; j < pts.length; j += 3) {
        var e2 = Math.min(pts.length - 1, j + 2), mid = pts[Math.min(e2, j + 1)];
        var age = (now - mid[2]) / tr.life, born = Math.min(1, (now - mid[2]) / 500), al = tr.a * born * Math.pow(1 - age, 1.4);
        if (al < 0.01) continue;
        ctx.globalAlpha = al; ctx.lineWidth = tr.w * (1 + age * 3);
        ctx.beginPath(); ctx.moveTo(pts[j - 1][0], pts[j - 1][1] + age * 2);
        for (var q = j; q <= e2; q++) ctx.lineTo(pts[q][0], pts[q][1] + (now - pts[q][2]) / tr.life * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // smoke from the display team
    for (j = puffs.length - 1; j >= 0; j--) {
      var p = puffs[j], pa = (now - p.t) / 1000;
      if (pa > p.life) { puffs.splice(j, 1); continue; }
      p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000;
      var r = p.r0 + pa * p.grow, pal = p.a0 * Math.pow(1 - pa / p.life, 1.6);
      if (pal < 0.012) { puffs.splice(j, 1); continue; }   // faded to nothing: stop drawing it
      ctx.globalAlpha = pal;
      ctx.drawImage(p.img, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    for (i = actors.length - 1; i >= 0; i--) {
      var a = actors[i], k = (now - a.t0) / a.dur;
      if (k < 0) continue;
      if (k > 1.05) { if (a.trails) a.trails.forEach(function (t) { if (t.ref) t.ref.done = true; }); actors.splice(i, 1); if (!actors.length) schedule(); continue; }
      if (a.kind === "team") { team(a, k, now); continue; }
      if (a.kind === "loop") { loop(a, k, now); continue; }
      if (a.kind === "cross") { cross(a, k, now); continue; }
      if (a.kind === "escort") { escort(a, k, now); continue; }
      var span = W + a.len * 2, x = -a.len + span * k - (a.off || 0), y = a.y0 + a.dy * k;
      if (!a.ltr) x = W - x;
      var ang = Math.atan2(a.dy / a.dur, span / a.dur) * (a.ltr ? 1 : -1);
      var at = drawPlane(a, x, y, ang);
      lights(a, at, now);
      if (a.kind === "liner" && at) {
        // contrails from both engines, the far one a little fainter
        for (var e = 0; e < 2; e++) {
          if (!a.trails[e].ref) { a.trails[e].ref = { pts: [], life: 16000, w: Math.max(1, a.len / 110), a: a.n ? 0.38 - e * 0.08 : 0.66 - e * 0.12, col: a.n ? "rgba(190,205,235,1)" : "rgba(255,255,255,1)" }; trails.push(a.trails[e].ref); }
          // A point every 40 ms is plenty for a smooth line (and far fewer strokes to draw).
          var ep = at(a.p.m.eng[e]), tp = a.trails[e].ref.pts, lp = tp[tp.length - 1];
          if (ep && (!lp || now - lp[2] >= 40)) tp.push([ep[0], ep[1], now]); else if (ep && lp && tp.length > 1) { lp[0] = ep[0]; lp[1] = ep[1]; }
        }
      }
      if (a.kind === "fighter" && a.n && at) { var nz = at(a.p.m.eng[0]); if (nz) { ctx.fillStyle = "rgba(255,170,80,.75)"; ctx.beginPath(); ctx.arc(nz[0], nz[1], 2.2, 0, 7); ctx.fill(); } }
    }
    if (actors.length || puffs.length || trails.length) raf = requestAnimationFrame(frame);
  }

  // The display team: in formation with smoke on, then the bomb burst, each jet pulling up and away.
  var BURST = [-1.35, -0.95, -0.55, -2.15, -1.75, -1.15];   // climb-out directions (radians, screen up is negative)
  function team(a, k, now) {
    var s = a.scale, split = 0.55, span = W + 520 * s * 2, emit = now - a.last > 28;
    if (emit) a.last = now;
    var lead = -260 * s + span * Math.min(k, split);
    var sx = a.ltr ? lead : W - lead, sy = a.y0;
    for (var i = 0; i < TEAM.length; i++) {
      var m = TEAM[i], fx = m[0] * 185 * s * (a.ltr ? 1 : -1), fy = m[1] * 50 * s, x, y, ang;
      if (k <= split) { x = sx + fx; y = sy + fy; ang = 0; }
      else {
        // a smooth turn from level into the burst direction, then straight out
        var u = (k - split) / (1 - split), d = a.ltr ? BURST[i] : Math.PI - BURST[i], turn = Math.min(1, u * 2.2);
        var heading = (a.ltr ? 0 : Math.PI) + (d - (a.ltr ? 0 : Math.PI)) * (turn * turn * (3 - 2 * turn));
        var dist = u * span * 0.34;
        x = sx + fx + Math.cos(heading) * dist; y = sy + fy + Math.sin(heading) * dist;
        ang = heading - (a.ltr ? 0 : Math.PI);
      }
      var jet = a.jet, jw = 150 * s * 1.45, jh = jet && (jet.moon ? jet.moon.ready : jet.img.naturalWidth) ? jw * jet.m.h / jet.m.w : 0;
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

  // one jet of the team, smoke on: x, y and heading are worked out flying right, then mirrored
  function teamJet(a, i, x, y, h, emit, now, roll) {
    var s = a.scale, m = TEAM[i], X = a.ltr ? x : W - x, ang = a.ltr ? h : -h;
    var jet = a.jet, jw = 150 * s * 1.45, jh = jet && (jet.moon ? jet.moon.ready : jet.img.naturalWidth) ? jw * jet.m.h / jet.m.w : 0;
    ctx.save(); ctx.translate(X, y); ctx.rotate(ang); if (!a.ltr) ctx.scale(-1, 1);
    if (roll) ctx.scale(1, Math.cos(roll * Math.PI));
    if (jh) ctx.drawImage(jet.img, -jw / 2, -jh / 2, jw, jh); else ctx.drawImage(a.sp.jet, -110 * s, -40 * s, 220 * s, 80 * s);
    if (a.n) { ctx.fillStyle = "rgba(255,60,50,.95)"; ctx.beginPath(); ctx.arc(-jw * 0.12, jh * 0.3, 2, 0, 7); ctx.fill(); }
    ctx.restore();
    if (emit) {
      var back = 82 * s, tx = x - Math.cos(h) * back, ty = y - Math.sin(h) * back;
      puffs.push({ x: a.ltr ? tx : W - tx, y: ty + 2 * s, vx: (Math.random() - 0.5) * 6, vy: 1.5 + Math.random() * 3, t: now, life: 6 + Math.random() * 2,
        r0: 13 * s, grow: 16 * s + Math.random() * 4, a0: a.n ? 0.36 : 0.6, img: a.sp.puffs[m[2]] });
    }
  }
  // the loop: in level, a full loop as one rigid formation (upside down over the top), then out
  function loop(a, k, now) {
    var s = a.scale, R = a.R, C = 2 * Math.PI * R, d = k * a.total, x, y, h;
    var emit = now - a.last > 24; if (emit) a.last = now;
    if (d < a.L1) { x = a.x0 + d; y = a.y0; h = 0; }
    else if (d < a.L1 + C) { var th = (d - a.L1) / R; x = a.x0 + a.L1 + R * Math.sin(th); y = a.y0 - R + R * Math.cos(th); h = -th; }
    else { x = a.x0 + a.L1 + (d - a.L1 - C); y = a.y0; h = 0; }
    var c = Math.cos(h), sn = Math.sin(h);
    for (var i = 0; i < TEAM.length; i++) {
      var fx = TEAM[i][0] * 175 * s, fy = TEAM[i][1] * 52 * s;
      teamJet(a, i, x + fx * c - fy * sn, y + fx * sn + fy * c, h, emit && k > 0.02 && k < 0.98, now);
    }
  }
  // one of the synchro pair, flying right in its own frame (the other one is mirrored)
  function cross(a, k, now) {
    var s = a.scale, span = W + 440 * s, emit = now - a.last > 24; if (emit) a.last = now;
    var x = -220 * s + span * k, y = a.y0 + a.dy * k, h = Math.atan2(a.dy, span);
    // a quick roll as they pass each other
    var r = Math.max(0, 1 - Math.abs(k - 0.5) * 12);
    teamJet(a, a.i, x, y, h, emit && k > 0.02 && k < 0.98, now, r);
  }
  // the flypast: liner in the middle, a fighter tucked in on each side
  function escort(a, k, now) {
    var span = W + a.len * 2.4, x = -a.len * 1.2 + span * k, y = a.y0 + a.dy * k, ang = Math.atan2(a.dy, span) * (a.ltr ? 1 : -1), dir = a.ltr ? 1 : -1;
    var X = a.ltr ? x : W - x;
    var far = a.wing[0], near = a.wing[1];
    lights(far, drawPlane(far, X + far.ox * a.len * dir, y + far.oy * a.len, ang), now);
    lights(a.liner, drawPlane(a.liner, X, y, ang), now);
    lights(near, drawPlane(near, X + near.ox * a.len * dir, y + near.oy * a.len, ang), now);
  }

  function boot() { schedule(window.GP_AIRSHOW_FIRST != null ? window.GP_AIRSHOW_FIRST : 3000); }
  // call one up on demand: the app's "Show me" button (and tests): gpAirshow("liner" | "fighters" | "team" | "loop" | "escort")
  // (opts, for the link-preview card: place it exactly, e.g. { y0: 120, ltr: true })
  window.gpAirshow = function (kind, opts) {
    if (!cv || !cv.isConnected) mount(); var off = root.dataset.airshow, had = actors.length; root.dataset.airshow = "on"; next(kind || "team"); if (off === "off") root.dataset.airshow = off;
    if (opts) for (var i = had; i < actors.length; i++) for (var key in opts) actors[i][key] = opts[key];
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
