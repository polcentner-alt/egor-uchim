/* Service worker: офлайн + мгновенный запуск приложения.
   v21: имя кэша подставляется из номера версии (2026-12-23.6) — при выходе новой версии
   service worker ставит свежий кэш, и старая страница больше не «залипает».
   version.json всегда берётся из сети (иначе приложение не видит обновление).
   Страница отдаётся из кэша сразу (stale-while-revalidate) — запуск без ожидания сети. */
const CACHE='egor-2026-12-23.6';
const SCOPE=self.registration.scope;
const APP=new URL('index.html',SCOPE).href;
const ROOT=SCOPE;
const MANIFEST=new URL('manifest.json',SCOPE).href;
const KEY_APP='__app__';

const OFFLINE_HTML='<!doctype html><html lang="ru"><meta charset="utf-8">'
  +'<meta name="viewport" content="width=device-width,initial-scale=1">'
  +'<title>Учимся с Егором — нет сети</title>'
  +'<body style="font-family:system-ui,sans-serif;background:#eef6ff;color:#22303c;text-align:center;padding:40px 20px">'
  +'<div style="font-size:64px">📡</div><h2>Нет интернета</h2>'
  +'<p>Приложение ещё не сохранилось на этом телефоне.<br>Открой его один раз с включённой сетью — и дальше оно будет работать без интернета.</p></body></html>';

async function saveApp(cache,res){
  if(!res||res.status!==200)return;
  const txt=res.clone(),c2=res.clone(),c3=res.clone();
  const html=await txt.text();
  await cache.put(KEY_APP,new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}}));
  await cache.put(APP,c2);
  await cache.put(ROOT,c3);
}

self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(CACHE);
    await Promise.allSettled([
      fetch(APP).then(r=>saveApp(c,r)),
      fetch(MANIFEST).then(r=>r&&r.status===200?c.put(MANIFEST,r.clone()):null)
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys()
    .then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x))))
    .then(()=>self.clients.claim()));
});

self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  if(u.origin!==location.origin)return;
  if(e.request.mode==='navigate'){
    e.respondWith((async()=>{
      const c=await caches.open(CACHE);
      const cached=(await c.match(KEY_APP))||(await c.match(APP))||(await c.match(ROOT));
      const network=fetch(e.request).then(res=>{
        if(res&&res.status===200)saveApp(c,res.clone()).catch(()=>{});
        return res;
      }).catch(()=>null);
      if(cached){network.catch(()=>{});return cached;}
      const res=await network;
      return res||new Response(OFFLINE_HTML,{headers:{'Content-Type':'text/html; charset=utf-8'}});
    })());
    return;
  }
  if(u.pathname.endsWith('version.json')){
    /* номер версии — всегда из сети, иначе приложение не заметит обновление */
    e.respondWith(fetch(e.request).then(res=>{
      if(res&&res.status===200){const copy=res.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});}
      return res;
    }).catch(()=>caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{
    const copy=res.clone();
    caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});
    return res;
  })));
});
