/* ===========================================================================
   Node-network intro — scattered nodes converge into the portrait, weave their
   connections, then disperse as the portfolio fades up underneath.
   Data comes from assets/portrait-nodes.js (window.PORTRAIT_NODES).
   =========================================================================== */
(function () {
  var root = document.documentElement;
  var overlay = document.getElementById('intro');

  // Intro not playing (already seen this session, reduced motion, deep link):
  // drop the markup and skip the 26 KB of node data entirely.
  if (!root.classList.contains('intro-on')) {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    return;
  }

  var canvas  = document.getElementById('intro-canvas');
  var ui      = document.getElementById('intro-ui');
  var barFill = document.getElementById('intro-bar-fill');
  var DATA    = null;
  var ctx     = canvas && canvas.getContext ? canvas.getContext('2d') : null;

  // Timeline (ms)
  var T_IN = 420, STAGGER = 950, FLY = 1100,
      T_SETTLED = T_IN + STAGGER + 170 + FLY,   // mesh complete  ~2640
      T_PHOTO = T_SETTLED + 420,                // photo starts resolving
      PHOTO_FADE = 950,
      T_TEXT = T_SETTLED - 150,
      T_HOLD = T_PHOTO + PHOTO_FADE + 700,      // hold the finished photo
      T_HANDOFF = T_HOLD + 900;

  var finished = false;
  function finish(fast) {
    if (finished) return;
    finished = true;
    root.classList.add('intro-done');
    root.classList.remove('intro-on');
    if (overlay) {
      overlay.classList.add('gone');
      setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }, fast ? 420 : 900);
    }
    if (net) net.stop();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('wheel', onSkip);
    window.removeEventListener('touchstart', onSkip);

    // the page could not scroll while the overlay was up, so honour a #section link now
    if (location.hash) {
      try {
        var target = document.querySelector(location.hash);
        if (target) setTimeout(function () { target.scrollIntoView(); }, 60);
      } catch (e) {}
    }
  }
  function onSkip() { finish(true); }
  function onKey(e) {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish(true);
  }

  window.addEventListener('keydown', onKey);
  window.addEventListener('wheel', onSkip, { passive: true });
  window.addEventListener('touchstart', onSkip, { passive: true });

  // ---- decode ---------------------------------------------------------------
  function bytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  var srcXY, palIdx, lumArr, N, PAL, palGroup;
  var tx, ty, sx, sy, delay, phase, size, order, curX, curY, curA, curP;
  var edges = null, edgeGrp = null, edgeAlpha = null, grpEdges = null;

  function decode() {
    var raw = bytes(DATA.xy);
    srcXY  = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength >> 1);
    palIdx = bytes(DATA.pi);
    lumArr = bytes(DATA.lm);
    N = DATA.n; PAL = DATA.pal;
    palGroup = PAL.map(nearestGroup);

    tx = new Float32Array(N);    ty = new Float32Array(N);
    sx = new Float32Array(N);    sy = new Float32Array(N);
    delay = new Float32Array(N); phase = new Float32Array(N);
    size = new Float32Array(N);  order = new Int32Array(N);
    curX = new Float32Array(N);  curY = new Float32Array(N);
    curA = new Float32Array(N);  curP = new Float32Array(N);
  }
  var W = 0, H = 0, dpr = 1, sprites = [];
  var boxX = 0, boxY = 0, boxW = 0, boxH = 0;   // where the portrait is drawn
  var photo = null, photoReady = false;
  var net = null;                     // AI network drawn behind the portrait
  var CY = 0.42;                      // vertical centre of the portrait

  // Six stroke colours cover every edge, so a frame is a handful of paths.
  var GRP = [[45,212,191],[125,211,252],[96,165,250],[139,92,246],[192,132,252],[233,190,180]];

  function nearestGroup(c) {
    var best = 0, bd = 1e9, g, dr, dg, db, d;
    for (g = 0; g < GRP.length; g++) {
      dr = c[0] - GRP[g][0]; dg = c[1] - GRP[g][1]; db = c[2] - GRP[g][2];
      d = dr * dr + dg * dg + db * db;
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  function makeSprites() {
    sprites = PAL.map(function (c) {
      var s = 22, cv = document.createElement('canvas');
      cv.width = cv.height = s;
      var g = cv.getContext('2d');
      var rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      var col = c[0] + ',' + c[1] + ',' + c[2];
      rg.addColorStop(0,    'rgba(' + col + ',0.92)');
      rg.addColorStop(0.32, 'rgba(' + col + ',0.70)');
      rg.addColorStop(0.62, 'rgba(' + col + ',0.22)');
      rg.addColorStop(1,    'rgba(' + col + ',0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, s, s);
      return cv;
    });
  }

  function layout() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width  = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var scale = Math.min(W * (W < 620 ? 0.94 : 0.88) / DATA.w, H * 0.72 / DATA.h);
    var ox = W / 2 - (DATA.w * scale) / 2;
    var oy = H * CY - (DATA.h * scale) / 2;
    boxX = ox; boxY = oy; boxW = DATA.w * scale; boxH = DATA.h * scale;

    // distance from the head drives the stagger, so the face resolves first
    var hx = ox + 0.515 * DATA.w * scale,
        hy = oy + 0.200 * DATA.h * scale;
    var maxD = 0, i, d;
    for (i = 0; i < N; i++) {
      tx[i] = ox + (srcXY[i * 2]     / 8) * scale;
      ty[i] = oy + (srcXY[i * 2 + 1] / 8) * scale;
      d = Math.sqrt((tx[i] - hx) * (tx[i] - hx) + (ty[i] - hy) * (ty[i] - hy));
      if (d > maxD) maxD = d;
      delay[i] = d;
    }
    var spread = Math.max(W, H) * 0.78, a, r;
    for (i = 0; i < N; i++) {
      delay[i] = T_IN + (delay[i] / (maxD || 1)) * STAGGER + Math.random() * 170;
      a = Math.random() * Math.PI * 2;
      r = spread * (0.70 + Math.random() * 0.75);
      sx[i] = W / 2       + Math.cos(a) * r;
      sy[i] = H * CY   + Math.sin(a) * r * 0.82;
      phase[i] = Math.random() * Math.PI * 2;
      size[i] = Math.max((lumArr[i] < 105 ? 5.0 : lumArr[i] < 170 ? 6.6 : 7.6) * scale, 2.2);
      order[i] = i;
    }
    // group draws by palette entry so the same sprite is reused run-to-run
    Array.prototype.sort.call(order, function (p, q) { return palIdx[p] - palIdx[q]; });
    buildEdges(Math.max(13 * scale, 9));
  }

  function buildEdges(R) {
    var cell = R, grid = Object.create(null), i, key;
    for (i = 0; i < N; i++) {
      key = ((tx[i] / cell) | 0) + ',' + ((ty[i] / cell) | 0);
      (grid[key] || (grid[key] = [])).push(i);
    }
    var deg = new Uint8Array(N), ea = [], eg = [], ep = [];
    for (i = 0; i < N; i++) {
      if (deg[i] >= 3) continue;
      var cx = (tx[i] / cell) | 0, cy = (ty[i] / cell) | 0, cand = [], dx, dy, b, k, j, dd;
      for (dx = -1; dx <= 1; dx++) {
        for (dy = -1; dy <= 1; dy++) {
          b = grid[(cx + dx) + ',' + (cy + dy)];
          if (!b) continue;
          for (k = 0; k < b.length; k++) {
            j = b[k];
            if (j <= i || deg[j] >= 3) continue;
            dd = Math.sqrt((tx[j] - tx[i]) * (tx[j] - tx[i]) + (ty[j] - ty[i]) * (ty[j] - ty[i]));
            if (dd < R) cand.push([dd, j]);
          }
        }
      }
      cand.sort(function (p, q) { return p[0] - q[0]; });
      for (var c = 0; c < cand.length && deg[i] < 3; c++) {
        var jj = cand[c][1];
        if (deg[jj] >= 3) continue;
        ep.push(i, jj);
        eg.push(palGroup[palIdx[i]]);
        ea.push(0.22 + 0.55 * (1 - cand[c][0] / R));
        deg[i]++; deg[jj]++;
      }
    }
    edges = new Int32Array(ep);
    edgeGrp = new Uint8Array(eg);
    edgeAlpha = new Float32Array(ea);
    grpEdges = GRP.map(function () { return []; });
    for (i = 0; i < edgeGrp.length; i++) grpEdges[edgeGrp[i]].push(i);
    grpEdges = grpEdges.map(function (a) { return new Int32Array(a); });
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  var start = 0;
  function frame(now) {
    if (finished) return;
    if (!start) start = now;
    var t = now - start, i;

    if (t >= T_TEXT && ui && ui.className.indexOf('show') < 0) ui.className += ' show';
    if (barFill) {
      var pct = (t - T_IN) / (T_SETTLED - T_IN) * 100;
      barFill.style.width = (pct < 0 ? 0 : pct > 100 ? 100 : pct) + '%';
    }
    if (t >= T_HANDOFF) { finish(false); return; }

    var out     = t > T_HOLD ? Math.min(1, (t - T_HOLD) / 900) : 0;
    // photoP: 0 -> pure node mesh, 1 -> the real photograph
    var photoP  = photoReady ? Math.min(1, Math.max(0, (t - T_PHOTO) / PHOTO_FADE)) : 0;
    photoP = photoP * photoP * (3 - 2 * photoP);          // smoothstep
    var meshFade = 1 - 0.88 * photoP;                      // mesh recedes as it lands
    if (net) net.alpha = 0.5 * (1 - photoP) * (1 - out);   // network recedes with the mesh
    var scanY   = t < T_SETTLED ? ((t - T_IN) / (T_SETTLED - T_IN)) * H : -1;
    var breathe = Math.sin(t / 820) * 0.5 + 0.5;

    ctx.clearRect(0, 0, W, H);

    if (photoP > 0 && boxW) {
      // the reveal image carries its own alpha, so it melts into the
      // backdrop with no rectangle and keeps its true colours
      ctx.globalAlpha = photoP * (1 - out);
      var gw = boxW * (1 + out * 0.06), gh = boxH * (1 + out * 0.06);
      ctx.drawImage(photo, boxX - (gw - boxW) / 2, boxY - (gh - boxH) / 2, gw, gh);
      ctx.globalAlpha = 1;
    }

    for (i = 0; i < N; i++) {
      var p = (t - delay[i]) / FLY;
      p = p <= 0 ? 0 : p >= 1 ? 1 : easeOut(p);
      var wob = (1 - p) * 26;
      var x = sx[i] + (tx[i] - sx[i]) * p + Math.cos(phase[i] + t / 540) * wob;
      var y = sy[i] + (ty[i] - sy[i]) * p + Math.sin(phase[i] + t / 610) * wob;
      if (p === 1) {                      // settled drift keeps the mesh alive
        x += Math.cos(phase[i] + t / 1500) * 1.5;
        y += Math.sin(phase[i] + t / 1700) * 1.5;
      }
      var a = p * p;
      if (scanY >= 0) {                   // HUD scan sweep brightens as it passes
        var dsc = Math.abs(y - scanY);
        if (dsc < 46) a = Math.min(1, a + (1 - dsc / 46) * 0.55);
      }
      if (out > 0) {                      // dispersal
        var ang  = Math.atan2(y - H * CY, x - W / 2);
        var push = out * out * 230;
        x += Math.cos(ang) * push;
        y += Math.sin(ang) * push - out * 40;
        a *= (1 - out);
      }
      curX[i] = x; curY[i] = y; curA[i] = a;
      curP[i] = out > 0 ? p * (1 - out) : p;   // settle only - no scan boost
    }

    // ---- edges: 6 colours x 4 alpha tiers, one path each --------------------
    if (edges) {
      ctx.lineWidth = 1;
      for (var g = 0; g < GRP.length; g++) {
        var list = grpEdges[g];
        for (var tier = 0; tier < 4; tier++) {
          var began = false, lo = tier / 4, hi = (tier + 1) / 4;
          for (var li = 0; li < list.length; li++) {
            var e = list[li];
            var ia = edges[e * 2], ib = edges[e * 2 + 1];
            var link = curP[ia] < curP[ib] ? curP[ia] : curP[ib];
            if (link < 0.90) continue;    // connections weave in once settled
            var la = ((link - 0.90) / 0.10) * edgeAlpha[e] * (0.75 + 0.25 * breathe) * (1 - photoP);
            if (la <= lo || la > hi) continue;
            if (!began) { ctx.beginPath(); began = true; }
            ctx.moveTo(curX[ia], curY[ia]);
            ctx.lineTo(curX[ib], curY[ib]);
          }
          if (began) {
            ctx.strokeStyle = 'rgba(' + GRP[g][0] + ',' + GRP[g][1] + ',' + GRP[g][2] + ',' +
                              ((lo + hi) / 2).toFixed(3) + ')';
            ctx.stroke();
          }
        }
      }
    }

    // ---- nodes ---------------------------------------------------------------
    ctx.globalCompositeOperation = 'lighter';
    for (var o = 0; o < N; o++) {
      i = order[o];
      var al = curA[i] * meshFade;
      if (al <= 0.02) continue;
      var s = size[i] * (0.55 + 0.45 * al);
      ctx.globalAlpha = al;
      ctx.drawImage(sprites[palIdx[i]], curX[i] - s / 2, curY[i] - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    requestAnimationFrame(frame);
  }

  function boot() {
    photo = new Image();
    photo.onload = function () { photoReady = true; };
    photo.src = 'assets/fouad-reveal.webp';

    DATA = window.PORTRAIT_NODES;
    if (!DATA || !ctx) { finish(true); return; }
    decode();
    makeSprites();
    layout();
    requestAnimationFrame(frame);
  }

  // the AI network behind the portrait (QwenNet comes from assets/qwen-net.js)
  (function loadNet() {
    var cv = document.getElementById('intro-net');
    if (!cv) return;
    if (!window.QwenNet) return;
    net = new QwenNet(cv, { top: .10, bottom: .74, padX: .03, nodes: 11, progress: 0, alpha: .5, pulses: 34 });
    var n0 = performance.now();
    net.start();
    (function grow(ts) {
      if (finished) return;
      net.progress = Math.min(1, (ts - n0) / 2400);
      if (net.progress < 1) requestAnimationFrame(grow);
    })(n0);
  })();

  var tag = document.createElement('script');
  tag.src = 'assets/portrait-nodes.js?v=2';
  tag.onload = boot;
  tag.onerror = function () { finish(true); };
  document.head.appendChild(tag);

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      if (!finished && N) { makeSprites(); layout(); }   // N is set once data lands
    }, 160);
  });

  // safety net: never trap the visitor behind the overlay
  setTimeout(function () { finish(true); }, T_HANDOFF + 3000);
})();
