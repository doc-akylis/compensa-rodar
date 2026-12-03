const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { MockStorage, criarAmbienteApp } = require('./helpers');

describe('Etapa 3 — Integração Deep Link Android OCR no Simulador PWA (calculator.js)', () => {
  it('1. Interpreta parâmetro ?oferta=<JSON> com validação estrita e sem inventar campos ausentes', () => {
    const app = criarAmbienteApp();
    const payload = {
      origem: 'android_ocr',
      conferido: true,
      plataforma: '99',
      valor: 31.75,
      kmViagem: 9.4,
      tempoViagemMin: 22,
      observacoes: ['Dinâmico + R$ 3,00']
    };
    const res = app.interpretarParametrosOfertaURL(
      `?oferta=${encodeURIComponent(JSON.stringify(payload))}`
    );

    assert.equal(res.presente, true);
    assert.equal(res.valido, true);
    assert.equal(res.conferido, true);
    assert.equal(res.oferta.plataforma, '99');
    assert.equal(res.oferta.valor, 31.75);
    assert.equal(res.oferta.kmEmbarque, null);
    assert.equal(res.oferta.kmViagem, 9.4);
    assert.equal(res.oferta.tempoEmbarqueMin, null);
    assert.equal(res.oferta.tempoViagemMin, 22);
    assert.equal(res.observacoes[0], 'Dinâmico + R$ 3,00');
  });

  it('2. Aceita query string direta com decimal PT-BR e sinaliza campos ausentes sem chutá-los', () => {
    const app = criarAmbienteApp();
    const res = app.interpretarParametrosOfertaURL(
      '?valor=24,50&plataforma=InDrive&conferido=true'
    );

    assert.equal(res.presente, true);
    assert.equal(res.valido, true);
    assert.equal(res.oferta.plataforma, 'InDrive');
    assert.equal(res.oferta.valor, 24.5);
    assert.equal(res.oferta.kmViagem, null);
    assert.equal(res.oferta.tempoViagemMin, null);
    assert.equal(res.pendencias.includes('distancia'), true);
    assert.equal(res.pendencias.includes('tempo'), true);
  });

  it('3. Rejeita payload malformado, tamanho excessivo, plataforma desconhecida sem quebrar e valores <= 0 ou negativos', () => {
    const app = criarAmbienteApp();

    const jsonQuebrado = app.interpretarParametrosOfertaURL('?oferta={invalido');
    assert.equal(jsonQuebrado.presente, true);
    assert.equal(jsonQuebrado.valido, false);

    const grande = app.interpretarParametrosOfertaURL(`?oferta=${'a'.repeat(2100)}`);
    assert.equal(grande.valido, false);

    const negativo = app.interpretarParametrosOfertaURL('?valor=-15&distancia=5&tempo=10');
    assert.equal(negativo.valido, false);

    const zero = app.interpretarParametrosOfertaURL('?valor=0&distancia=5&tempo=10');
    assert.equal(zero.valido, false);

    const platDesconhecida = app.interpretarParametrosOfertaURL(
      `?oferta=${encodeURIComponent(JSON.stringify({ valor: 25, kmViagem: 6, tempoViagemMin: 15, plataforma: 'Desconhecido' }))}`
    );
    assert.equal(platDesconhecida.valido, true);
    assert.equal(platDesconhecida.oferta.plataforma, 'Uber');
    assert.ok(platDesconhecida.avisos.length > 0);
  });

  it('4. Aplica oferta conferida nos campos do simulador e calcula via motor oficial sem salvar corrida automaticamente', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const vm = require('node:vm');
    const { ROOT_DIR } = require('./helpers');

    const elementos = {};
    const criarEl = (id) => ({
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      className: '',
      disabled: false,
      style: {},
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach((c) => this._set.add(c)); },
        remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) this._set.delete(c);
            else this._set.add(c);
          } else if (force) {
            this._set.add(c);
          } else {
            this._set.delete(c);
          }
        },
        contains(c) { return this._set.has(c); }
      },
      setAttribute() {},
      removeAttribute() {}
    });

    [
      'sim-valor',
      'sim-km-embarque',
      'sim-km-viagem',
      'sim-km-adicional',
      'sim-tempo-embarque',
      'sim-tempo-viagem',
      'sim-tempo-adicional',
      'banner-oferta-ocr',
      'banner-oferta-ocr-titulo',
      'banner-oferta-ocr-texto',
      'banner-oferta-ocr-avisos',
      'banner-veredito',
      'veredito-badge',
      'veredito-titulo',
      'veredito-subtitulo',
      'veredito-lucro',
      'veredito-motivos',
      'btn-aceitar-corrida',
      'btn-recusar-corrida'
    ].forEach((id) => {
      elementos[id] = criarEl(id);
    });

    const storage = new MockStorage();
    const ctx = vm.createContext({
      localStorage: storage,
      console,
      Date,
      Math,
      Number,
      String,
      Boolean,
      Array,
      Object,
      JSON,
      RegExp,
      Error,
      URL,
      Blob,
      parseInt,
      parseFloat,
      isNaN,
      isFinite,
      window: {
        history: { replaceState() {} },
        location: { pathname: '/index.html', protocol: 'https:', hostname: 'doc-akylis.github.io' }
      },
      document: {
        activeElement: null,
        getElementById: (id) => elementos[id] || null,
        querySelectorAll: () => []
      }
    });

    const api = {};
    ['storage.js', 'auth.js', 'expenses.js', 'calculator.js'].forEach((arq) => {
      const code = fs.readFileSync(path.join(ROOT_DIR, arq), 'utf8');
      ctx.module = { exports: {} };
      vm.runInContext(code, ctx, { filename: arq });
      Object.assign(api, ctx.module.exports);
    });

    api.salvarUsuarioLogado({
      id: 'usr_ocr',
      nome: 'Motorista OCR',
      email: 'ocr@teste.com'
    });
    api.salvarDespesasFixas([]);

    const interpretada = api.interpretarParametrosOfertaURL(
      `?oferta=${encodeURIComponent(JSON.stringify({
        origem: 'android_ocr',
        conferido: true,
        plataforma: 'Uber',
        valor: 28.5,
        kmEmbarque: 1.5,
        kmViagem: 8.5,
        tempoEmbarqueMin: 4,
        tempoViagemMin: 20
      }))}`
    );

    const aplicado = api.aplicarOfertaRecebidaNoSimulador(interpretada);
    assert.equal(aplicado, true);
    assert.equal(elementos['sim-valor'].value, '28,5');
    assert.equal(elementos['sim-km-embarque'].value, '1,5');
    assert.equal(elementos['sim-km-viagem'].value, '8,5');
    assert.equal(elementos['sim-tempo-embarque'].value, '4');
    assert.equal(elementos['sim-tempo-viagem'].value, '20');
    assert.notEqual(elementos['veredito-titulo'].textContent, 'AGUARDANDO OFERTA');
    assert.equal(elementos['btn-aceitar-corrida'].disabled, false);
    assert.equal(
      api.carregarCorridas().length,
      0,
      'Importar oferta no simulador NUNCA deve salvar corrida automaticamente'
    );
  });
});
