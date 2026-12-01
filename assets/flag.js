/* FlagArt — the three country flags, drawn by code. The page picks one with
   <html data-country="iraq | syria | jordan">. Used by the big waving background (below)
   and by the digit flag in the hero (FlagNet in qwen-net.js, with pure lookup colours). */
window.FlagArt = (function () {
  var REAL = { red: '#CE1126', white: '#FFFFFF', black: '#000000', green: '#007A3D' };
  function star(g, cx, cy, R, points, inner) {
    g.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var r = i % 2 ? R * inner : R, a = -Math.PI / 2 + i * Math.PI / points;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
  }
  var BANDS = { iraq: ['red', 'white', 'black'], syria: ['green', 'white', 'black'], jordan: ['black', 'white', 'green'] };
  function paint(g, w, h, country, pal, o) {
    pal = pal || REAL; o = o || {};
    var bands = BANDS[country] || BANDS.iraq, b = h / 3, i;
    for (i = 0; i < 3; i++) { g.fillStyle = pal[bands[i]]; g.fillRect(0, b * i, w, b + 1); }
    if (country === 'syria') {            // three red five-pointed stars in the white band
      g.fillStyle = pal.red;
      for (i = 1; i <= 3; i++) star(g, w * i / 4, h / 2, b * 0.36, 5, 0.382);
    } else if (country === 'jordan') {    // red triangle at the hoist with a white seven-pointed star
      g.fillStyle = pal.red;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(w / 2, h / 2); g.lineTo(0, h); g.closePath(); g.fill();
      g.fillStyle = pal.white;
      star(g, w * 0.165, h / 2, h * 0.085, 7, 0.45);
    } else {                              // Iraq: the Takbir in green Kufic script
      g.fillStyle = pal.green; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
      var size = b * (o.takbirSize || 0.62);
      g.font = '700 ' + Math.round(size) + 'px "Reem Kufi", "IBM Plex Sans Arabic", sans-serif';
      if (o.takbirMaxW) {
        var tw = g.measureText('\u0627\u0644\u0644\u0647 \u0623\u0643\u0628\u0631').width;
        if (tw > w * o.takbirMaxW) g.font = '700 ' + Math.round(size * w * o.takbirMaxW / tw) + 'px "Reem Kufi", "IBM Plex Sans Arabic", sans-serif';
      }
      g.fillText('\u0627\u0644\u0644\u0647 \u0623\u0643\u0628\u0631', w / 2, b * (o.takbirY || 1.52));
    }
  }
  function country() { return document.documentElement.getAttribute('data-country') || 'iraq'; }
  return { paint: paint, bands: BANDS, country: country };
})();

/* flag.js — the country flag waving in the wind, drawn live behind the site.
   The flag is painted once to a texture, then drawn in thin vertical strips that
   ride a travelling sine wave (stronger away from the pole), with light and shade
   following the slope of the cloth. Runs at ~30 fps; a still frame under reduced motion. */
(function () {
  var cv = document.getElementById('flag-bg');
  if (!cv) return;
  var ctx = cv.getContext('2d');
  var tex = document.createElement('canvas'), tctx = tex.getContext('2d');
  var W = 0, H = 0, FW = 0, FH = 0, X0 = 0, Y0 = 0, STRIP = 3;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function paintFlag() {
    tex.width = FW; tex.height = FH;
    FlagArt.paint(tctx, FW, FH, FlagArt.country());
  }

  function layout() {
    var dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // flag ratio 3:2, as large as the window allows, slightly off centre
    FW = Math.round(Math.min(W * 1.02, H * 1.35));
    FH = Math.round(FW * 2 / 3);
    X0 = Math.round((W - FW) / 2 + W * 0.04);
    Y0 = Math.round((H - FH) / 2);
    paintFlag();
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    var amp = FH * 0.045, k = (Math.PI * 2) / (FW * 0.62), w = 2.1;
    for (var x = 0; x < FW; x += STRIP) {
      var grip = Math.min(1, x / (FW * 0.18));          // the edge at the pole barely moves
      var ph = k * x - w * t;
      var dy = Math.sin(ph) * amp * grip + Math.sin(ph * 0.53 + 1.3) * amp * 0.35 * grip;
      var slope = Math.cos(ph) * grip;                  // -1 … 1 → shade or light
      var sh = 1 + 0.035 * Math.sin(ph + 0.6) * grip;   // cloth bunches up slightly
      ctx.drawImage(tex, x, 0, STRIP, FH, X0 + x, Y0 + dy + FH * (1 - sh) / 2, STRIP + 0.6, FH * sh);
      if (slope > 0) { ctx.fillStyle = 'rgba(0,0,0,' + (slope * 0.32).toFixed(3) + ')'; }
      else { ctx.fillStyle = 'rgba(255,255,255,' + (-slope * 0.16).toFixed(3) + ')'; }
      ctx.fillRect(X0 + x, Y0 + dy + FH * (1 - sh) / 2, STRIP, FH * sh);
    }
  }

  var last = 0;
  function loop(ts) {
    if (ts - last > 33) { last = ts; draw(ts / 1000); }
    requestAnimationFrame(loop);
  }

  function start() {
    layout();
    if (reduced) { draw(0.8); return; }
    requestAnimationFrame(loop);
  }

  var rt;
  addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { layout(); if (reduced) draw(0.8); }, 150); });
  // repaint once the Kufic font has arrived so the Takbir uses it
  if (document.fonts && document.fonts.load) {
    document.fonts.load('700 40px "Reem Kufi"').then(function () { if (W) paintFlag(); if (reduced) draw(0.8); }, function () {});
  }
  start();
})();
