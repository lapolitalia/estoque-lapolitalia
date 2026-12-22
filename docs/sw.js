// Guarda os arquivos do app para abrir mesmo sem internet. Sempre tenta a versão nova primeiro.
<<<<<<< HEAD
const C='estoque-v52';
=======
const C='estoque-v52';
>>>>>>> origin/main
const ARQ=['./','index.html','style.css','app.js','manifest.webmanifest','icon-192.png','icon-512.png','logo.png','locais/secos.jpg','locais/resf.jpg','locais/cong.jpg','locais/emb.jpg','locais/limp.jpg','vendor/qrcode.js','vendor/jspdf.umd.min.js','vendor/jsQR.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(ARQ.map(a=>new Request(a,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET')return;
  const meu=u.origin===location.origin,fonte=/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if(!meu&&!fonte)return;
  e.respondWith((meu?fetch(u.href,{cache:'no-cache'}):fetch(e.request)).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
});
