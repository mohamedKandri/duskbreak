/* ---------- The cast ---------- */
/* Six faces in one picture, painted once per outfit. Places are model units: z to the character's right, y from the floor. */
const MOODS = ['calm', 'blink', 'fierce', 'hurt', 'out', 'happy'];
function paintFaces(L, face, top) {
  const Q = 512, u = Q / 20, c = document.createElement('canvas'); c.width = c.height = Q * 3; const g = c.getContext('2d'), ink = '#1c1226';
  const trace = (pts, closed) => { const q = pts.length < 3 && !closed ? pts : spline(pts.map(p => { const o = [p[0], p[1]]; if (p[2]) o.cut = 1; return o; }), 8, closed); g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (closed) g.closePath(); };
  const curve = (pts, w, col = ink) => { trace(pts); g.strokeStyle = col; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.stroke(); };
  const shape = (pts, col, w, line = ink) => { trace(pts, true); g.fillStyle = col; g.fill(); if (w) { g.strokeStyle = line; g.lineWidth = w; g.lineJoin = 'round'; g.stroke(); } };
  const oval = (x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  MOODS.forEach((mood, m) => { const x = m % 3 * Q, y = (m / 3 | 0) * Q; g.save(); g.beginPath(); g.rect(x, y, Q, Q); g.clip(); g.setTransform(-u, 0, 0, -u, x + Q / 2, y + top * u); face({ g, ink, curve, shape, oval, u }, L, mood); g.restore(); });
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
/* Everything that differs between the characters and their forms. keep: round limbs that hair and cloth stay out of. top: height of the upper edge of the painted face. */
const CAST = {
  nagi: { ...rig(NAGI_DIMS, NAGI_HANG), curl: { R: NB.fistR, L: NB.fistL }, names: Object.keys(NP), looks: NAGI_LOOKS, build: buildNagi, face: nagiFace, top: 162,
    keep: [[NB.hip, [0, 88, 0], NB.chest, [0, 127, 0], 10.4], [NB.thighR, [0, 90, 9], NB.thighR, [0, 50, 12.6], 8.8], [NB.thighL, [0, 90, -9], NB.thighL, [0, 50, -12.6], 8.8], [NB.head, [-1, 157, 0], NB.head, [-1, 157, 0], 12]] },
};
const castOf = f => CAST[f.form ? f.id + "X" : f.id] || CAST[f.id] || CAST.nagi;
const PAL_MAX = 24, palData = new Float32Array(PAL_MAX * 4), dimData = new Float32Array(PAL_MAX * 3), BONE_ROWS = 16;
function setupCast() {
  S3.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  S3.skin = program(SKIN_VS, SKIN_FS, ['uVP', 'uOut', 'uThin', 'uL', 'uS', 'uEye', 'uCut', 'uMode', 'uTime', 'uGust', 'uBones', 'uRow', 'uPal', 'uDim', 'uFlash', 'uRim', 'uFace', 'uHeat', 'uHurt', 'uTex', 'uInk', 'uAcc']);
  S3.bones = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, S3.bones); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, MAX_BONES * 3, BONE_ROWS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  for (const C of Object.values(CAST)) { C.mesh = C.build(); C.faces = C.looks.map(L => paintFaces(L, C.face, C.top)); }
}
/* mode 0 = surface, 1 = outline, 2 = shadow, 3 = only what glows. The bones are worked out once per picture. */
function drawFighter3D(f, alpha, mode, use) {
  const C = castOf(f), M = use(S3.skin), L = C.looks[f.alt ? 1 : 0], mood = Math.max(0, MOODS.indexOf(f.mood || moodOf(f))), bind = (unit, t, at) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at, unit); };
  if (mode === 0) { loadBones(f, alpha); f.row = Math.max(0, game.fighters.indexOf(f) + 1); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, S3.bones); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, f.row, MAX_BONES * 3, 1, gl.RGBA, gl.FLOAT, boneData); }
  C.names.forEach((n, i) => { const [a, b, glow = 0] = L.pal[n], p = rgb(a), q = rgb(b); palData[i * 4] = p[0]; palData[i * 4 + 1] = p[1]; palData[i * 4 + 2] = p[2]; palData[i * 4 + 3] = glow; dimData[i * 3] = q[0]; dimData[i * 3 + 1] = q[1]; dimData[i * 3 + 2] = q[2]; });
  gl.uniform4fv(M.uPal, palData); gl.uniform3fv(M.uDim, dimData); gl.uniform1i(M.uRow, f.row); gl.uniform1i(M.uMode, mode); gl.uniform1f(M.uTime, (game.clock + alpha) / 60); gl.uniform1f(M.uGust, f.gust ?? 0.6); gl.uniform1f(M.uThin, 0.2);
  gl.uniform4f(M.uFlash, 1, 1, 1, f.flash > 0 ? 1 : 0); gl.uniform4f(M.uRim, 1, 0.74, 0.5, 0.5); gl.uniform1f(M.uHeat, f.form ? 1 : 0); gl.uniform1f(M.uHurt, f.hurtLook || 0); gl.uniform3f(M.uFace, C.top, mood % 3, mood / 3 | 0);
  bind(0, C.faces[f.alt ? 1 : 0], M.uTex); bind(1, C.mesh.tex[0], M.uInk); bind(2, C.mesh.tex[1], M.uAcc); bind(3, S3.bones, M.uBones); gl.activeTexture(gl.TEXTURE0);
  drawMesh(C.mesh);
}
