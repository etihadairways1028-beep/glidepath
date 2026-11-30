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
  // The nav bar is the one piece of glass that bends what's behind it (Chrome and Edge).
  if (window.liquidGlass) window.liquidGlass.watch([[".g4 .nav", { bezel: 16, strength: 40, extra: "blur(14px) saturate(160%)" }]]);
})();
