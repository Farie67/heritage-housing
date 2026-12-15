/* ==========================================================================
   Heritage Housing Projects — seasonal winter-night scene

   A layered backdrop (night sky, moon, star, mountains, pine ridge, snowbank
   with festive figures), string lights, snow, and a Santa hat on the logo.

   TO TURN IT OFF after the holidays, set the flag below to false — that is the
   single switch. Everything is created here, so the markup is untouched.

   No external images, libraries or fonts: inline SVG, CSS and one canvas.
   ========================================================================== */
(function () {
  "use strict";

  var ENABLE_CHRISTMAS_EFFECTS = true;
  if (!ENABLE_CHRISTMAS_EFFECTS) return;

  var reduceMotion = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── The scene: sky, mountains, pines, snowbank, figures ──────────────── */
  function initScene() {
    /* Where the night scene belongs: the hero band or the login/portal shell.
       A plain inner page has neither, and deliberately gets no scene. */
    var host = document.querySelector(".hero, .page-hero, .detail-hero, .portal-shell, .staff-login-bg");
    if (!host) return;

    var scene = document.createElement("div");
    scene.className = "xmas-scene";
    scene.setAttribute("aria-hidden", "true");

    /* Sky: crescent moon, a pulsing 4-point star, and tiny star dots. */
    var stars = document.createElement("div");
    stars.className = "xmas-stars";
    for (var i = 0; i < 46; i++) {
      var dot = document.createElement("i");
      dot.style.left = (Math.random() * 100).toFixed(2) + "%";
      dot.style.top = (Math.random() * 62).toFixed(2) + "%";
      dot.style.animationDelay = (Math.random() * 3).toFixed(2) + "s";
      stars.appendChild(dot);
    }
    scene.appendChild(stars);

    scene.insertAdjacentHTML("beforeend",
      '<svg class="xmas-moon" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M62 8A42 42 0 1 0 92 58 34 34 0 0 1 62 8Z" fill="#f6ecc4"/>' +
      "</svg>" +
      '<svg class="xmas-star4" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M20 1 L24 16 L39 20 L24 24 L20 39 L16 24 L1 20 L16 16 Z" fill="#fff6c9"/>' +
      "</svg>");

    /* Midground: layered mountains with snow caps. */
    scene.insertAdjacentHTML("beforeend",
      '<svg class="xmas-mountains" viewBox="0 0 1440 360" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<polygon points="0,360 180,150 330,270 500,120 660,260 820,90 980,250 1140,140 1300,270 1440,180 1440,360" fill="#0a2a45"/>' +
      '<polygon points="180,150 240,220 200,230 150,205" fill="#dbeaf5"/>' +
      '<polygon points="500,120 570,200 520,205 470,175" fill="#dbeaf5"/>' +
      '<polygon points="820,90 900,185 840,190 790,150" fill="#e8f2fa"/>' +
      '<polygon points="1140,140 1210,215 1160,220 1110,190" fill="#dbeaf5"/>' +
      '<polygon points="0,360 260,240 520,330 780,230 1040,330 1280,250 1440,300 1440,360" fill="#0d3556"/>' +
      "</svg>");

    /* Pine ridge. */
    scene.insertAdjacentHTML("beforeend",
      '<svg class="xmas-pines" viewBox="0 0 1440 260" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<polygon points="0,260 0,190 40,250 80,140 120,250 170,170 210,255 270,110 330,255 390,175 430,250 490,150 540,255 610,120 670,255 730,180 780,250 840,135 900,255 960,175 1010,250 1070,145 1130,255 1190,185 1240,250 1300,150 1350,255 1400,195 1440,250 1440,260" fill="#052a24"/>' +
      '<polygon points="0,260 120,215 260,245 420,200 600,250 780,210 960,250 1140,215 1320,250 1440,220 1440,260" fill="#07332b"/>' +
      "</svg>");

    /* Foreground snowbank, a wavy white drift along the bottom edge. */
    scene.insertAdjacentHTML("beforeend",
      '<svg class="xmas-snowbank" viewBox="0 0 1440 200" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M0,120 C120,90 220,150 360,120 C500,90 600,150 760,118 C920,86 1040,150 1200,120 C1320,98 1400,110 1440,104 L1440,200 L0,200 Z" fill="#ffffff"/>' +
      '<path d="M0,150 C180,130 300,170 480,150 C660,130 800,172 980,150 C1160,128 1320,160 1440,144 L1440,200 L0,200 Z" fill="#f1f7fb"/>' +
      "</svg>");

    /* Festive figures tucked into the snowbank. */
    var figures = [
      { style: "left:6%;width:62px;animation-delay:0s", svg:
        '<svg viewBox="0 0 90 110" xmlns="http://www.w3.org/2000/svg">' +
        '<ellipse cx="45" cy="100" rx="34" ry="7" fill="#cfe4f1"/>' +
        '<circle cx="45" cy="76" r="24" fill="#ffffff"/>' +
        '<circle cx="45" cy="48" r="18" fill="#ffffff"/>' +
        '<circle cx="39" cy="44" r="2.4" fill="#1b2a33"/><circle cx="51" cy="44" r="2.4" fill="#1b2a33"/>' +
        '<path d="M50 50 L62 53 L50 56" fill="#f08a24"/>' +
        '<path d="M30 30 L45 10 L60 30 Z" fill="#c1121f"/><rect x="26" y="29" width="38" height="6" rx="3" fill="#0b2033"/>' +
        '<rect x="31" y="60" width="28" height="4" rx="2" fill="#0b2033"/></svg>' },
      { style: "left:14%;width:46px;animation-delay:2.4s", svg:
        '<svg viewBox="0 0 60 90" xmlns="http://www.w3.org/2000/svg">' +
        '<polygon points="30,8 52,76 8,76" fill="#0c4a33"/><polygon points="30,26 56,86 4,86" fill="#0a3d2b"/>' +
        '<rect x="26" y="82" width="8" height="8" fill="#4a2f1a"/></svg>' },
      { style: "left:22%;width:40px;animation-delay:5.1s", svg:
        '<svg viewBox="0 0 60 90" xmlns="http://www.w3.org/2000/svg">' +
        '<polygon points="30,14 50,80 10,80" fill="#0f563c"/><rect x="26" y="82" width="8" height="8" fill="#4a2f1a"/></svg>' },
      { style: "left:70%;width:50px;animation-delay:1.2s", svg:
        '<svg viewBox="0 0 60 90" xmlns="http://www.w3.org/2000/svg">' +
        '<polygon points="30,10 52,78 8,78" fill="#0c4a33"/><polygon points="30,30 56,88 4,88" fill="#0a3d2b"/></svg>' },
      { style: "left:78%;width:44px;animation-delay:3.6s", svg:
        '<svg viewBox="0 0 80 60" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="4" y="28" width="30" height="26" fill="#c1121f"/><rect x="34" y="18" width="28" height="36" fill="#0b7a4b"/>' +
        '<rect x="28" y="28" width="8" height="26" fill="#ffd166"/><rect x="34" y="18" width="28" height="8" fill="#ffd166"/>' +
        '<rect x="44" y="8" width="8" height="12" fill="#ffd166"/><rect x="36" y="2" width="24" height="8" rx="4" fill="#ffd166"/>' +
        '<rect x="14" y="6" width="10" height="22" fill="#ffd166"/><rect x="2" y="2" width="34" height="8" rx="4" fill="#ffd166"/></svg>' },
      { style: "left:86%;width:56px;animation-delay:6.3s", svg:
        '<svg viewBox="0 0 90 70" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M18 50 L6 20 L28 30 L30 50 Z" fill="#5b3a22"/>' +
        '<ellipse cx="46" cy="46" rx="24" ry="14" fill="#8a5a33"/>' +
        '<path d="M28 42 L16 32 M64 42 L76 32" stroke="#5b3a22" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="68" cy="40" r="11" fill="#8a5a33"/>' +
        '<path d="M74 34 L84 38 L74 42 Z" fill="#3b2414"/>' +
        '<circle cx="70" cy="38" r="1.6" fill="#1b2a33"/></svg>' },
      { style: "left:32%;width:34px;animation-delay:8.8s", svg:
        '<svg viewBox="0 0 60 40" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M6 26 L22 20 L36 22 L44 16 L52 22 L40 30 L22 32 Z" fill="#8a5a33"/>' +
        '<path d="M14 28 L14 38 M30 28 L30 38 M42 26 L42 36" stroke="#5b3a22" stroke-width="3"/>' +
        '<circle cx="16" cy="26" r="1.4" fill="#1b2a33"/><path d="M6 26 L0 20 L4 30 Z" fill="#8a5a33"/></svg>' },
      { style: "left:58%;width:26px;animation-delay:4.2s", svg:
        '<svg viewBox="0 0 40 30" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M4 20 Q14 8 26 16 L34 10 L32 20 L22 24 Q10 26 4 20 Z" fill="#e8eef3"/>' +
        '<path d="M8 20 L18 18" stroke="#9fb2c0" stroke-width="1.5"/><circle cx="11" cy="17" r="1.2" fill="#1b2a33"/></svg>' }
    ];

    for (var f = 0; f < figures.length; f++) {
      var fig = document.createElement("div");
      fig.className = "xmas-figure";
      fig.setAttribute("aria-hidden", "true");
      fig.style.cssText = figures[f].style;      // only left/width/delay, no positioning
      fig.innerHTML = figures[f].svg;
      scene.appendChild(fig);
    }

    host.classList.add("xmas-host");
    host.insertBefore(scene, host.firstChild);
  }

  /* ── Snow ─────────────────────────────────────────────────────────────── */
  function initSnow() {
    if (reduceMotion) return;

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
      /* Cone: broad base along the roof slope, drooping up-left to the tip. */
      '<path d="M121 84 C114 58 94 40 68 30 C50 23 32 21 20 27 C13 30 11 37 15 43 ' +
      'C28 45 40 51 48 59 C60 71 65 80 67 84 Z" fill="url(#xh-red)"/>' +
      /* Folds */
      '<path d="M99 82 C93 62 78 48 59 39" fill="none" stroke="#8f0f0f" stroke-width="3" ' +
      'opacity=".5" stroke-linecap="round"/>' +
      '<path d="M80 83 C76 69 65 58 49 52" fill="none" stroke="#6e0a0a" stroke-width="2.4" ' +
      'opacity=".42" stroke-linecap="round"/>' +
      /* Highlight along the top ridge */
      '<path d="M106 78 C100 55 82 37 58 27" fill="none" stroke="#e63939" stroke-width="5" ' +
      'opacity=".65" stroke-linecap="round"/>' +
      /* Fluffy scalloped cuff sitting on the roof slope */
      '<path d="M23 84 Q35 73 47 81 Q59 71 71 79 Q85 69 97 79 Q111 71 123 82 ' +
      'L123 97 Q110 105 96 99 Q80 107 64 101 Q48 107 34 99 Q25 94 23 84 Z" ' +
      'fill="url(#xh-cuff)" stroke="#5a6470" stroke-width="1.6"/>' +
      /* Cuff lobed shading */
      '<path d="M32 93 Q45 99 58 95" fill="none" stroke="#d9e1e8" stroke-width="2.4" ' +
      'stroke-linecap="round"/>' +
      '<path d="M74 96 Q88 101 102 94" fill="none" stroke="#b8c4ce" stroke-width="2.4" ' +
      'stroke-linecap="round"/>' +
      /* Pom-pom hanging at the drooping tip, bottom-left */
      '<circle cx="15" cy="25" r="12" fill="url(#xh-pom)" stroke="#5a6470" stroke-width="1.4"/>' +
      '<path d="M8 23 Q13 28 19 24" fill="none" stroke="#b8c4ce" stroke-width="2" ' +
      'stroke-linecap="round"/>' +
      '<circle cx="11" cy="29" r="4" fill="#ffffff" opacity=".75"/>' +
      "</svg>";
    wrap.appendChild(hat);
  }

  /* ── Hero sparkle ─────────────────────────────────────────────────────── */
  function initHero() {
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
    initScene();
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
