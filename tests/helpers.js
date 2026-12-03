const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.resolve(__dirname, '..');

class MockStorage {
  constructor() {
    this._map = new Map();
    this._quotaExceeded = false;
    this._readError = false;
    this._failAfterWrites = null;
  }

  get length() {
    return this._map.size;
  }

  key(index) {
    return Array.from(this._map.keys())[index] ?? null;
  }

  getItem(chave) {
    if (this._readError) {
      throw new Error('Simulated read failure');
    }
    return this._map.has(chave) ? this._map.get(chave) : null;
  }

  setItem(chave, valor) {
    if (this._failAfterWrites !== null) {
      if (this._failAfterWrites <= 0) {
        this._failAfterWrites = null;
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        err.code = 22;
        throw err;
      }
      this._failAfterWrites -= 1;
    }
    if (this._quotaExceeded) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      err.code = 22;
      throw err;
    }
    this._map.set(String(chave), String(valor));
  }

  failWriteAfter(n) {
    this._failAfterWrites = n;
  }

  removeItem(chave) {
    this._map.delete(String(chave));
  }

  clear() {
    this._map.clear();
  }

  setQuotaExceeded(ativo) {
    this._quotaExceeded = Boolean(ativo);
  }

  setReadError(ativo) {
    this._readError = Boolean(ativo);
  }

  setRaw(chave, raw) {
    this._map.set(String(chave), String(raw));
  }

  keys() {
    return Array.from(this._map.keys());
  }
}

/**
 * Carrega os módulos reais do navegador em um contexto isolado (sem poluição entre testes).
 * @param {MockStorage} [storagePersonalizado]
 */
function criarAmbienteApp(storagePersonalizado) {
  const storage = storagePersonalizado || new MockStorage();
  const api = { storage };

  const contexto = vm.createContext({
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
    setTimeout,
    clearTimeout,
    window: {
      confirm: () => true,
      scrollTo: () => {},
      location: { protocol: 'https:', hostname: 'doc-akylis.github.io' }
    },
    document: {
      activeElement: null,
      getElementById: () => null,
      querySelectorAll: () => []
    }
  });

  const arquivos = [
    'storage.js',
    'auth.js',
    'expenses.js',
    'calculator.js',
    'analytics.js',
    'dashboard.js'
  ];

  for (const arquivo of arquivos) {
    const codigo = fs.readFileSync(path.join(ROOT_DIR, arquivo), 'utf8');
    contexto.module = { exports: {} };
    vm.runInContext(codigo, contexto, { filename: arquivo });
    Object.assign(api, contexto.module.exports);
  }

  return api;
}

module.exports = {
  ROOT_DIR,
  MockStorage,
  criarAmbienteApp
};
