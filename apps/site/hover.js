/* Hover effects (mouse and trackpad only): a liquid glass pill that slides between
   nav links, 3D tilt with a moving glare on cards and screenshots, a shine that sweeps
   across buttons, the hero devices leaning toward the pointer. Nothing here runs on
   touch screens or with "reduce motion" on. */
(function () {
  "use strict";
  if (!(matchMedia("(any-hover: hover)").matches || matchMedia("(any-pointer: fine)").matches) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.documentElement.classList.add("hv");

  // 1. Nav: one glass pill that stretches and slides to whichever link you're over.
  var links = document.querySelector(".g4 .nav .links");
  if (links) {
    var pill = document.createElement("i"); pill.className = "hv-pill"; pill.setAttribute("aria-hidden", "true");
    links.appendChild(pill);
    var place = function (a) {
      var r = a.getBoundingClientRect(), p = links.getBoundingClientRect();
      pill.style.width = r.width + 20 + "px"; pill.style.transform = "translate(" + (r.left - p.left - 10) + "px, -50%)";
    };
    links.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("pointerenter", function () {
        if (!links.classList.contains("hv-on")) { pill.style.transition = "none"; place(a); pill.offsetWidth; pill.style.transition = ""; }
        links.classList.add("hv-on"); place(a);
      });
    });
    links.addEventListener("pointerleave", function () { links.classList.remove("hv-on"); });
  }

  // 2. Cards and screenshots: tilt toward the pointer, glare follows it, the pane lifts.
  var TILT = ".g4 :is(.transcript, .ticks, .nots, .steps > li, .dl, .faq-list details, .share figure.plain, .row-text, .pad, .works, .topic, .contact, .box, .gmsg)";
  document.querySelectorAll(TILT).forEach(function (el) {
    var max = el.matches(".pad") ? 9 : el.matches(".dl, .faq-list details, .works") ? 3 : 7;
    var glare = document.createElement("span"); glare.className = "hv-glare"; glare.setAttribute("aria-hidden", "true");
    el.appendChild(glare);
    el.addEventListener("pointerenter", function () { el.classList.add("hv-in"); });
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.style.setProperty("--hx", (px * 100).toFixed(1) + "%"); el.style.setProperty("--hy", (py * 100).toFixed(1) + "%");
      el.style.setProperty("--ty", ((px - 0.5) * max * 2).toFixed(2) + "deg"); el.style.setProperty("--tx", ((0.5 - py) * max * 2).toFixed(2) + "deg");
    });
    el.addEventListener("pointerleave", function () { el.classList.remove("hv-in"); el.style.setProperty("--tx", "0deg"); el.style.setProperty("--ty", "0deg"); });
  });

  // 3. Buttons: a shine runs across the glass every time you arrive.
  document.querySelectorAll(".g4 :is(.btn, .theme-btn)").forEach(function (b) {
    b.addEventListener("pointerenter", function () {
      b.classList.remove("hv-shine"); void b.offsetWidth; b.classList.add("hv-shine");
    });
  });

  // Sub-pages (features, support, privacy): the same refracting glass as the home page.
  if (document.body.classList.contains("sub4")) {
    var lens = function () {
      if (!window.liquidGlass) return;
      window.liquidGlass.watch([
        [".g4 .nav", { bezel: 20, strength: 64, extra: "blur(1px) saturate(190%) brightness(1.08)" }],
        [".g4 :is(.btn:not(.primary), .theme-btn)", { bezel: 18, strength: 60, extra: "blur(0.6px) saturate(190%) brightness(1.1)" }],
        [".g4 :is(.topic, .contact, .box)", { bezel: 24, strength: 64, extra: "blur(10px) saturate(160%) brightness(1.05)" }],
      ]);
    };
    if (document.readyState === "complete") lens(); else addEventListener("load", lens);
  }

  // 4. Hero devices: hovering one brings it forward.
  document.querySelectorAll(".g4 :is(.ap-pad, .ap-phone, .ap-chip)").forEach(function (d) {
    d.addEventListener("pointerenter", function () { d.classList.add("hv-up"); });
    d.addEventListener("pointerleave", function () { d.classList.remove("hv-up"); });
  });
})();
