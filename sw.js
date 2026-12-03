/* Lesbonomia — service worker "rede primeiro".
   Sempre tenta a rede (sem usar o cache HTTP do navegador: cache 'no-cache'); se não tiver internet,
   usa a última cópia guardada. Os arquivos levam ?v=N: ao publicar versão nova, aumente N aqui e no index.html. */
const VERSAO = 'lesbonomia-v1';
const ARQUIVOS = [
  './',
  'index.html',
  'manifest.webmanifest?v=1',
  'css/style.css?v=1',
  'js/config.js?v=1',
  'js/app.js?v=1',
  'js/importar.js?v=1',
  'js/casa.js?v=1',
  'js/sync.js?v=1',
  'icons/icone-192.png?v=1',
  'icons/icone-512.png?v=1',
  'icons/apple-touch-icon.png?v=1'
];
// Bibliotecas externas que também guardamos para funcionar offline
const EXTERNOS = ['https://esm.sh/', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSAO)
      .then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mesmoSite = url.origin === self.location.origin;
  const externo = EXTERNOS.some((p) => req.url.startsWith(p));
  if (!mesmoSite && !externo) return; // Supabase e outros: direto na rede, nunca em cache
  e.respondWith((async () => {
    try {
      const resp = await fetch(req, { cache: 'no-cache' });
      if (resp && resp.ok) {
        const copia = resp.clone();
        caches.open(VERSAO).then((c) => c.put(req, copia)).catch(() => {});
      }
      return resp;
    } catch (err) {
      const guardado = await caches.match(req);
      if (guardado) return guardado;
      if (req.mode === 'navigate') {
        const inicio = await caches.match('index.html');
        if (inicio) return inicio;
      }
      throw err;
    }
  })());
});
