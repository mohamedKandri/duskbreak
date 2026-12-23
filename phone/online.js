/* Online play: the game and the phones meet in a room with a secret code.
   Presses then travel straight between the two devices (WebRTC). If the network does not allow that,
   they go through the room's relay instead (Supabase Realtime). The key below is a public one, made for web pages;
   the project behind it holds no data. Used only by the web version, see build-online.js. */
(() => {
  const RELAY = { host: 'bqtohxjrxtivjwwnvlyc.supabase.co', key: 'sb_publishable_E98fax2-ob4ZKV0L_5SOUw_oX0THmux' };
  const ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];     // tells each device its own outside address
  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', LOST_AFTER = 6500;
  const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => LETTERS[b % 32]).join('');
  const now = () => performance.now();

  /* ---------- The room: everyone with the code hears everyone. Messages: { f: from, to, k: kind, d: data } ---------- */
  function room(code, me, hear, state) {
    let ws, ref = 0, joined = false, beat, wait = 1000, ended = false; const topic = 'realtime:duskbreak-' + code;
    const push = (event, payload, to = topic) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic: to, event, payload, ref: String(++ref), join_ref: to === topic ? '1' : null })); };
    function open() {
      ws = new WebSocket(`wss://${RELAY.host}/realtime/v1/websocket?apikey=${RELAY.key}&vsn=1.0.0`); const mine = ws;
      ws.onopen = () => { ref = 0; push('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } }); clearInterval(beat); beat = setInterval(() => push('heartbeat', {}, 'phoenix'), 20000); };
      ws.onmessage = e => {
        const m = JSON.parse(e.data); if (m.topic !== topic) return;
        if (m.event === 'phx_reply' && m.ref === '1') { if (m.payload.status === 'ok') { joined = true; wait = 1000; state(true); } else ws.close(); }
        else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close();
        else if (m.event === 'broadcast' && m.payload && m.payload.event === 'm') { const p = m.payload.payload; if (p && typeof p.f === 'string' && (!p.to || p.to === me)) hear(p); }
      };
      ws.onclose = () => { if (mine !== ws) return; clearInterval(beat); if (joined) { joined = false; state(false); } if (!ended) setTimeout(open, wait); wait = Math.min(wait * 2, 10000); };
    }
    open();
    return { say(k, d, to) { if (joined) push('broadcast', { type: 'broadcast', event: 'm', payload: { f: me, to, k, d } }); }, end() { ended = true; ws.close(); } };
  }

  /* ---------- A direct line between two devices, set up through the room ---------- */
  function direct(say, onText, onState) {
    const pc = new RTCPeerConnection({ iceServers: ICE }), early = []; let line = null, dead = false;
    const use = c => { line = c; c.onopen = () => onState(true); c.onclose = () => onState(false); c.onmessage = e => onText(String(e.data)); };
    pc.onicecandidate = e => { if (e.candidate) say('ice', e.candidate.toJSON()); }; pc.ondatachannel = e => use(e.channel);
    const settle = async d => { await pc.setRemoteDescription(d); for (const c of early.splice(0)) await pc.addIceCandidate(c).catch(() => {}); };
    return {
      async call() { use(pc.createDataChannel('pad')); await pc.setLocalDescription(await pc.createOffer()); say('sdp', pc.localDescription.toJSON()); },
      async hear(k, d) { try { if (dead) return; if (k === 'ice') { if (pc.remoteDescription) await pc.addIceCandidate(d); else early.push(d); } else { await settle(d); if (d.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); say('sdp', pc.localDescription.toJSON()); } } } catch (e) { /* stays on the relay */ } },
      get open() { return !!line && line.readyState === 'open'; }, send(t) { line.send(t); }, close() { dead = true; pc.close(); },
    };
  }

  /* ---------- Game side. Looks like the local server's socket to link.js ---------- */
  window.gameSocket = () => {
    const code = (() => { try { return sessionStorage.room || (sessionStorage.room = random(6)); } catch { return random(6); } })();
    const seats = [null, null], full = new Map(), s = { readyState: 0, onmessage: null, onclose: null };
    const game = m => s.onmessage && s.onmessage({ data: JSON.stringify(m) });
    const to = (p, m) => { const t = typeof m === 'string' ? m : JSON.stringify(m); if (p.viaDirect && p.line && p.line.open) p.line.send(t); else net.say('d', { t }, p.id); };
    const tellSeats = () => { seats.forEach((p, i) => p && to(p, { seat: i, game: true })); game({ t: 'seats', seats: seats.map(Boolean) }); };
    function leave(p) { const i = seats.indexOf(p); if (i < 0) return; seats[i] = null; if (p.line) p.line.close(); game({ t: 'left', seat: i }); tellSeats(); }
    function phoneSays(p, d, viaDirect) {
      p.heard = now(); p.viaDirect = viaDirect; const i = seats.indexOf(p), t = d.t; if (i < 0 || typeof t !== 'string') return;
      if (/^b\d{1,4}$/.test(t) && +t.slice(1) < 2048) { if (!(d.n > p.n)) return; p.n = d.n; game({ t: 'pad', seat: i, mask: +t.slice(1) }); }      // an older press arriving late is ignored
      else if (/^p\d{1,16}$/.test(t)) to(p, 'q' + t.slice(1));
      else if (t === 'menu') game({ t: 'menu', seat: i });
      else if (t === 'side') { [0, 1].forEach(q => game({ t: 'pad', seat: q, mask: 0 })); seats.reverse(); tellSeats(); }
    }
    function hear({ f, k, d }) {
      let p = seats.find(q => q && q.id === f);
      if (k === 'hi' && d) {
        if (p && p.session === d.session) { p.heard = now(); return tellSeats(); }                   // our answer was late or lost: tell it everything again
        let i = seats.findIndex(q => q && q.phone === d.phone), back = i >= 0;                       // the same phone after a reload keeps its side
        if (back) { if (seats[i].line) seats[i].line.close(); game({ t: 'pad', seat: i, mask: 0 }); } else i = seats.indexOf(null);
        if (i < 0) { if (now() - (full.get(f) || -9999) > 3000) { full.set(f, now()); net.say('d', { t: '{"full":true}' }, f); } return; }
        seats[i] = { id: f, phone: String(d.phone).slice(0, 40), session: d.session, heard: now(), n: 0, viaDirect: false, line: null };
        if (!back) game({ t: 'joined', seat: i }); return tellSeats();
      }
      if (!p) return; if (k === 'bye') return leave(p); if (k === 'd' && d) return phoneSays(p, d, false);
      if (k === 'sdp' && d && d.type === 'offer' && window.RTCPeerConnection) { if (p.line) p.line.close(); p.line = direct((kk, dd) => net.say(kk, dd, f), t => { try { phoneSays(p, JSON.parse(t), true); } catch { /* not ours */ } }, () => {}); }
      if ((k === 'sdp' || k === 'ice') && d && p.line) p.line.hear(k, d);
    }
    const net = room(code, 'game', hear, on => { s.readyState = on ? 1 : 0; if (on) { game({ t: 'hello', links: [{ name: 'online', url: `${location.origin}/p#${code}` }] }); net.say('open'); tellSeats(); } });
    setInterval(() => { for (const p of seats) if (p && now() - p.heard > LOST_AFTER) leave(p); }, 500);
    addEventListener('pagehide', () => net.say('gone'));
    s.send = t => { const { to: i, msg } = JSON.parse(t); if (seats[i]) to(seats[i], msg); };
    return s;
  };

  /* ---------- Phone side. Looks like a plain socket to the gamepad page ---------- */
  window.padSocket = phone => {
    const code = location.hash.slice(1).toUpperCase().replace(/[^A-Z2-9]/g, ''), me = random(12), session = random(8);
    const s = { readyState: 0, onopen: null, onmessage: null, onclose: null }; let line = null, seated = false, heard = 0, n = 0, echo = 0, tries = 0, again = 0, refused = false;
    const give = t => s.onmessage && s.onmessage({ data: t }), offline = () => { seated = false; give('{"seat":0,"game":false}'); };
    const text = viaDirect => t => { heard = now(); if (viaDirect && t[0] === 'q') echo = now(); if (t.includes('"full":true}') && t.length < 14) refused = true; if (t.includes('"game":true') && !seated) { seated = true; again = 0; } give(t); };
    function call() {
      tries++; if (!window.RTCPeerConnection) return; if (line) line.close(); echo = now() + 1500; const mine = line = direct((k, d) => net.say(k, d, 'game'), text(true), on => { if (mine === line && on) { echo = now(); tries = 0; } }); mine.call().catch(() => {});
    }
    const net = room(code, me, m => {
      if (m.f !== 'game') return; if (m.k === 'd' && m.d) return text(false)(m.d.t);
      if (m.k === 'open') { seated = false; hi(); } if (m.k === 'gone') offline(); if ((m.k === 'sdp' || m.k === 'ice') && line && m.d) line.hear(m.k, m.d);
    }, on => { if (on) { s.readyState = 1; if (s.onopen) s.onopen(); if (!seated) offline(); hi(); } });
    const hi = () => net.say('hi', { phone, session }, 'game');
    let ticked = now();
    setInterval(() => {
      const slept = now() - ticked > 1800; ticked = now(); if (slept) { heard = Math.max(heard, now() - 3000); echo = now(); }     // the phone paused this page: silence proves nothing
      if (refused) return; if (seated && now() - heard > LOST_AFTER) offline(); if (!seated) return hi();
      if (line && line.open && now() - echo > 3000) { line.close(); line = null; again = now() + 8000; }          // the direct line went quiet: relay, then try again
      else if ((!line || !line.open) && tries < 6 && now() > again) { again = now() + 12000; call(); }
    }, 1000);
    window.linkKind = () => line && line.open ? 'DIRECT' : 'RELAY';
    s.send = t => { const m = { t, n: ++n }; if (line && line.open) line.send(JSON.stringify(m)); else net.say('d', m, 'game'); };
    addEventListener('pagehide', () => net.say('bye', 0, 'game'));
    return s;
  };
})();
