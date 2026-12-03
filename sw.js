/* ==========================================================================
   SW.JS — SERVICE WORKER LEVE (ESTRATÉGIA NETWORK-FIRST)
   ========================================================================== */

const NOME_CACHE = 'compensa-rodar-cache-v1';

const ARQUIVOS_ESSENCIAIS = [
  './',
  './index.html',
  './style.css',
  './storage.js',
  './auth.js',
  './calculator.js',
  './dashboard.js',
  './expenses.js',
  './app.js',
  './manifest.json',
  './assets/icon.svg'
];

/* 1. Instalação: guarda os arquivos essenciais no cache inicial */
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(NOME_CACHE)
      .then((cache) => cache.addAll(ARQUIVOS_ESSENCIAIS))
      .then(() => self.skipWaiting())
  );
});

/* 2. Ativação: limpa versões antigas de cache se o nome for atualizado */
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomesCaches) =>
        Promise.all(
          nomesCaches
            .filter((nome) => nome !== NOME_CACHE)
            .map((nome) => caches.delete(nome))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* 3. Interceptação de requisições (Estratégia Network-First) */
self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET') return;

  const urlRequisicao = new URL(evento.request.url);
  if (urlRequisicao.origin !== self.location.origin) return;

  evento.respondWith(
    fetch(evento.request)
      .then((respostaDaRede) => {
        if (respostaDaRede && respostaDaRede.status === 200) {
          const copia = respostaDaRede.clone();
          caches.open(NOME_CACHE).then((cache) => cache.put(evento.request, copia));
        }
        return respostaDaRede;
      })
      .catch(() => {
        return caches.match(evento.request).then((respostaCache) => {
          return respostaCache || caches.match('./index.html');
        });
      })
  );
});
