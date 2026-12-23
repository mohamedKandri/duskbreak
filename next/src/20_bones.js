/* ---------- Bones ---------- */
/* A bone is three axes and a place: [x axis, y axis, z axis, origin]. */
const NB = { hip: 0, chest: 1, head: 2, armR: 3, foreR: 4, handR: 5, armL: 6, foreL: 7, handL: 8, thighR: 9, shinR: 10, footR: 11, thighL: 12, shinL: 13, footL: 14, sword: 15, scab: 16, fistR: 17, tipR: 18, fistL: 19, tipL: 20 }, BODY = 21, MAX_BONES = 128;
const boneAt = (o, y, side) => { const Y = V.norm(y), X = V.norm(V.cross(Y, side)); return [X, Y, V.cross(X, Y), o]; };
const inBone = (b, p) => [0, 1, 2].map(k => b[3][k] + b[0][k] * p[0] + b[1][k] * p[1] + b[2][k] * p[2]);
/* Turns a bone about its own y axis: positive brings its right side forward. */
const twist = (b, a) => { const c = Math.cos(a), n = Math.sin(a); return [V.sub(V.mul(b[0], c), V.mul(b[2], n)), b[1], V.add(V.mul(b[2], c), V.mul(b[0], n)), b[3]]; };
/* Two-bone limb in space, bending toward `pole`. Gives the joint and the end. */
function limb3(a, b, l1, l2, pole) {
  let d = V.sub(b, a); const len = Math.hypot(...d) || 1, m = clamp(len, Math.abs(l1 - l2) + 1, l1 + l2 - 0.3); d = V.mul(d, 1 / len);
  const k = (l1 * l1 + m * m - l2 * l2) / (2 * m), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)); let q = V.sub(pole, a); q = V.norm(V.sub(q, V.mul(d, V.dot(q, d))));
  return [V.add(a, V.add(V.mul(d, k), V.mul(q, h))), V.add(a, V.mul(d, m))];
}

/* The two finger joints of a hand, closed by the angles a and b. */
function curl(bones, q, s, big, a, b) {
  const H = bones[NB['hand' + q]], bend = (o, t) => { const c = Math.cos(t), n = Math.sin(t) * s; return [H[0], V.add(V.mul(H[1], c), V.mul(H[2], n)), V.sub(V.mul(H[2], c), V.mul(H[1], n)), o]; }, first = bend(inBone(H, [0, -6.4 * big, 0.6 * big * s]), a);
  bones[NB['fist' + q]] = first; bones[NB['tip' + q]] = bend(inBone(first, [0, -4.4 * big, 0]), a + b);
}
/* The pose a skin is modelled in, as on the design sheets: standing, arms and legs a little apart. */
function restPose(D) {
  const b = [], put = (k, o, y) => { b[NB[k]] = boneAt(o, y, RT); }, H = D.hip, C = H + D.waist;
  put('hip', [0, H, 0], UP); put('chest', [0, C, 0], UP); put('head', [D.head[0], C + D.head[1], 0], UP);
  for (const [q, s] of [['R', 1], ['L', -1]]) {
    const arm = [0, Math.cos(D.armA), -s * Math.sin(D.armA)], sh = [D.shoulder[0], C + D.shoulder[1], s * D.shoulder[2]], el = V.sub(sh, V.mul(arm, D.arm)), ha = V.sub(el, V.mul(arm, D.fore));
    put('arm' + q, sh, arm); put('fore' + q, el, arm); put('hand' + q, ha, arm); curl(b, q, s, D.hand || 1, 0, 0);
    const leg = V.norm([D.legX || 0, Math.cos(D.legA), -s * Math.sin(D.legA)]), top = [0, H, s * D.legZ], kn = V.sub(top, V.mul(leg, D.thigh)), an = V.sub(kn, V.mul(leg, D.shin));
    put('thigh' + q, top, leg); put('shin' + q, kn, leg); put('foot' + q, an, UP);
  }
  b[NB.sword] = [FX, UP, RT, [0, 0, 0]]; b[NB.scab] = [FX, UP, RT, [0, 0, 0]];
  return b;
}

/* ---------- Hanging hair and cloth ----------
   A chain has a drawn shape (path: its joints in the resting model) that it always wants to return to, so hair keeps the
   lines of the design sheet, but it swings, lags behind and flutters.
   on: the bone it hangs from     stiff: [root, tip] pull back to its shape     loose: how far it keeps its direction in the
   world instead of turning with its bone     wind: breeze     mate: the chain beside it, for cloth between two chains */
