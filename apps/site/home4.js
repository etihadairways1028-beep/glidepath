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
    var shots = stage.querySelectorAll("#ap-pad-screen img"), cur = 0;
    if (!still && shots.length > 1) setInterval(function () {
      if (document.hidden) return;
      shots[cur].classList.remove("on"); cur = (cur + 1) % shots.length; shots[cur].classList.add("on");
    }, 4800);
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
  // The nav bar is the one piece of glass that bends what's behind it (Chrome and Edge).
  if (window.liquidGlass) window.liquidGlass.watch([[".g4 .nav", { bezel: 16, strength: 40, extra: "blur(14px) saturate(160%)" }], [".g4 .ap-chip", { bezel: 14, strength: 55, extra: "blur(3px) saturate(180%) brightness(1.05)" }], [".g4 .btn.glassbtn", { bezel: 14, strength: 45, extra: "blur(4px) saturate(170%) brightness(1.05)" }]]);
})();
