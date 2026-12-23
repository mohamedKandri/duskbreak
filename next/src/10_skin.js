/* =====================================================================
   REAL 3D CHARACTERS
   A character is one skin over bones. The skin is built once from rings of points; every frame only the
   bones are sent. Model space: x forward, y up, z to the character's right.
   Colours are numbers into a palette that holds a light and a shade tone, so a second outfit is only a
   second palette. Folds, seams, muscles, armour edges and glowing cracks are painted, in code, on two
   sheets that are wrapped around the skin.
   ===================================================================== */
const LOOK = { cloth: 0, flesh: 1, metal: 2, hair: 3, face: 4, fire: 5, glow: 6 };
const FX = [1, 0, 0], UP = [0, 1, 0], RT = [0, 0, 1], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const soft = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }, bell = (d, w) => Math.exp(-d * d / (w * w));
/* A ring around c: angle -180 to 180 degrees, 0 points along u, 90 along w. grow(angle) shapes it. */
const ring = (c, u, w, ru, rw, seg = 14, grow) => Array.from({ length: seg }, (_, j) => { const a = j / seg * 6.28319 - 3.14159, g = grow ? grow(a) : 1; return [0, 1, 2].map(k => c[k] + u[k] * Math.cos(a) * ru * g + w[k] * Math.sin(a) * rw * g); });
/* A smooth line through points of any size. A point marked `cut` (or in `cuts`) is a sharp corner. */
function spline(pts, per, closed, cuts) {
  const n = pts.length, D = pts[0].length, out = [], P = i => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)], C = i => { i = closed ? (i + n) % n : i; return i <= 0 && !closed || i >= n - 1 && !closed || pts[i].cut || cuts && cuts(i); };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = P(i), b = P(i + 1), za = P(i - 1), zb = P(i + 2), ca = C(i), cb = C(i + 1);
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = -2 * t3 + 3 * t2, h3 = t3 - 2 * t2 + t, h4 = t3 - t2, q = [];
      for (let k = 0; k < D; k++) q.push(h1 * a[k] + h2 * b[k] + h3 * (ca ? b[k] - a[k] : (b[k] - za[k]) / 2) + h4 * (cb ? b[k] - a[k] : (zb[k] - a[k]) / 2));
      out.push(q);
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out;
}
const corner = p => { p.cut = 1; return p; };

/* ---------- Painting ----------
   Sheet one holds three things in its colours: red = ink line, green = shade, blue = light. Sheet two holds marks in a
   second colour: seams, scars, glowing cracks. A field is a part of the sheets that belongs to one piece of the skin;
   its brush takes the piece's own numbers: across (degrees round a limb, 0 = front, 90 = outside) and along. */
