/* ==========================================================================
   Heritage Housing Projects — seasonal overlay
   Falling snow, string lights, a Santa hat on the logo, and hero sparkle.

   TO TURN IT OFF after the holidays, change the flag below to false — that is
   the single switch. Everything is created here, so the markup is untouched.

   No external images, libraries or fonts: one canvas, a few DOM nodes, CSS.
   ========================================================================== */
(function () {
  "use strict";

  var ENABLE_CHRISTMAS_EFFECTS = true;
  if (!ENABLE_CHRISTMAS_EFFECTS) return;

  var reduceMotion = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── Snow ─────────────────────────────────────────────────────────────── */
  function initSnow() {
    if (reduceMotion) return;              // accessibility: no animation at all

    var canvas = document.createElement("canvas");
    canvas.className = "xmas-snow";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998;";
    document.body.appendChild(canvas);

    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var dpr = 1;
    var w = 0;
    var h = 0;
    var flakes = [];

    function flakeCount() {
      /* Fewer flakes on small screens, so a phone does not burn CPU. */
      var n = Math.round((w * h) / 14000);
      if (w < 640) n = Math.min(n, 45);
      else if (w < 1100) n = Math.min(n, 90);
      else n = Math.min(n, 150);
      return Math.max(20, n);
    }

    function makeFlake() {
      return {
        x: Math.random() * w,
        y: Math.random() * h - h,
        r: 1 + Math.random() * 4,                    // 1px - 5px
        speed: 0.35 + Math.random() * 0.9,           // px per frame-ish
        swayAmp: 0.4 + Math.random() * 1.4,          // horizontal drift
        swayFreq: 0.008 + Math.random() * 0.018,
        phase: Math.random() * Math.PI * 2,
        opacity: 0.25 + Math.random() * 0.55,
        spin: (Math.random() - 0.5) * 0.02,
        angle: Math.random() * Math.PI * 2
      };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var wanted = flakeCount();
      if (flakes.length > wanted) flakes.length = wanted;
      while (flakes.length < wanted) flakes.push(makeFlake());
    }

    var last = 0;
    function frame(now) {
      /* Normalise the step so the motion is the same on 60Hz and 144Hz. */
      var dt = last ? Math.min(now - last, 50) : 16;
      last = now;
      var k = dt / 16;

      ctx.clearRect(0, 0, w, h);

      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];

        f.y += f.speed * k;
        f.phase += f.swayFreq * k;
        f.angle += f.spin * k;
        f.x += Math.sin(f.phase) * f.swayAmp * k;

        /* Wrap, so snow never runs out and never needs topping up. */
        if (f.y - f.r > h) {
          f.y = -f.r - Math.random() * 40;
          f.x = Math.random() * w;
        }
        if (f.x < -10) f.x = w + 10;
        if (f.x > w + 10) f.x = -10;

        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.globalAlpha = f.opacity;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, f.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      window.requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    window.requestAnimationFrame(frame);
  }

  /* ── String lights ────────────────────────────────────────────────────── */
  function initLights() {
    var bar = document.createElement("div");
    bar.className = "xmas-lights";
    bar.setAttribute("aria-hidden", "true");

    var colours = ["#ff3b3b", "#22c55e", "#ffd166", "#3b82f6", "#e879f9"];
    var count = 26;
    for (var i = 0; i < count; i++) {
      var bulb = document.createElement("span");
      bulb.className = "xmas-bulb";
      bulb.style.color = colours[i % colours.length];
      bulb.style.animationDelay = (i * 0.13) + "s";
      bulb.style.animationDuration = (2.2 + (i % 5) * 0.25) + "s";
      bar.appendChild(bulb);
    }
    document.body.appendChild(bar);
  }

  /* ── Santa hat on the navbar logo ─────────────────────────────────────── */
  function initHat() {
    var brand = document.querySelector(".site-header .brand");
    if (!brand) return;

    var wrap = document.createElement("span");
    wrap.setAttribute("aria-hidden", "true");
    wrap.className = "xmas-hat";
    wrap.innerHTML =
      '<svg viewBox="0 0 64 48" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M8 38 C14 12, 44 2, 58 26 L58 30 C44 22, 22 28, 12 40 Z" fill="#c1121f"/>' +
      '<path d="M8 38 C10 44, 18 46, 22 42 L18 34 Z" fill="#a10e19"/>' +
      '<ellipse cx="11" cy="41" rx="9" ry="4" fill="#fff"/>' +
      '<circle cx="57" cy="27" r="4.5" fill="#fff"/>' +
      "</svg>";
    brand.appendChild(wrap);
  }

  /* ── Hero sparkle ─────────────────────────────────────────────────────── */
  function initHero() {
    var hero = document.querySelector(".hero");
    if (!hero) return;

    hero.classList.add("xmas-hero-on");

    var layer = document.createElement("div");
    layer.className = "xmas-hero-sparkle";
    layer.setAttribute("aria-hidden", "true");

    var sparks = 18;
    for (var i = 0; i < sparks; i++) {
      var s = document.createElement("i");
      s.style.left = (Math.random() * 100).toFixed(2) + "%";
      s.style.top = (Math.random() * 100).toFixed(2) + "%";
      s.style.animationDelay = (Math.random() * 4).toFixed(2) + "s";
      s.style.animationDuration = (2.6 + Math.random() * 2.4).toFixed(2) + "s";
      layer.appendChild(s);
    }

    /* Behind the content, so the headline is never covered. */
    hero.insertBefore(layer, hero.firstChild);
  }

  function init() {
    initSnow();
    initLights();
    initHat();
    initHero();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