function rig(D, hang) {
  let first = BODY, dot = 0;
  for (const name in hang) {
    const h = hang[name], n = h.path.length - 1; Object.assign(h, { name, n, first, dot, bone: NB[h.on], stiff: h.stiff || [0.2, 0.05], loose: h.loose ?? 0.7, wind: h.wind ?? 0.2 }); first += n; dot += n + 1;
    h.len = []; h.dir = []; for (let i = 0; i < n; i++) { const d = V.sub(h.path[i + 1], h.path[i]); h.len.push(Math.hypot(...d)); h.dir.push(V.norm(d)); }
  }
  if (first > MAX_BONES) throw new Error('too many bones');
  for (const name in hang) { const h = hang[name]; if (h.mate) { const m = hang[h.mate]; h.gap = h.path.map((p, i) => i <= m.n ? Math.hypot(...V.sub(p, m.path[i])) : 0); } }
  return { dims: D, hang, chains: Object.values(hang), rest: restPose(D), bones: first, dots: dot };
}
/* The bones that hold a point `k` links down a chain; every point follows the two links it lies between. */
function hold(h, k) {
  k = clamp(k, -0.5, h.n - 0.5); if (k < 0.5) return [h.bone, h.first, k + 0.5];
  const i = Math.min(h.n - 2, Math.floor(k - 0.5)); return h.n < 2 ? [h.first, h.first, 0] : [h.first + i, h.first + i + 1, k - 0.5 - i];
}
/* A point between two chains: t = 0 on the first, 1 on the second. */
const holdTwo = (a, b, k, t) => t < 0.004 ? hold(a, k) : t > 0.996 ? hold(b, k) : [...hold(a, k), ...hold(b, k), t];

/* Each bone as a matrix (three rows of four) that takes a point of the resting model to where it is now. */
function place(C, b, out) {
  for (let i = 0; i < BODY; i++) {
    const B = b[i], R = C.rest[i]; if (!B) continue;
    for (let r = 0; r < 3; r++) { const x = B[0][r] * R[0][0] + B[1][r] * R[1][0] + B[2][r] * R[2][0], y = B[0][r] * R[0][1] + B[1][r] * R[1][1] + B[2][r] * R[2][1], z = B[0][r] * R[0][2] + B[1][r] * R[1][2] + B[2][r] * R[2][2], k = i * 12 + r * 4; out[k] = x; out[k + 1] = y; out[k + 2] = z; out[k + 3] = B[3][r] - x * R[3][0] - y * R[3][1] - z * R[3][2]; }
  }
}
const moved = (M, i, p) => { const k = i * 12; return [M[k] * p[0] + M[k + 1] * p[1] + M[k + 2] * p[2] + M[k + 3], M[k + 4] * p[0] + M[k + 5] * p[1] + M[k + 6] * p[2] + M[k + 7], M[k + 8] * p[0] + M[k + 9] * p[1] + M[k + 10] * p[2] + M[k + 11]]; };

