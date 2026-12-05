const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT_DIR } = require('./helpers');

function criarAmbienteSW(opcoes = {}) {
  const cachesMap = new Map();
  const listeners = {};
  const origem = 'https://doc-akylis.github.io';

  if (opcoes.cachesIniciais) {
    for (const [nome, entradas] of Object.entries(opcoes.cachesIniciais)) {
      const m = new Map(Object.entries(entradas));
      cachesMap.set(nome, m);
    }
  }

  function criarWrapperCache(nome) {
    if (!cachesMap.has(nome)) cachesMap.set(nome, new Map());
    const store = cachesMap.get(nome);
    return {
      async put(req, res) {
        const key = typeof req === 'string' ? req : req.url;
        store.set(key, res);
      },
      async match(req) {
        const key = typeof req === 'string' ? req : req.url;
        if (store.has(key)) return store.get(key);
        const normalizado = key.replace(`${origem}/compensa-rodar/`, './');
        return store.get(normalizado) || undefined;
      }
    };
  }

  const cachesAPI = {
    async open(nome) {
      return criarWrapperCache(nome);
    },
    async keys() {
      return Array.from(cachesMap.keys());
    },
    async delete(nome) {
      return cachesMap.delete(nome);
    },
    async match(req) {
      for (const nome of cachesMap.keys()) {
        const hit = await criarWrapperCache(nome).match(req);
        if (hit) return hit;
      }
      return undefined;
    }
  };

  class MockResponse {
    constructor(body = '', init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.statusText = init.statusText ?? 'OK';
      this.ok = this.status >= 200 && this.status < 300;
      this.type = init.type ?? 'basic';
      this.headers = init.headers || {};
    }
    clone() {
      return new MockResponse(this.body, {
        status: this.status,
        statusText: this.statusText,
        type: this.type,
        headers: this.headers
      });
    }
  }

  const contexto = vm.createContext({
    URL,
    Promise,
    Error,
    Response: MockResponse,
    caches: cachesAPI,
    fetch: opcoes.fetchFn || (async () => new MockResponse('ok', { status: 200 })),
    self: {
      location: { origin: origem },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      addEventListener: (tipo, fn) => {
        listeners[tipo] = fn;
      }
    }
  });

  const codigoSW = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
  vm.runInContext(codigoSW, contexto, { filename: 'sw.js' });

  return {
    listeners,
    cachesMap,
    cachesAPI,
    MockResponse,
    origem,
    dispararInstall: async () => {
      let p = Promise.resolve();
      listeners.install({ waitUntil: (prom) => { p = prom; } });
      await p;
    },
    dispararActivate: async () => {
      let p = Promise.resolve();
      listeners.activate({ waitUntil: (prom) => { p = prom; } });
      await p;
    },
    dispararFetch: async (url, { method = 'GET', mode = 'cors' } = {}) => {
      let p = null;
      listeners.fetch({
        request: { url, method, mode },
        respondWith: (prom) => { p = prom; }
      });
      return p ? await p : undefined;
    }
  };
}

