// node play.js [2d]     Plays the game with phones as controllers. No packages needed.
// The computer that runs this shows the game; phones on the same network open the link shown in the game.
// Only this computer can open the game page. Other devices get the gamepad page, and only with the right code.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
const GAME = process.argv.includes('2d') ? 'index.html' : '3d.html', QUIET = process.argv.includes('--no-open');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';           // no I, O, 0, 1: easy to type
const CODE = Array.from(crypto.randomBytes(6), b => LETTERS[b % 32]).join('');
const LOST_AFTER = 4000;                                        // ms of silence before a phone counts as gone
let port = +process.env.PORT || 8137;

/* ---------- Addresses phones can use, most likely one first ---------- */
function addresses() {
  const all = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list) {
    if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
    all.push({ name, ip: a.address, rank: /vEthernet|WSL|VirtualBox|VMware|docker|VPN|TAP/i.test(name) ? 2 : /wi-?fi|wlan|wireless/i.test(name) ? 0 : 1 });
  }
  const real = all.filter(a => a.rank < 2);                       // virtual networks only if there is nothing else
  return (real.length ? real : all).sort((a, b) => a.rank - b.rank).map(({ name, ip }) => ({ name, url: `http://${ip}:${port}/${CODE}` }));
}

/* ---------- Pages ---------- */
const isHere = req => /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '') && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '');
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0], send = (type, body, status = 200) => { res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); res.end(body); };
  if (req.method !== 'GET') return send('text/plain', 'No', 405);
  if (url.toUpperCase() === '/' + CODE) return send('text/html', read('phone/pad.html'));
  if (isHere(req)) {
    if (url === '/') return send('text/html', read(GAME).replace('</body>', () => '<script src="/link.js"></script>\n</body>'));
    if (url === '/link.js') return send('text/javascript', read('phone/link.js'));
  }
  send('text/html', '<meta name="viewport" content="width=device-width"><body style="background:#160b28;color:#fff;font:700 22px sans-serif;padding:32px">This link has expired. Scan the code shown in the game again.', 404);
});

/* ---------- WebSocket: just enough of it for short text messages ---------- */
function frame(text, op = 1) {
  const b = Buffer.from(text), h = b.length < 126 ? Buffer.from([0x80 | op, b.length]) : Buffer.from([0x80 | op, 126, b.length >> 8, b.length & 255]);
  return Buffer.concat([h, b]);
}
function openSocket(req, socket, onText, onClose) {
  const key = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  socket.setNoDelay(true); socket.setTimeout(0);
  let buf = Buffer.alloc(0), open = true;
  const s = { send(o) { if (open) socket.write(frame(typeof o === 'string' ? o : JSON.stringify(o))); }, close() { if (open) { socket.write(frame('', 8)); socket.end(); done(); } } };
  const done = () => { if (open) { open = false; onClose(); } };
  socket.on('data', d => {
    if (!open) return; buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const op = buf[0] & 15; let n = buf[1] & 127, at = 2;
      if (n === 127) { socket.destroy(); return done(); }                 // 127 is a mark for huge messages, not a length
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; }
      if (n > 4096 || !(buf[0] & 128) || !(buf[1] & 128)) { socket.destroy(); return done(); }   // too long, in pieces or unmasked: not ours
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + n);
      if (op === 8) return s.close(); if (op === 9) socket.write(frame(body, 10)); if (op === 1) onText(body.toString());
    }
  });
  socket.on('end', () => { socket.end(); done(); }); socket.on('close', done); socket.on('error', done);
  return s;
}

/* ---------- Who is connected: one game, two phones ---------- */
let game = null; const seats = [null, null];                    // a seat: { id, link, heard }
const tellGame = m => game && game.send(m);
const seatOf = p => seats.indexOf(p);
function tellSeats() { seats.forEach((p, i) => p && p.link.send({ seat: i, game: !!game })); tellGame({ t: 'seats', seats: seats.map(Boolean) }); }
function leave(p) { const i = seatOf(p); if (i < 0) return; seats[i] = null; tellGame({ t: 'left', seat: i }); tellSeats(); }
function phoneSays(p, text) {
  p.heard = Date.now(); const i = seatOf(p); if (i < 0) return;
  if (/^b\d{1,4}$/.test(text) && +text.slice(1) < 2048) tellGame({ t: 'pad', seat: i, mask: +text.slice(1) });
  else if (/^p\d{1,16}$/.test(text)) p.link.send('q' + text.slice(1));
  else if (text === 'menu') tellGame({ t: 'menu', seat: i });
  else if (text === 'side') { tellGame({ t: 'pad', seat: 0, mask: 0 }); tellGame({ t: 'pad', seat: 1, mask: 0 }); seats.reverse(); tellSeats(); }
}
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x'), id = (url.searchParams.get('id') || '').slice(0, 40), origin = (req.headers.origin || '').replace(/^https?:\/\//, '');
  socket.on('error', () => {});
  if (!req.headers['sec-websocket-key'] || origin !== req.headers.host) return socket.destroy();     // only our own pages
  if (url.pathname === '/game' && isHere(req)) {
    if (game) game.close();
    const mine = game = openSocket(req, socket, text => {
      let m; try { m = JSON.parse(text); } catch { return; }
      const p = seats[m.to]; if (p) p.link.send(m.msg);
    }, () => { if (game === mine) { game = null; tellSeats(); } });
    mine.send({ t: 'hello', links: addresses() }); return tellSeats();
  }
  if (url.pathname !== '/pad' || (url.searchParams.get('k') || '').toUpperCase() !== CODE || !id) return socket.destroy();
  let i = seats.findIndex(p => p && p.id === id);                 // the same phone coming back keeps its seat
  if (i >= 0) { const old = seats[i]; seats[i] = null; old.link.close(); tellGame({ t: 'pad', seat: i, mask: 0 }); } else i = seats.indexOf(null);
  const p = { id, heard: Date.now() }; p.link = openSocket(req, socket, text => phoneSays(p, text), () => leave(p));
  if (i < 0) { p.link.send({ full: true }); return p.link.close(); }
  seats[i] = p; tellGame({ t: 'joined', seat: i }); tellSeats();
});
setInterval(() => { for (const p of seats) if (p && Date.now() - p.heard > LOST_AFTER) { p.link.close(); leave(p); } }, 500);

// The computer may change network while playing: keep the link in the game up to date.
let known = '';
setInterval(() => {
  const links = addresses(), now = JSON.stringify(links); if (now === known) return;
  if (known) console.log(`\nNetwork changed. Phones now use: ${(links[0] || { url: 'no network found' }).url}`);
  known = now; tellGame({ t: 'hello', links });
}, 2000);

let tries = 0;
server.on('error', e => { if (e.code === 'EADDRINUSE' && ++tries < 10) return server.listen(++port); console.error(e.message); process.exit(1); });
server.on('listening', () => {
  const here = `http://localhost:${port}/`;
  console.log(`Duskbreak is running.\n\n  Game, on this computer:  ${here}\n  Phones, same network:    ${(addresses()[0] || { url: 'no network found' }).url}\n\nKeep this window open while you play. Ctrl+C stops it.`);
  if (!QUIET && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', here], { stdio: 'ignore' });
});
server.listen(port);
