/* Website: the nav turns solid once you scroll, the hero film pauses when it's off screen
   (or with Reduce Motion on), and the product shot settles flat as it comes into view. */
(function () {
  "use strict";
  var nav = document.querySelector(".nav-wrap");
  var onScroll = function () { if (nav) nav.classList.toggle("solid", scrollY > 24); };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  var film = document.querySelector(".hero-film");
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (film) {
    if (still) { film.removeAttribute("autoplay"); film.pause(); }
    else if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) { if (e[0].isIntersecting) film.play().catch(function () {}); else film.pause(); }, { threshold: 0.05 }).observe(film);
    }
  }
  var show = document.querySelector(".showcase");
  if (show && "IntersectionObserver" in window) {
    new IntersectionObserver(function (e, o) { if (e[0].isIntersecting) { show.classList.add("in"); o.disconnect(); } }, { threshold: 0.35 }).observe(show);
  }
})();

/* Liquid glass: the lens that bends what's behind (Chrome and Edge, liquid.js), and on a mouse
   or trackpad a gentle tilt with a glare that follows the pointer across the cards. */
(function () {
  "use strict";
  var go = function () {
    if (window.liquidGlass) {
      window.liquidGlass.watch([
        [".g5 .nav", { bezel: 20, strength: 64, extra: "blur(2px) saturate(190%) brightness(1.08)" }],
        [".g5 :is(.gp-btn:not(.primary), .theme-btn, .menu-btn, .hero-eyebrow, .netlive .nl-item)", { bezel: 18, strength: 60, extra: "blur(1px) saturate(190%) brightness(1.1)" }],
      ]);
      if (matchMedia("(hover: hover) and (pointer: fine)").matches) window.liquidGlass.watch([
        [".g5 :is(.ogrid article, .cgrid article, .steps li, .price-card, .doc-links a)", { bezel: 26, strength: 70, extra: "blur(6px) saturate(160%) brightness(1.05)" }],
      ]);
    }
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll(".g5 :is(.ogrid article, .cgrid article, .steps li, .price-card, .cvr, .doc-links a)").forEach(function (el) {
      el.classList.add("lg-tilt");
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        el.style.setProperty("--mx", x + "px"); el.style.setProperty("--my", y + "px");
        el.style.setProperty("--ry", ((x / r.width - 0.5) * 6).toFixed(2) + "deg"); el.style.setProperty("--rx", ((0.5 - y / r.height) * 6).toFixed(2) + "deg");
      });
      el.addEventListener("pointerleave", function () { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
    });
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", go); else go();
})();

/* Moving hero: load the recorded loop only when the frame is on screen (and not with Reduce Motion). */
(function () {
  "use strict";
  var v = document.querySelector(".frame-film");
  if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  var loaded = false;
  new IntersectionObserver(function (e) {
    if (e[0].isIntersecting) {
      if (!loaded) {
        loaded = true;
        [["webm", "video/webm"], ["mp4", "video/mp4"]].forEach(function (k) { var s = document.createElement("source"); s.src = v.dataset["src" + k[0][0].toUpperCase() + k[0].slice(1)]; s.type = k[1]; v.appendChild(s); });
        v.addEventListener("playing", function () { v.classList.add("on"); }, { once: true });
        v.load();
      }
      v.play().catch(function () {});
    } else v.pause();
  }, { threshold: 0.2 }).observe(v);
})();

/* Scroll story: the pinned frame shows the chapter you're reading. */
(function () {
  "use strict";
  var steps = document.querySelectorAll(".story-step"), imgs = document.querySelectorAll(".story-frame img"), dots = document.querySelectorAll(".story-dots i");
  if (!steps.length || !("IntersectionObserver" in window)) { steps.forEach(function (s) { s.classList.add("on"); }); return; }
  var show = function (i) {
    steps.forEach(function (s) { s.classList.toggle("on", s.dataset.i === String(i)); });
    imgs.forEach(function (m) { m.classList.toggle("on", m.dataset.i === String(i)); });
    dots.forEach(function (d, k) { d.classList.toggle("on", k === +i); });
  };
  var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) show(e.target.dataset.i); }); }, { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach(function (s) { io.observe(s); });
  show(0);
})();

/* Right now: real numbers from VATSIM and IVAO. The section stays hidden unless a network answers. */
(function () {
  "use strict";
  var sec = document.getElementById("now");
  if (!sec) return;
  var set = function (id, v) { var n = document.getElementById(id); if (n) n.textContent = Number(v).toLocaleString("en-US"); };
  var load = function () {
    fetch("https://data.vatsim.net/v3/vatsim-data.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (v) {
      var pilots = v.pilots || [];
      set("now-vp", pilots.length);
      set("now-vc", (v.controllers || []).filter(function (c) { return c.facility > 0; }).length);
      var n = {};
      pilots.forEach(function (p) { var fp = p.flight_plan; if (!fp) return; [fp.departure, fp.arrival].forEach(function (a) { if (a) n[a] = (n[a] || 0) + 1; }); });
      var top = Object.keys(n).map(function (k) { return [k, n[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
      var list = document.getElementById("now-list");
      if (list && top.length) {
        list.innerHTML = "";
        top.forEach(function (t) { var li = document.createElement("li"); var max = top[0][1]; li.innerHTML = "<b></b><i></i><span></span>"; li.querySelector("b").textContent = t[0]; li.querySelector("i").style.width = (t[1] / max * 100).toFixed(1) + "%"; li.querySelector("span").textContent = t[1]; list.appendChild(li); });
        document.getElementById("now-busy").hidden = false;
      }
      sec.hidden = false;
    }).catch(function () { document.querySelectorAll('.now-stat[data-net="vatsim"]').forEach(function (e) { if (e.querySelector("b").textContent === "…") e.hidden = true; }); });
    fetch("https://api.ivao.aero/v2/tracker/whazzup", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (i) {
      set("now-ip", ((i.clients && i.clients.pilots) || []).length);
      set("now-ic", ((i.clients && i.clients.atcs) || []).length);
      sec.hidden = false;
    }).catch(function () { document.querySelectorAll('.now-stat[data-net="ivao"]').forEach(function (e) { if (e.querySelector("b").textContent === "…") e.hidden = true; }); });
  };
  load(); setInterval(load, 60000);
})();
