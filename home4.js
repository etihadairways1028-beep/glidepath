/* Home page: the demo flight inside the iPad (loaded only when asked), and the version number. */
(function () {
  "use strict";
  var btn = document.getElementById("try-start"), scr = document.getElementById("try-screen");
  if (btn && scr) {
    var fit = function () { scr.style.setProperty("--k", String(scr.clientWidth / 1180)); };
    btn.addEventListener("click", function () {
      var f = document.createElement("iframe");
      f.src = "app/?demo=1"; f.title = "Glidepath demo flight"; f.setAttribute("allow", "fullscreen");
      var img = scr.querySelector("img"); if (img) img.remove();
      scr.appendChild(f); btn.remove(); fit();
    });
    fit(); window.addEventListener("resize", fit);
  }
  // Hero devices: the iPad cycles through three real screens, the stage leans a little toward the pointer.
  var stage = document.getElementById("ap-stage");
  if (stage) {
    var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The screens are real app screenshots (demo flight). Tap a tab in either device's tab bar and
    // that screen shows, like the app; until someone taps, the iPad tours a few screens by itself.
    var TABS = {
      ipad: { y: 90.98, h: 6.59, w: 9.78, x: { home: 15.76, map: 25.54, flight: 35.33, remote: 45.11, charts: 64.67, more: 74.45 } },
      phone: { y: 91.23, h: 6.4, w: 12.96, x: { home: 4.62, map: 17.58, flight: 30.55, remote: 43.51, more: 82.42 } },
    };
    var NAMES = { home: "Home", map: "Map", flight: "Flight", remote: "Remote", charts: "Charts", more: "More" };
    var touched = false, hint = document.getElementById("ap-hint");
    function show(box, dev, k) {
      var cur = box.querySelector("img.on");
      if (cur && cur.dataset.k === k) return;
      var img = box.querySelector('img[data-k="' + k + '"]');
      if (!img) {
        img = document.createElement("img");
        img.dataset.k = k; img.alt = "Glidepath on an " + (dev === "ipad" ? "iPad" : "iPhone") + ": the " + NAMES[k] + " screen";
        img.width = dev === "ipad" ? 1600 : 640; img.height = dev === "ipad" ? 1112 : 1385; img.decoding = "async";
        img.src = "assets/shots/hero/" + dev + "-" + k + ".webp";
        box.insertBefore(img, box.querySelector(".ap-tabs"));
      }
      var go = function () { if (cur) cur.classList.remove("on"); img.classList.add("on"); };
      if (img.complete) go(); else img.addEventListener("load", go, { once: true });
      box.querySelectorAll(".ap-tab").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.k === k)); });
    }
    document.querySelectorAll(".ap-live").forEach(function (box) {
      var dev = box.dataset.dev, t = TABS[dev];
      var bar = document.createElement("div"); bar.className = "ap-tabs"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", (dev === "ipad" ? "iPad" : "iPhone") + " screens");
      Object.keys(t.x).forEach(function (k) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "ap-tab"; b.dataset.k = k;
        b.setAttribute("aria-label", "Show the " + NAMES[k] + " screen"); b.setAttribute("aria-pressed", "false");
        b.style.left = t.x[k] + "%"; b.style.top = t.y + "%"; b.style.width = t.w + "%"; b.style.height = t.h + "%";
        b.addEventListener("click", function () { touched = true; stage.classList.add("touched"); if (hint) hint.classList.add("done"); show(box, dev, k); });
        bar.appendChild(b);
      });
      box.appendChild(bar);
      var first = box.querySelector("img.on"); if (first) bar.querySelector('[data-k="' + first.dataset.k + '"]').setAttribute("aria-pressed", "true");
    });
    var pad = document.getElementById("ap-pad-screen"), tour = ["home", "map", "flight", "copilot", "remote"], ti = 0;
    if (!still && pad) setInterval(function () {
      if (touched || document.hidden) return;
      ti = (ti + 1) % tour.length; show(pad, "ipad", tour[ti]);
    }, 5200);
    if (!still && matchMedia("(pointer: fine)").matches) {
      var hero = stage.closest("section") || document.body, raf = 0;
      hero.addEventListener("pointermove", function (e) {
        if (raf) return;
        raf = requestAnimationFrame(function () {
          raf = 0;
          var x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
          stage.style.setProperty("--ry", (x * 7).toFixed(2) + "deg");
          stage.style.setProperty("--rx", (-y * 5).toFixed(2) + "deg");
        });
      });
      hero.addEventListener("pointerleave", function () { stage.style.setProperty("--ry", "0deg"); stage.style.setProperty("--rx", "0deg"); });
    }
  }
  // stagger the glass items so they arrive one after another
  document.querySelectorAll(".ticks, .nots, .steps, .transcript ol, .faq-list").forEach(function (list) { Array.prototype.forEach.call(list.children, function (li, i) { li.style.setProperty("--i", String(Math.min(i, 10))); }); });
  // Liquid hover: the light in each pane follows the pointer, panes lean a touch, buttons pull toward it.
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var PANES = ".transcript, .ticks, .nots, .steps li, .dl, .faq-list details, .share figure.plain, .row-text, .btn, .theme-btn";
    var TILT = ".steps li, .ticks, .nots, .share figure.plain, .row-text";
    document.querySelectorAll(PANES).forEach(function (el) {
      var tilt = el.matches(TILT), mag = el.matches(".btn, .theme-btn");
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        el.style.setProperty("--mx", x + "px"); el.style.setProperty("--my", y + "px");
        if (tilt) { el.style.setProperty("--ry", ((x / r.width - 0.5) * 5).toFixed(2) + "deg"); el.style.setProperty("--rx", ((0.5 - y / r.height) * 5).toFixed(2) + "deg"); }
        if (mag) el.style.translate = ((x - r.width / 2) * 0.15).toFixed(1) + "px " + ((y - r.height / 2) * 0.22).toFixed(1) + "px";
      });
      el.addEventListener("pointerleave", function () { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); el.style.translate = ""; });
    });
  }
  // The nav bar is the one piece of glass that bends what's behind it (Chrome and Edge).
  if (window.liquidGlass) window.liquidGlass.watch([[".g4 .nav", { bezel: 20, strength: 64, extra: "blur(1px) saturate(190%) brightness(1.08)" }], [".g4 .ap-chip", { bezel: 14, strength: 55, extra: "blur(3px) saturate(180%) brightness(1.05)" }], [".g4 :is(.btn:not(.primary), .theme-btn, .try-start, .works)", { bezel: 18, strength: 60, extra: "blur(0.6px) saturate(190%) brightness(1.1)" }]]);
  if (window.liquidGlass && matchMedia("(hover: hover) and (pointer: fine)").matches) window.liquidGlass.watch([[".g4 :is(.transcript, .ticks, .nots, .steps li, .dl, .faq-list details, .share figure.plain, .row-text)", { bezel: 26, strength: 70, extra: "blur(8px) saturate(150%) brightness(1.04)" }]]);
})();
