/* Looking tools for building the models. Not part of the game. */
window.LAB = {
  async save(c, name) { const b = await new Promise(r => c.toBlob(r, 'image/png')); await fetch('/save?n=' + name, { method: 'POST', body: b }); return name + ' ' + c.width + 'x' + c.height; },
  /* The model standing as on the design sheets, from several sides. */
  async sheet(id, o = {}) {
    const views = o.views || [Math.PI / 2, 0.95, 0, -Math.PI / 2, Math.PI, Math.PI + 0.62], w = o.w || 300, h = o.h || 620, tall = o.tall || 200, cy = o.cy ?? 88, cx = o.cx || 0, sc = o.sc || 1.6;
    const c = document.createElement('canvas'); c.width = views.length * w * sc; c.height = h * sc; const keep = ctx, ks = scale; const was = running; running = false;
    const kw = canvas3.width, kh = canvas3.height; canvas3.width = Math.ceil(w * sc * 2); canvas3.height = Math.ceil(h * sc * 2);
    ctx = c.getContext('2d'); ctx.fillStyle = o.bg || '#ededee'; ctx.fillRect(0, 0, c.width, c.height); scale = sc;
    const f = makeFighter(id, 0, 1); f.alt = !!o.alt; if (o.form) f.form = 1; f.x = f.px = 0; animate(f); if (o.pose) f.anim.pose = f.anim.prev = full(id, o.pose); f.mood = o.mood || 'calm'; f.hurtLook = o.hurt || 0; const fov = VIEW3D.fov; VIEW3D.fov = o.fov || 12;
    for (let i = 0; i < views.length; i++) {
      const y = views[i]; ctx.setTransform(sc, 0, 0, sc, 0, 0);
      inStudio(f, y, 60, () => {
        if ((o.pose || o.live) && !o.settled) { for (let k = 0; k < 90; k++) { game.clock = k; stepCloth(f); } o.settled = 1; game.clock = 60; }
        if (!o.pose && !o.live) LAB.rest = true;
        photo(f, { yaw: y, pitch: o.pitch || 0 }, [Math.cos(y) * cx, cy, -Math.sin(y) * cx], tall, w, h, w / 2, h / 2, 2)(i * w, 0); LAB.rest = false;
      });
    }
    VIEW3D.fov = fov; ctx = keep; scale = ks; canvas3.width = kw; canvas3.height = kh; running = was; last = performance.now();
    return LAB.save(c, o.name || id + '.png');
  },
};
/* While LAB.rest is on, bones stay as modelled. */
{ const real = loadBones; loadBones = (f, a) => { if (!LAB.rest) return real(f, a); boneData.fill(0); for (let i = 0; i < boneData.length / 12; i++) boneData[i * 12] = boneData[i * 12 + 5] = boneData[i * 12 + 10] = 1; }; }
