// Local look-and-measure server for the working copy. Only this computer can reach it.
const http=require('http'),fs=require('fs'),path=require('path'),HERE=__dirname;
http.createServer((q,r)=>{
  const u=new URL(q.url,'http://x');
  if(q.method==='POST'&&u.pathname==='/save'){const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{fs.writeFileSync(path.join(HERE,'shots',path.basename(u.searchParams.get('n'))),Buffer.concat(b));r.end('ok')});return}
  try{
    r.setHeader('cache-control','no-store');
    if(u.pathname==='/'){delete require.cache[require.resolve('./join.js')];const h=require('./join.js')();r.setHeader('content-type','text/html; charset=utf-8');return r.end(h.replace('</body>','<script src="/lab.js"></script></body>'))}
    const f=u.pathname==='/lab.js'?HERE+'/lab.js':u.pathname.startsWith('/v2/')?path.join(HERE,path.normalize(u.pathname.slice(3))):null; if(!f)throw 0;
    r.setHeader('content-type',f.endsWith('.js')?'text/javascript; charset=utf-8':f.endsWith('.png')?'image/png':'text/html; charset=utf-8');r.end(fs.readFileSync(f));
  }catch(e){r.statusCode=e.message?500:404;r.end(String(e.stack||e))}
}).listen(8791,'127.0.0.1',()=>console.log('lab on 8791'));
