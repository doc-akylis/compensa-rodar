/* ==========================================================================
   SRC/DOMAIN/MONEY.JS — ARITMÉTICA MONETÁRIA EXATA EM CENTAVOS (BRL)
   ========================================================================== */

(function (root) {
  const PRECISAO_MONETARIA = 2;
  const ESCALA_CENTAVOS = 100;
  const POLITICA_ARREDONDAMENTO = 'HALF_UP';
  const MOEDA_PADRAO = 'BRL';

  /**
   * Arredondamento determinístico HALF_UP (meio longe do zero) imune a deriva binária IEEE-754.
   * Ex.: 1.005 -> 101 centavos; -1.005 -> -101 centavos.
   * @param {number} valorDecimal
   * @returns {number | null}
   */
  function paraCentavos(valorDecimal) {
    if (typeof valorDecimal === 'string') {
      const limpo = valorDecimal.trim().replace(/\s+/g, '');
      if (!limpo) return null;
      const normalizado =
        limpo.includes(',') && limpo.includes('.')
          ? limpo.lastIndexOf(',') > limpo.lastIndexOf('.')
            ? limpo.replace(/\./g, '').replace(',', '.')
            : limpo.replace(/,/g, '')
          : limpo.replace(',', '.');
      const parsed = Number(normalizado);
      if (!Number.isFinite(parsed)) return null;
      valorDecimal = parsed;
    }

    if (typeof valorDecimal !== 'number' || !Number.isFinite(valorDecimal)) {
      return null;
    }

    const sinal = valorDecimal < 0 ? -1 : 1;
    const abs = Math.abs(valorDecimal);
    // Compensa erro de representação binária (ex.: 1.005 * 100 = 100.49999999999999)
    const escalado = abs * ESCALA_CENTAVOS + 1e-9;
    const inteiro = Math.floor(escalado + 0.5);
    const resultado = sinal * inteiro;
    return resultado === 0 ? 0 : resultado;
  }

  /**
   * Converte valor para centavos com valor padrão seguro quando ausente/inválido.
   * @param {*} valor
   * @param {number} [padraoCentavos=0]
   * @returns {number}
   */
  function paraCentavosSeguro(valor, padraoCentavos = 0) {
    const c = paraCentavos(valor);
    return c === null ? padraoCentavos : c;
  }

  /**
   * Converte centavos inteiros para decimal exato com até 2 casas.
   * @param {number} centavos
   * @returns {number}
   */
  function deCentavos(centavos) {
    if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return 0;
    const inteiro = Math.round(centavos);
    const val = inteiro / ESCALA_CENTAVOS;
    return val === 0 ? 0 : Number(val.toFixed(PRECISAO_MONETARIA));
  }

  /**
   * Soma segura de inteiros em centavos.
   * @param {...number} parcelas
   * @returns {number}
   */
  function somarCentavos(...parcelas) {
    let total = 0;
    for (const p of parcelas) {
      if (typeof p === 'number' && Number.isFinite(p)) {
        total += Math.round(p);
      }
    }
    return total;
  }

  /**
   * Subtração segura em centavos (a - b).
   * @param {number} a
   * @param {number} b
   * @returns {number}
   */
  function subtrairCentavos(a, b) {
    return Math.round(a || 0) - Math.round(b || 0);
  }

  /**
   * Multiplica centavos por um fator decimal com arredondamento HALF_UP.
   * @param {number} centavos
   * @param {number} fator
   * @returns {number | null}
   */
  function multiplicarCentavos(centavos, fator) {
    if (!Number.isFinite(centavos) || !Number.isFinite(fator)) return null;
    const produto = Math.round(centavos) * fator;
    const sinal = produto < 0 ? -1 : 1;
    const inteiro = Math.floor(Math.abs(produto) + 1e-9 + 0.5);
    const res = sinal * inteiro;
    return res === 0 ? 0 : res;
  }

  /**
   * Divide centavos por divisor com arredondamento HALF_UP; retorna null se divisor === 0.
   * @param {number} centavos
   * @param {number} divisor
   * @returns {number | null}
   */
  function dividirCentavos(centavos, divisor) {
    if (!Number.isFinite(centavos) || !Number.isFinite(divisor) || divisor === 0) {
      return null;
    }
    const quociente = Math.round(centavos) / divisor;
    const sinal = quociente < 0 ? -1 : 1;
    const inteiro = Math.floor(Math.abs(quociente) + 1e-9 + 0.5);
    const res = sinal * inteiro;
    return res === 0 ? 0 : res;
  }

  /**
   * Aplica percentual sobre um valor em centavos (ex.: 20% sobre 5000 -> 1000).
   * @param {number} centavos
   * @param {number} percentual
   * @returns {number | null}
   */
  function aplicarPercentualCentavos(centavos, percentual) {
    if (!Number.isFinite(centavos) || !Number.isFinite(percentual)) return null;
    return multiplicarCentavos(centavos, percentual / 100);
  }

  /**
   * Soma lista de valores decimais em reais passando por centavos inteiros.
   * @param {Array<number>} valoresReais
   * @returns {number}
   */
  function somarValoresReais(valoresReais) {
    if (!Array.isArray(valoresReais)) return 0;
    let totalCentavos = 0;
    for (const v of valoresReais) {
      const c = paraCentavos(v);
      if (c !== null) totalCentavos += c;
    }
    return deCentavos(totalCentavos);
  }

  /**
   * Formata centavos inteiros em moeda brasileira (R$ 0,00).
   * @param {number} centavos
   * @returns {string}
   */
  function formatarCentavosBRL(centavos) {
    const valor = deCentavos(centavos);
    if (typeof formatarMoeda === 'function') {
      return formatarMoeda(valor);
    }
    return valor.toLocaleString('pt-BR', { style: 'currency', currency: MOEDA_PADRAO });
  }

  const MoneyDomain = {
    PRECISAO_MONETARIA,
    ESCALA_CENTAVOS,
    POLITICA_ARREDONDAMENTO,
    MOEDA_PADRAO,
    paraCentavos,
    paraCentavosSeguro,
    deCentavos,
    somarCentavos,
    subtrairCentavos,
    multiplicarCentavos,
    dividirCentavos,
    aplicarPercentualCentavos,
    somarValoresReais,
    formatarCentavosBRL
  };

  if (root) {
    root.MoneyDomain = MoneyDomain;
    Object.assign(root, MoneyDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MoneyDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