class Art {
  constructor(size = 2048, k = 5.2) {
    this.size = size; this.k = k; this.x = this.y = 3; this.h = 0;
    [this.ink, this.acc] = [0, 1].map(i => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.globalCompositeOperation = i ? 'lighten' : 'lighter'; return g; });
  }
  /* w x h: size in units; a0..a1 and v0..v1: the numbers at its edges. */
  field(w, h, a0, a1, v0, v1, draw, wrap = false, k = this.k) {
    const W = Math.max(4, Math.round(w * k)), H = Math.max(4, Math.round(Math.abs(h) * k));
    if (this.x + W + 4 > this.size) { this.x = 3; this.y += this.h + 6; this.h = 0; }
    if (this.y + H + 4 > this.size) throw new Error('painting sheet is full');
    const f = { x: this.x, y: this.y, W, H, a0, a1, v0, v1, size: this.size }; this.x += W + 6; this.h = Math.max(this.h, H);
    if (draw) draw(this.brush(f, k, wrap)); return f;
  }
  brush(f, k, wrap) {
    const X = a => f.x + (a - f.a0) / (f.a1 - f.a0) * f.W, Y = v => f.y + (v - f.v0) / (f.v1 - f.v0) * f.H;
    const line = (pts, closed) => { const q = pts.map(p => { const o = [X(p[0]), Y(p[1])]; if (p[2]) o.cut = 1; return o; }); return q.length < 3 && !closed ? q : spline(q, 7, closed); };
    const put = (g, col, poly, mode) => {
      g.save(); g.beginPath(); g.rect(f.x - 2, f.y - 2, f.W + 4, f.H + 4); g.clip(); if (mode) g.globalCompositeOperation = mode; g.fillStyle = col;
      for (const d of wrap ? [0, -f.W, f.W] : [0]) { g.beginPath(); poly.forEach(([x, y], i) => i ? g.lineTo(x + d, y) : g.moveTo(x + d, y)); g.closePath(); g.fill(); } g.restore();
    };
    const tone = v => `rgb(${Math.round(clamp(v, 0, 1) * 255)},0,0)`, hurt = v => `rgb(0,${Math.round(clamp(v, 0, 1) * 255)},0)`;
    /* a line that swells and thins like a brush stroke; lo and hi: thickness at its two ends as a share of w */
    const stroke = (g, col, pts, w, lo, hi, mode) => {
      const p = line(pts), n = p.length - 1, L = [], R = [];
      p.forEach((c, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, t = i / n, s = Math.max(0.35, w * k / 2 * Math.min(lerp(lo, 1, soft(t / 0.45)), lerp(hi, 1, soft((1 - t) / 0.45)))); L.push([c[0] - dy / l * s, c[1] + dx / l * s]); R.push([c[0] + dy / l * s, c[1] - dx / l * s]); });
      put(g, col, [...L, ...R.reverse()], mode);
    };
    const { ink, acc } = this;
    return { f, X, Y,
      line: (pts, w = 0.5, lo = 0.25, hi = 0.25) => stroke(ink, '#f00', pts, w, lo, hi), inkFill: pts => put(ink, '#f00', line(pts, true)),
      dim: pts => put(ink, '#0f0', line(pts, true)), fold: (pts, w, lo = 0.1, hi = 0.1) => stroke(ink, '#0f0', pts, w, lo, hi),
      lit: pts => put(ink, '#00f', line(pts, true)), gleam: (pts, w, lo = 0.1, hi = 0.1) => stroke(ink, '#00f', pts, w, lo, hi),
      clear: pts => put(ink, '#f0f', line(pts, true), 'multiply'), blank: pts => put(ink, '#000', line(pts, true), 'source-over'),
      mark: (pts, v = 1) => put(acc, tone(v), line(pts, true)), vein: (pts, w, v = 1, lo = 0.25, hi = 0.25) => stroke(acc, tone(v), pts, w, lo, hi),
      /* damage: `when` 0 shows it only near defeat, 1 at once */
      wound: (pts, w, when) => stroke(acc, hurt(when), pts, w, 0.1, 0.1), soot: (pts, when) => put(acc, hurt(when), line(pts, true)),
      /* a glowing crack: a wide dim border and a bright middle */
      crack: (pts, w, lo = 0.2, hi = 0.1) => { stroke(ink, '#f00', pts, w * 1.9, lo, hi); stroke(acc, tone(0.42), pts, w * 1.35, lo, hi); stroke(acc, tone(1), pts, w * 0.6, lo, hi); },
      gash: (pts, k2 = 0.55) => { const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]), q = s => pts.map(p => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s, p[2]]); put(ink, '#f00', line(q(1.22), true)); put(acc, tone(0.45), line(q(1), true)); put(acc, tone(1), line(q(k2), true)); } };
  }
  textures() {
    const make = (g, inner, format) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, format, gl.UNSIGNED_BYTE, g.canvas); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (S3.aniso) gl.texParameterf(gl.TEXTURE_2D, S3.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; };
    const t = [make(this.ink, gl.RGB8, gl.RGB), make(this.acc, gl.RG8, gl.RG)]; this.ink.canvas.width = this.acc.canvas.width = 1; return t;
  }
}

