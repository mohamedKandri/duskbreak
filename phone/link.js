/* Phones as controllers. play.js adds this to the game page; without it the game works as before. */
(() => {
  const ACTIONS = ['left', 'right', 'up', 'down', 'light', 'heavy', 'dash', 'special', 'in', 'out', 'rage'];      // in and out: the stick pushed up and down. rage: transform, 3D game only
  const MENU_KEYS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', light: 'Enter', heavy: 'Escape', in: 'ArrowUp', out: 'ArrowDown' };
  const DEEP = typeof stickStep === 'function';                     // the 3D game: the stick moves in depth. In the 2D game it jumps and blocks
  const together = () => ui.top && ui.top.id === 'select' && game.nextMode === '2p';
  const mayPress = seat => !together() || pick.both || pick.side === seat || pick.side > 1;      // the 2D game still chooses in turns: only the phone whose turn it is
  const phones = { links: [], at: 0, seats: [false, false], masks: [0, 0], online: false, note: '', noteT: 0, sent: ['', ''] };
  window.PHONES = phones;
  let socket = null;
  const tell = (seat, msg) => { if (phones.seats[seat] && socket && socket.readyState === 1) socket.send(JSON.stringify({ to: seat, msg })); };
  const say = s => { phones.note = s; phones.noteT = performance.now() + 2600; };
  const plays = seat => !game.demo && (seat === 0 || game.mode === '2p');      // same rule as the keyboard

  /* ---------- What phones press ---------- */
  function setMask(seat, mask) {
    if (!DEEP) mask = mask & 255 | (mask >> 8 & 3) << 2;
    const was = phones.masks[seat]; phones.masks[seat] = mask;
    ACTIONS.forEach((a, i) => {
      const on = mask >> i & 1; if (on === (was >> i & 1)) return;
      if (on && ui.top) { if (MENU_KEYS[a] && mayPress(seat)) menuKey(MENU_KEYS[a], seat); }
      else if (on) { if (plays(seat)) pads[seat].press(a); }
      else if (plays(seat)) pads[seat].release(a);
    });
  }
  const readKeyboard = setPaused;
  setPaused = on => { readKeyboard(on); if (!on) phones.masks.forEach((m, seat) => { if (plays(seat)) ACTIONS.forEach((a, i) => { if (m >> i & 1) pads[seat].held[a] = true; }); }); };

  function hear(m) {
    if (m.t === 'hello') { phones.links = m.links; phones.at = 0; phones.online = true; }
    else if (m.t === 'seats') { phones.seats = m.seats; phones.sent = ['', '']; }
    else if (m.t === 'pad') setMask(m.seat, m.mask);
    else if (m.t === 'menu') { if (!ui.top) pauseGame(); else menuKey('Escape', m.seat); }
    else if (m.t === 'joined') { say(`PHONE CONNECTED: PLAYER ${m.seat + 1}`); play('ok'); }
    else if (m.t === 'left') { setMask(m.seat, 0); say(`PHONE LOST: PLAYER ${m.seat + 1}`); if (plays(m.seat) && game.phase !== 'matchEnd') pauseGame(); }
  }
  function connect() {
    socket = window.gameSocket ? gameSocket() : new WebSocket(`ws://${location.host}/game`);      // online version or play.js
    socket.onmessage = e => hear(JSON.parse(e.data));
    socket.onclose = () => { phones.online = false; phones.seats = [false, false]; [0, 1].forEach(i => setMask(i, 0)); setTimeout(connect, 1000); };
  }
  connect();

  /* ---------- What phones are told: fighter, energy, menu or fight, and when to buzz ---------- */
  setInterval(() => phones.seats.forEach((on, i) => {
    if (!on) return; const own = together() && pick.both, f = own ? pick.show[i] : game.fighters[i], known = own || plays(i), fight = plays(i) && !ui.top;
    const msg = { deep: DEEP, choose: own, ready: own && pick.ready[i], name: known ? f.cfg.name : '', color: known ? lookOf(f).main : '', full: fight && f.energy >= CONFIG.energy.max, rage: DEEP && fight && !f.form && f.rage >= CONFIG.rage.max, menu: !!ui.top, idle: !ui.top && !plays(i) }, key = JSON.stringify(msg);
    if (key !== phones.sent[i]) { phones.sent[i] = key; tell(i, msg); }
  }), 100);
  const quiet = emit;
  emit = (name, f, d) => { quiet(name, f, d); if (name === 'burst' && !game.demo) [0, 1].forEach(i => { if (plays(i)) tell(i, { buzz: [50, 40, 180] }); }); if (name === 'hit' && !game.demo) { const i = 1 - game.fighters.indexOf(f); if (plays(i)) tell(i, { buzz: d.blocked ? 12 : 28 + d.power * 34 }); } };

  /* ---------- QR code: version 3, medium error correction, up to 42 characters ---------- */
  function qr(str) {
    const N = 29, DATA = 44, ECC = 26, bits = [], put = (v, n) => { while (n--) bits.push(v >> n & 1); };
    put(4, 4); put(str.length, 8); for (const c of str) put(c.charCodeAt(0), 8); put(0, Math.min(4, DATA * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const words = []; for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0; words.length < DATA; p++) words.push(p % 2 ? 17 : 236);
    const exp = [], log = []; for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 285; } const mul = (a, b) => a && b ? exp[(log[a] + log[b]) % 255] : 0;
    let gen = [1]; for (let i = 0; i < ECC; i++) { const g = [...gen, 0]; gen.forEach((c, j) => { g[j + 1] ^= mul(c, exp[i]); }); gen = g; }
    const rest = [...words, ...Array(ECC).fill(0)]; for (let i = 0; i < DATA; i++) { const k = rest[i]; if (k) gen.forEach((c, j) => { rest[i + j] ^= mul(c, k); }); } words.push(...rest.slice(DATA));
    const m = Array.from({ length: N }, () => Array(N).fill(null)), set = (r, c, v) => { if (r >= 0 && c >= 0 && r < N && c < N) m[r][c] = v ? 1 : 0; };
    for (const [r, c] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) { const d = Math.max(Math.abs(x - 3), Math.abs(y - 3)); set(r + y, c + x, d !== 2 && d < 4); }
    for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(22 + y, 22 + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    for (let i = 8; i < N - 8; i++) { m[6][i] = m[i][6] = 1 - i % 2; }
    let f = 0; for (let i = 0; i < 1; i++) { let d = 0 << 10; for (let b = 14; b >= 10; b--) if (d >> b & 1) d ^= 1335 << b - 10; f = d ^ 21522; }     // level M, mask 0
    for (let i = 0; i < 15; i++) { const v = f >> i & 1; set(i < 6 ? i : i < 8 ? i + 1 : N - 15 + i, 8, v); set(8, i < 8 ? N - 1 - i : i < 9 ? 7 : 14 - i, v); } set(N - 8, 8, 1);
    let k = 0; for (let c = N - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = up ? N - 1 - i : i; for (const x of [c, c - 1]) if (m[r][x] === null) { const v = k < words.length * 8 ? words[k >> 3] >> 7 - k % 8 & 1 : 0; k++; m[r][x] = v ^ ((r + x) % 2 === 0 ? 1 : 0); } } }
    return m;
  }
  phones.qr = qr;

  /* ---------- PHONES screen ---------- */
  const entry = { label: 'PHONES', act: () => openMenu('phones') };
  for (const id of ['main', 'pause']) { const items = MENUS[id].items; MENUS[id].items = () => { const l = items(); l.splice(l.findIndex(i => i.label === 'CONTROLS'), 0, entry); return l; }; }
  MENUS.phones = { title: 'PHONES', items: () => [
    ...(phones.links.length > 1 ? [{ label: 'NETWORK', value: () => `${phones.at + 1} / ${phones.links.length}`, act() { phones.at = (phones.at + 1) % phones.links.length; }, side() { this.act(); } }] : []),
    { label: 'BACK', act: goBack }] };
  let made = { url: '', m: null };
  function drawPhones(m) {
    ui.hits = []; ctx.fillStyle = 'rgba(20,9,38,.93)'; ctx.fillRect(0, 0, 1280, 720);
    text('PHONES', 60, 78, 86, '#fff', 'left', 16);
    const link = phones.links[phones.at];
    if (!phones.online || !link) text(window.gameSocket ? 'CONNECTING TO THE PHONE SERVICE...' : phones.online ? 'THIS COMPUTER IS NOT ON A NETWORK' : 'THE SERVER WINDOW WAS CLOSED', 64, 180, 30, '#ff9a6b');
    else {
      if (made.url !== link.url) made = { url: link.url, m: qr(link.url) };
      const N = made.m.length, z = 14, X = 730, Y = 96, pad = 4 * z; ctx.fillStyle = '#fff'; ctx.fillRect(X, Y, N * z + pad * 2, N * z + pad * 2); ctx.fillStyle = '#160b28';
      made.m.forEach((row, r) => { for (let c = 0; c < N; c++) if (row[c]) { let e = c; while (row[e + 1]) e++; ctx.fillRect(X + pad + c * z, Y + pad + r * z, (e - c + 1) * z, z + 0.5); c = e; } });
      [window.gameSocket ? '1.  ANY NETWORK WORKS. SAME WI-FI IS FASTEST' : '1.  CONNECT THE PHONE TO THE SAME WI-FI', '2.  POINT ITS CAMERA AT THE CODE', '3.  OPEN THE LINK. THAT IS ALL.'].forEach((s, i) => text(s, 64, 166 + i * 42, 28, '#fff'));
      text('OR TYPE THIS ADDRESS', 64, 312, 20, '#c9b8e6'); text(link.url.replace(/^https?:\/\//, ''), 64, 346, 36, '#ffcb3f');
      text(`NETWORK: ${link.name.toUpperCase()}`, 64, 384, 20, '#c9b8e6');
    }
    [0, 1].forEach(i => { const x = 60 + i * 300, on = phones.seats[i]; slab(x, 424, 280, 76, on ? (i ? '#ff6a2b' : '#1fd6b8') : 'rgba(255,255,255,.08)', 0); text(`PLAYER ${i + 1}`, x + 34, 448, 28, on ? INK : '#fff'); text(on ? 'PHONE CONNECTED' : 'NO PHONE YET', x + 32, 478, 20, on ? INK : '#c9b8e6'); });
    drawList(m, MENUS.phones.items(), 60, phones.links.length > 1 ? 540 : 600, 64);
  }
  const drawMenus = drawUi;
  drawUi = () => {
    if (ui.top && ui.top.id === 'phones') drawPhones(ui.top); else drawMenus();
    if (phones.noteT > performance.now()) { slab(430, 640, 420, 46, '#ffcb3f', 6); text(phones.note, 648, 664, 25, INK, 'center'); }
  };
})();
