// node build-online.js     Puts the web version in the folder "online": the game, the 2D game and the gamepad page.
const fs = require('fs'), path = require('path'), at = (...p) => path.join(__dirname, ...p), read = f => fs.readFileSync(at(f), 'utf8');
const game = f => read(f).replace('</body>', () => '<script src="/online.js"></script>\n<script src="/link.js"></script>\n</body>');
const out = {
  'index.html': game('3d.html'), '2d/index.html': game('index.html'), 'online.js': read('phone/online.js'), 'link.js': read('phone/link.js'),
  'p/index.html': read('phone/pad.html').replace('<!--ONLINE-->', () => '<script src="/online.js"></script>'),
  '_headers': '/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: no-referrer\n  Cache-Control: no-cache\n',
};
fs.mkdirSync(at('online'), { recursive: true }); for (const f of fs.readdirSync(at('online'))) fs.rmSync(at('online', f), { recursive: true });
for (const [f, text] of Object.entries(out)) { fs.mkdirSync(path.dirname(at('online', f)), { recursive: true }); fs.writeFileSync(at('online', f), text); }
console.log('Built:', Object.keys(out).join(', '));