/* ---------- Building the skin ---------- */
const SKIN_FLOATS = 21;
class Skin {
  constructor(size, k) { this.v = []; this.i = []; this.n = 0; this.art = new Art(size, k); this.blank = this.art.field(2, 2, 0, 1, 0, 1); }
  /* Rings of points become a closed tube.
     pal: colour, or [from, to] with mix(ring) between them, or a function (ring, column) giving either
     bone(point, ring, column): [bone, bone, share of the second], for cloth between two chains with [bone, bone, share, share of this pair] added
     mat: how it is lit     line: how thick its outline is
     art: its field; at: how far along each ring is; u(column): how far across     acc: colour of the painted marks
     sway: how freely it flutters     flat: facets     round: outline and light as one ball round this point
     puff: [centre, share] light it partly like a ball, for hair and fur */
  loft(rings, o) {
    const R = rings.length, S = rings[0].length, P = rings.flat(), F = [], paint = typeof o.pal === 'function' ? o.pal : () => o.pal, at = (i, j) => [i * S + j % S, i, j];
    const mid = r => V.mul(r.reduce((a, b) => V.add(a, b), [0, 0, 0]), 1 / S);
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < S; j++) { const c = paint(i, j); if (c === null) continue; F.push([at(i, j), at(i, j + 1), at(i + 1, j + 1), c, i], [at(i, j), at(i + 1, j + 1), at(i + 1, j), c, i]); }
    if (!o.openStart) { P.push(mid(rings[0])); const k = [P.length - 1, 0, S / 2]; for (let j = 0; j < S; j++) F.push([k, at(0, j + 1), at(0, j), paint(0, j), 0]); }
    if (!o.openEnd) { P.push(mid(rings[R - 1])); const k = [P.length - 1, R - 1, S / 2]; for (let j = 0; j < S; j++) F.push([k, at(R - 1, j), at(R - 1, j + 1), paint(R - 2, j), R - 2]); }
    const c0 = mid(rings[R >> 1]); let vol = 0;
    if (o.outer) { const [a, b, c] = F[(o.outer[2] ?? 2) * S * 2 + o.outer[0] * 2]; vol = V.dot(V.cross(V.sub(P[b[0]], P[a[0]]), V.sub(P[c[0]], P[a[0]])), o.outer[1]); }      // open sheets say which side is out
    else for (const [a, b, c] of F) vol += V.dot(V.sub(P[a[0]], c0), V.cross(V.sub(P[b[0]], c0), V.sub(P[c[0]], c0)));
    if (o.flip) vol = -vol;
    const N = P.map(() => [0, 0, 0]), fn = [];
    for (const f of F) {
      if (vol < 0) [f[1], f[2]] = [f[2], f[1]];
      const n = V.cross(V.sub(P[f[1][0]], P[f[0][0]]), V.sub(P[f[2][0]], P[f[0][0]])); fn.push(V.norm(n)); for (let k = 0; k < 3; k++) { const q = N[f[k][0]]; q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; }
    }
    N.forEach((n, i) => { N[i] = V.norm(n); });
    const seen = new Map(), A = o.art || this.blank, U = o.u || (j => j / S), size = A.size, line = o.noLine ? 0 : o.line ?? 1, along = o.at || (i => lerp(A.v0, A.v1, i / (R - 1))), mixAt = o.mix || (() => 0), sway = o.sway || 0;
    F.forEach((f, q) => {
      const c = f[3], two = Array.isArray(c), a = two ? c[0] : c, b = two ? c[1] : c;
      for (let k = 0; k < 3; k++) {
        const [id, i, j] = f[k], key = ((id * 2 + (j === S && !o.u ? 1 : 0)) * 32 + a) * 32 + b; let v = o.flat ? undefined : seen.get(key);
        if (v === undefined) {
          const p = P[id], w = typeof o.bone === 'function' ? o.bone(p, i, j) : [o.bone, o.bone, 0], ou = o.round ? V.norm(V.sub(p, o.round)) : V.mul(N[id], line); let n = o.flat ? fn[q] : N[id];
          if (o.puff) n = V.norm(V.add(V.mul(n, 1 - o.puff[1]), V.mul(V.norm(V.sub(p, o.puff[0])), o.puff[1])));
          const tu = o.art ? (A.x + U(j) * A.W) / size : (A.x + 5) / size, tv = o.art ? (A.y + clamp((along(i) - A.v0) / (A.v1 - A.v0), 0, 1) * A.H) / size : (A.y + 5) / size;
          v = this.n++; this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], ou[0], ou[1], ou[2], a, b, two ? mixAt(i, p, j) : 0, o.acc ?? 0, w[0] + (w[3] || 0) * 256, w[1] + (w[4] || 0) * 256, Math.min(0.999, w[2]) + Math.round((w[5] || 0) * 1000), w[6] || 0, o.mat || 0, typeof sway === 'function' ? sway(i, p) : sway, tu, tv); seen.set(key, v);
        }
        this.i.push(v);
      }
    });
  }
  /* A limb or trunk. rows: [place along it, front, outside, back = front, inside = outside], sizes from its axis; two rows close together make an edge.
     frame(v): [point on the axis, forward, outward]. paint(brush): the brush also knows F and B(outward, v), O and I(forward, v): places as seen from the front, back, outside and inside. */
  tube(rows, frame, o) {
    const q = o.q ?? 1, seg = o.seg || 20, full = rows.map(([v, f, w, b = f, i = w]) => [v, f, w, b, i]), edge = i => i > 0 && Math.abs(full[i][0] - full[i - 1][0]) < 0.75 || i < full.length - 1 && Math.abs(full[i + 1][0] - full[i][0]) < 0.75;
    const R = o.per === 1 ? full : spline(full, o.per || 3, false, edge), pw = (x, e) => Math.sign(x) * Math.abs(x) ** e, back = full[full.length - 1][0] < full[0][0];
    const size = v => { let i = 0; while (i < R.length - 2 && (back ? R[i + 1][0] > v : R[i + 1][0] < v)) i++; const a = R[i], b = R[i + 1], k = clamp((v - a[0]) / (b[0] - a[0] || 1), 0, 1); return a.map((x, n) => lerp(x, b[n], k)); };
    const deg = 57.29578, asin = x => Math.asin(clamp(x, -1, 1)) * deg, acos = x => Math.acos(clamp(x, -1, 1)) * deg, sd = (z, v) => { const s = size(v); return asin(pw(z / (z > 0 ? s[2] : s[4]), 1 / q)); }, fd = (x, v) => { const s = size(v); return acos(pw(x / (x > 0 ? s[1] : s[3]), 1 / q)); };
    let art = o.art;
    if (o.paint) {
      const vs = R.map(r => r[0]), v0 = Math.max(...vs), v1 = Math.min(...vs), top = back ? v0 : v1, end = back ? v1 : v0, girth = Math.max(...R.map(r => (r[1] + r[3] + r[2] + r[4]) * 1.6)), g = this.art;
      art = g.field(girth, v0 - v1, -180, 180, top, end, null, true); const b = g.brush(art, g.k, true);
      Object.assign(b, { F: (z, v, c) => [sd(z, v), v, c], B: (z, v, c) => [180 - sd(z, v), v, c], O: (x, v, c) => [fd(x, v), v, c], I: (x, v, c) => [-fd(x, v), v, c] }); o.paint(b);
    }
    const rings = R.map(([v, f, w, b, i]) => { const [c, u, n] = frame(v); return Array.from({ length: seg }, (_, j) => { const a = j / seg * 6.28319 - 3.14159, x = pw(Math.cos(a), q), z = pw(Math.sin(a), q), g = o.grow ? o.grow(a, v) : 1, X = x * (x > 0 ? f : b) * g, Z = z * (z > 0 ? w : i) * g, p = [c[0] + u[0] * X + n[0] * Z, c[1] + u[1] * X + n[1] * Z, c[2] + u[2] * X + n[2] * Z]; return o.bend ? o.bend(p, a, v) : p; }); });
    this.loft(rings, { ...o, art, at: i => R[i][0], bone: typeof o.bone === 'function' ? (p, i, j) => o.bone(p, R[i][0], j) : o.bone, pal: typeof o.pal === 'function' ? (i, j) => o.pal((R[i][0] + R[Math.min(R.length - 1, i + 1)][0]) / 2, j / seg * 360 - 180, i) : o.pal, mix: o.mix && ((i, p) => o.mix(R[i][0], p)) });
    return { art, size, at: (a, v, off = 0) => { const s = size(v), [c, u, n] = frame(v), x = pw(Math.cos(a / deg), q), z = pw(Math.sin(a / deg), q), X = x * ((x > 0 ? s[1] : s[3]) + off), Z = z * ((z > 0 ? s[2] : s[4]) + off); return [0, 1, 2].map(k => c[k] + u[k] * X + n[k] * Z); } };
  }
  /* A pointed lock of hair, fur or flame along a line of points. w, t: half its width and thickness. o.face: the way its broad side looks.
     o.root: width at the root; o.top: where it is widest; o.tip: how suddenly it ends. */
  lock(path, w, t, o) {
    const n = o.n || 9, seg = o.seg || 8, top = o.top ?? 0.35, root = o.root ?? 0.7, tip = o.tip ?? 1.6, fine = spline(path, 12), last = fine.length - 1, pt = k => { const q = k * last, i = Math.min(last - 1, Math.floor(q)); return mix3(fine[i], fine[i + 1], q - i); };
    const face = o.face || RT, F = typeof face === 'function' ? face : () => face, rings = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, c = pt(k), d = V.norm(V.sub(pt(Math.min(1, k + 0.03)), pt(Math.max(0, k - 0.03)))), u = V.norm(V.cross(d, F(c, k))), s = k < top ? lerp(root, 1, soft(k / top)) : Math.max(0.02, 1 - ((k - top) / (1 - top)) ** tip);
      rings.push(ring(c, V.cross(u, d), u, t * Math.max(s, k < 0.5 ? 0.5 : 0.06), w * s, seg));
    }
    if (o.paint) { const L = path.slice(1).reduce((a, p, i) => a + Math.hypot(...V.sub(p, path[i])), 0), art = this.art.field((w + t) * 3.2, L, 0, 1, 0, 1, null, true, o.k || this.art.k); o.paint(this.art.brush(art, o.k || this.art.k, true)); o = { ...o, art, paint: 0 }; }
    this.loft(rings, { mat: LOOK.hair, ...o, at: o.art ? i => i / n : undefined, mix: o.mix && ((i, p) => o.mix(i / n, p)), bone: typeof o.bone === 'function' ? (p, i) => o.bone(p, i / n) : o.bone, sway: typeof o.sway === 'function' ? i => o.sway(i / n) : o.sway });
  }
  /* A plate of armour: an outline and layers above it, each [share of the outline's size, height]. put(x, y, height): place in space. */
  plate(outline, layers, put, o) {
    const n = outline.length, c = o.centre || outline.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]), at = ([x, y], [s, h, dx = 0, dy = 0]) => put(c[0] + (x - c[0]) * s + dx, c[1] + (y - c[1]) * s + dy, h), under = o.under ?? -0.8;
    this.loft([outline.map(p => at(p, [0.96, under])), ...layers.map(l => outline.map(p => at(p, l)))], { flat: 1, mat: LOOK.metal, ...o });
  }
  /* Cloth with two sides. rows: lists of [point, way out]; the last ring closes it. paint(brush): F, B, O, I(a, b) find the place seen there from the front, back, right and left. */
  sheet(rows, thick, o) {
    if (o.paint) {
      const n = rows[0].length, R = rows.length, d = (p, q) => Math.hypot(...V.sub(p[0], q[0])), mid = rows[R >> 1], sum = (k, step) => { const l = [0]; for (let i = 1; i < k; i++) l.push(l[i - 1] + step(i)); return l; }, us = sum(n, j => (d(mid[j], mid[j - 1]) + d(rows[R - 1][j], rows[R - 1][j - 1])) / 2 + 0.01), vs = sum(R, i => (d(rows[i][0], rows[i - 1][0]) + d(rows[i][n >> 1], rows[i - 1][n >> 1]) + d(rows[i][n - 1], rows[i - 1][n - 1])) / 3 + 0.01), W = us[n - 1], H = vs[R - 1];
      const k = o.k || this.art.k, art = this.art.field(W, H, 0, W, 0, H, null, false, k), b = this.art.brush(art, k, false), from = (ia, ib, id, sg) => (x, y, c) => {
        let best = null, depth = -1e9, near = 1e9, close = [0, 0];
        for (let i = 0; i < R - 1; i++) for (let j = 0; j < n - 1; j++) for (const [A, B, C] of [[[i, j], [i, j + 1], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i + 1, j]]]) {
          const [p, q, r] = [A, B, C].map(([a, e]) => rows[a][e][0]), x1 = q[ia] - p[ia], y1 = q[ib] - p[ib], x2 = r[ia] - p[ia], y2 = r[ib] - p[ib], D = x1 * y2 - x2 * y1, g = Math.hypot(x - p[ia], y - p[ib]); if (g < near) { near = g; close = [us[A[1]], vs[A[0]]]; } if (Math.abs(D) < 1e-6) continue;
          const s = ((x - p[ia]) * y2 - x2 * (y - p[ib])) / D, t = (x1 * (y - p[ib]) - (x - p[ia]) * y1) / D; if (s < -0.02 || t < -0.02 || s + t > 1.02) continue;
          const z = (p[id] + s * (q[id] - p[id]) + t * (r[id] - p[id])) * sg; if (z > depth) { depth = z; const f = (e, l) => l[A[e]] + s * (l[B[e]] - l[A[e]]) + t * (l[C[e]] - l[A[e]]); best = [f(1, us), f(0, vs)]; }
        }
        return [...(best || close), c];
      };
      o.paint(Object.assign(b, { W, H, us, vs, F: from(2, 1, 0, 1), B: from(2, 1, 0, -1), O: from(0, 1, 2, 1), I: from(0, 1, 2, -1) })); o = { ...o, art, across: j => us[j] / W, at: i => vs[i], paint: 0 };
    }
    const N = rows[0].length, ringOf = (r, t) => [...r.map(q => q[0]), ...r.map(([p, n]) => V.sub(p, V.mul(n, t))).reverse()], last = rows.length - 1, m = N >> 1, a = o.at;
    this.loft([ringOf(rows[0], 0.02), ...rows.map(r => ringOf(r, thick)), ringOf(rows[last], 0.02)], { ...o, openStart: 1, openEnd: 1, outer: [m, rows[Math.min(1, last)][m][1], 2], u: j => { j %= 2 * N; const k = j < N ? j : 2 * N - 1 - j; return o.across ? o.across(k) : k / (N - 1); }, at: i => { const k = clamp(i - 1, 0, last); return a ? a(k) : k / last; },
      pal: typeof o.pal === 'function' ? (i, j) => o.pal(clamp(i - 1, 0, last), j < N ? j : 2 * N - 1 - j, j < N - 1) : o.pal, mix: o.mix && ((i, p) => o.mix(clamp(i - 1, 0, last), p)), bone: typeof o.bone === 'function' ? (p, i, j) => o.bone(p, clamp(i - 1, 0, last), j < N ? j : 2 * N - 1 - j) : o.bone, sway: typeof o.sway === 'function' ? i => o.sway(clamp(i - 1, 0, last)) : o.sway });
  }
  mesh() {
    const m = { vao: gl.createVertexArray(), n: this.i.length, points: this.n, tex: this.art.textures() }; gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.i), gl.STATIC_DRAW);
    let at = 0; [3, 3, 3, 4, 4, 2, 2].forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, SKIN_FLOATS * 4, at); at += size * 4; });
    gl.bindVertexArray(null); this.v = this.i = null; return m;
  }
}

