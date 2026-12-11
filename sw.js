const CACHE="trn-1.4.0";
const ASSETS=["./","index.html","app.js","ex.js","manifest.webmanifest","icon.svg","icon-192.png","icon-512.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:"reload"})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin||u.pathname.includes("/proto3d/"))return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    try{
      const r=await Promise.race([fetch(u.href,{cache:"no-cache"}),new Promise((_,no)=>setTimeout(no,4000))]);
      if(r.ok)c.put(e.request,r.clone());
      return r;
    }catch(_){
      return (await c.match(e.request,{ignoreSearch:true}))||(e.request.mode==="navigate"&&await c.match("index.html"))||Response.error();
    }
  })());
});
