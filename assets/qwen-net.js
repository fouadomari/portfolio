/* qwen-net.js — live drawings of a 32-layer language-model stack (Qwen 3.5 9B layout).
   Facts from the model's config.json (Qwen/Qwen3.5-9B on Hugging Face):
     - 32 decoder layers, hidden size 4096, FFN size 12288, vocab 248,320, context 262,144
     - layer_types: 3 × linear_attention (Gated DeltaNet) then 1 × full_attention, repeated 8 times
     - Gated DeltaNet: 16 QK heads, 32 V heads, head dim 128, conv kernel 4
     - Gated attention: 16 query heads, 4 KV heads, head dim 256

   QwenNet  — the model map: embed, 32 layers in 8 blocks, LM head; blue = Gated DeltaNet,
              orange = gated attention; pulses are tokens moving through.
   FlagNet  — the hero: input streams fan out through curved weights to a middle layer, and
              from the middle 32 layers of binary digits draw the flag of Iraq (see below). */
(function () {
  var LAYERS = [];
  for (var b = 0; b < 8; b++) for (var k = 0; k < 4; k++) LAYERS.push(k === 3 ? 'at' : 'dn');

  var COL = {
    dn: [125, 211, 252], at: [167, 139, 250], io: [233, 213, 255], edge: [139, 92, 246],
    red: [232, 40, 62], white: [240, 244, 248], black: [96, 100, 110], green: [30, 178, 98]
  };
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }

  function sprite(c, size) {
    var cv = document.createElement('canvas'); cv.width = cv.height = size;
    var g = cv.getContext('2d'), r = size / 2;
    var rg = g.createRadialGradient(r, r, 0, r, r, r);
    rg.addColorStop(0, rgba(c, 1)); rg.addColorStop(.28, rgba(c, .85));
    rg.addColorStop(.6, rgba(c, .22)); rg.addColorStop(1, rgba(c, 0));
    g.fillStyle = rg; g.fillRect(0, 0, size, size);
    return cv;
  }

  function mulberry(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // shared canvas plumbing ----------------------------------------------------
  function setup(self, canvas, opts) {
    self.cv = canvas; self.ctx = canvas.getContext('2d'); self.opts = opts || {};
    self.progress = self.opts.progress == null ? 1 : self.opts.progress;
    self.alpha = self.opts.alpha == null ? 1 : self.opts.alpha;
    self.running = false; self.visible = true;
    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); }).observe(canvas);
    else addEventListener('resize', function () { self.resize(); });
    if (window.IntersectionObserver && !self.opts.manual) {
      new IntersectionObserver(function (en) { self.visible = en[0].isIntersecting; if (self.visible) self.start(); }).observe(canvas);
    }
  }
  function measure(self) {
    var r = self.cv.getBoundingClientRect();
    self.W = Math.max(1, r.width); self.H = Math.max(1, r.height);
    self.dpr = Math.min(devicePixelRatio || 1, 2);
    self.cv.width = Math.round(self.W * self.dpr); self.cv.height = Math.round(self.H * self.dpr);
    self.ctx.setTransform(self.dpr, 0, 0, self.dpr, 0, 0);
  }
  function start() {
    if (this.running) return;
    this.running = true;
    var self = this;
    requestAnimationFrame(function loop(ts) {
      if (!self.visible || self.stopped) { self.running = false; return; }
      self.draw(ts);
      requestAnimationFrame(loop);
    });
  }
  function stop() { this.stopped = true; }

  /* ===========================================================================
     QwenNet — the model map
     =========================================================================== */
  function QwenNet(canvas, opts) {
    this.nodesPer = (opts && opts.nodes) || 9;
    this.labels = !!(opts && opts.labels);
    this.explain = !!(opts && opts.explain);          // plain-language labels: input, output, layer legend
    this.vertOpt = opts && opts.vertical;             // true | 'auto' (tall screens) | false
    this.pulses = [];
    this.maxPulses = (opts && opts.pulses) || 26;
    this.hoverCol = -1;
    this.sprites = { dn: sprite(COL.dn, 32), at: sprite(COL.at, 32), io: sprite(COL.io, 32) };
    setup(this, canvas, opts);
    this.resize();
    if (opts && opts.hover) this.bindHover(opts.hover);
  }
  QwenNet.prototype.start = start;
  QwenNet.prototype.stop = stop;
  QwenNet.prototype.resize = function () {
    measure(this);
    // on a tall screen (a phone) the layers flow top -> bottom instead of left -> right
    this.vert = this.vertOpt === 'auto' ? this.H > this.W * 1.15 : !!this.vertOpt;
    this.layout();
  };

  QwenNet.prototype.layout = function () {
    // W = length along the flow, H = the cross direction (swapped when vertical)
    var W = this.vert ? this.H : this.W, H = this.vert ? this.W : this.H;
    var o = this.vert ? (this.opts.verticalLayout || {}) : this.opts;
    var padA = (o.padStart != null ? o.padStart : o.padX != null ? o.padX : 0.05) * W;
    var padB = (o.padEnd != null ? o.padEnd : o.padX != null ? o.padX : 0.05) * W;
    var top = (o.top != null ? o.top : 0.16) * H, bottom = (o.bottom != null ? o.bottom : 0.84) * H;
    var cy = (top + bottom) / 2, half = (bottom - top) / 2;
    var units = 2 + 32 + 7 * 0.9 + 2 * 1.4;
    var step = (W - padA - padB) / units;
    var cols = [], x = padA + step * 0.5, rnd = mulberry(7);
    var n = (this.vert ? H : W) < 560 ? Math.min(this.nodesPer, 7) : this.nodesPer;
    this.nodeScale = Math.max(0.55, Math.min(1, step / 17));   // keep dots apart when layers are close
    function makeCol(kind, idx, block) {
      var t = cols.length / 33, shape = 0.62 + 0.38 * Math.sin(Math.PI * t);
      var count = kind === 'io' ? n - 2 : n, nodes = [];
      for (var i = 0; i < count; i++) {
        var f = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        nodes.push({ x: x + (rnd() - .5) * step * 0.18, y: cy + f * half * shape + (rnd() - .5) * 4, ph: rnd() * 6.28 });
      }
      cols.push({ kind: kind, x: x, idx: idx, block: block, nodes: nodes, h: half * shape });
    }
    makeCol('io', -1, -1);
    x += step * 1.4;
    for (var L = 0; L < 32; L++) {
      makeCol(LAYERS[L], L, (L / 4) | 0);
      x += step;
      if (L % 4 === 3 && L < 31) x += step * 0.9;
    }
    x += step * 0.4;
    makeCol('io', 32, -1);
    this.cols = cols; this.step = step; this.cy = cy; this.half = half;

    var edges = [];
    for (var c = 0; c < cols.length - 1; c++) {
      var A = cols[c].nodes, B = cols[c + 1].nodes, list = [];
      for (var a = 0; a < A.length; a++) {
        var j0 = Math.round(a / Math.max(1, A.length - 1) * (B.length - 1));
        var picks = [j0, (rnd() * B.length) | 0];
        if (rnd() > .55) picks.push((rnd() * B.length) | 0);
        for (var p = 0; p < picks.length; p++) list.push([a, picks[p]]);
      }
      edges.push(list);
    }
    this.edges = edges;
  };

  QwenNet.prototype.spawn = function () {
    var c0 = this.cols[0];
    this.pulses.push({ c: 0, i: (Math.random() * c0.nodes.length) | 0, j: 0, t: 0, dur: 110 + Math.random() * 90, hist: [] });
  };
  QwenNet.prototype.colVisible = function (c) {
    var p = this.progress * (this.cols.length + 3) - c;
    return p <= 0 ? 0 : p >= 3 ? 1 : p / 3;
  };

  QwenNet.prototype.draw = function (now) {
    var ctx = this.ctx, W = this.W, H = this.H, cols = this.cols, A = this.alpha;
    var dt = this.lastT ? Math.min(50, now - this.lastT) : 16; this.lastT = now;
    var dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (A <= 0.01) return;
    if (this.vert) ctx.setTransform(0, dpr, dpr, 0, 0, 0);   // flow axis -> screen Y
    var t = now / 1000, c, i, col;

    var lastVis = 0;
    for (var q = 0; q < cols.length; q++) if (this.colVisible(q) > 0) lastVis = q;
    var g = ctx.createLinearGradient(cols[0].x, 0, cols[cols.length - 1].x, 0);
    g.addColorStop(0, rgba(COL.io, 0)); g.addColorStop(.15, rgba(COL.io, .16 * A)); g.addColorStop(.85, rgba(COL.io, .16 * A)); g.addColorStop(1, rgba(COL.io, 0));
    ctx.strokeStyle = g; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cols[0].x, this.cy); ctx.lineTo(cols[lastVis].x, this.cy); ctx.stroke();

    if (this.labels) {
      ctx.lineWidth = 1;
      for (var b = 0; b < 8; b++) {
        var c1 = cols[1 + b * 4], c4 = cols[4 + b * 4], v = this.colVisible(4 + b * 4);
        if (!v) continue;
        var x0 = c1.x - this.step * .55, x1 = c4.x + this.step * .55, hh = Math.max(c1.h, c4.h) + 16;
        ctx.strokeStyle = rgba(COL.dn, .14 * A * v);
        roundRect(ctx, x0, this.cy - hh, x1 - x0, hh * 2, 10); ctx.stroke();
        ctx.fillStyle = rgba(COL.dn, .55 * A * v);
        ctx.font = '500 11px "IBM Plex Mono", monospace'; ctx.textAlign = 'center';
        ctx.fillText('B' + (b + 1), (x0 + x1) / 2, this.cy + hh + 16);
      }
      ctx.fillStyle = rgba(COL.io, .6 * A);
      ctx.fillText('embed', cols[0].x, this.cy + cols[0].h + 32);
      ctx.fillText('LM head', cols[cols.length - 1].x, this.cy + cols[cols.length - 1].h + 32);
    }

    ctx.lineWidth = 0.8;
    for (c = 0; c < this.edges.length; c++) {
      var vis = Math.min(this.colVisible(c), this.colVisible(c + 1));
      if (!vis) continue;
      var L = this.edges[c], Acol = cols[c], Bcol = cols[c + 1];
      var hot = this.hoverCol === c || this.hoverCol === c + 1;
      ctx.strokeStyle = rgba(Bcol.kind === 'at' || Acol.kind === 'at' ? COL.at : COL.edge, (hot ? .42 : .13) * vis * A);
      ctx.beginPath();
      for (var e = 0; e < L.length; e++) {
        var n1 = Acol.nodes[L[e][0]], n2 = Bcol.nodes[L[e][1]];
        ctx.moveTo(n1.x, n1.y); ctx.lineTo(n2.x, n2.y);
      }
      ctx.stroke();
    }

    for (c = 0; c < cols.length; c++) {
      col = cols[c];
      if (col.kind !== 'at') continue;
      var va = this.colVisible(c); if (!va) continue;
      var breathe = .6 + .4 * Math.sin(t * 2 + c);
      ctx.strokeStyle = rgba(COL.at, (this.hoverCol === c ? .5 : .16 + .1 * breathe) * va * A);
      ctx.lineWidth = .8;
      ctx.beginPath();
      for (i = 0; i < col.nodes.length; i++) for (var j = i + 2; j < col.nodes.length; j += 2) {
        var a1 = col.nodes[i], a2 = col.nodes[j], bend = (a2.y - a1.y) * .35;
        ctx.moveTo(a1.x, a1.y); ctx.quadraticCurveTo(col.x + bend, (a1.y + a2.y) / 2, a2.x, a2.y);
      }
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (c = 0; c < cols.length; c++) {
      col = cols[c];
      var vn = this.colVisible(c); if (!vn) continue;
      var spr = this.sprites[col.kind], hotc = this.hoverCol === c;
      var sz = (col.kind === 'at' ? 15 : col.kind === 'io' ? 13 : 12) * (hotc ? 1.35 : 1) * (.4 + .6 * vn) * this.nodeScale;
      for (i = 0; i < col.nodes.length; i++) {
        var nd = col.nodes[i], tw = .75 + .25 * Math.sin(t * 1.6 + nd.ph);
        ctx.globalAlpha = Math.min(1, vn * tw * A);
        var dx = Math.cos(t * .6 + nd.ph) * 1.2, dy = Math.sin(t * .7 + nd.ph) * 1.2;
        ctx.drawImage(spr, nd.x + dx - sz / 2, nd.y + dy - sz / 2, sz, sz);
      }
    }

    if (this.progress >= 1) while (this.pulses.length < this.maxPulses && Math.random() < .25) this.spawn();
    for (var k = this.pulses.length - 1; k >= 0; k--) {
      var P = this.pulses[k];
      P.t += dt / P.dur;
      if (P.t >= 1) {
        P.c++; P.t = 0; P.i = P.j;
        if (P.c >= cols.length - 1) { this.pulses.splice(k, 1); continue; }
      }
      if (!this.edges[P.c] || !cols[P.c + 1]) { this.pulses.splice(k, 1); continue; }   // layout changed (resize)
      if (P.t === 0) {
        var options = this.edges[P.c].filter(function (ed) { return ed[0] === P.i; });
        P.j = options.length ? options[(Math.random() * options.length) | 0][1] : 0;
      }
      var s1 = cols[P.c].nodes[P.i], s2 = cols[P.c + 1].nodes[P.j];
      if (!s1 || !s2) { this.pulses.splice(k, 1); continue; }
      var px = s1.x + (s2.x - s1.x) * P.t, py = s1.y + (s2.y - s1.y) * P.t;
      P.hist.push(px, py); if (P.hist.length > 16) P.hist.splice(0, 2);
      var pk = cols[P.c + 1].kind === 'at' ? 'at' : 'io';
      var ps = this.nodeScale;
      for (var h = 0; h < P.hist.length; h += 2) {
        ctx.globalAlpha = (h / P.hist.length) * .5 * A;
        ctx.drawImage(this.sprites[pk], P.hist[h] - 4 * ps, P.hist[h + 1] - 4 * ps, 8 * ps, 8 * ps);
      }
      ctx.globalAlpha = A;
      ctx.drawImage(this.sprites[pk], px - 7 * ps, py - 7 * ps, 14 * ps, 14 * ps);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.explain) this.drawExplain(A);
  };

  // Plain-language labels, drawn upright in screen space:
  //   INPUT · data in  ->  24 neural layers + 8 attention layers  ->  OUTPUT · prediction
  QwenNet.prototype.drawExplain = function (A) {
    var ctx = this.ctx, cols = this.cols, vert = this.vert, cy = this.cy;
    var first = cols[0], last = cols[cols.length - 1], mid = cols[(cols.length / 2) | 0];
    var vIn = this.colVisible(0), vOut = this.colVisible(cols.length - 1);
    var ta = Math.min(1, A * 1.9);                  // text stays legible while the dots are dimmed
    function P(fx, cx) { return vert ? [cx, fx] : [fx, cx]; }   // flow/cross -> screen
    ctx.textBaseline = 'middle';

    function label(pt, align, head, tail, vis) {
      if (vis <= 0) return;
      ctx.textAlign = align;
      ctx.font = '600 11px "JetBrains Mono", "IBM Plex Mono", monospace';
      var hw = ctx.measureText(head).width;
      ctx.font = '400 11px "Inter", system-ui, sans-serif';
      var tw = ctx.measureText(tail).width;
      var total = hw + tw, x0 = align === 'center' ? pt[0] - total / 2 : align === 'right' ? pt[0] - total : pt[0];
      ctx.textAlign = 'left';
      ctx.font = '600 11px "JetBrains Mono", "IBM Plex Mono", monospace';
      ctx.fillStyle = rgba(COL.io, .95 * ta * vis);
      ctx.fillText(head, x0, pt[1]);
      ctx.font = '400 11px "Inter", system-ui, sans-serif';
      ctx.fillStyle = rgba(COL.io, .6 * ta * vis);
      ctx.fillText(tail, x0 + hw, pt[1]);
    }

    if (vert) {
      label(P(first.x - 22, cy), 'center', 'INPUT', '  ·  data in', vIn);
      label(P(last.x + 24, cy), 'center', 'OUTPUT', '  ·  prediction', vOut);
    } else {
      label(P(first.x - 4, cy - first.h - 22), 'left', 'INPUT', '  ·  data in', vIn);
      label(P(last.x + 4, cy - last.h - 22), 'right', 'OUTPUT', '  ·  prediction', vOut);
    }

    // legend: what the two kinds of layer are
    var vMid = this.colVisible(cols.length - 1);
    if (vMid <= 0) return;
    var lp = vert ? P(last.x + 44, cy) : P(mid.x, cy + mid.h + 30);
    var items = [[COL.dn, '24 neural layers'], [COL.at, '8 attention layers']];
    ctx.font = '400 11px "Inter", system-ui, sans-serif';
    var gap = 18, widths = items.map(function (it) { return 12 + ctx.measureText(it[1]).width; });
    var total = widths[0] + gap + widths[1], x = lp[0] - total / 2;
    ctx.textAlign = 'left';
    for (var k = 0; k < items.length; k++) {
      ctx.globalAlpha = ta * vMid;
      ctx.drawImage(this.sprites[k ? 'at' : 'dn'], x - 4, lp[1] - 8, 16, 16);
      ctx.globalAlpha = 1;
      ctx.fillStyle = rgba(COL.io, .7 * ta * vMid);
      ctx.fillText(items[k][1], x + 12, lp[1]);
      x += widths[k] + gap;
    }
  };

  QwenNet.prototype.colAt = function (mx) {
    var best = -1, bd = this.step * .6;
    for (var c = 0; c < this.cols.length; c++) {
      var d = Math.abs(this.cols[c].x - mx);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  QwenNet.prototype.bindHover = function (cb) {
    var self = this;
    this.cv.addEventListener('pointermove', function (e) {
      var r = self.cv.getBoundingClientRect();
      var c = self.colAt(e.clientX - r.left);
      self.hoverCol = c;
      cb(c >= 0 ? self.describe(c) : null, e.clientX - r.left, e.clientY - r.top);
    });
    this.cv.addEventListener('pointerleave', function () { self.hoverCol = -1; cb(null); });
  };
  QwenNet.prototype.describe = function (c) {
    var col = this.cols[c];
    if (col.idx === -1) return { title: 'Token embedding', lines: ['vocab 248,320 → hidden 4,096'] };
    if (col.idx === 32) return { title: 'LM head', lines: ['hidden 4,096 → vocab 248,320', '+ 1 multi-token-prediction layer'] };
    var L = col.idx + 1;
    if (col.kind === 'at') return { title: 'Layer ' + L + ' · Gated Attention', lines: ['16 Q heads · 4 KV heads · dim 256', 'then FFN 4,096 → 12,288 → 4,096', 'block ' + (col.block + 1) + ' of 8'] };
    return { title: 'Layer ' + L + ' · Gated DeltaNet', lines: ['16 QK heads · 32 V heads · dim 128', 'then FFN 4,096 → 12,288 → 4,096', 'block ' + (col.block + 1) + ' of 8'] };
  };

  /* ===========================================================================
     FlagNet — the hero network, in the style of a "data fan":
       left   : three input streams of binary (red, white, black bands of the flag)
       fan    : every input feeds every node of the middle layer through a smooth
                curved weight; a weight's strength sets its thickness and brightness
       middle : the first layer, a column of nodes at the centre of the stage
       right  : 32 layers of binary digits starting from the middle — the flag of Iraq,
                with the Takbir (الله أكبر) in green digits in the white band
     The network does not move. Only the nodes do: a wind wave of light runs across the
     digits and dots, and a few digits flip between 0 and 1. On load, the weights draw
     out to the middle, then the flag builds layer by layer from the middle outwards.
     =========================================================================== */
  var FLAG_KEYS = ['red', 'white', 'black', 'green'];
  var FCOL = { red: [235, 45, 70], white: [236, 242, 250], black: [120, 128, 142], green: [34, 190, 104] };

  function FlagNet(canvas, opts) {
    this.edgeLayer = document.createElement('canvas');
    this.glyphs = {};
    setup(this, canvas, opts);
    this.resize();
    var self = this;
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load('700 40px "Reem Kufi"'), document.fonts.load('500 12px "IBM Plex Mono"')])
        .then(function () { self.build(); }, function () {});
    }
  }
  FlagNet.prototype.start = start;
  FlagNet.prototype.stop = stop;
  FlagNet.prototype.resize = function () { measure(this); this.build(); };

  // the flag as a lookup picture: which colour sits under a point of the wall
  FlagNet.prototype.flagLookup = function (w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    FlagArt.paint(g, w, h, FlagArt.country(), { red: '#f00', white: '#fff', black: '#000', green: '#0f0' }, { takbirSize: .86, takbirMaxW: .78, takbirY: 1.56 });
    var d = g.getImageData(0, 0, w, h).data;
    return function (x, y) {
      var ix = Math.max(0, Math.min(w - 1, x | 0)), iy = Math.max(0, Math.min(h - 1, y | 0)), i = (iy * w + ix) * 4;
      var r = d[i], gg = d[i + 1];
      if (gg > 128 && r < 128) return 'green';
      if (r > 128 && gg > 128) return 'white';
      if (r > 128) return 'red';
      return 'black';
    };
  };

  // pre-drawn glowing glyphs: "0", "1" and a dot, in each flag colour
  FlagNet.prototype.makeGlyphs = function (fs) {
    var dpr = this.dpr, self = this, pad = Math.ceil(fs * 0.6);
    this.glyphs = {}; this.gW = Math.ceil(fs * 0.62) + pad * 2; this.gH = Math.ceil(fs * 1.1) + pad * 2;
    FLAG_KEYS.forEach(function (k) {
      ['0', '1'].forEach(function (ch) {
        var c = document.createElement('canvas'); c.width = Math.ceil(self.gW * dpr); c.height = Math.ceil(self.gH * dpr);
        var g = c.getContext('2d'); g.scale(dpr, dpr);
        g.font = '500 ' + fs + 'px "IBM Plex Mono", Consolas, monospace';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = rgba(FCOL[k], .9); g.shadowBlur = fs * 0.55;
        g.fillStyle = rgba(FCOL[k], 1);
        g.fillText(ch, self.gW / 2, self.gH / 2);
        self.glyphs[k + ch] = c;
      });
      self.glyphs[k + '.'] = sprite(FCOL[k], 32);
    });
  };

  FlagNet.prototype.build = function () {
    var W = this.W, H = this.H, o = this.opts, rnd = mulberry(31);
    var top = (o.top != null ? o.top : 0.14) * H, bottom = (o.bottom != null ? o.bottom : 0.74) * H;
    var fh = bottom - top;
    var midX = W * (o.midX != null ? o.midX : 0.5);        // where the flag wall starts
    var wallX0 = midX + W * 0.025, wallX1 = W * (1 - (o.padX != null ? o.padX : 0.03));
    var LAYERS_N = 32, colStep = (wallX1 - wallX0) / (LAYERS_N - 1);
    var rows = Math.round(fh / Math.max(8, colStep * 1.05));
    rows = Math.max(15, Math.min(42, rows)); rows -= rows % 3;
    var rowStep = fh / (rows - 1);
    var fs = Math.max(7, Math.min(13, Math.min(colStep * 1.15, rowStep * 1.05)));
    this.makeGlyphs(fs);
    var look = this.flagLookup(Math.max(8, Math.round(wallX1 - wallX0)), Math.max(8, Math.round(fh)));

    // middle layer
    var mid = [];
    for (var r = 0; r < rows; r++) {
      var y = top + r * rowStep;
      mid.push({ x: midX, y: y, k: look(0, y - top), v: r / (rows - 1) });
    }
    // the 32-layer flag wall
    var cells = [];
    for (var L = 0; L < LAYERS_N; L++) {
      for (r = 0; r < rows; r++) {
        var x = wallX0 + L * colStep; y = top + r * rowStep;
        cells.push({ x: x, y: y, L: L, k: look(x - wallX0, y - top), ch: rnd() < .5 ? '0' : '1', u: L / (LAYERS_N - 1), v: r / (rows - 1), ph: rnd() * 6.28 });
      }
    }
    // the input streams, left of the fan
    var cy = (top + bottom) / 2, gap = fh * 0.27;
    // one input stream per flag band; each stream's weights mix the colours that band carries
    // on the flag: [colour, share] — e.g. Jordan's top band is half black, half the red triangle
    var MIX = {
      iraq:   [[['red', 1]], [['white', .72], ['green', .28]], [['black', 1]]],
      syria:  [[['green', 1]], [['white', .78], ['red', .22]], [['black', 1]]],
      jordan: [[['black', .5], ['red', .5]], [['red', .62], ['white', .38]], [['red', .5], ['green', .5]]]
    };
    var mix = MIX[FlagArt.country()] || MIX.iraq;
    function pick(m) { var r = rnd(), acc = 0; for (var q = 0; q < m.length; q++) { acc += m[q][1]; if (r < acc) return m[q][0]; } return m[0][0]; }
    var inputs = [
      { m: mix[0], k: mix[0][0][0], y: cy - gap }, { m: mix[1], k: mix[1][0][0], y: cy }, { m: mix[2], k: mix[2][0][0], y: cy + gap }
    ];
    var sx = W * (o.inputX != null ? o.inputX : 0.2), streamX0 = W * 0.015, streams = [];
    var sStep = fs * 0.78;
    inputs.forEach(function (inp) {
      for (var x = sx - sStep * 0.8; x > streamX0; x -= sStep * (0.9 + rnd() * 0.5)) {
        streams.push({ x: x, y: inp.y, k: pick(inp.m), ch: rnd() < .5 ? '0' : '1', a: Math.pow((x - streamX0) / (sx - streamX0), 1.4), ph: rnd() * 6.28 });
      }
    });

    this.mid = mid; this.cells = cells; this.streams = streams; this.inputs = inputs;
    this.top = top; this.bottom = bottom; this.midX = midX; this.sx = sx;
    this.wallX0 = wallX0; this.wallX1 = wallX1; this.colStep = colStep; this.rowStep = rowStep; this.fs = fs;
    this.dotSize = Math.max(4, Math.min(9, rowStep * 0.8));

    // the weights: smooth curves from every input to every node of the middle layer
    var el = this.edgeLayer, dpr = this.dpr;
    el.width = Math.round(W * dpr); el.height = Math.round(H * dpr);
    var g = el.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (var i = 0; i < inputs.length; i++) {
      var inp = inputs[i];
      for (r = 0; r < rows; r++) {
        var n = mid[r];
        for (var dup = 0; dup < 2; dup++) {                       // two strands per weight, like fibres
          var w = rnd(), lw = .45 + w * 1.05, al = .07 + w * .26;
          var bend = (mid[r].x - sx) * (0.42 + rnd() * 0.16);
          var grad = g.createLinearGradient(sx, 0, n.x, 0);
          var ck = pick(inp.m), dark = ck === 'black';
          var col = dark ? [52, 58, 72] : FCOL[ck];            // black strands: dark, drawn solid so they show
          if (dark) { al = Math.min(1, al * 2.6 + .12); lw += .25; }
          g.globalCompositeOperation = dark ? 'source-over' : 'lighter';
          grad.addColorStop(0, rgba(col, Math.min(1, al * 1.6)));
          grad.addColorStop(.55, rgba(col, al));
          grad.addColorStop(1, rgba(col, Math.min(1, al * 1.25)));
          g.beginPath();
          g.moveTo(sx, inp.y);
          g.bezierCurveTo(sx + bend, inp.y, n.x - bend, n.y + (dup ? 1.5 : -1.5), n.x, n.y);
          if (dark) {                                          // a thin silver edge so black reads on the dark stage
            g.strokeStyle = 'rgba(176,188,206,' + (.10 + w * .16).toFixed(3) + ')'; g.lineWidth = lw + 1.5;
            g.stroke();
          }
          g.strokeStyle = grad; g.lineWidth = lw;
          g.stroke();
        }
      }
      // bright knot where each stream enters the fan
      g.globalCompositeOperation = 'lighter';
      var kc = inp.k === 'black' ? [150, 158, 172] : FCOL[inp.k];
      var kg = g.createRadialGradient(sx, inp.y, 0, sx, inp.y, fs * 1.6);
      kg.addColorStop(0, rgba(kc, .95)); kg.addColorStop(1, rgba(kc, 0));
      g.fillStyle = kg; g.beginPath(); g.arc(sx, inp.y, fs * 1.6, 0, 6.29); g.fill();
    }
    // short weights from the middle layer into layer 1 of the wall
    for (r = 0; r < rows; r++) {
      g.strokeStyle = rgba(FCOL[mid[r].k], .22); g.lineWidth = .7;
      g.beginPath(); g.moveTo(midX, mid[r].y); g.lineTo(wallX0, mid[r].y); g.stroke();
    }
  };

  FlagNet.prototype.draw = function (now) {
    var ctx = this.ctx, W = this.W, H = this.H, A = this.alpha;
    ctx.clearRect(0, 0, W, H);
    if (A <= 0.01 || !this.cells) return;
    var t = now / 1000, p = Math.min(1, this.progress);
    var pFan = Math.min(1, p / 0.45), pWall = Math.max(0, (p - 0.45) / 0.55);

    // weights draw out from the inputs to the middle
    var fanX = this.sx + (this.midX - this.sx + 4) * pFan;
    ctx.save(); ctx.globalAlpha = A;
    ctx.beginPath(); ctx.rect(0, 0, pWall > 0 ? this.wallX0 + 2 : fanX, H); ctx.clip();
    ctx.drawImage(this.edgeLayer, 0, 0, W, H);
    ctx.restore();

    ctx.globalCompositeOperation = 'lighter';
    var gW = this.gW, gH = this.gH, gl = this.glyphs, i, c, wave;

    // input streams (data, twinkling in place)
    for (i = 0; i < this.streams.length; i++) {
      c = this.streams[i];
      ctx.globalAlpha = A * c.a * (.55 + .45 * Math.sin(t * 2.4 + c.ph)) * Math.min(1, pFan * 3);
      ctx.drawImage(gl[c.k + c.ch], c.x - gW / 2, c.y - gH / 2, gW, gH);
    }

    // middle layer nodes
    if (pFan >= 1) {
      var ds = this.dotSize;
      for (i = 0; i < this.mid.length; i++) {
        c = this.mid[i];
        wave = .5 + .5 * Math.sin(c.v * 9 - t * 2.6);
        var s = ds * (.8 + .5 * wave);
        ctx.globalAlpha = A * (.6 + .4 * wave);
        ctx.drawImage(gl[c.k + '.'], c.x - s, c.y - s, s * 2, s * 2);
      }
    }

    // the flag wall: 32 layers built from the middle outwards; a wind wave of light crosses it
    if (pWall > 0) {
      var shown = pWall * 32;
      for (i = 0; i < this.cells.length; i++) {
        c = this.cells[i];
        var appear = Math.max(0, Math.min(1, shown - c.L));
        if (!appear) continue;
        if (Math.random() < 0.0015) c.ch = c.ch === '0' ? '1' : '0';          // a digit flips now and then
        wave = .5 + .5 * Math.sin(c.u * Math.PI * 2 * 1.5 - t * 2.2 + c.v * 1.1);
        var edgeFade = c.u > .86 ? 1 - (c.u - .86) / .14 * .55 : 1;           // softer right edge, like the reference
        var base = c.k === 'black' ? .62 : c.k === 'green' ? 1 : .8;
        ctx.globalAlpha = A * appear * edgeFade * base * (.5 + .5 * wave);
        var sc = .9 + .22 * wave;
        ctx.drawImage(gl[c.k + c.ch], c.x - gW * sc / 2, c.y - gH * sc / 2, gW * sc, gH * sc);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  window.QwenNet = QwenNet;
  window.FlagNet = FlagNet;
})();