/* uMode: 0 surface, 1 outline, 2 shadow on the floor, 3 only what glows. */
const SKIN_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aO; layout(location=3) in vec4 aC; layout(location=4) in vec4 aB; layout(location=5) in vec2 aM; layout(location=6) in vec2 aT;
uniform mat4 uVP; uniform float uOut, uThin, uTime, uGust; uniform vec3 uL; uniform int uMode, uRow; uniform highp sampler2D uBones; uniform vec4 uPal[24]; uniform vec3 uDim[24];
out vec3 vP, vN, vC, vD, vQ, vO; out vec4 vA; out vec2 vT; out float vG; flat out int vM;
vec4 row(int b, int r){ return texelFetch(uBones, ivec2(b * 3 + r, uRow), 0); }
vec3 at(int b, vec4 p){ return vec3(dot(row(b, 0), p), dot(row(b, 1), p), dot(row(b, 2), p)); }
int A, B, C, D; float sB, sD, sT;
vec3 bent(vec4 p){ vec3 q = at(A, p); if (sB > .001) q = mix(q, at(B, p), sB); if (sT > .001) q = mix(q, mix(at(C, p), at(D, p), sD), sT); return q; }
void main(){
  int a = int(aB.x + .5), b = int(aB.y + .5), i = int(aC.x + .5), j = int(aC.y + .5); A = a & 255; C = a >> 8; B = b & 255; D = b >> 8; sD = floor(aB.z) / 1000.; sB = fract(aB.z); sT = aB.w;
  vec3 p = bent(vec4(aP, 1.));
  if (aM.y > 0.) { float s = aM.y * uGust; p += s * vec3(sin(uTime * 5.3 + aP.y * .21 + aP.z * .5) * .8, sin(uTime * 6.7 + aP.y * .16 + aP.x * .4) * .45, sin(uTime * 4.6 + aP.y * .19 - aP.x * .3) * 1.1); }
  vP = p; if (uMode == 2) p = vec3(p.x - uL.x * p.y / uL.y, .6, p.z - uL.z * p.y / uL.y);
  vec4 c = uVP * vec4(p, 1.); vO = bent(vec4(aO, 0.)); if (uMode == 1) c = uVP * vec4(p + vO * max(uOut * c.w, uThin), 1.);
  vN = bent(vec4(aN, 0.)); vC = mix(uPal[i].rgb, uPal[j].rgb, aC.z); vD = mix(uDim[i], uDim[j], aC.z); vG = mix(uPal[i].a, uPal[j].a, aC.z); vA = uPal[int(aC.w + .5)]; vQ = vec3(aP.yz, aN.x); vT = aT; vM = int(aM.x + .5); gl_Position = c; }`;
const SKIN_FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vP, vN, vC, vD, vQ, vO; in vec4 vA; in vec2 vT; in float vG; flat in int vM; out vec4 o;
uniform vec3 uL, uS, uEye, uFace; uniform vec4 uFlash, uRim; uniform float uTime, uHeat, uHurt; uniform int uMode; uniform sampler2D uTex, uInk, uAcc;
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
/* fire and lava by heat: red, orange, yellow, nearly white */
vec3 heat(float h){ vec3 c = mix(vec3(.80, .16, .07), vec3(.97, .36, .12), smoothstep(.05, .35, h)); c = mix(c, vec3(1., .66, .16), smoothstep(.35, .62, h)); c = mix(c, vec3(1., .87, .36), smoothstep(.62, .85, h)); return mix(c, vec3(1., .98, .80), smoothstep(.85, 1.05, h)); }
void main(){
  if (uMode == 2) { o = vec4(.10, .03, .19, .5); return; }
  if (uMode == 1) { o = vec4(mix(mix(vD * .26, vec3(.075, .05, .13), .55), uFlash.rgb, uFlash.a * .9), 1.); if (vG > .5) o.rgb = mix(o.rgb, vC * .55, .8); return; }
  vec3 n = normalize(vN), v = normalize(uEye - vP), m = texture(uInk, vT).rgb; vec2 k2 = texture(uAcc, vT).rg, tx = fwidth(vT) * vec2(textureSize(uInk, 0)); float mark = k2.r, d = dot(n, uL), glow = 0., fine = clamp(max(tx.x, tx.y) * .55, .16, .5); m.r = smoothstep(.5 - fine, .5 + fine, m.r); vec3 shine = vec3(0.);
  if (vM == 5) {                                        // hair that is fire: hot at the root, tongues licking outward
    float k = vG - 1., t = noise(vec2(vT.x * 9. + vQ.y * .35, k * 5. - uTime * 2.6)) - .5, h = 1.02 - k * .98 + t * .42 - m.r * .5 + m.b * .25 + (d - .3) * .12; h = mix(h, floor(h * 5. + .5) / 5., .55);
    vec3 c = heat(h); if (uMode == 3) { o = vec4(c * (.35 + .4 * clamp(h, 0., 1.)), 1.); return; } o = vec4(mix(c, uFlash.rgb, uFlash.a), 1.); return;
  }
  float edge = vM == 1 ? .02 : vM == 2 ? .12 : .06, w = max(fwidth(d) * .8, .025), lit;
  if (vM == 4) { d = dot(normalize(vO), uL); edge = -.62; w = .03; }                    // a face is lit as one round form
  lit = smoothstep(edge - w, edge + w, d) * (1. - smoothstep(.28, .72, m.g));
  vec3 c = mix(vD, vC, lit);
  if (vM == 2) { float s = dot(n, normalize(uL + v)); c = mix(c, min(vC * 1.14 + .10, 1.), smoothstep(.90, .93, s) * lit); c = mix(c, min(vC * 1.2 + .2, 1.), smoothstep(.972, .985, s) * lit * .8); }
  if (vM == 6) c = vC;
  c = mix(c, vC * 1.12 + .17 * (1. - vC), smoothstep(.3, .7, m.b) * (.45 + .55 * lit));
  if (mark > .02) {
    if (vA.a > 1.5) { float p = .88 + .12 * sin(uTime * 3.1 + vP.y * .09); shine = heat(mark * 1.04 * p); glow = smoothstep(.12, .5, mark); c = mix(c, shine, smoothstep(.10, .34, mark)); shine *= glow * p; }     // lava
    else { float k = smoothstep(.25, .75, mark), p = vA.a > .5 ? .85 + .15 * sin(uTime * 2.6 + vP.y * .06) : 0.; vec3 q = vA.a > .5 ? mix(vA.rgb, vec3(1.), smoothstep(.72, 1., mark) * .65) : vA.rgb * mix(vec3(.74, .72, .84), vec3(1.), lit); c = mix(c, q, k); shine = vA.rgb * k * p * .9; }
  }
  c = mix(c, mix(vD * .30, vec3(.085, .06, .14), .5), m.r * (1. - .85 * smoothstep(.3, .6, mark)));
  if (uHurt > 0.) c = mix(c, vD * vec3(.30, .20, .22), .85 * smoothstep(0., .08, k2.g - (1. - uHurt)));
  if (vM == 4 && vQ.z > .10) {                          // eyes, mouth and war paint, from the front
    vec2 q = vec2(.5 - vQ.y / 20., (uFace.x - vQ.x) / 20.);
    if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) { vec4 t = texture(uTex, (q + uFace.yz) / vec2(3.)); float g = clamp((max(t.r, max(t.g, t.b)) - .82) * 6., 0., 1.) * uHeat; c = c * (1. - t.a) + t.rgb * mix(vec3(.84, .77, .90), vec3(1.), max(lit, g)); shine += t.rgb * g; }
  }
  if (vG > .5) { shine += vC * vG * .8; c = mix(c, vC, .35); }
  float rim = smoothstep(.66, .74, 1. - max(dot(n, v), 0.)) * step(.15, dot(n, normalize(vec3(uS.x, .35, uS.z)))) * (1. - m.r); c = mix(c, uRim.rgb, rim * uRim.a);
  if (uMode == 3) { o = vec4(shine, 1.); return; }
  o = vec4(mix(c, uFlash.rgb, uFlash.a), 1.);
}`;
