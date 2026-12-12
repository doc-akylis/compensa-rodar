/* ==========================================================================
   SW.JS — SERVICE WORKER OFFLINE v6 (NETWORK-FIRST COM PROTEÇÃO DE PRIVACIDADE)
   ========================================================================== */

const CACHE_PREFIX = 'compensa-rodar-cache-';
const NOME_CACHE = 'compensa-rodar-cache-v6';

const ARQUIVOS_ESSENCIAIS = [
  './',
  './index.html',
  './style.css',
  './assets/tailwind.css',
  './assets/icons.js',
  './assets/vendor/supabase.min.js',
  './src/domain/money.js',
  './src/domain/entities.js',
  './storage.js',
  './src/infrastructure/storage-v3.js',
  './auth.js',
  './expenses.js',
  './calculator.js',
  './analytics.js',
  './src/domain/fuel.js',
  './src/domain/maintenance.js',
  './src/domain/cashflow.js',
  './src/domain/financial-engine.js',
  './src/domain/goals.js',
  './src/domain/reports.js',
  './src/domain/maps.js',
  './src/domain/assistant.js',
  './src/infrastructure/supabase-client.js',
  './src/infrastructure/supabase-auth.js',
  './src/infrastructure/offline-sync.js',
  './src/infrastructure/supabase-migration.js',
  './src/infrastructure/platform-adapters.js',
  './src/infrastructure/sync-client.js',
  './src/infrastructure/pwa-install.js',
  './src/infrastructure/screen-share-capture.js',
  './src/application/platform-service.js',
  './dashboard.js',
  './src/presentation/platform-ui.js',
  './app.js',
  './manifest.json',
  './assets/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

const ARQUIVOS_OPCIONAIS = [];

/**
 * Identifica rotas privadas de autenticação/sincronização que JAMAIS podem ser
 * armazenadas em cache compartilhado do Service Worker.
 * @param {URL} urlRequisicao
 * @param {Request} request
 * @returns {boolean}
 */
function ehRequisicaoPrivadaOuApi(urlRequisicao, request) {
  const path = String((urlRequisicao && urlRequisicao.pathname) || '').toLowerCase();
  if (
    path.includes('/api/') ||
    path.includes('/auth/') ||
    path.includes('/rest/v1/') ||
    path.includes('/storage/v1/') ||
    path.includes('/realtime/')
  ) {
    return true;
  }
  if (request && request.headers && typeof request.headers.get === 'function') {
    if (request.headers.get('authorization') || request.headers.get('apikey')) {
      return true;
    }
  }
  return false;
}

function respostaPermiteCache(resposta) {
  if (!resposta || !resposta.ok || resposta.status !== 200) return false;
  if (resposta.type && resposta.type !== 'basic') return false;
  if (resposta.headers && typeof resposta.headers.get === 'function') {
    const cc = String(resposta.headers.get('cache-control') || '').toLowerCase();
    if (cc.includes('no-store') || cc.includes('private')) return false;
  }
  return true;
}

/**
 * Busca e armazena um recurso individual somente se a resposta HTTP for válida (200 OK).
 * @param {Cache} cache
 * @param {string} url
 * @returns {Promise<void>}
 */
async function cachearRecursoValido(cache, url) {
  const resposta = await fetch(url, { cache: 'no-cache' });
  if (!resposta || !resposta.ok || resposta.status !== 200) {
    throw new Error(`Falha ao cachear ${url}: HTTP ${resposta ? resposta.status : 'desconhecido'}`);
  }
  await cache.put(url, resposta);
}

/* 1. Instalação: garante essenciais no cache e tolera falha em opcionais */
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const cache = await caches.open(NOME_CACHE);
      await Promise.all(
        ARQUIVOS_ESSENCIAIS.map((url) => cachearRecursoValido(cache, url))
      );

      if (ARQUIVOS_OPCIONAIS.length > 0) {
        await Promise.allSettled(
          ARQUIVOS_OPCIONAIS.map((url) => cachearRecursoValido(cache, url))
        );
      }

      await self.skipWaiting();
    })()
  );
});

/* 2. Ativação: remove SOMENTE caches antigos pertencentes ao Compensa Rodar? (nunca toca no localStorage) */
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomesCaches) =>
        Promise.all(
          nomesCaches
            .filter((nome) => nome.startsWith(CACHE_PREFIX) && nome !== NOME_CACHE)
            .map((nome) => caches.delete(nome))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* 3. Interceptação de requisições (mesma origem, GET, Network-First, sem cachear auth/sync privados) */
self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET') return;

  const urlRequisicao = new URL(evento.request.url);
  if (urlRequisicao.origin !== self.location.origin) return;
  if (ehRequisicaoPrivadaOuApi(urlRequisicao, evento.request)) return;

  evento.respondWith(
    fetch(evento.request)
      .then((respostaDaRede) => {
        if (respostaPermiteCache(respostaDaRede)) {
          const copia = respostaDaRede.clone();
          caches.open(NOME_CACHE).then((cache) => cache.put(evento.request, copia));
        }
        return respostaDaRede;
      })
      .catch(async () => {
        const respostaCache = await caches.match(evento.request);
        if (respostaCache) {
          return respostaCache;
        }

        if (evento.request.mode === 'navigate') {
          const fallbackHtml = await caches.match('./index.html');
          if (fallbackHtml) return fallbackHtml;
        }

        return new Response('Recurso indisponível offline.', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});
