// Mi Negocio — modo sin internet.
// Guarda una copia de la app para que abra aunque no haya señal. Va en la MISMA carpeta que index.html.
// Si algún día se cambia ESTE archivo, subir el número de VERSION.
const VERSION = 'minegocio-sw-1';
const FUENTES = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const ESPERA_RED_MS = 4000;   // con señal lenta: pasados 4 s se abre la copia guardada

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(Promise.allSettled([guardarPagina(self.registration.scope), guardarPagina(new URL('index.html', self.registration.scope).href)]));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for(const k of await caches.keys()) if(k !== VERSION) await caches.delete(k);
  await self.clients.claim();
  for(const w of await self.clients.matchAll({type: 'window'})) await guardarPagina(w.url.split('#')[0]);
})()));
self.addEventListener('message', e => { if(e.data && e.data.tipo === 'guardar-pagina') e.waitUntil(guardarPagina(e.data.url)); });

// Solo se guarda si de verdad es la app (una red con portal de WiFi devuelve otra página con código 200)
async function esLaApp(r) {
  if(!r || !r.ok) return false;
  if(!(r.headers.get('content-type') || '').includes('text/html')) return false;
  return (await r.clone().text()).includes('APP_VERSION');
}
async function guardarPagina(url) {
  try {
    const r = await fetch(url, {cache: 'no-store'});
    if(await esLaApp(r)) await (await caches.open(VERSION)).put(url, r.clone());
  } catch(err) {}
}
async function pagina(req, e) {
  const cache = await caches.open(VERSION);
  const red = fetch(req).then(async r => { if(await esLaApp(r)) await cache.put(req, r.clone()); return r; });   // con internet: siempre la versión más nueva
  const copia = () => cache.match(req, {ignoreSearch: true})
    .then(x => x || cache.match(new URL('index.html', self.registration.scope).href))
    .then(x => x || cache.match(self.registration.scope));
  const lento = new Promise(res => setTimeout(() => res('lento'), ESPERA_RED_MS));
  let r;
  try { r = await Promise.race([red, lento]); } catch(err) { r = null; }          // r = null si no hay internet
  if(r && r !== 'lento' && await esLaApp(r.clone())) return r;
  const c = await copia();
  if(c) { e.waitUntil(red.catch(() => {})); return c; }                          // sin señal, lenta o con portal: copia guardada
  if(r === 'lento') { try { return await red; } catch(err) {} }
  return (r && r !== 'lento') ? r : Response.error();
}
async function fuente(req) {
  const cache = await caches.open(VERSION), guardada = await cache.match(req);
  const red = fetch(req).then(r => { if(r && (r.ok || r.type === 'opaque')) cache.put(req, r.clone()); return r; }).catch(() => null);
  return guardada || (await red) || Response.error();
}
self.addEventListener('fetch', e => {
  const req = e.request; if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(FUENTES.includes(url.hostname)) { e.respondWith(fuente(req)); return; }
  if(url.origin !== self.location.origin) return;     // Google (inicio de sesión, Drive, scripts): siempre directo a internet, nunca se guarda
  if(req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) e.respondWith(pagina(req, e));
});
