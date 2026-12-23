// Puts the new character files (src/*.js) in place of the marked block of the working copy.
const fs = require('fs'), path = require('path'), HERE = __dirname;
module.exports = () => {
  const html = fs.readFileSync(HERE + '/3d.html', 'utf8').replace(/\r\n/g, '\n'), a = html.indexOf('/* >>> characters */'), b = html.indexOf('/* <<< characters */');
  if (a < 0 || b < 0) throw new Error('markers missing');
  const src = fs.readdirSync(HERE + '/src').filter(f => f.endsWith('.js')).sort().map(f => fs.readFileSync(path.join(HERE, 'src', f), 'utf8').replace(/\r\n/g, '\n').trimEnd()).join('\n\n');
  return html.slice(0, a) + '/* >>> characters */\n' + src + '\n' + html.slice(b);
};
if (require.main === module) { fs.mkdirSync(HERE + '/out', { recursive: true }); fs.writeFileSync(HERE + '/out/3d.html', module.exports()); console.log('joined', fs.statSync(HERE + '/out/3d.html').size); }