describe('Etapa 5 — PWA, Service Worker e Recursos Offline', () => {
  it('1. Instalação do Service Worker armazena todos os recursos essenciais', async () => {
    const sw = criarAmbienteSW();
    await sw.dispararInstall();

    const cacheV5 = sw.cachesMap.get('compensa-rodar-cache-v5');
    assert.ok(cacheV5);
    assert.ok(cacheV5.has('./index.html'));
    assert.ok(cacheV5.has('./assets/tailwind.css'));
    assert.ok(cacheV5.has('./assets/icons.js'));
    assert.ok(cacheV5.has('./assets/vendor/supabase.min.js'));
    assert.ok(cacheV5.has('./storage.js'));
    assert.ok(cacheV5.has('./analytics.js'));
    assert.ok(cacheV5.has('./src/domain/money.js'));
    assert.ok(cacheV5.has('./src/infrastructure/storage-v3.js'));
    assert.ok(cacheV5.has('./src/infrastructure/supabase-client.js'));
    assert.ok(cacheV5.has('./src/infrastructure/supabase-auth.js'));
    assert.ok(cacheV5.has('./src/infrastructure/offline-sync.js'));
    assert.ok(cacheV5.has('./src/infrastructure/supabase-migration.js'));
    assert.ok(cacheV5.has('./src/application/platform-service.js'));
    assert.ok(cacheV5.has('./src/presentation/platform-ui.js'));
  });

  it('2. Carregamento online responde pela rede e ignora erros HTTP sem poluir o cache', async () => {
    const sw = criarAmbienteSW({
      fetchFn: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        if (url.includes('erro500')) return new (class { constructor(){ this.status=500; this.ok=false; this.type='basic'; } clone(){return this;} })();
        return new (class { constructor(){ this.status=200; this.ok=true; this.type='basic'; this.body='vivo'; } clone(){return this;} })();
      }
    });

    const respOk = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/app.js');
    assert.equal(respOk.status, 200);
    assert.ok(sw.cachesMap.get('compensa-rodar-cache-v5').has('https://doc-akylis.github.io/compensa-rodar/app.js'));

    const respErro = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/erro500');
    assert.equal(respErro.status, 500);
    assert.equal(sw.cachesMap.get('compensa-rodar-cache-v5').has('https://doc-akylis.github.io/compensa-rodar/erro500'), false);
  });

  it('3. Carregamento offline usa cache e aplica fallback para index.html somente em navegação', async () => {
    const sw = criarAmbienteSW({
      fetchFn: async () => {
        throw new Error('Offline');
      }
    });
    // Pre-aquece cache em estado inicial simulando instalação prévia
    const cache = await sw.cachesAPI.open('compensa-rodar-cache-v5');
    await cache.put('./index.html', new sw.MockResponse('<html>app</html>', { status: 200 }));
    await cache.put('./style.css', new sw.MockResponse('body{}', { status: 200 }));

    const cssOffline = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/style.css');
    assert.equal(cssOffline.status, 200);
    assert.equal(cssOffline.body, 'body{}');

    const navOffline = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/rota-desconhecida', { mode: 'navigate' });
    assert.equal(navOffline.status, 200);
    assert.equal(navOffline.body, '<html>app</html>');
  });

  it('4. Atualização de cache remove somente caches antigos do app e preserva caches de terceiros', async () => {
    const sw = criarAmbienteSW({
      cachesIniciais: {
        'compensa-rodar-cache-v1': { './index.html': 'old' },
        'compensa-rodar-cache-v2': { './index.html': 'old-v2' },
        'compensa-rodar-cache-v3': { './index.html': 'old-v3' },
        'compensa-rodar-cache-v4': { './index.html': 'old-v4' },
        'compensa-rodar-cache-v5': { './index.html': 'new' },
        'outro-app-ifap-cache-v1': { './index.html': 'keep' }
      }
    });

    await sw.dispararActivate();
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v1'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v2'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v3'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v4'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v5'), true);
    assert.equal(sw.cachesMap.has('outro-app-ifap-cache-v1'), true);
  });

  it('5. Recurso ausente offline retorna 503 sem quebrar e arquivos essenciais existem localmente sem CDNs externos', () => {
    // Verifica recurso ausente offline
    return (async () => {
      const sw = criarAmbienteSW({
        fetchFn: async () => {
          throw new Error('Offline');
        }
      });
      const ausente = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/inexistente.js');
      assert.equal(ausente.status, 503);

      // Verifica integridade estática dos arquivos locais no disco
      const codigoSW = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
      const match = codigoSW.match(/ARQUIVOS_ESSENCIAIS\s*=\s*\[([\s\S]*?)\]/);
      assert.ok(match);
      const lista = match[1]
        .split(',')
        .map((s) => s.trim().replace(/['"]/g, ''))
        .filter((s) => s && s !== './');

      for (const rel of lista) {
        const caminho = path.join(ROOT_DIR, rel);
        assert.equal(fs.existsSync(caminho), true, `Arquivo essencial ausente: ${rel}`);
        assert.ok(fs.statSync(caminho).size > 0, `Arquivo essencial vazio: ${rel}`);
      }

      // Garante ausência de CDNs externos no index.html
      const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
      assert.equal(/https:\/\/cdn\.tailwindcss\.com|https:\/\/unpkg\.com\/lucide|fonts\.googleapis\.com/.test(html), false);

      // Garante que todos os ícones data-lucide usados em HTML e JS existem em assets/icons.js
      const { icons } = require(path.join(ROOT_DIR, 'assets', 'icons.js'));
      const fontes = [
        'index.html',
        'auth.js',
        'calculator.js',
        'analytics.js',
        'dashboard.js',
        'expenses.js',
        'app.js',
        'src/presentation/platform-ui.js'
      ];
      for (const arq of fontes) {
        const texto = fs.readFileSync(path.join(ROOT_DIR, arq), 'utf8');
        for (const m of texto.matchAll(/data-lucide="([^"]+)"/g)) {
          assert.ok(icons[m[1]], `Ícone ausente em assets/icons.js: ${m[1]} (em ${arq})`);
        }
      }
    })();
  });

  it('6. Integridade estática de HTML/JS: sem IDs duplicados, sem getElementById/for/onclick quebrados, e SW tolera falha em opcional', async () => {
    const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
    const jsArquivos = [
      'storage.js',
      'auth.js',
      'expenses.js',
      'calculator.js',
      'analytics.js',
      'dashboard.js',
      'app.js',
      'src/domain/money.js',
      'src/domain/entities.js',
      'src/domain/fuel.js',
      'src/domain/maintenance.js',
      'src/domain/cashflow.js',
      'src/domain/financial-engine.js',
      'src/domain/goals.js',
      'src/domain/reports.js',
      'src/domain/maps.js',
      'src/domain/assistant.js',
      'src/infrastructure/storage-v3.js',
      'src/infrastructure/supabase-client.js',
      'src/infrastructure/supabase-auth.js',
      'src/infrastructure/offline-sync.js',
      'src/infrastructure/supabase-migration.js',
      'src/infrastructure/platform-adapters.js',
      'src/infrastructure/sync-client.js',
      'src/application/platform-service.js',
      'src/presentation/platform-ui.js'
    ];
    const jsConteudos = jsArquivos.map((f) => ({ f, code: fs.readFileSync(path.join(ROOT_DIR, f), 'utf8') }));

    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    const idSet = new Set(ids);
    assert.equal(ids.length, idSet.size, 'Foram encontrados IDs HTML duplicados no index.html');

    for (const { f, code } of jsConteudos) {
      for (const m of code.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
        assert.equal(idSet.has(m[1]), true, `ID ausente no HTML: ${m[1]} (em ${f})`);
      }
    }

    for (const m of html.matchAll(/\bfor="([^"]+)"/g)) {
      assert.equal(idSet.has(m[1]), true, `Label for="${m[1]}" sem elemento correspondente`);
    }

    const funcoesDeclaradas = new Set();
    for (const { code } of jsConteudos) {
      for (const m of code.matchAll(/^\s*(?:async\s+)?function\s+([a-zA-Z0-9_]+)\s*\(/gm)) {
        funcoesDeclaradas.add(m[1]);
      }
    }
    for (const { f, code } of [{ f: 'index.html', code: html }, ...jsConteudos]) {
      for (const m of code.matchAll(/onclick="([a-zA-Z0-9_]+)\(/g)) {
        assert.equal(funcoesDeclaradas.has(m[1]), true, `Handler onclick="${m[1]}" inexistente (em ${f})`);
      }
    }

    // Testa tolerância a falha de recurso opcional durante instalação do SW
    const sw = criarAmbienteSW({
      fetchFn: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        if (url.includes('opcional-ausente')) {
          return new (class { constructor(){ this.status=404; this.ok=false; } clone(){return this;} })();
        }
        return new (class { constructor(){ this.status=200; this.ok=true; this.type='basic'; this.body='ok'; } clone(){return this;} })();
      }
    });
    const swComOpcional = fs
      .readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8')
      .replace('const ARQUIVOS_OPCIONAIS = [];', "const ARQUIVOS_OPCIONAIS = ['./opcional-ausente.css'];");
    const listeners = {};
    const ctx = vm.createContext({
      URL,
      Promise,
      Error,
      Response: sw.MockResponse,
      caches: sw.cachesAPI,
      fetch: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        if (url.includes('opcional-ausente')) return new sw.MockResponse('', { status: 404 });
        return new sw.MockResponse('ok', { status: 200 });
      },
      self: {
        location: { origin: sw.origem },
        skipWaiting: async () => {},
        clients: { claim: async () => {} },
        addEventListener: (t, fn) => { listeners[t] = fn; }
      }
    });
    vm.runInContext(swComOpcional, ctx, { filename: 'sw-opt.js' });
    let p = Promise.resolve();
    listeners.install({ waitUntil: (prom) => { p = prom; } });
    await p; // Não deve lançar erro!
    assert.ok(sw.cachesMap.get('compensa-rodar-cache-v5').has('./index.html'));
  });
});
