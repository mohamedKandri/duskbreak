// node phone/test.js     Starts its own server and plays both a game page and phones against it.
const { spawn } = require('child_process'), http = require('http'), net = require('net'), path = require('path'), os = require('os');
const PORT = 8491; let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + JSON.stringify(i) : '')); };
const wait = ms => new Promise(r => setTimeout(r, ms < 1000 ? ms * 6 : ms));      // generous, so a busy computer does not fail the test
const get = (p, host = 'localhost', head) => new Promise((r, j) => http.get({ host, port: PORT, path: p, headers: head }, q => { let b = ''; q.on('data', d => b += d); q.on('end', () => r({ s: q.statusCode, b })); }).on('error', j));
function ws(p, host = '127.0.0.1', origin) {
  return new Promise(r => {
    const s = net.connect(PORT, host), c = { msgs: [], open: false, send(t) { const b = Buffer.from(t), h = b.length < 126 ? [129, 128 | b.length] : [129, 254, b.length >> 8, b.length & 255], k = [1, 2, 3, 4]; s.write(Buffer.concat([Buffer.from([...h, ...k]), b.map((x, i) => x ^ k[i & 3])])); }, kill() { s.destroy(); }, raw: s };
    let buf = Buffer.alloc(0); s.on('error', () => {}); s.on('close', () => { c.open = false; r(c); });
    s.write(`GET ${p} HTTP/1.1\r\nHost: ${host}:${PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: abc\r\nOrigin: http://${origin || host + ':' + PORT}\r\n\r\n`);
    s.on('data', d => { buf = Buffer.concat([buf, d]); if (!c.open) { const e = buf.indexOf('\r\n\r\n'); if (e < 0) return; c.open = true; buf = buf.subarray(e + 4); r(c); }
      while (buf.length > 1) { let n = buf[1], a = 2; if (n === 126) { n = buf.readUInt16BE(2); a = 4; } if (buf.length < a + n) return; if ((buf[0] & 15) === 1) { const t = buf.toString('utf8', a, a + n); c.msgs.push(t[0] === '{' ? JSON.parse(t) : t); } buf = buf.subarray(a + n); } });
  });
}
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../play.js'), '--no-open'], { env: { ...process.env, PORT } }); srv.stderr.on('data', d => console.log(String(d)));
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const home = await get('/'); ok('this computer gets the game', home.s === 200 && home.b.includes('/link.js') && home.b.includes('const CONFIG'));
    const g = await ws('/game', 'localhost'); await wait(80); const hello = g.msgs.find(m => m.t === 'hello'); ok('game gets a link', hello && hello.links.length > 0, hello && hello.links.map(l => l.name));
    const code = hello.links[0].url.split('/').pop(), lan = new URL(hello.links[0].url).hostname;
    ok('phone page needs the right code', (await get('/' + code, lan)).b.includes('id="pad"') && (await get('/AAAAAA', lan)).s === 404);
    ok('other devices cannot get the game or files', (await get('/', lan)).s === 404 && (await get('/link.js', lan)).s === 404 && (await get('/play.js')).s === 404 && (await get('/../test.js')).s === 404);
    ok('a page from another address cannot pose as this computer', (await get('/', 'localhost', { host: 'evil.example' })).s === 404);
    ok('phone socket refuses a wrong code', !(await ws('/pad?k=AAAAAA&id=x', lan)).open); ok('phone cannot pose as the game', !(await ws('/game', lan)).open); ok('another web site cannot connect', !(await ws(`/pad?k=${code}&id=x`, lan, 'evil.example')).open);
    const pad = id => ws(`/pad?k=${code}&id=${id}`, lan), last = (c, f) => [...c.msgs].reverse().find(f), pads = i => g.msgs.filter(m => m.t === 'pad' && m.seat === i).map(m => m.mask);
    let a = await pad('one'), b = await pad('two'); await wait(60); ok('first phone is player 1, second is player 2', last(a, m => 'seat' in m).seat === 0 && last(b, m => 'seat' in m).seat === 1);
    const c = await pad('three'); await wait(60); ok('a third phone is told it is full', c.msgs.some(m => m.full) && !c.open);
    a.send('b16'); a.send('b0'); b.send('b9'); await wait(60); ok('presses arrive in order, even a very short one', pads(0).join() === '16,0' && pads(1).join() === '9', [pads(0), pads(1)]);
    a.send('b256'); a.send('b0'); await wait(40); ok('stick up is passed on', pads(0).slice(-2).join() === '256,0'); a.send('b1024'); a.send('b0'); await wait(40); ok('transform is passed on', pads(0).slice(-2).join() === '1024,0'); a.send('b9999'); a.send('hello'); a.send('{"x":1}'); await wait(40); ok('nonsense is ignored', pads(0).every(m => m < 2048) && a.open);
    g.send(JSON.stringify({ to: 1, msg: { name: 'BRANN', long: 'x'.repeat(200) } })); await wait(40); ok('game can talk to one phone', b.msgs.some(m => m.name === 'BRANN') && !a.msgs.some(m => m.name));
    for (let n = 120; n < 135; n++) { const t = JSON.stringify({ to: 1, msg: { len: n, x: '' } }); g.send(t.replace('""', '"' + 'x'.repeat(n - t.length) + '"')); } await wait(40); ok('messages of every length around 127 arrive', b.msgs.filter(m => m.len).length === 15 && g.open, b.msgs.filter(m => m.len).length);
    a.send('side'); await wait(60); ok('switch side swaps both phones', last(a, m => 'seat' in m).seat === 1 && last(b, m => 'seat' in m).seat === 0);
    const a2 = await pad('one'); await wait(60); ok('a phone that reloads keeps its side', last(a2, m => 'seat' in m).seat === 1 && !a.open);
    b.kill(); await wait(60); ok('a closed phone is reported', g.msgs.some(m => m.t === 'left' && m.seat === 0));
    const t = []; for (let i = 0; i < 200; i++) { const n = g.msgs.length, s = process.hrtime.bigint(); a2.send('b' + (i % 2 ? 16 : 32)); while (g.msgs.length === n) await new Promise(setImmediate); t.push(Number(process.hrtime.bigint() - s) / 1e6); } t.sort((x, y) => x - y); ok('server typically adds under 5 ms', t[100] < 5, { typical: +t[100].toFixed(2), slowest5pct: +t[190].toFixed(2) });
    await wait(4800); ok('a phone that goes silent is dropped', g.msgs.some(m => m.t === 'left' && m.seat === 1));
    a2.raw.write(Buffer.alloc(9)); const d = await pad('four'); d.raw.write(Buffer.from([129, 255, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])); await wait(60); ok('oversized data is cut off, server survives', !d.open && (await get('/')).s === 200);
  } finally { srv.kill(); }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
