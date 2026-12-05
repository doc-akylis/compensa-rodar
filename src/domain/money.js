/* ==========================================================================
   SRC/DOMAIN/MONEY.JS — ARITMÉTICA MONETÁRIA EXATA EM CENTAVOS (BRL)
   Política auditada: centavos inteiros, arredondamento HALF_UP exato,
   rejeição estrita de NaN/Infinity/hex/notação científica/overflow (> 1e12).
   ========================================================================== */

(function (root) {
  const PRECISAO_MONETARIA = 2;
  const ESCALA_CENTAVOS = 100;
  const POLITICA_ARREDONDAMENTO = 'HALF_UP';
  const MOEDA_PADRAO = 'BRL';
  const LIMITE_MONETARIO_SEGURO = 1e12;
  const LIMITE_CENTAVOS_SEGURO = LIMITE_MONETARIO_SEGURO * ESCALA_CENTAVOS;

  /**
   * Normaliza string monetária nos formatos brasileiro (1.234,56 / 24,50)
   * ou internacional (1,234.56 / 24.50) para decimal canônico ASCII ("-1234.56").
   * Rejeita strings inválidas, hexadecimais, notação científica ou separadores ambíguos.
   * @param {string} raw
   * @returns {string | null}
   */
  function normalizarStringDecimalEstrita(raw) {
    if (typeof raw !== 'string') return null;
    const limpo = raw.trim().replace(/\s+/g, '');
    if (!limpo) return null;

    const temVirgula = limpo.includes(',');
    const temPonto = limpo.includes('.');

    let canonico = null;
    if (temVirgula && temPonto) {
      if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpo)) {
        // Formato brasileiro com separador de milhar (ex.: 1.234,56)
        canonico = limpo.replace(/\./g, '').replace(',', '.');
      } else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(limpo)) {
        // Formato internacional com separador de milhar (ex.: 1,234.56)
        canonico = limpo.replace(/,/g, '');
      } else {
        return null;
      }
    } else if (temVirgula) {
      if (/^[+-]?\d{1,3}(,\d{3}){2,}$/.test(limpo)) {
        // Milhares internacionais múltiplos sem casas decimais (ex.: 1,234,567)
        canonico = limpo.replace(/,/g, '');
      } else if (/^[+-]?\d+(,\d+)?$/.test(limpo)) {
        // Decimal brasileiro (ex.: 24,50 ou 1,005)
        canonico = limpo.replace(',', '.');
      } else {
        return null;
      }
    } else {
      if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(limpo)) {
        // Milhares brasileiros múltiplos sem decimais (ex.: 1.234.567)
        canonico = limpo.replace(/\./g, '');
      } else if (/^[+-]?\d+(\.\d+)?$/.test(limpo)) {
        // Decimal padrão (ex.: 24.50 ou 1.005)
        canonico = limpo;
      } else {
        return null;
      }
    }

    const numTeste = Number(canonico);
    if (!Number.isFinite(numTeste) || Math.abs(numTeste) > LIMITE_MONETARIO_SEGURO) {
      return null;
    }
    return canonico;
  }

  /**
   * Expande uma representação decimal canônica (incluindo saída de toPrecision(15))
   * para string decimal fixa sem notação científica, preservando todos os dígitos.
   * @param {number} num
   * @returns {string | null}
   */
  function numeroParaDecimalExatoStr(num) {
    if (typeof num !== 'number' || !Number.isFinite(num)) return null;
    if (Math.abs(num) > LIMITE_MONETARIO_SEGURO) return null;
    if (num === 0) return '0';

    const sinal = num < 0 ? '-' : '';
    const s = Math.abs(num).toPrecision(15);
    if (!/[eE]/.test(s)) {
      return sinal + s;
    }

    const [mantissa, expStr] = s.toLowerCase().split('e');
    const exp = parseInt(expStr, 10);
    const digitos = mantissa.replace('.', '');
    const posPonto = mantissa.includes('.') ? mantissa.indexOf('.') : mantissa.length;
    const novaPos = posPonto + exp;

    let expandido;
    if (novaPos <= 0) {
      expandido = '0.' + '0'.repeat(-novaPos) + digitos;
    } else if (novaPos >= digitos.length) {
      expandido = digitos + '0'.repeat(novaPos - digitos.length);
    } else {
      expandido = digitos.slice(0, novaPos) + '.' + digitos.slice(novaPos);
    }
    return sinal + expandido;
  }

  /**
   * Arredonda uma string decimal canônica ("-123.455") para `casas` decimais usando
   * arredondamento exato HALF_UP (meio longe do zero) via aritmética inteira de dígitos.
   * @param {string} decimalStr
   * @param {number} casas
   * @returns {bigint} inteiro escalado por 10^casas
   */
  function arredondarDecimalStrParaEscalaBigInt(decimalStr, casas) {
    let s = decimalStr.trim();
    let negativo = false;
    if (s.startsWith('-')) {
      negativo = true;
      s = s.slice(1);
    } else if (s.startsWith('+')) {
      s = s.slice(1);
    }

    const [intBruto = '0', fracBruto = ''] = s.split('.');
    const intLimpo = intBruto.replace(/^0+/, '') || '0';
    const fracAcolchoada = fracBruto.padEnd(casas + 1, '0');
    const fracMantida = casas > 0 ? fracAcolchoada.slice(0, casas) : '';
    const digitoDecisao = fracAcolchoada[casas] || '0';

    let escalado = BigInt(intLimpo + fracMantida);
    if (digitoDecisao >= '5') {
      escalado += 1n;
    }
    if (escalado === 0n) return 0n;
    return negativo ? -escalado : escalado;
  }

  /**
   * Arredondamento determinístico HALF_UP para qualquer número de casas decimais.
   * @param {number | string} valor
   * @param {number} [casas=2]
   * @returns {number | null}
   */
  function arredondarHalfUp(valor, casas = PRECISAO_MONETARIA) {
    const c = Number.isInteger(casas) && casas >= 0 && casas <= 8 ? casas : PRECISAO_MONETARIA;
    let decStr = null;
    if (typeof valor === 'string') {
      decStr = normalizarStringDecimalEstrita(valor);
    } else if (typeof valor === 'number') {
      decStr = numeroParaDecimalExatoStr(valor);
    }
    if (decStr === null) return null;

    const big = arredondarDecimalStrParaEscalaBigInt(decStr, c);
    const num = Number(big) / Math.pow(10, c);
    if (!Number.isFinite(num)) return null;
    return num === 0 ? 0 : Number(num.toFixed(c));
  }

  /**
   * Converte reais (number ou string BR/US) para centavos inteiros exatos com HALF_UP.
   * Imune a deriva IEEE-754 (ex.: 1.005 -> 101; -1.005 -> -101; 1.00499999999 -> 100).
   * @param {number | string} valorDecimal
   * @returns {number | null}
   */
  function paraCentavos(valorDecimal) {
    let decStr = null;
    if (typeof valorDecimal === 'string') {
      decStr = normalizarStringDecimalEstrita(valorDecimal);
    } else if (typeof valorDecimal === 'number') {
      decStr = numeroParaDecimalExatoStr(valorDecimal);
    } else {
      return null;
    }
    if (decStr === null) return null;

    const centsBig = arredondarDecimalStrParaEscalaBigInt(decStr, PRECISAO_MONETARIA);
    const centsNum = Number(centsBig);
    if (!Number.isSafeInteger(centsNum) || Math.abs(centsNum) > LIMITE_CENTAVOS_SEGURO) {
      return null;
    }
    return centsNum === 0 ? 0 : centsNum;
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
   * Retorna null para entradas inválidas (NaN/Infinity/não-numérico).
   * @param {number} centavos
   * @returns {number | null}
   */
  function deCentavos(centavos) {
    if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return null;
    const inteiro = Math.round(centavos);
    if (!Number.isSafeInteger(inteiro) || Math.abs(inteiro) > LIMITE_CENTAVOS_SEGURO) {
      return null;
    }
    const val = inteiro / ESCALA_CENTAVOS;
    return val === 0 ? 0 : Number(val.toFixed(PRECISAO_MONETARIA));
  }

  /**
   * Soma segura de inteiros em centavos; retorna null se alguma parcela for inválida.
   * @param {...number} parcelas
   * @returns {number | null}
   */
  function somarCentavos(...parcelas) {
    let total = 0;
    for (const p of parcelas) {
      if (typeof p !== 'number' || !Number.isFinite(p)) {
        return null;
      }
      total += Math.round(p);
      if (!Number.isSafeInteger(total) || Math.abs(total) > LIMITE_CENTAVOS_SEGURO) {
        return null;
      }
    }
    return total === 0 ? 0 : total;
  }

  /**
   * Subtração segura em centavos (a - b); retorna null se algum operando for inválido.
   * @param {number} a
   * @param {number} b
   * @returns {number | null}
   */
  function subtrairCentavos(a, b) {
    if (typeof a !== 'number' || !Number.isFinite(a) || typeof b !== 'number' || !Number.isFinite(b)) {
      return null;
    }
    const res = Math.round(a) - Math.round(b);
    if (!Number.isSafeInteger(res) || Math.abs(res) > LIMITE_CENTAVOS_SEGURO) return null;
    return res === 0 ? 0 : res;
  }

  /**
   * Multiplica centavos por um fator decimal com arredondamento HALF_UP exato.
   * @param {number} centavos
   * @param {number} fator
   * @returns {number | null}
   */
  function multiplicarCentavos(centavos, fator) {
    if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return null;
    if (typeof fator !== 'number' || !Number.isFinite(fator)) return null;
    const produto = Math.round(centavos) * fator;
    if (!Number.isFinite(produto)) return null;
    const decStr = numeroParaDecimalExatoStr(produto);
    if (decStr === null) return null;
    const big = arredondarDecimalStrParaEscalaBigInt(decStr, 0);
    const res = Number(big);
    if (!Number.isSafeInteger(res) || Math.abs(res) > LIMITE_CENTAVOS_SEGURO) return null;
    return res === 0 ? 0 : res;
  }

  /**
   * Divide centavos por divisor com arredondamento HALF_UP; retorna null se divisor === 0.
   * @param {number} centavos
   * @param {number} divisor
   * @returns {number | null}
   */
  function dividirCentavos(centavos, divisor) {
    if (
      typeof centavos !== 'number' ||
      !Number.isFinite(centavos) ||
      typeof divisor !== 'number' ||
      !Number.isFinite(divisor) ||
      divisor === 0
    ) {
      return null;
    }
    const quociente = Math.round(centavos) / divisor;
    const decStr = numeroParaDecimalExatoStr(quociente);
    if (decStr === null) return null;
    const big = arredondarDecimalStrParaEscalaBigInt(decStr, 0);
    const res = Number(big);
    if (!Number.isSafeInteger(res) || Math.abs(res) > LIMITE_CENTAVOS_SEGURO) return null;
    return res === 0 ? 0 : res;
  }

  /**
   * Aplica percentual sobre um valor em centavos (ex.: 20% sobre 5000 -> 1000).
   * @param {number} centavos
   * @param {number} percentual
   * @returns {number | null}
   */
  function aplicarPercentualCentavos(centavos, percentual) {
    if (
      typeof centavos !== 'number' ||
      !Number.isFinite(centavos) ||
      typeof percentual !== 'number' ||
      !Number.isFinite(percentual)
    ) {
      return null;
    }
    return multiplicarCentavos(centavos, percentual / 100);
  }

  /**
   * Soma lista de valores decimais em reais passando por centavos inteiros.
   * Rejeita (retorna null) se a entrada não for array ou contiver valor inválido.
   * @param {Array<number | string>} valoresReais
   * @returns {number | null}
   */
  function somarValoresReais(valoresReais) {
    if (!Array.isArray(valoresReais)) return null;
    let totalCentavos = 0;
    for (const v of valoresReais) {
      const c = paraCentavos(v);
      if (c === null) return null;
      totalCentavos += c;
      if (!Number.isSafeInteger(totalCentavos) || Math.abs(totalCentavos) > LIMITE_CENTAVOS_SEGURO) {
        return null;
      }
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
    const seguro = valor === null ? 0 : valor;
    if (typeof formatarMoeda === 'function') {
      return formatarMoeda(seguro);
    }
    return seguro.toLocaleString('pt-BR', { style: 'currency', currency: MOEDA_PADRAO });
  }

  const MoneyDomain = {
    PRECISAO_MONETARIA,
    ESCALA_CENTAVOS,
    POLITICA_ARREDONDAMENTO,
    MOEDA_PADRAO,
    LIMITE_MONETARIO_SEGURO,
    normalizarStringDecimalEstrita,
    arredondarHalfUp,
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
