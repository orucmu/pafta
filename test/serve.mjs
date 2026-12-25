import http from 'http'; import fs from 'fs'; import path from 'path';
const T={html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',woff2:'font/woff2',webmanifest:'application/manifest+json'};
export const serve=(dir,port)=>new Promise(ok=>{const s=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);if(u.endsWith('/'))u+='index.html';const f=path.join(dir,u);if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':T[f.split('.').pop()]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(port,()=>ok(s))});
