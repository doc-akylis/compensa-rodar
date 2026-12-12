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
    dispararFetch: async (url, { method = 'GET', mode = 'cors', headers = null } = {}) => {
      let p = null;
      listeners.fetch({
        request: { url, method, mode, headers },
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

    const cacheV6 = sw.cachesMap.get('compensa-rodar-cache-v6');
    assert.ok(cacheV6);
    assert.ok(cacheV6.has('./index.html'));
    assert.ok(cacheV6.has('./assets/tailwind.css'));
    assert.ok(cacheV6.has('./assets/icons.js'));
    assert.ok(cacheV6.has('./assets/icons/icon-192.png'));
    assert.ok(cacheV6.has('./assets/icons/icon-512.png'));
    assert.ok(cacheV6.has('./assets/icons/icon-maskable-192.png'));
    assert.ok(cacheV6.has('./assets/icons/icon-maskable-512.png'));
    assert.ok(cacheV6.has('./assets/icons/apple-touch-icon.png'));
    assert.ok(cacheV6.has('./assets/vendor/supabase.min.js'));
    assert.ok(cacheV6.has('./storage.js'));
    assert.ok(cacheV6.has('./analytics.js'));
    assert.ok(cacheV6.has('./src/domain/money.js'));
    assert.ok(cacheV6.has('./src/infrastructure/storage-v3.js'));
    assert.ok(cacheV6.has('./src/infrastructure/supabase-client.js'));
    assert.ok(cacheV6.has('./src/infrastructure/supabase-auth.js'));
    assert.ok(cacheV6.has('./src/infrastructure/offline-sync.js'));
    assert.ok(cacheV6.has('./src/infrastructure/supabase-migration.js'));
    assert.ok(cacheV6.has('./src/infrastructure/pwa-install.js'));
    assert.ok(cacheV6.has('./src/infrastructure/screen-share-capture.js'));
    assert.ok(cacheV6.has('./src/application/platform-service.js'));
    assert.ok(cacheV6.has('./src/presentation/platform-ui.js'));
  });

  it('2. Carregamento online responde pela rede, ignora erros HTTP e nunca cacheia rotas privadas/auth/sync', async () => {
    const sw = criarAmbienteSW({
      fetchFn: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        if (url.includes('erro500')) return new (class { constructor(){ this.status=500; this.ok=false; this.type='basic'; } clone(){return this;} })();
        if (url.includes('privado-nostore')) {
          return new (class {
            constructor() {
              this.status = 200;
              this.ok = true;
              this.type = 'basic';
              this.body = 'secret';
              this.headers = { get: (k) => (k.toLowerCase() === 'cache-control' ? 'no-store' : null) };
            }
            clone() { return this; }
          })();
        }
        return new (class { constructor(){ this.status=200; this.ok=true; this.type='basic'; this.body='vivo'; } clone(){return this;} })();
      }
    });

    const respOk = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/app.js');
    assert.equal(respOk.status, 200);
    assert.ok(sw.cachesMap.get('compensa-rodar-cache-v6').has('https://doc-akylis.github.io/compensa-rodar/app.js'));

    const respErro = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/erro500');
    assert.equal(respErro.status, 500);
    assert.equal(sw.cachesMap.get('compensa-rodar-cache-v6').has('https://doc-akylis.github.io/compensa-rodar/erro500'), false);

    // Rotas /api/, /auth/, /rest/v1/ ou com header Authorization NÃO são interceptadas nem cacheadas
    const apiBypass = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/api/sync');
    assert.equal(apiBypass, undefined);
    const authBypass = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/app.js', {
      headers: { get: (k) => (k.toLowerCase() === 'authorization' ? 'Bearer segredo' : null) }
    });
    assert.equal(authBypass, undefined);

    // Respostas com Cache-Control: no-store não entram no cache
    const noStoreResp = await sw.dispararFetch('https://doc-akylis.github.io/compensa-rodar/privado-nostore');
    assert.equal(noStoreResp.status, 200);
    assert.equal(sw.cachesMap.get('compensa-rodar-cache-v6').has('https://doc-akylis.github.io/compensa-rodar/privado-nostore'), false);
  });

  it('3. Carregamento offline usa cache e aplica fallback para index.html somente em navegação', async () => {
    const sw = criarAmbienteSW({
      fetchFn: async () => {
        throw new Error('Offline');
      }
    });
    // Pre-aquece cache em estado inicial simulando instalação prévia
    const cache = await sw.cachesAPI.open('compensa-rodar-cache-v6');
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
        'compensa-rodar-cache-v5': { './index.html': 'old-v5' },
        'compensa-rodar-cache-v6': { './index.html': 'new' },
        'outro-app-ifap-cache-v1': { './index.html': 'keep' }
      }
    });

    await sw.dispararActivate();
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v1'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v2'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v3'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v4'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v5'), false);
    assert.equal(sw.cachesMap.has('compensa-rodar-cache-v6'), true);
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
      'src/infrastructure/pwa-install.js',
      'src/infrastructure/screen-share-capture.js',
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
    assert.ok(sw.cachesMap.get('compensa-rodar-cache-v6').has('./index.html'));
  });

  it('7. Manifesto PWA completo (PNG 192/512 any+maskable, standalone, screenshots) e instalação beforeinstallprompt', async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'manifest.json'), 'utf8'));
    assert.equal(manifest.id, './');
    assert.equal(manifest.start_url, './index.html');
    assert.equal(manifest.scope, './');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.name && manifest.short_name && manifest.description);

    const png192 = manifest.icons.find((i) => i.sizes === '192x192' && i.type === 'image/png' && i.purpose === 'any');
    const png512 = manifest.icons.find((i) => i.sizes === '512x512' && i.type === 'image/png' && i.purpose === 'any');
    const mask192 = manifest.icons.find((i) => i.sizes === '192x192' && i.type === 'image/png' && i.purpose === 'maskable');
    const mask512 = manifest.icons.find((i) => i.sizes === '512x512' && i.type === 'image/png' && i.purpose === 'maskable');
    assert.ok(png192 && png512 && mask192 && mask512, 'Manifesto deve conter PNG 192/512 any e maskable');

    for (const ic of manifest.icons) {
      const p = path.join(ROOT_DIR, ic.src);
      assert.equal(fs.existsSync(p), true, `Ícone ausente: ${ic.src}`);
      assert.ok(fs.statSync(p).size > 500, `Ícone inválido: ${ic.src}`);
    }
    assert.ok(Array.isArray(manifest.screenshots) && manifest.screenshots.length >= 2);
    for (const sc of manifest.screenshots) {
      const p = path.join(ROOT_DIR, sc.src);
      assert.equal(fs.existsSync(p), true, `Screenshot ausente: ${sc.src}`);
      assert.ok(fs.statSync(p).size > 5000, `Screenshot inválido: ${sc.src}`);
    }

    // Testa ciclo real de beforeinstallprompt (aceite, cancelamento e appinstalled)
    const PwaInstall = require(path.join(ROOT_DIR, 'src/infrastructure/pwa-install.js'));
    PwaInstall.resetarEstadoInstalacaoParaTeste();

    const listeners = {};
    const mockWin = {
      addEventListener: (ev, fn) => { listeners[ev] = fn; },
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
      navigator: { standalone: false },
      document: { referrer: '' }
    };

    PwaInstall.inicializarInstalacaoPWA(mockWin);
    assert.equal(PwaInstall.obterEstadoInstalacaoPWA().promptDisponivel, false);

    // Cancelamento
    let prevented = false;
    listeners.beforeinstallprompt({
      preventDefault: () => { prevented = true; },
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: 'dismissed' })
    });
    assert.equal(prevented, true);
    assert.equal(PwaInstall.obterEstadoInstalacaoPWA().promptDisponivel, true);
    const resCancel = await PwaInstall.acionarInstalacaoPWA();
    assert.equal(resCancel.outcome, 'dismissed');
    assert.equal(PwaInstall.obterEstadoInstalacaoPWA().instalado, false);

    // Aceite e evento appinstalled
    listeners.beforeinstallprompt({
      preventDefault: () => {},
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: 'accepted' })
    });
    const resOk = await PwaInstall.acionarInstalacaoPWA();
    assert.equal(resOk.ok, true);
    assert.equal(resOk.outcome, 'accepted');
    listeners.appinstalled();
    assert.equal(PwaInstall.obterEstadoInstalacaoPWA().instalado, true);
    assert.equal(PwaInstall.obterEstadoInstalacaoPWA().promptDisponivel, false);

    // Instruções por navegador
    assert.equal(PwaInstall.obterInstrucoesInstalacaoNavegador('Mozilla/5.0 (Linux; Android 14) Chrome/126').navegador, 'Chrome Android');
    assert.equal(PwaInstall.obterInstrucoesInstalacaoNavegador('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)').navegador, 'iOS Safari');
    assert.equal(PwaInstall.obterInstrucoesInstalacaoNavegador('Mozilla/5.0 (Linux; Android 14) SamsungBrowser/25').navegador, 'Samsung Internet');
  });

  it('8. Captura experimental no PWA (ScreenShareCapture): suporte honesto, parser OCR local e detecção de mudança', () => {
    const ScreenShare = require(path.join(ROOT_DIR, 'src/infrastructure/screen-share-capture.js'));

    // Celular sem getDisplayMedia sinaliza limitação com honestidade
    const semSuporte = ScreenShare.verificarSuporteCapturaTelaPWA({}, {});
    assert.equal(semSuporte.suportaDisplayMedia, false);
    assert.ok(semSuporte.motivoLimitacao.includes('Android Companion'));

    // Parser JS separa distância total de embarque sem misturar
    const parsed = ScreenShare.interpretarTextoOfertaOCR(
      'UberX\nR$ 34,00\nAté você: 2,0 km (5 min)\nDistância total: 12,0 km • Tempo total: 25 min'
    );
    assert.equal(parsed.ehOfertaProvavel, true);
    assert.equal(parsed.plataforma, 'Uber');
    assert.equal(parsed.valor, 34);
    assert.equal(parsed.kmEmbarque, 2);
    assert.equal(parsed.kmViagem, 10);
    assert.equal(parsed.kmTotal, 12);
    assert.equal(parsed.tempoEmbarqueMin, 5);
    assert.equal(parsed.tempoViagemMin, 20);
    assert.equal(parsed.confianca.distancia, 'alta');

    // Campos ausentes nunca são inventados
    const incompleto = ScreenShare.interpretarTextoOfertaOCR('99Pop\nR$ 22,00\nAceitar');
    assert.equal(incompleto.ehOfertaProvavel, true);
    assert.equal(incompleto.kmViagem, null);
    assert.equal(incompleto.tempoViagemMin, null);
    assert.ok(incompleto.pendencias.includes('distancia'));
    assert.ok(incompleto.pendencias.includes('tempo'));

    // Detector de mudança de frame pula quadros idênticos e detecta mudança real
    const f1 = new Uint8Array(256).fill(100);
    const f2 = new Uint8Array(256).fill(102);
    const f3 = new Uint8Array(256).fill(180);
    assert.equal(ScreenShare.houveMudancaRelevanteAssinatura(f1, f2), false);
    assert.equal(ScreenShare.houveMudancaRelevanteAssinatura(f1, f3), true);
  });
});
