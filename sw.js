const scope = self.registration.scope;
const prefix = 'travel-ledger:' + scope + ':';
const cacheName = prefix + 'v10';
const files = ['./', './index.html', './style.css', './app.js', './manifest.webmanifest', './icons/192.png', './icons/512.png', './icons/maskable.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(path => new Request(new URL(path, scope), {cache: 'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const navigation = request.mode === 'navigate';
  const url = new URL(request.url);
  if (!navigation && !files.some(path => new URL(path, scope).href === url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(navigation ? new URL('./index.html', scope) : request);
    return cached || fetch(request);
  }));
});
