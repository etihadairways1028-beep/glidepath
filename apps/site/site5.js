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