/* Round limbs that keep cloth out: [bone, point, bone, point, thickness], points in the resting model. */
const cloth3 = new WeakMap(), clothM = new Float32Array(MAX_BONES * 12), CLOTH_PASSES = 4;
/* How near each joint may come to each limb: never nearer than drawn, so nothing is pushed out of its own shape. */
function clothRoom(C) {
  const K = C.keep.length, room = new Float32Array(C.dots * K);
  for (const h of C.chains) h.path.forEach((p, i) => C.keep.forEach(([, a, , b, r], k) => { const d = V.sub(b, a), t = clamp(V.dot(V.sub(p, a), d) / (V.dot(d, d) || 1), 0, 1); room[(h.dot + i) * K + k] = i ? Math.min(r, Math.hypot(...V.sub(p, V.add(a, V.mul(d, t)))) - 0.4) : 0; }));
  return room;
}
function stepCloth(f) {
  const C = castOf(f), M = clothM, K = C.keep.length, th = turn3.get(f) ?? wantedTurn(f), cs = Math.cos(th), sn = Math.sin(th), t = game.clock, gust = 0.8 + 0.5 * Math.sin(t * 0.021) + 0.35 * Math.sin(t * 0.057 + 1), blow = f.gale || 0; place(C, bones3D(f, 1), M); C.room = C.room || clothRoom(C);
  let s = cloth3.get(f), fresh = false; if (!s || s.C !== C) { cloth3.set(f, s = { C, p: new Float32Array(C.dots * 3), o: new Float32Array(C.dots * 3), q: new Float32Array(C.dots * 3), g: new Float32Array(C.dots * 3) }); fresh = true; }
  const { p, o, q, g } = s, limbs = C.keep.map(([a, x, b, y]) => [...moved(M, a, x), ...moved(M, b, y)]);
  for (const h of C.chains) {
    const b = h.bone * 12, root = moved(M, h.bone, h.path[0]), at = h.dot * 3, far = fresh || Math.abs(p[at] - root[0]) + Math.abs(p[at + 1] - root[1]) + Math.abs(p[at + 2] - root[2]) > 110;
    for (let i = 0; i <= h.n; i++) {
      const k = at + i * 3; if (!i) { q[k] = far ? root[0] : p[k]; q[k + 1] = far ? root[1] : p[k + 1]; q[k + 2] = far ? root[2] : p[k + 2]; p[k] = o[k] = root[0]; p[k + 1] = o[k + 1] = root[1]; p[k + 2] = o[k + 2] = root[2]; continue; }
      // where its drawn shape would put this joint: turned with its bone near the root, upright near the end
      const d = h.dir[i - 1], L = h.len[i - 1], w = h.loose * (0.4 + 0.6 * i / h.n), v = 1 - w;
      let x = (M[b] * d[0] + M[b + 1] * d[1] + M[b + 2] * d[2]) * v + (cs * d[0] + sn * d[2]) * w, y = (M[b + 4] * d[0] + M[b + 5] * d[1] + M[b + 6] * d[2]) * v + d[1] * w, z = (M[b + 8] * d[0] + M[b + 9] * d[1] + M[b + 10] * d[2]) * v + (cs * d[2] - sn * d[0]) * w; const n = L / (Math.sqrt(x * x + y * y + z * z) || 1); x *= n; y *= n; z *= n;
      const gx = p[k - 3] + x, gy = p[k - 2] + y, gz = p[k - 1] + z;
      if (far) { p[k] = o[k] = q[k] = gx; p[k + 1] = o[k + 1] = q[k + 1] = gy; p[k + 2] = o[k + 2] = q[k + 2] = gz; continue; }
      const vx = clamp((p[k] - o[k]) * 0.91, -20, 20), vy = clamp((p[k + 1] - o[k + 1]) * 0.91, -20, 20), vz = clamp((p[k + 2] - o[k + 2]) * 0.91, -20, 20), pull = lerp(h.stiff[0], h.stiff[1], i / h.n), a = h.wind * (0.35 + 0.65 * i / h.n), f1 = Math.sin(t * 0.16 - i * 0.95 + h.dot), f2 = Math.sin(t * 0.113 - i * 0.7 + h.dot * 2.3);
      const wind = a * gust * (0.55 + 0.45 * f1), side = a * 0.8 * f2, lift = a * 0.7 * f1 + blow * (0.5 + 0.5 * f1) * (0.4 + 0.6 * i / h.n);
      q[k] = o[k] = p[k]; q[k + 1] = o[k + 1] = p[k + 1]; q[k + 2] = o[k + 2] = p[k + 2];
      p[k] += vx + (gx - p[k]) * pull - cs * wind + sn * side; p[k + 1] += vy + (gy - p[k + 1]) * pull + lift; p[k + 2] += vz + (gz - p[k + 2]) * pull + sn * wind + cs * side;
    }
  }
  for (let pass = 0; pass < CLOTH_PASSES; pass++) for (const h of C.chains) {
    const at = h.dot * 3, mate = h.mate && C.hang[h.mate];
    for (let i = 1; i <= h.n; i++) {
      const k = at + i * 3; let x = p[k] - p[k - 3], y = p[k + 1] - p[k - 2], z = p[k + 2] - p[k - 1]; const len = Math.sqrt(x * x + y * y + z * z) || 1, e = (len - h.len[i - 1]) / len, w = i === 1 ? 0 : e * 0.4, v = e - w;
      p[k - 3] += x * w; p[k - 2] += y * w; p[k - 1] += z * w; p[k] -= x * v; p[k + 1] -= y * v; p[k + 2] -= z * v;
      if (mate && i <= mate.n) { const m = (mate.dot + i) * 3; x = p[m] - p[k]; y = p[m + 1] - p[k + 1]; z = p[m + 2] - p[k + 2]; const l = Math.sqrt(x * x + y * y + z * z) || 1, r = clamp(l, h.gap[i] * 0.72, h.gap[i] * 1.18), c = (l - r) / l * 0.35; p[k] += x * c; p[k + 1] += y * c; p[k + 2] += z * c; p[m] -= x * c; p[m + 1] -= y * c; p[m + 2] -= z * c; }
      for (let c = 0; c < K; c++) {
        const r = C.room[(h.dot + i) * K + c]; if (r <= 0) continue; const B = limbs[c], X = B[3] - B[0], Y = B[4] - B[1], Z = B[5] - B[2], u = clamp(((p[k] - B[0]) * X + (p[k + 1] - B[1]) * Y + (p[k + 2] - B[2]) * Z) / (X * X + Y * Y + Z * Z || 1), 0, 1);
        const dx = p[k] - B[0] - X * u, dy = p[k + 1] - B[1] - Y * u, dz = p[k + 2] - B[2] - Z * u, d2 = dx * dx + dy * dy + dz * dz; if (d2 < r * r) { const d = Math.sqrt(d2) || 1, m = (r - d) / d; p[k] += dx * m; p[k + 1] += dy * m; p[k + 2] += dz * m; }
      }
      if (p[k + 1] < 1.2) p[k + 1] = 1.2;
    }
  }
}
/* The smallest turn that takes direction a to b, applied to the 3 x 3 turn R. */
function turnTo(R, a, b) {
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; if (c < -0.995) return R; const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0], k = 1 / (1 + c);
  const T = [c + x * x * k, x * y * k - z, x * z * k + y, x * y * k + z, c + y * y * k, y * z * k - x, x * z * k - y, y * z * k + x, c + z * z * k], o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = T[i * 3] * R[j] + T[i * 3 + 1] * R[3 + j] + T[i * 3 + 2] * R[6 + j]; return o;
}
const boneData = new Float32Array(MAX_BONES * 12);
/* All bones of a fighter between two logic steps, ready for the graphics chip. */
function loadBones(f, alpha) {
  const C = castOf(f), D = boneData, s = cloth3.get(f), live = s && s.C === C, k = game.frozen || game.paused ? 1 : alpha; place(C, bones3D(f, alpha), D);
  for (const h of C.chains) {
    const b = h.bone * 12, dots = h.dot * 3, root = moved(D, h.bone, h.path[0]); let at = root, R = [D[b], D[b + 1], D[b + 2], D[b + 4], D[b + 5], D[b + 6], D[b + 8], D[b + 9], D[b + 10]];
    const now = i => [0, 1, 2].map(c => lerp(s.q[dots + i * 3 + c], s.p[dots + i * 3 + c], k)), off = live ? V.sub(root, now(0)) : null;
    for (let i = 0; i < h.n; i++) {
      const d = h.dir[i], a = [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2], R[6] * d[0] + R[7] * d[1] + R[8] * d[2]], to = live ? V.norm(V.sub(V.add(now(i + 1), V.mul(off, 1 - (i + 1) / h.n)), at)) : a; if (live) R = turnTo(R, a, to);
      const q = h.path[i], m = (h.first + i) * 12; for (let r = 0; r < 3; r++) { D[m + r * 4] = R[r * 3]; D[m + r * 4 + 1] = R[r * 3 + 1]; D[m + r * 4 + 2] = R[r * 3 + 2]; D[m + r * 4 + 3] = at[r] - R[r * 3] * q[0] - R[r * 3 + 1] * q[1] - R[r * 3 + 2] * q[2]; }
      at = V.add(at, V.mul(to, h.len[i]));
    }
  }
}

