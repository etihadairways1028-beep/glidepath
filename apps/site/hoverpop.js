/* Hover pop for buttons (mouse and trackpad only): the glass swells like a drop of liquid, wobbles
   and settles much bigger and higher (about 30% for buttons, less for wide tiles), a band of light
   sweeps across it, two rings ripple out, and it breathes gently while the pointer stays, a ring of light ripples out from its edge, and when the
   pointer leaves it springs back. Uses the `scale` and `translate` properties (added on top of
   any magnetic pull), so stylesheet transforms on buttons don't block it. */
(function () {
  "use strict";
  // Any mouse or trackpad, including an iPad with a trackpad and touchscreen laptops (their main pointer
  // counts as touch, so "(pointer: fine)" alone missed them). Finger taps are left to the press effect.
  // No device sniffing: it reacts to any real mouse or trackpad pointer (finger taps are skipped in the
  // handlers), so it works on PCs, Macs, touchscreen laptops and an iPad with a trackpad alike.
  if (!window.matchMedia || !window.Element || !Element.prototype.animate) return;
  document.documentElement.setAttribute("data-hoverpop", "1");
  // Reduce Motion: still grows, smoothly, without the wobble, rings, shine and breathing.
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SEL = ".btn, .chip, .chip-btn, .round, .round-lg, .v2-pill, .theme-btn, .seg button, .ts-chip, .radar-btn, .nav .signin, .cta a, .try-start, .launch-app, .more-tile, .tabbar .tab, .ap-tab, button, [role=button], a.tab";
  var held = new WeakMap();
  // How far it grows. On the website: a lot (30% for buttons). In the app, where buttons sit close together
  // in panels and lists, a gentle lift (8%). Wide tiles grow less so they don't cover their neighbours.
  var inApp = /\/app(\/|$)/.test(location.pathname) || !!document.getElementById("root");
  function lift(el) {
    var w = el.getBoundingClientRect().width;
    var g = inApp ? (w < 160 ? 0.08 : w < 280 ? 0.06 : w < 420 ? 0.04 : 0.025)
                  : (w < 160 ? 0.3 : w < 280 ? 0.22 : w < 420 ? 0.13 : 0.08);
    return { g: g, scale: String(1 + g), translate: "0 " + (-Math.round((inApp ? 2 : 4) + g * 30)) + "px" };
  }
  function sc(g, x, y) { return (1 + g * x).toFixed(3) + " " + (1 + g * y).toFixed(3); }

  function enter(el) {
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    var prev = held.get(el); if (prev) prev.list.forEach(function (x) { x.cancel(); });
    var L = lift(el), g = L.g;
    var z = el.style.zIndex; el.style.zIndex = "5";
    if (calm) {
      var c1 = el.animate([{ scale: "1" }, { scale: L.scale }], { duration: 220, easing: "ease-out", fill: "forwards" });
      var c2 = el.animate([{ translate: "0 0" }, { translate: L.translate }], { duration: 220, easing: "ease-out", fill: "forwards", composite: "add" });
      held.set(el, { list: [c1, c2], L: L, z: z });
      return;
    }
    // swell past the mark, squash, stretch, settle big
    var a = el.animate([
      { scale: "1 1" },
      { scale: sc(g, 1.9, 0.6), offset: 0.22 },
      { scale: sc(g, 0.55, 1.6), offset: 0.44 },
      { scale: sc(g, 1.3, 0.85), offset: 0.64 },
      { scale: sc(g, 0.92, 1.08), offset: 0.82 },
      { scale: L.scale },
    ], { duration: 720, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" });
    var t = el.animate([{ translate: "0 0" }, { translate: "0 " + (parseInt(L.translate.split(" ")[1], 10) * 1.6) + "px", offset: 0.4 }, { translate: L.translate }],
      { duration: 720, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards", composite: "add" });
    // then a slow breathing pulse for as long as the pointer stays
    var br = el.animate([{ scale: "1" }, { scale: "1.035" }], { duration: 1100, delay: 720, iterations: Infinity, direction: "alternate", easing: "ease-in-out", composite: "add" });
    held.set(el, { list: [a, t, br], L: L, z: z });
    shine(el);
    // a ring of light ripples out from the glass edge
    try {
      el.animate([
        { outline: "3px solid rgba(255,255,255,.75)", outlineOffset: "0px" },
        { outline: "2px solid rgba(255,255,255,0)", outlineOffset: "26px" },
      ], { duration: 820, easing: "cubic-bezier(.2,.8,.3,1)" });
      el.animate([
        { outline: "2px solid rgba(120,165,255,.7)", outlineOffset: "0px" },
        { outline: "2px solid rgba(120,165,255,0)", outlineOffset: "38px" },
      ], { duration: 1000, delay: 160, easing: "cubic-bezier(.2,.8,.3,1)" });
    } catch (e) { /* older browsers: no ring */ }
  }
  // a band of light sweeps across the glass
  function shine(el) {
    try {
      var cs = getComputedStyle(el);
      if (cs.position === "static") el.style.position = "relative";
      var box = document.createElement("span"), band = document.createElement("span");
      box.setAttribute("aria-hidden", "true");
      box.style.cssText = "position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none;z-index:2";
      band.style.cssText = "position:absolute;top:-20%;bottom:-20%;left:0;width:60%;background:linear-gradient(105deg,transparent,rgba(255,255,255,.55) 50%,transparent);mix-blend-mode:soft-light;filter:blur(2px)";
      box.appendChild(band); el.appendChild(box);
      var an = band.animate([{ transform: "translateX(-120%) skewX(-12deg)" }, { transform: "translateX(260%) skewX(-12deg)" }], { duration: 760, easing: "cubic-bezier(.4,0,.2,1)" });
      an.onfinish = an.oncancel = function () { box.remove(); };
    } catch (e) { /* no shine */ }
  }
  function leave(el) {
    var prev = held.get(el); if (!prev) return;
    var now = getComputedStyle(el).scale, L = prev.L;
    prev.list.forEach(function (x) { x.cancel(); });
    held.delete(el);
    var from = now && now !== "none" ? now : L.scale;
    var back = calm ? el.animate([{ scale: from }, { scale: "1 1" }], { duration: 200, easing: "ease-out" }) : el.animate([
      { scale: from },
      { scale: ".9 1.08", offset: 0.4 },
      { scale: "1.04 .98", offset: 0.7 },
      { scale: "1 1" },
    ], { duration: 520, easing: "cubic-bezier(.3,.7,.4,1)" });
    el.animate([{ translate: L.translate }, { translate: "0 0" }], { duration: 420, easing: "cubic-bezier(.3,1.5,.4,1)", composite: "add" });
    back.onfinish = back.oncancel = function () { if (!held.has(el)) el.style.zIndex = prev.z; };
  }
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType === "touch") return;
    var el = e.target && e.target.closest && e.target.closest(SEL);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    enter(el);
  }, { passive: true });
  document.addEventListener("pointerout", function (e) {
    if (e.pointerType === "touch") return;
    var el = e.target && e.target.closest && e.target.closest(SEL);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    leave(el);
  }, { passive: true });
})();
