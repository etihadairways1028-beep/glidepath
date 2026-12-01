/* Hover pop for buttons (mouse and trackpad only): the glass swells like a drop of liquid, wobbles
   and settles a little bigger and higher, a ring of light ripples out from its edge, and when the
   pointer leaves it springs back. Uses the `scale` and `translate` properties (added on top of
   any magnetic pull), so stylesheet transforms on buttons don't block it. */
(function () {
  "use strict";
  if (!window.matchMedia || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var SEL = ".btn, .chip, .v2-pill, .theme-btn, .seg button, .ts-chip, .radar-btn, .nav .signin, .cta a, .try-start, .launch-app, .more-tile";
  var LIFT = { scale: "1.07", translate: "0 -2px" };
  var held = new WeakMap();

  function enter(el) {
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    var prev = held.get(el); if (prev) prev.forEach(function (x) { x.cancel(); });
    var a = el.animate([
      { scale: "1 1" },
      { scale: "1.13 .9", offset: 0.26 },
      { scale: ".97 1.09", offset: 0.5 },
      { scale: "1.09 .99", offset: 0.72 },
      { scale: LIFT.scale },
    ], { duration: 640, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" });
    var t = el.animate([{ translate: "0 0" }, { translate: "0 -3px", offset: 0.5 }, { translate: LIFT.translate }],
      { duration: 640, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards", composite: "add" });
    held.set(el, [a, t]);
    // a ring of light ripples out from the glass edge
    try {
      el.animate([
        { outline: "2px solid rgba(255,255,255,.6)", outlineOffset: "0px" },
        { outline: "2px solid rgba(255,255,255,0)", outlineOffset: "13px" },
      ], { duration: 720, easing: "cubic-bezier(.2,.8,.3,1)" });
    } catch (e) { /* older browsers: no ring */ }
  }
  function leave(el) {
    var prev = held.get(el); if (!prev) return;
    var now = getComputedStyle(el).scale;
    prev.forEach(function (x) { x.cancel(); });
    held.delete(el);
    el.animate([
      { scale: now && now !== "none" ? now : LIFT.scale },
      { scale: ".96 1.03", offset: 0.42 },
      { scale: "1.015 .995", offset: 0.72 },
      { scale: "1 1" },
    ], { duration: 480, easing: "cubic-bezier(.3,.7,.4,1)" });
    el.animate([{ translate: LIFT.translate }, { translate: "0 0" }], { duration: 380, easing: "cubic-bezier(.3,1.4,.4,1)", composite: "add" });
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
