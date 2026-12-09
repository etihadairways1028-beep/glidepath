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
