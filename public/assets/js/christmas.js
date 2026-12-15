/* ==========================================================================
   Heritage Housing Projects — seasonal overlay

   Falling snow, string lights on the header, a Santa hat on the logo and a
   light sparkle on the hero. No background scene: every page keeps its own
   colours, photographs and layout.

   TO TURN IT OFF after the holidays, set the flags below. Everything is
   created here, so the markup is untouched.

   No external images, libraries or fonts: one canvas, inline SVG and CSS.
   ========================================================================== */
(function () {
  "use strict";

  /* ── Switches ─────────────────────────────────────────────────────────── */
  var ENABLE_CHRISTMAS_SNOW = true;
  var ENABLE_CHRISTMAS_LIGHTS = true;
  var ENABLE_CHRISTMAS_HAT = true;
  var ENABLE_CHRISTMAS_HERO_SPARKLE = true;

  if (!ENABLE_CHRISTMAS_SNOW && !ENABLE_CHRISTMAS_LIGHTS &&
      !ENABLE_CHRISTMAS_HAT && !ENABLE_CHRISTMAS_HERO_SPARKLE) return;

  var reduceMotion = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── Snow ─────────────────────────────────────────────────────────────── */
  function initSnow() {
    if (!ENABLE_CHRISTMAS_SNOW) return;
    if (reduceMotion) return;              // accessibility: no animation at all

    var canvas = document.createElement("canvas");
    canvas.className = "xmas-snow";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.position = "fixed";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "9998";
    document.body.appendChild(canvas);

    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var dpr = 1, w = 0, h = 0, flakes = [];

    function flakeCount() {
      var n = Math.round((w * h) / 14000);
      if (w < 640) n = Math.min(n, 45);
      else if (w < 1100) n = Math.min(n, 90);
      else n = Math.min(n, 150);
      return Math.max(20, n);
    }

    function makeFlake() {
      return {
        x: Math.random() * w, y: Math.random() * h - h,
        r: 1 + Math.random() * 4,
        speed: 0.35 + Math.random() * 0.9,
        swayAmp: 0.4 + Math.random() * 1.4,
        swayFreq: 0.008 + Math.random() * 0.018,
        phase: Math.random() * Math.PI * 2,
        opacity: 0.25 + Math.random() * 0.55,
        spin: (Math.random() - 0.5) * 0.02,
        angle: Math.random() * Math.PI * 2
      };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var wanted = flakeCount();
      if (flakes.length > wanted) flakes.length = wanted;
      while (flakes.length < wanted) flakes.push(makeFlake());
    }

    var last = 0;
    function frame(now) {
      var dt = last ? Math.min(now - last, 50) : 16;
      last = now;
      var k = dt / 16;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < flakes.length; i++) {
        var fl = flakes[i];
        fl.y += fl.speed * k;
        fl.phase += fl.swayFreq * k;
        fl.angle += fl.spin * k;
        fl.x += Math.sin(fl.phase) * fl.swayAmp * k;
        if (fl.y - fl.r > h) { fl.y = -fl.r - Math.random() * 40; fl.x = Math.random() * w; }
        if (fl.x < -10) fl.x = w + 10;
        if (fl.x > w + 10) fl.x = -10;
        ctx.save();
        ctx.translate(fl.x, fl.y);
        ctx.rotate(fl.angle);
        ctx.globalAlpha = fl.opacity;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, fl.r, 0, Math.PI * 2);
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
    if (!ENABLE_CHRISTMAS_LIGHTS) return;

    var bar = document.createElement("div");
    bar.className = "xmas-lights";
    bar.setAttribute("aria-hidden", "true");
    var colours = ["#ff3b3b", "#22c55e", "#ffd166", "#3b82f6", "#e879f9"];
    for (var i = 0; i < 28; i++) {
      var bulb = document.createElement("span");
      bulb.className = "xmas-bulb";
      bulb.style.color = colours[i % colours.length];
      bulb.style.animationDelay = (i * 0.13) + "s";
      bulb.style.animationDuration = (2.2 + (i % 5) * 0.25) + "s";
      bar.appendChild(bulb);
    }
    document.body.appendChild(bar);
  }

  /* ── Santa hat, anchored to the logo image itself ─────────────────────── */
  function initHat() {
    if (!ENABLE_CHRISTMAS_HAT) return;

    var logo = document.querySelector(".site-header .brand-logo");
    if (!logo || !logo.parentNode) return;

    /* A wrapper the exact size of the image, so the hat scales with the logo
       and adds nothing to the navbar's height. */
    var wrap = document.createElement("span");
    wrap.className = "xmas-logo-wrap";
    logo.parentNode.insertBefore(wrap, logo);
    wrap.appendChild(logo);

    var hat = document.createElement("span");
    hat.className = "xmas-hat";
    hat.setAttribute("aria-hidden", "true");
    hat.innerHTML =
      '<svg viewBox="0 0 128 110" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
      '<linearGradient id="xh-red" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#e63939"/><stop offset=".55" stop-color="#c41e1e"/>' +
      '<stop offset="1" stop-color="#8f0f0f"/></linearGradient>' +
      '<radialGradient id="xh-pom" cx=".38" cy=".34" r=".75">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e6edf3"/>' +
      '<stop offset="1" stop-color="#b8c4ce"/></radialGradient>' +
      '<linearGradient id="xh-cuff" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9e1e8"/></linearGradient>' +
      '</defs>' +
      '<path d="M121 84 C114 58 94 40 68 30 C50 23 32 21 20 27 C13 30 11 37 15 43 ' +
      'C28 45 40 51 48 59 C60 71 65 80 67 84 Z" fill="url(#xh-red)"/>' +
      '<path d="M99 82 C93 62 78 48 59 39" fill="none" stroke="#8f0f0f" stroke-width="3" ' +
      'opacity=".5" stroke-linecap="round"/>' +
      '<path d="M80 83 C76 69 65 58 49 52" fill="none" stroke="#6e0a0a" stroke-width="2.4" ' +
      'opacity=".42" stroke-linecap="round"/>' +
      '<path d="M106 78 C100 55 82 37 58 27" fill="none" stroke="#e63939" stroke-width="5" ' +
      'opacity=".65" stroke-linecap="round"/>' +
      '<path d="M23 84 Q35 73 47 81 Q59 71 71 79 Q85 69 97 79 Q111 71 123 82 ' +
      'L123 97 Q110 105 96 99 Q80 107 64 101 Q48 107 34 99 Q25 94 23 84 Z" ' +
      'fill="url(#xh-cuff)" stroke="#5a6470" stroke-width="1.6"/>' +
      '<path d="M32 93 Q45 99 58 95" fill="none" stroke="#d9e1e8" stroke-width="2.4" ' +
      'stroke-linecap="round"/>' +
      '<path d="M74 96 Q88 101 102 94" fill="none" stroke="#b8c4ce" stroke-width="2.4" ' +
      'stroke-linecap="round"/>' +
      '<circle cx="15" cy="25" r="12" fill="url(#xh-pom)" stroke="#5a6470" stroke-width="1.4"/>' +
      '<path d="M8 23 Q13 28 19 24" fill="none" stroke="#b8c4ce" stroke-width="2" ' +
      'stroke-linecap="round"/>' +
      '<circle cx="11" cy="29" r="4" fill="#ffffff" opacity=".75"/>' +
      "</svg>";
    wrap.appendChild(hat);
  }

  /* ── Hero sparkle (only the original, light version) ──────────────────── */
  function initHero() {
    if (!ENABLE_CHRISTMAS_HERO_SPARKLE) return;

    var hero = document.querySelector(".hero");
    if (!hero) return;
    hero.classList.add("xmas-hero-on");
    var layer = document.createElement("div");
    layer.className = "xmas-hero-sparkle";
    layer.setAttribute("aria-hidden", "true");
    for (var i = 0; i < 18; i++) {
      var s = document.createElement("i");
      s.style.left = (Math.random() * 100).toFixed(2) + "%";
      s.style.top = (Math.random() * 100).toFixed(2) + "%";
      s.style.animationDelay = (Math.random() * 4).toFixed(2) + "s";
      s.style.animationDuration = (2.6 + Math.random() * 2.4).toFixed(2) + "s";
      layer.appendChild(s);
    }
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