/* ---------- From a flat pose to bones, in roof space ---------- */
function bones3D(f, alpha) {
  const D = castOf(f).dims, [shX, shY, shZ] = D.shoulder, sword = f.id === 'nagi', an = f.anim, k = game.frozen ? 1 : alpha, s = solve(f.id, mix(an.prev, an.pose, k)), b = [], side = RT, p3 = (p, z = 0) => [p[0], -p[1], z];
  const step = f.state === 'step' ? Math.sin(clamp(f.t / f.cfg.step.move, 0, 1) * Math.PI) : 0, lean = step * 0.3 * f.stepDir * f.facing;
  const up = [Math.sin(s.ta), Math.cos(s.ta), 0], gap = clamp((s.ha1[0] - s.ha2[0]) * 0.006, -0.42, 0.42), lying = f.state === 'down' || !f.grounded && f.state === 'hit';
  b[NB.hip] = twist(boneAt(p3(s.hip), V.norm(mix3(UP, up, clamp(Math.abs(s.rot), 0.35, 1))), side), gap * 0.25);
  b[NB.chest] = twist(boneAt(V.add(p3(s.hip), V.mul(up, D.waist)), up, side), lying ? 0 : gap);
  // the head stays on the opponent, and turns a little toward the viewer
  const th = (turn3.get(f) ?? wantedTurn(f)) + sweep(f), look = Math.sin(cam3.yaw) * Math.sin(th) + Math.cos(cam3.yaw) * Math.cos(th), nod = lying ? s.ha : s.ha * 0.55 - 0.1;
  b[NB.head] = twist(boneAt(inBone(b[NB.chest], D.head), [Math.sin(nod), Math.cos(nod), 0], side), lying ? 0 : -0.8 * look);
  const grip = !sword ? 0 : clamp(1.5 - Math.hypot(s.ha1[0] - s.ha2[0], s.ha1[1] - s.ha2[1]) / 16, 0, 1);      // both hands on the sword
  for (const [q, z, el, ha] of [['R', 1, s.el1, s.ha1], ['L', -1, s.el2, s.ha2]]) {
    const sh = inBone(b[NB.chest], [shX, shY, z * shZ]), to = p3(ha, lerp(z * D.handZ, z > 0 ? 3 : 1, grip)), pole = p3(el, z * (shZ + 11)), [e, h] = limb3(sh, to, D.arm, D.fore, V.add(pole, [0, -4, 0]));
    b[NB['arm' + q]] = boneAt(sh, V.sub(sh, e), side); b[NB['fore' + q]] = boneAt(e, V.sub(e, h), side); b[NB['hand' + q]] = boneAt(h, V.sub(e, h), side);
    const tight = !sword || q === 'R' ? 1 : Math.max(grip, f.state === 'attack' || f.state === 'hit' || f.state === 'dash' ? 0.8 : 0.3); curl(b, q, z, D.hand || 1, tight * 1.5, tight * 1.6);
  }
  for (const [q, z, hj, kn, an_, fa] of [['L', -1, s.hj1, s.kn1, s.an1, s.fa1], ['R', 1, s.hj2, s.kn2, s.an2, s.fa2]]) {
    const w = D.footZ + step * 6, top = inBone(b[NB.hip], [0, 0, z * D.legZ]), [e, a] = limb3(top, p3(an_, z * w), D.thigh, D.shin, p3(kn, z * (w + (z > 0 ? D.knee[0] : D.knee[1]))));
    b[NB['thigh' + q]] = boneAt(top, V.sub(top, e), side); b[NB['shin' + q]] = boneAt(e, V.sub(e, a), side);
    const toe = [Math.cos(fa), -Math.sin(fa), 0]; b[NB['foot' + q]] = [toe, V.cross(side, toe), side, a];
  }
  if (sword) {                                          // grip in the closed fist; scabbard behind the left hip, lifted when it would touch the floor
    const dir = [Math.cos(s.wa), Math.sin(s.wa), 0]; b[NB.sword] = [dir, V.cross(side, dir), side, inBone(b[NB.handR], [0, -6.4, -1.6])];
    const H = b[NB.hip], from = inBone(H, D.scab[0]), reach = V.sub(inBone(H, D.scab[1]), from); reach[1] = Math.max(reach[1], 5 - from[1]); b[NB.scab] = boneAt(from, V.mul(reach, -1), side);
  }
  // place on the roof: lean, turn, move
  const [X, Z] = spot(f, alpha), Y = -lerp(f.py, f.y, alpha), c = Math.cos(th), n = Math.sin(th), lc = Math.cos(lean), ln = Math.sin(lean), rattle = f.state === 'hit' && game.hitstop > 0 ? (game.hitstop % 2 ? 4 : -4) : 0;
  const spin = v => { const y = v[1] * lc - v[2] * ln, z = v[2] * lc + v[1] * ln; return [v[0] * c + z * n, y, z * c - v[0] * n]; };
  for (const q of b) if (q) { for (let i = 0; i < 4; i++) q[i] = spin(q[i]); q[3] = [q[3][0] + X + rattle, q[3][1] + Y, q[3][2] + Z]; }
  return b;
}
