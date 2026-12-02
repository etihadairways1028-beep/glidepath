/* Hover pop for buttons (mouse and trackpad only): the glass swells like a drop of liquid, wobbles
   and settles well bigger and higher (about a fifth bigger for buttons, less for wide tiles), a ring of light ripples out from its edge, and when the
   pointer leaves it springs back. Uses the `scale` and `translate` properties (added on top of
   any magnetic pull), so stylesheet transforms on buttons don't block it. */
(function () {
  "use strict";
  if (!window.matchMedia || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var SEL = ".btn, .chip, .v2-pill, .theme-btn, .seg button, .ts-chip, .radar-btn, .nav .signin, .cta a, .try-start, .launch-app, .more-tile";
  var held = new WeakMap();
  // how far it grows: a lot for buttons, less for wide tiles so they don't cover their neighbours
  function lift(el) {
    var w = el.getBoundingClientRect().width, g = w < 160 ? 0.22 : w < 280 ? 0.16 : 0.09;
    return { g: g, scale: String(1 + g), translate: "0 " + (-Math.round(4 + g * 30)) + "px" };
  }
  function sc(g, x, y) { return (1 + g * x).toFixed(3) + " " + (1 + g * y).toFixed(3); }

  function enter(el) {
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    var prev = held.get(el); if (prev) prev.list.forEach(function (x) { x.cancel(); });
    var L = lift(el), g = L.g;
    var z = el.style.zIndex; el.style.zIndex = "5";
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
    held.set(el, { list: [a, t], L: L, z: z });
    // a ring of light ripples out from the glass edge
    try {
      el.animate([
        { outline: "3px solid rgba(255,255,255,.75)", outlineOffset: "0px" },
        { outline: "2px solid rgba(255,255,255,0)", outlineOffset: "26px" },
      ], { duration: 820, easing: "cubic-bezier(.2,.8,.3,1)" });
    } catch (e) { /* older browsers: no ring */ }
  }
  function leave(el) {
    var prev = held.get(el); if (!prev) return;
    var now = getComputedStyle(el).scale, L = prev.L;
    prev.list.forEach(function (x) { x.cancel(); });
    held.delete(el);
    var back = el.animate([
      { scale: now && now !== "none" ? now : L.scale },
      { scale: ".9 1.08", offset: 0.4 },
      { scale: "1.04 .98", offset: 0.7 },
      { scale: "1 1" },
    ], { duration: 520, easing: "cubic-bezier(.3,.7,.4,1)" });
    el.animate([{ translate: L.translate }, { translate: "0 0" }], { duration: 420, easing: "cubic-bezier(.3,1.5,.4,1)", composite: "add" });
    back.onfinish = back.oncancel = function () { if (!held.has(el)) el.style.zIndex = prev.z; };
  }
  document.addEventListener("pointerover", function (e) {
    var el = e.target && e.target.closest && e.target.closest(SEL);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    enter(el);
  }, { passive: true });
  document.addEventListener("pointerout", function (e) {
    var el = e.target && e.target.closest && e.target.closest(SEL);
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    leave(el);
  }, { passive: true });
})();
