// RIS offline helper: keeps the app opening even on a weak network.
// The app page (index.html) opens at once from the phone's saved copy;
// the newest upload is fetched quietly in the background and, if it has
// changed, the page is told so it can offer a reload.
const V='ris-v8';
const CORE=['./','index.html','manifest.json','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','favicon-32.png'];
const SCOPE=new URL('./',self.registration.scope).pathname;
const APP_KEY=new URL('index.html',self.registration.scope).href;
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(CORE.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});

// Fetch the newest app page, save it, and tell open pages if it changed.
function refreshApp(old){
  return fetch(APP_KEY,{cache:'no-cache',credentials:'same-origin'}).then(x=>{
    if(!x||!x.ok)return x;
    const c=x.clone();
    // compare the page text itself (the server's version tags differ between
    // its copies, so they cannot be trusted to show a real change)
    const was=old?old.text():Promise.resolve(null);
    return Promise.all([was,x.clone().text()]).then(([a,b])=>caches.open(V).then(h=>h.put(APP_KEY,c)).then(()=>{
      if(a!==null&&a!==b){
        self.clients.matchAll({type:'window'}).then(cs=>cs.forEach(cl=>cl.postMessage({type:'ris-update'})));
      }
      return x;
    }));
  });
}

self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
  // never touch Firebase data / auth traffic
  if(/firestore\.googleapis|identitytoolkit|securetoken|googleapis\.com\/(identitytoolkit|v1)/.test(u.host+u.pathname))return;
  const same=u.origin===location.origin;
  const lib=/gstatic\.com|cdnjs\.cloudflare\.com|fonts\.g/.test(u.host);
  const isApp=same&&(u.pathname===SCOPE||u.pathname===SCOPE+'index.html');
  if(isApp){
    // saved copy first (opens at once), newest copy fetched in the background
    e.respondWith(caches.open(V).then(h=>h.match(APP_KEY)).then(m=>{
      const fresh=refreshApp(m?m.clone():null);
      if(m){e.waitUntil(fresh.catch(()=>{}));return m}
      return fresh.then(x=>x||fetch(r)).catch(()=>fetch(r));
    }));
  }else if(same&&(r.mode==='navigate'||/index(_old)?\.html$|\/$/.test(u.pathname))){
    // other pages (parent, admission, forms, old version): network first
    e.respondWith(fetch(r).then(x=>{const c=x.clone();caches.open(V).then(h=>h.put(r,c));return x}).catch(()=>caches.match(r).then(m=>m||caches.match(APP_KEY))));
  }else if(same||lib){
    e.respondWith(caches.match(r).then(m=>m||fetch(r).then(x=>{if(x&&(x.ok||x.type==='opaque')){const c=x.clone();caches.open(V).then(h=>h.put(r,c))}return x})));
  }
});
