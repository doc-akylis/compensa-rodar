/* ==========================================================================
   CALCULATOR.JS — MOTOR FINANCEIRO v2, TAXAS POR PLATAFORMA E SIMULADOR
   ========================================================================== */

let plataformaSelecionada = 'Uber';
let ultimaSimulacao = null;

/**
 * Helper interno para parsing seguro compatível com browser e testes isolados.
 * @param {*} valor
 * @returns {{ valido: boolean, vazio: boolean, valor: number | null }}
 */
function lerNumeroEstrito(valor) {
  if (typeof parseNumeroBR === 'function') {
    return parseNumeroBR(valor);
  }
  if (typeof valor === 'number') {
    return Number.isFinite(valor)
      ? { valido: true, vazio: false, valor }
      : { valido: false, vazio: false, valor: null };
  }
  if (valor === null || valor === undefined || String(valor).trim() === '') {
    return { valido: true, vazio: true, valor: null };
  }
  const n = Number(String(valor).trim().replace(',', '.'));
  return Number.isFinite(n)
    ? { valido: true, vazio: false, valor: n }
    : { valido: false, vazio: false, valor: null };
}

/**
 * Formata moeda com fallback caso formatarMoeda não esteja carregado.
 * @param {number} valor
 * @returns {string}
 */
function fmtMoeda(valor) {
  if (typeof formatarMoeda === 'function') return formatarMoeda(valor);
  return `R$ ${Number(valor || 0).toFixed(2).replace('.', ',')}`;
}

/**
 * Calcula e valida os custos operacionais por km (e por hora, se rateio por hora).
 * Nunca faz dupla contagem entre manutenção, pneus e custos fixos.
 * @param {Object} config
 * @param {Object} [opcoes]
 * @returns {Object}
 */
function calcularCustosPorKm(config, opcoes = {}) {
  const erros = [];
  const cfg = config && typeof config === 'object' ? config : {};

  const pCombustivel = lerNumeroEstrito(cfg.precoCombustivel);
  const pConsumo = lerNumeroEstrito(cfg.consumoMedio);
  const pManutencao =
    cfg.reservaManutencaoKm === undefined
      ? { valido: true, vazio: false, valor: 0 }
      : lerNumeroEstrito(cfg.reservaManutencaoKm);
  const pPneus =
    cfg.reservaPneusKm === undefined
      ? { valido: true, vazio: false, valor: 0 }
      : lerNumeroEstrito(cfg.reservaPneusKm);
  const pDepreciacao =
    cfg.depreciacaoKm === undefined
      ? { valido: true, vazio: false, valor: 0 }
      : lerNumeroEstrito(cfg.depreciacaoKm);
  const pMetaKmDia =
    cfg.metaKmDiaria === undefined
      ? { valido: true, vazio: false, valor: 200 }
      : lerNumeroEstrito(cfg.metaKmDiaria);
  const pMetaLucroKm = lerNumeroEstrito(cfg.metaLucroKm);
  const pMetaLucroHora = lerNumeroEstrito(cfg.metaLucroHora);

  if (!pCombustivel.valido || pCombustivel.vazio || pCombustivel.valor < 0) {
    erros.push('Preço do combustível inválido. Informe um valor maior ou igual a zero.');
  }
  if (!pConsumo.valido || pConsumo.vazio || pConsumo.valor <= 0) {
    erros.push('Consumo médio (km/L) inválido. Informe um valor maior que zero.');
  }
  if (!pManutencao.valido || pManutencao.vazio || pManutencao.valor < 0) {
    erros.push('Reserva de manutenção inválida. Informe um valor maior ou igual a zero.');
  }
  if (!pPneus.valido || pPneus.vazio || pPneus.valor < 0) {
    erros.push('Reserva para pneus inválida. Informe um valor maior ou igual a zero.');
  }
  if (!pDepreciacao.valido || pDepreciacao.vazio || pDepreciacao.valor < 0) {
    erros.push('Depreciação por km inválida. Informe um valor maior ou igual a zero.');
  }
  if (!pMetaLucroKm.valido || pMetaLucroKm.vazio || pMetaLucroKm.valor <= 0) {
    erros.push('Meta mínima de R$/km inválida. Informe um valor maior que zero.');
  }
  if (!pMetaLucroHora.valido || pMetaLucroHora.vazio || pMetaLucroHora.valor <= 0) {
    erros.push('Meta mínima de R$/hora inválida. Informe um valor maior que zero.');
  }

  let rateio = null;
  const temOverrideRateio =
    opcoes &&
    (opcoes.despesasFixas !== undefined || opcoes.configRateio !== undefined);

  if (!temOverrideRateio && cfg.custoFixoDiario !== undefined) {
    const pFixoDiario = lerNumeroEstrito(cfg.custoFixoDiario);
    if (!pFixoDiario.valido || pFixoDiario.vazio || pFixoDiario.valor < 0) {
      erros.push('Custo fixo diário inválido.');
    } else if (!pMetaKmDia.valido || pMetaKmDia.vazio || pMetaKmDia.valor <= 0) {
      erros.push('Meta de km/dia deve ser maior que zero para rateio diário.');
    } else {
      rateio = {
        valido: true,
        erroRateio: '',
        modelo: 'diario',
        totalMensal: 0,
        custoFixoDiario: pFixoDiario.valor,
        custoFixoPorKm: pFixoDiario.valor / pMetaKmDia.valor,
        custoFixoPorHora: 0
      };
    }
  } else if (typeof calcularRateioCustosFixos === 'function') {
    rateio = calcularRateioCustosFixos(
      opcoes.despesasFixas,
      opcoes.configRateio,
      cfg
    );
    if (!rateio.valido) {
      erros.push(rateio.erroRateio);
    }
  } else {
    rateio = {
      valido: true,
      erroRateio: '',
      modelo: 'diario',
      totalMensal: 0,
      custoFixoDiario: 0,
      custoFixoPorKm: 0,
      custoFixoPorHora: 0
    };
  }

  const valido = erros.length === 0;
  const combustivelKm =
    pCombustivel.valido && !pCombustivel.vazio && pConsumo.valido && pConsumo.valor > 0
      ? pCombustivel.valor / pConsumo.valor
      : 0;
  const manutencaoKm =
    pManutencao.valido && !pManutencao.vazio && pManutencao.valor >= 0
      ? pManutencao.valor
      : 0;
  const pneusKm =
    pPneus.valido && !pPneus.vazio && pPneus.valor >= 0 ? pPneus.valor : 0;
  const depreciacaoKm =
    pDepreciacao.valido && !pDepreciacao.vazio && pDepreciacao.valor >= 0 ? pDepreciacao.valor : 0;

  const modeloRateio = rateio ? rateio.modelo : 'diario';
  const fixoKm = rateio && rateio.valido ? rateio.custoFixoPorKm : 0;
  const fixoHora = rateio && rateio.valido ? rateio.custoFixoPorHora : 0;

  const variavelKm = combustivelKm + manutencaoKm + pneusKm + depreciacaoKm;
  const totalKm = variavelKm + fixoKm;

  return {
    valido,
    erros,
    modeloRateio,
    combustivelKm,
    manutencaoKm,
    pneusKm,
    depreciacaoKm,
    fixoKm,
    fixoHora,
    variavelKm,
    totalKm,
    rateio
  };
}

/**
 * Executa os cálculos matemáticos de viabilidade de uma corrida.
 * Valida entradas estritamente, aplica taxas apenas no modo 'bruto'
 * e explica objetivamente os critérios do veredito.
 * @param {Object} oferta
 * @param {Object} config
 * @param {Object} [opcoes]
 * @returns {Object}
 */
function calcularViabilidadeCorrida(oferta, config, opcoes = {}) {
  const o = oferta && typeof oferta === 'object' ? oferta : {};
  const plataforma = o.plataforma || plataformaSelecionada || 'Uber';

  const rawValor = o.valorInformado !== undefined ? o.valorInformado : o.valorBruto;
  const rawKmEmbarque = o.kmEmbarque;
  const rawKmViagem = o.kmViagem;
  const rawKmAdicional = o.kmAdicional;

  const rawTempoEmbarque = o.tempoEmbarqueMin;
  const rawTempoViagem =
    o.tempoViagemMin !== undefined
      ? o.tempoViagemMin
      : o.tempoEmbarqueMin === undefined
        ? o.tempoMin
        : 0;
  const rawTempoAdicional = o.tempoAdicionalMin;

  const pValor = lerNumeroEstrito(rawValor);
  const pKmEmb = lerNumeroEstrito(rawKmEmbarque);
  const pKmViag = lerNumeroEstrito(rawKmViagem);
  const pKmAdic = lerNumeroEstrito(rawKmAdicional);
  const pTmpEmb = lerNumeroEstrito(rawTempoEmbarque);
  const pTmpViag = lerNumeroEstrito(rawTempoViagem);
  const pTmpAdic = lerNumeroEstrito(rawTempoAdicional);

  const todosVazios =
    pValor.vazio &&
    pKmEmb.vazio &&
    pKmViag.vazio &&
    pKmAdic.vazio &&
    pTmpEmb.vazio &&
    pTmpViag.vazio &&
    pTmpAdic.vazio;

  const todasDistVazias = pKmEmb.vazio && pKmViag.vazio && pKmAdic.vazio;
  const todosTemposVazios = pTmpEmb.vazio && pTmpViag.vazio && pTmpAdic.vazio;

  const custosKm = calcularCustosPorKm(config, opcoes);

  // Configuração da plataforma selecionada
  let cfgPlat = opcoes.configPlataforma;
  if (!cfgPlat && typeof carregarConfigPlataformas === 'function') {
    cfgPlat = carregarConfigPlataformas()[plataforma];
  }
  if (!cfgPlat) {
    cfgPlat = { modoValor: 'liquido', taxaPercentual: 0, taxaFixa: 0 };
  }

  const modoValor = cfgPlat.modoValor === 'bruto' ? 'bruto' : 'liquido';
  const pTaxaPct = lerNumeroEstrito(cfgPlat.taxaPercentual ?? 0);
  const pTaxaFixa = lerNumeroEstrito(cfgPlat.taxaFixa ?? 0);

  const metaKm = Number(config && config.metaLucroKm) || 0;
  const metaHora = Number(config && config.metaLucroHora) || 0;

  // Verifica se já existe erro explícito de formato, negativo, config ou zero explícito em campo obrigatório
  const distSomaPrelim =
    (pKmEmb.valido && !pKmEmb.vazio ? pKmEmb.valor : 0) +
    (pKmViag.valido && !pKmViag.vazio ? pKmViag.valor : 0) +
    (pKmAdic.valido && !pKmAdic.vazio ? pKmAdic.valor : 0);
  const tempoSomaPrelim =
    (pTmpEmb.valido && !pTmpEmb.vazio ? pTmpEmb.valor : 0) +
    (pTmpViag.valido && !pTmpViag.vazio ? pTmpViag.valor : 0) +
    (pTmpAdic.valido && !pTmpAdic.vazio ? pTmpAdic.valor : 0);

  const temErroFormatoOuNegativo =
    !custosKm.valido ||
    !pValor.valido ||
    (!pValor.vazio && pValor.valor <= 0) ||
    !pKmEmb.valido ||
    (!pKmEmb.vazio && pKmEmb.valor < 0) ||
    !pKmViag.valido ||
    (!pKmViag.vazio && pKmViag.valor < 0) ||
    !pKmAdic.valido ||
    (!pKmAdic.vazio && pKmAdic.valor < 0) ||
    !pTmpEmb.valido ||
    (!pTmpEmb.vazio && pTmpEmb.valor < 0) ||
    !pTmpViag.valido ||
    (!pTmpViag.vazio && pTmpViag.valor < 0) ||
    !pTmpAdic.valido ||
    (!pTmpAdic.vazio && pTmpAdic.valor < 0) ||
    (!todasDistVazias && distSomaPrelim <= 0) ||
    (!todosTemposVazios && tempoSomaPrelim <= 0) ||
    (modoValor === 'bruto' &&
      (!pTaxaPct.valido ||
        (!pTaxaPct.vazio && (pTaxaPct.valor < 0 || pTaxaPct.valor >= 100)) ||
        !pTaxaFixa.valido ||
        (!pTaxaFixa.vazio && pTaxaFixa.valor < 0)));

  if (!temErroFormatoOuNegativo && (todosVazios || pValor.vazio || todasDistVazias || todosTemposVazios)) {
    const faltantes = [];
    if (pValor.vazio) faltantes.push('valor da corrida');
    if (todasDistVazias) faltantes.push('distância');
    if (todosTemposVazios) faltantes.push('tempo');

    return {
      valido: false,
      prontoParaSalvar: false,
      estadoEntrada: todosVazios ? 'vazio' : 'incompleto',
      erros: [],
      motivos: [
        todosVazios
          ? 'Informe valor, distâncias e tempo para avaliar a oferta.'
          : `Preenchimento em andamento — falta informar: ${faltantes.join(', ')}.`
      ],
      plataforma,
      modoValor,
      valorInformado: pValor.valido && !pValor.vazio ? pValor.valor : 0,
      taxaPercentual: modoValor === 'bruto' ? Number(pTaxaPct.valor || 0) : 0,
      taxaFixa: modoValor === 'bruto' ? Number(pTaxaFixa.valor || 0) : 0,
      valorTaxa: 0,
      receitaConsiderada: 0,
      valorBruto: 0,
      kmEmbarque: pKmEmb.valido && !pKmEmb.vazio ? pKmEmb.valor : 0,
      kmViagem: pKmViag.valido && !pKmViag.vazio ? pKmViag.valor : 0,
      kmAdicional: pKmAdic.valido && !pKmAdic.vazio ? pKmAdic.valor : 0,
      distanciaTotal: distSomaPrelim,
      tempoEmbarqueMin: pTmpEmb.valido && !pTmpEmb.vazio ? pTmpEmb.valor : 0,
      tempoViagemMin: pTmpViag.valido && !pTmpViag.vazio ? pTmpViag.valor : 0,
      tempoAdicionalMin: pTmpAdic.valido && !pTmpAdic.vazio ? pTmpAdic.valor : 0,
      tempoTotalMin: tempoSomaPrelim,
      tempoMin: tempoSomaPrelim,
      custoCombustivel: 0,
      custoManutencao: 0,
      custoPneus: 0,
      custoDepreciacao: 0,
      rateioCustoFixo: 0,
      modeloRateio: custosKm.modeloRateio,
      custoTotal: 0,
      lucroLiquido: 0,
      margemPercentual: null,
      liquidoKm: 0,
      ganhoHora: 0,
      metaKm,
      metaHora,
      atingiuMetaKm: false,
      atingiuMetaHora: false,
      veredito: 'aguardando'
    };
  }

  const erros = [...custosKm.erros];

  const validarCampo = (parsed, nome, obrigatorioPositivo) => {
    if (!parsed.valido) {
      erros.push(`${nome} possui formato numérico inválido.`);
      return 0;
    }
    if (parsed.vazio) {
      if (obrigatorioPositivo) {
        erros.push(`Informe ${nome.toLowerCase()}.`);
      }
      return 0;
    }
    if (parsed.valor < 0) {
      erros.push(`${nome} não pode ser negativo.`);
      return parsed.valor;
    }
    if (obrigatorioPositivo && parsed.valor <= 0) {
      erros.push(`${nome} deve ser maior que zero.`);
    }
    return parsed.valor;
  };

  const valorInformado = validarCampo(pValor, 'Valor da corrida', true);
  const kmEmbarque = validarCampo(pKmEmb, 'Distância até o embarque', false);
  const kmViagem = validarCampo(pKmViag, 'Distância da viagem', false);
  const kmAdicional = validarCampo(pKmAdic, 'Distância adicional', false);
  const tempoEmbarqueMin = validarCampo(pTmpEmb, 'Tempo até o embarque', false);
  const tempoViagemMin = validarCampo(pTmpViag, 'Tempo da viagem', false);
  const tempoAdicionalMin = validarCampo(pTmpAdic, 'Tempo adicional', false);

  const distanciaTotal = kmEmbarque + kmViagem + kmAdicional;
  const tempoTotalMin = tempoEmbarqueMin + tempoViagemMin + tempoAdicionalMin;

  if (pKmEmb.valido && pKmViag.valido && pKmAdic.valido && distanciaTotal <= 0) {
    erros.push('Informe uma distância total maior que zero.');
  }
  if (pTmpEmb.valido && pTmpViag.valido && pTmpAdic.valido && tempoTotalMin <= 0) {
    erros.push('Informe um tempo total maior que zero.');
  }

  let taxaPercentualAplicada = 0;
  let taxaFixaAplicada = 0;
  if (modoValor === 'bruto') {
    if (!pTaxaPct.valido || (!pTaxaPct.vazio && (pTaxaPct.valor < 0 || pTaxaPct.valor >= 100))) {
      erros.push('Taxa percentual da plataforma deve estar entre 0% e 99,99%.');
    } else {
      taxaPercentualAplicada = pTaxaPct.vazio ? 0 : pTaxaPct.valor;
    }

    if (!pTaxaFixa.valido || (!pTaxaFixa.vazio && pTaxaFixa.valor < 0)) {
      erros.push('Taxa fixa da plataforma não pode ser negativa.');
    } else {
      taxaFixaAplicada = pTaxaFixa.vazio ? 0 : pTaxaFixa.valor;
    }
  }

  if (erros.length > 0) {
    return {
      valido: false,
      prontoParaSalvar: false,
      erros,
      motivos: erros,
      plataforma,
      modoValor,
      valorInformado: Number.isFinite(valorInformado) ? valorInformado : 0,
      taxaPercentual: taxaPercentualAplicada,
      taxaFixa: taxaFixaAplicada,
      valorTaxa: 0,
      receitaConsiderada: 0,
      valorBruto: Number.isFinite(valorInformado) ? valorInformado : 0,
      kmEmbarque: Number.isFinite(kmEmbarque) ? kmEmbarque : 0,
      kmViagem: Number.isFinite(kmViagem) ? kmViagem : 0,
      kmAdicional: Number.isFinite(kmAdicional) ? kmAdicional : 0,
      distanciaTotal: Number.isFinite(distanciaTotal) ? distanciaTotal : 0,
      tempoEmbarqueMin: Number.isFinite(tempoEmbarqueMin) ? tempoEmbarqueMin : 0,
      tempoViagemMin: Number.isFinite(tempoViagemMin) ? tempoViagemMin : 0,
      tempoAdicionalMin: Number.isFinite(tempoAdicionalMin) ? tempoAdicionalMin : 0,
      tempoTotalMin: Number.isFinite(tempoTotalMin) ? tempoTotalMin : 0,
      tempoMin: Number.isFinite(tempoTotalMin) ? tempoTotalMin : 0,
      custoCombustivel: 0,
      custoManutencao: 0,
      custoPneus: 0,
      custoDepreciacao: 0,
      rateioCustoFixo: 0,
      modeloRateio: custosKm.modeloRateio,
      custoTotal: 0,
      lucroLiquido: 0,
      margemPercentual: null,
      liquidoKm: 0,
      ganhoHora: 0,
      metaKm,
      metaHora,
      atingiuMetaKm: false,
      atingiuMetaHora: false,
      veredito: 'invalido'
    };
  }

  // Cálculo da receita líquida da plataforma em centavos exatos HALF_UP (sem dupla contagem!)
  const paraCents = (v) =>
    typeof paraCentavos === 'function' ? paraCentavos(v) : Math.round(Number(v || 0) * 100);
  const deCents = (c) =>
    typeof deCentavos === 'function' ? deCentavos(c) : Number((Number(c || 0) / 100).toFixed(2));
  const halfUp = (v, casas = 2) =>
    typeof arredondarHalfUp === 'function' ? arredondarHalfUp(v, casas) : Number(Number(v || 0).toFixed(casas));

  const valorInformadoCents = paraCents(valorInformado);
  const taxaPctCents =
    modoValor === 'bruto'
      ? typeof aplicarPercentualCentavos === 'function'
        ? aplicarPercentualCentavos(valorInformadoCents, taxaPercentualAplicada)
        : paraCents(valorInformado * (taxaPercentualAplicada / 100))
      : 0;
  const taxaFixaCents = modoValor === 'bruto' ? paraCents(taxaFixaAplicada) : 0;
  const valorTaxaCents = modoValor === 'bruto' ? (taxaPctCents || 0) + (taxaFixaCents || 0) : 0;

  if (modoValor === 'bruto' && valorTaxaCents > valorInformadoCents) {
    const msgTaxa = 'A taxa total da plataforma não pode exceder o valor bruto da corrida.';
    return {
      valido: false,
      prontoParaSalvar: false,
      erros: [msgTaxa],
      motivos: [msgTaxa],
      plataforma,
      modoValor,
      valorInformado: deCents(valorInformadoCents),
      taxaPercentual: taxaPercentualAplicada,
      taxaFixa: taxaFixaAplicada,
      valorTaxa: deCents(valorTaxaCents),
      receitaConsiderada: 0,
      valorBruto: deCents(valorInformadoCents),
      kmEmbarque,
      kmViagem,
      kmAdicional,
      distanciaTotal,
      tempoEmbarqueMin,
      tempoViagemMin,
      tempoAdicionalMin,
      tempoTotalMin,
      tempoMin: tempoTotalMin,
      custoCombustivel: 0,
      custoManutencao: 0,
      custoPneus: 0,
      custoDepreciacao: 0,
      rateioCustoFixo: 0,
      modeloRateio: custosKm.modeloRateio,
      custoTotal: 0,
      lucroLiquido: 0,
      margemPercentual: null,
      liquidoKm: 0,
      ganhoHora: 0,
      metaKm,
      metaHora,
      atingiuMetaKm: false,
      atingiuMetaHora: false,
      veredito: 'invalido'
    };
  }

  const receitaConsideradaCents = valorInformadoCents - valorTaxaCents;
  const valorInformadoExato = deCents(valorInformadoCents);
  const valorTaxa = deCents(valorTaxaCents);
  const receitaConsiderada = deCents(receitaConsideradaCents);

  // Custos operacionais em centavos HALF_UP (combustível + manutenção + pneus + depreciação + rateio fixo)
  const custoCombustivelCents = paraCents(distanciaTotal * custosKm.combustivelKm);
  const custoManutencaoCents = paraCents(distanciaTotal * custosKm.manutencaoKm);
  const custoPneusCents = paraCents(distanciaTotal * custosKm.pneusKm);
  const custoDepreciacaoCents = paraCents(distanciaTotal * (custosKm.depreciacaoKm || 0));
  const rateioCustoFixoCents = paraCents(
    custosKm.modeloRateio === 'por_hora'
      ? (tempoTotalMin / 60) * custosKm.fixoHora
      : distanciaTotal * custosKm.fixoKm
  );
  const custoTotalCents =
    custoCombustivelCents +
    custoManutencaoCents +
    custoPneusCents +
    custoDepreciacaoCents +
    rateioCustoFixoCents;
  const lucroLiquidoCents = receitaConsideradaCents - custoTotalCents;

  const custoCombustivel = deCents(custoCombustivelCents);
  const custoManutencao = deCents(custoManutencaoCents);
  const custoPneus = deCents(custoPneusCents);
  const custoDepreciacao = deCents(custoDepreciacaoCents);
  const rateioCustoFixo = deCents(rateioCustoFixoCents);
  const custoTotal = deCents(custoTotalCents);
  const lucroLiquido = deCents(lucroLiquidoCents);

  const margemPercentual =
    receitaConsideradaCents > 0 ? halfUp((lucroLiquidoCents / receitaConsideradaCents) * 100, 2) : null;
  const liquidoKm = distanciaTotal > 0 ? lucroLiquido / distanciaTotal : 0;
  const ganhoHora = tempoTotalMin > 0 ? (lucroLiquido / tempoTotalMin) * 60 : 0;

  const atingiuMetaKm = liquidoKm >= metaKm;
  const atingiuMetaHora = ganhoHora >= metaHora;
  const proximoDasMetas =
    liquidoKm >= metaKm * 0.8 && ganhoHora >= metaHora * 0.8;

  let veredito = 'nao-compensa';
  if (lucroLiquido > 0 && atingiuMetaKm && atingiuMetaHora) {
    veredito = 'compensa';
  } else if (
    lucroLiquido > 0 &&
    (atingiuMetaKm || atingiuMetaHora || proximoDasMetas)
  ) {
    veredito = 'razoavel';
  }

  // Explicação objetiva do veredito
  const motivos = [];
  if (modoValor === 'bruto' && valorTaxa > 0) {
    motivos.push(
      `Descontada taxa ${plataforma} de ${fmtMoeda(valorTaxa)} sobre ${fmtMoeda(valorInformado)} bruto (receita líquida: ${fmtMoeda(receitaConsiderada)}).`
    );
  } else if (modoValor === 'liquido') {
    motivos.push(
      `Valor informado tratado como líquido (${fmtMoeda(receitaConsiderada)}), sem desconto adicional de comissão.`
    );
  }

  if (lucroLiquido <= 0) {
    motivos.push(
      `Prejuízo estimado de ${fmtMoeda(Math.abs(lucroLiquido))}: custos operacionais (${fmtMoeda(custoTotal)}) igualam ou superam a receita (${fmtMoeda(receitaConsiderada)}).`
    );
  } else {
    motivos.push(`Lucro líquido estimado de ${fmtMoeda(lucroLiquido)}.`);
  }

  motivos.push(
    atingiuMetaKm
      ? `Ganho de ${fmtMoeda(liquidoKm)}/km atingiu a meta mínima de ${fmtMoeda(metaKm)}/km.`
      : `Ganho de ${fmtMoeda(liquidoKm)}/km ficou abaixo da meta mínima de ${fmtMoeda(metaKm)}/km.`
  );

  motivos.push(
    atingiuMetaHora
      ? `Ganho de ${fmtMoeda(ganhoHora)}/h atingiu a meta mínima de ${fmtMoeda(metaHora)}/h.`
      : `Ganho de ${fmtMoeda(ganhoHora)}/h ficou abaixo da meta mínima de ${fmtMoeda(metaHora)}/h.`
  );

  return {
    valido: true,
    prontoParaSalvar: true,
    erros: [],
    motivos,
    plataforma,
    modoValor,
    valorInformado: valorInformadoExato,
    taxaPercentual: taxaPercentualAplicada,
    taxaFixa: taxaFixaAplicada,
    valorTaxa,
    receitaConsiderada,
    valorBruto: receitaConsiderada,
    kmEmbarque,
    kmViagem,
    kmAdicional,
    distanciaTotal,
    tempoEmbarqueMin,
    tempoViagemMin,
    tempoAdicionalMin,
    tempoTotalMin,
    tempoMin: tempoTotalMin,
    custoCombustivel,
    custoManutencao,
    custoPneus,
    custoDepreciacao,
    rateioCustoFixo,
    modeloRateio: custosKm.modeloRateio,
    custoTotal,
    lucroLiquido,
    margemPercentual,
    liquidoKm,
    ganhoHora,
    metaKm,
    metaHora,
    atingiuMetaKm,
    atingiuMetaHora,
    veredito
  };
}

/**
 * Recalcula os custos e o lucro reais no momento de concluir uma corrida.
 * @param {Object} dadosReais
 * @param {Object} config
 * @param {Object} [opcoes]
 * @returns {Object}
 */
function calcularResultadoRealizado(dadosReais, config, opcoes = {}) {
  const d = dadosReais && typeof dadosReais === 'object' ? dadosReais : {};
  const pValorRecebido = lerNumeroEstrito(d.valorRecebido);
  const pTaxa =
    d.taxaDescontada === undefined || String(d.taxaDescontada).trim() === ''
      ? { valido: true, vazio: false, valor: 0 }
      : lerNumeroEstrito(d.taxaDescontada);
  const pDistancia = lerNumeroEstrito(d.distanciaPercorrida);
  const pTempo = lerNumeroEstrito(d.tempoUtilizadoMin);

  const custosKm = calcularCustosPorKm(config, opcoes);
  const erros = [...custosKm.erros];

  if (!pValorRecebido.valido || pValorRecebido.vazio || pValorRecebido.valor < 0) {
    erros.push('Informe um valor recebido válido (>= 0).');
  }
  if (!pTaxa.valido || pTaxa.valor < 0) {
    erros.push('A taxa descontada deve ser maior ou igual a zero.');
  }
  if (
    pValorRecebido.valido &&
    !pValorRecebido.vazio &&
    pTaxa.valido &&
    !pTaxa.vazio &&
    pTaxa.valor > pValorRecebido.valor
  ) {
    erros.push('A taxa descontada não pode exceder o valor recebido da corrida.');
  }
  if (!pDistancia.valido || pDistancia.vazio || pDistancia.valor <= 0) {
    erros.push('Informe a distância efetivamente percorrida (> 0 km).');
  }
  if (!pTempo.valido || pTempo.vazio || pTempo.valor <= 0) {
    erros.push('Informe o tempo efetivamente utilizado (> 0 min).');
  }

  if (erros.length > 0) {
    return { valido: false, erros };
  }

  const paraCents = (v) =>
    typeof paraCentavos === 'function' ? paraCentavos(v) : Math.round(Number(v || 0) * 100);
  const deCents = (c) =>
    typeof deCentavos === 'function' ? deCentavos(c) : Number((Number(c || 0) / 100).toFixed(2));
  const halfUp = (v, casas = 2) =>
    typeof arredondarHalfUp === 'function' ? arredondarHalfUp(v, casas) : Number(Number(v || 0).toFixed(casas));

  const valorRecebidoCents = paraCents(pValorRecebido.valor);
  const taxaDescontadaCents = paraCents(pTaxa.valor || 0);
  if (taxaDescontadaCents > valorRecebidoCents) {
    return {
      valido: false,
      erros: ['A taxa descontada não pode exceder o valor recebido da corrida.']
    };
  }
  const receitaLiquidaCents = valorRecebidoCents - taxaDescontadaCents;

  const valorRecebido = deCents(valorRecebidoCents);
  const taxaDescontada = deCents(taxaDescontadaCents);
  const receitaLiquida = deCents(receitaLiquidaCents);
  const distanciaPercorrida = halfUp(pDistancia.valor, 2);
  // Preserva tempo fracionário (ex.: 12,5 min ou 0,5 min) sem truncar 0,4 min para 0
  const tempoUtilizadoMin = halfUp(pTempo.valor, 2);
  if (!tempoUtilizadoMin || tempoUtilizadoMin <= 0) {
    return { valido: false, erros: ['Informe o tempo efetivamente utilizado (> 0 min).'] };
  }

  const custoCombustivelCents = paraCents(distanciaPercorrida * custosKm.combustivelKm);
  const custoManutencaoCents = paraCents(distanciaPercorrida * custosKm.manutencaoKm);
  const custoPneusCents = paraCents(distanciaPercorrida * custosKm.pneusKm);
  const custoDepreciacaoCents = paraCents(distanciaPercorrida * (custosKm.depreciacaoKm || 0));
  const rateioCustoFixoCents = paraCents(
    custosKm.modeloRateio === 'por_hora'
      ? (tempoUtilizadoMin / 60) * custosKm.fixoHora
      : distanciaPercorrida * custosKm.fixoKm
  );
  const custoTotalCents =
    custoCombustivelCents +
    custoManutencaoCents +
    custoPneusCents +
    custoDepreciacaoCents +
    rateioCustoFixoCents;
  const lucroLiquidoCents = receitaLiquidaCents - custoTotalCents;

  const custoCombustivel = deCents(custoCombustivelCents);
  const custoManutencao = deCents(custoManutencaoCents);
  const custoPneus = deCents(custoPneusCents);
  const custoDepreciacao = deCents(custoDepreciacaoCents);
  const rateioCustoFixo = deCents(rateioCustoFixoCents);
  const custoTotal = deCents(custoTotalCents);
  const lucroLiquido = deCents(lucroLiquidoCents);

  const margemPercentual =
    receitaLiquidaCents > 0 ? halfUp((lucroLiquidoCents / receitaLiquidaCents) * 100, 2) : null;
  const liquidoKm =
    distanciaPercorrida > 0 ? halfUp(lucroLiquido / distanciaPercorrida, 2) : 0;
  const ganhoHora =
    tempoUtilizadoMin > 0 ? halfUp((lucroLiquido / tempoUtilizadoMin) * 60, 2) : 0;

  const cfgRef = config && typeof config === 'object' ? config : {};
  const parametrosSnapshot = {
    modeloVeiculo: cfgRef.modelo || '',
    precoCombustivel: Number(cfgRef.precoCombustivel || 0),
    consumoMedio: Number(cfgRef.consumoMedio || 0),
    reservaManutencaoKm: Number(cfgRef.reservaManutencaoKm || 0),
    reservaPneusKm: Number(cfgRef.reservaPneusKm || 0),
    depreciacaoKm: Number(cfgRef.depreciacaoKm || 0),
    modeloRateio: custosKm.modeloRateio,
    custoFixoMensal: custosKm.rateio ? Number(custosKm.rateio.totalMensal || 0) : 0,
    combustivelKm: halfUp(custosKm.combustivelKm, 4),
    fixoKm: halfUp(custosKm.fixoKm, 4),
    fixoHora: halfUp(custosKm.fixoHora, 4),
    variavelKm: halfUp(custosKm.variavelKm, 4),
    totalKm: halfUp(custosKm.totalKm, 4)
  };

  const classificacaoContabil = {
    receita: 'realizada_informada',
    modoValorInformado: taxaDescontadaCents > 0 ? 'bruto_com_taxa' : 'liquido_direto',
    custos: 'alocacao_estimada_por_km_no_fechamento'
  };

  return {
    valido: true,
    erros: [],
    valorRecebido,
    taxaDescontada,
    receitaLiquida,
    distanciaPercorrida,
    tempoUtilizadoMin,
    custoCombustivel,
    custoManutencao,
    custoPneus,
    custoDepreciacao,
    rateioCustoFixo,
    modeloRateio: custosKm.modeloRateio,
    custoTotal,
    lucroLiquido,
    margemPercentual,
    liquidoKm,
    ganhoHora,
    parametrosSnapshot,
    classificacaoContabil
  };
}

/* ==========================================================================
   INTERFACE DO SIMULADOR E CONFIGURAÇÃO DE TAXAS POR PLATAFORMA
   ========================================================================== */

/**
 * Alterna a plataforma selecionada pelos chips rápidos.
 * @param {'Uber' | '99' | 'InDrive' | 'Particular'} plataforma
 */
function selecionarPlataforma(plataforma) {
  plataformaSelecionada = plataforma;
  const botoes = document.querySelectorAll('[data-plataforma]');

  botoes.forEach((btn) => {
    const ativo = btn.getAttribute('data-plataforma') === plataforma;
    btn.classList.remove('chip-plataforma-ativo', 'chip-plataforma-inativo');
    btn.classList.add(ativo ? 'chip-plataforma-ativo' : 'chip-plataforma-inativo');
    btn.setAttribute('aria-pressed', ativo ? 'true' : 'false');
  });

  renderizarConfigPlataforma();
  atualizarSimulacao();
}

/**
 * Renderiza o resumo e formulário de taxa da plataforma atualmente selecionada.
 */
function renderizarConfigPlataforma() {
  if (typeof carregarConfigPlataformas !== 'function') return;
  const todas = carregarConfigPlataformas();
  const cfg = todas[plataformaSelecionada] || {
    modoValor: 'liquido',
    taxaPercentual: 0,
    taxaFixa: 0
  };

  const elResumo = document.getElementById('plataforma-taxa-resumo');
  const elTitulo = document.getElementById('plataforma-taxa-titulo');
  const btnLiq = document.getElementById('btn-modo-liquido');
  const btnBruto = document.getElementById('btn-modo-bruto');
  const boxTaxas = document.getElementById('plataforma-campos-bruto');
  const inputPct = document.getElementById('plat-taxa-percentual');
  const inputFixa = document.getElementById('plat-taxa-fixa');

  if (elTitulo) {
    elTitulo.textContent = `Regra de valor — ${plataformaSelecionada}`;
  }

  if (elResumo) {
    if (cfg.modoValor === 'liquido') {
      elResumo.textContent = `${plataformaSelecionada}: valor já líquido (sem desconto de comissão)`;
    } else {
      elResumo.textContent = `${plataformaSelecionada}: valor bruto (-${formatarNumero(cfg.taxaPercentual, 1)}% e -${formatarMoeda(cfg.taxaFixa)})`;
    }
  }

  if (btnLiq && btnBruto) {
    if (cfg.modoValor === 'liquido') {
      btnLiq.className =
        'py-2 px-2.5 rounded-xl text-xs font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
      btnBruto.className =
        'py-2 px-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 transition-all';
    } else {
      btnBruto.className =
        'py-2 px-2.5 rounded-xl text-xs font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
      btnLiq.className =
        'py-2 px-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 transition-all';
    }
  }

  if (boxTaxas) {
    boxTaxas.classList.toggle('hidden', cfg.modoValor !== 'bruto');
  }

  if (inputPct && document.activeElement !== inputPct) {
    inputPct.value = cfg.taxaPercentual > 0 ? String(cfg.taxaPercentual).replace('.', ',') : '';
  }
  if (inputFixa && document.activeElement !== inputFixa) {
    inputFixa.value = cfg.taxaFixa > 0 ? String(cfg.taxaFixa).replace('.', ',') : '';
  }
}

/**
 * Abre ou fecha o painel de configuração de taxas da plataforma atual.
 */
function alternarPainelTaxaPlataforma() {
  const painel = document.getElementById('painel-taxa-plataforma');
  if (!painel) return;
  painel.classList.toggle('hidden');
  renderizarConfigPlataforma();
}

/**
 * Alterna o modo da plataforma selecionada entre 'liquido' e 'bruto'.
 * @param {'liquido' | 'bruto'} modo
 */
function alterarModoValorPlataforma(modo) {
  if (!['liquido', 'bruto'].includes(modo)) return;
  const todas = carregarConfigPlataformas();
  const atual = todas[plataformaSelecionada] || {
    modoValor: 'liquido',
    taxaPercentual: 0,
    taxaFixa: 0
  };
  todas[plataformaSelecionada] = {
    ...atual,
    modoValor: modo
  };
  const res = salvarConfigPlataformas(todas);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Erro ao salvar modo da plataforma.');
    return;
  }
  renderizarConfigPlataforma();
  atualizarSimulacao();
}

/**
 * Salva os percentuais e taxa fixa da plataforma selecionada no localStorage.
 * @param {Event} [evento]
 */
function salvarTaxaPlataforma(evento) {
  if (evento && typeof evento.preventDefault === 'function') {
    evento.preventDefault();
  }
  const inputPct = document.getElementById('plat-taxa-percentual');
  const inputFixa = document.getElementById('plat-taxa-fixa');

  const pPct = lerNumeroEstrito(inputPct ? inputPct.value : 0);
  const pFixa = lerNumeroEstrito(inputFixa ? inputFixa.value : 0);

  const pct = pPct.vazio ? 0 : pPct.valor;
  const fixa = pFixa.vazio ? 0 : pFixa.valor;

  if (!pPct.valido || pct === null || pct < 0 || pct >= 100) {
    mostrarSnackBar('Informe uma taxa percentual válida entre 0% e 99,99%.');
    return;
  }
  if (!pFixa.valido || fixa === null || fixa < 0) {
    mostrarSnackBar('Informe uma taxa fixa válida maior ou igual a zero.');
    return;
  }

  const todas = carregarConfigPlataformas();
  const atual = todas[plataformaSelecionada] || { modoValor: 'bruto' };
  todas[plataformaSelecionada] = {
    modoValor: atual.modoValor,
    taxaPercentual: Number(pct.toFixed(2)),
    taxaFixa: Number(fixa.toFixed(2))
  };

  const res = salvarConfigPlataformas(todas);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Erro ao salvar taxa da plataforma.');
    return;
  }

  renderizarConfigPlataforma();
  atualizarSimulacao();
  if (evento && evento.type === 'submit') {
    mostrarSnackBar(`Configuração de taxa da ${plataformaSelecionada} salva!`);
  }
}

/**
 * Exibe ou oculta os campos opcionais de distância e tempo pós-desembarque.
 */
function alternarCamposAdicionais() {
  const painel = document.getElementById('sim-campos-adicionais');
  const label = document.getElementById('sim-adicionais-label');
  if (!painel) return;
  const oculto = painel.classList.toggle('hidden');
  if (label) {
    label.textContent = oculto
      ? 'Adicionar deslocamento pós-desembarque (opcional)'
      : 'Ocultar deslocamento pós-desembarque';
  }
}

/**
 * Lê os inputs do simulador, calcula em tempo real e atualiza o DOM.
 */
function atualizarSimulacao() {
  const elValor = document.getElementById('sim-valor');
  const elEmbarque = document.getElementById('sim-km-embarque');
  const elViagem = document.getElementById('sim-km-viagem');
  const elKmAdic = document.getElementById('sim-km-adicional');
  const elTempoEmb = document.getElementById('sim-tempo-embarque');
  const elTempoViag = document.getElementById('sim-tempo-viagem');
  const elTempoAdic = document.getElementById('sim-tempo-adicional');

  if (!elValor || !elEmbarque || !elViagem || !elTempoViag) return;

  const config = carregarConfigVeiculo();
  const resultado = calcularViabilidadeCorrida(
    {
      plataforma: plataformaSelecionada,
      valorInformado: elValor.value,
      kmEmbarque: elEmbarque.value,
      kmViagem: elViagem.value,
      kmAdicional: elKmAdic ? elKmAdic.value : '',
      tempoEmbarqueMin: elTempoEmb ? elTempoEmb.value : '',
      tempoViagemMin: elTempoViag.value,
      tempoAdicionalMin: elTempoAdic ? elTempoAdic.value : ''
    },
    config
  );

  ultimaSimulacao = resultado;
  renderizarResultadoSimulador(resultado);
}

/**
 * Atualiza o Banner de Veredito, explicações, métricas e Raio-X na Tela 1.
 * @param {Object} r
 */
function renderizarResultadoSimulador(r) {
  const banner = document.getElementById('banner-veredito');
  const badge = document.getElementById('veredito-badge');
  const titulo = document.getElementById('veredito-titulo');
  const subtitulo = document.getElementById('veredito-subtitulo');
  const lucroDestaque = document.getElementById('veredito-lucro');
  const listaMotivos = document.getElementById('veredito-motivos');
  const boxErros = document.getElementById('sim-erros');
  const listaErros = document.getElementById('sim-erros-lista');

  const elLiquidoKm = document.getElementById('sim-liquido-km');
  const elGanhoHora = document.getElementById('sim-ganho-hora');
  const elDistanciaTotal = document.getElementById('sim-distancia-total');
  const elTempoTotal = document.getElementById('sim-tempo-total');

  const elMetaKmRef = document.getElementById('sim-meta-km-ref');
  const elMetaHoraRef = document.getElementById('sim-meta-hora-ref');

  const rxInformado = document.getElementById('rx-informado');
  const rxTaxaLinha = document.getElementById('rx-taxa-linha');
  const rxTaxaLabel = document.getElementById('rx-taxa-label');
  const rxTaxa = document.getElementById('rx-taxa');
  const rxBruto = document.getElementById('rx-bruto');
  const rxCombustivel = document.getElementById('rx-combustivel');
  const rxManutencao = document.getElementById('rx-manutencao');
  const rxPneus = document.getElementById('rx-pneus');
  const rxFixoLabel = document.getElementById('rx-fixo-label');
  const rxFixo = document.getElementById('rx-fixo');
  const rxLiquido = document.getElementById('rx-liquido');

  const btnAceitar = document.getElementById('btn-aceitar-corrida');
  const btnRecusar = document.getElementById('btn-recusar-corrida');

  if (!banner) return;

  if (elLiquidoKm) elLiquidoKm.textContent = `${formatarMoeda(r.liquidoKm)}/km`;
  if (elGanhoHora) elGanhoHora.textContent = `${formatarMoeda(r.ganhoHora)}/h`;
  if (elDistanciaTotal) {
    elDistanciaTotal.textContent = `${formatarNumero(r.distanciaTotal, 1)} km`;
  }
  if (elTempoTotal) {
    elTempoTotal.textContent = `${Math.round(r.tempoTotalMin || 0)} min`;
  }

  if (elMetaKmRef) elMetaKmRef.textContent = `Meta: ${formatarMoeda(r.metaKm)}/km`;
  if (elMetaHoraRef) elMetaHoraRef.textContent = `Meta: ${formatarMoeda(r.metaHora)}/h`;

  if (rxInformado) rxInformado.textContent = formatarMoeda(r.valorInformado);
  if (rxTaxaLinha) {
    rxTaxaLinha.classList.toggle('hidden', r.modoValor !== 'bruto' && r.valorTaxa === 0);
  }
  if (rxTaxaLabel) {
    rxTaxaLabel.textContent =
      r.modoValor === 'bruto'
        ? `(-) Taxa ${r.plataforma} (${formatarNumero(r.taxaPercentual, 1)}% + ${formatarMoeda(r.taxaFixa)})`
        : '(-) Taxa da plataforma';
  }
  if (rxTaxa) rxTaxa.textContent = `- ${formatarMoeda(r.valorTaxa)}`;
  if (rxBruto) rxBruto.textContent = formatarMoeda(r.receitaConsiderada);
  if (rxCombustivel) rxCombustivel.textContent = `- ${formatarMoeda(r.custoCombustivel)}`;
  if (rxManutencao) rxManutencao.textContent = `- ${formatarMoeda(r.custoManutencao)}`;
  if (rxPneus) rxPneus.textContent = `- ${formatarMoeda(r.custoPneus)}`;
  if (rxFixoLabel) {
    const mapaModelo = {
      diario: 'rateio diário',
      por_km: 'rateio/km',
      por_hora: 'rateio/hora'
    };
    rxFixoLabel.textContent = `(-) Custo fixo (${mapaModelo[r.modeloRateio] || 'rateio'})`;
  }
  if (rxFixo) rxFixo.textContent = `- ${formatarMoeda(r.rateioCustoFixo)}`;
  if (rxLiquido) {
    rxLiquido.textContent = formatarMoeda(r.lucroLiquido);
    rxLiquido.className =
      r.lucroLiquido >= 0
        ? 'text-sm font-extrabold text-emerald-700'
        : 'text-sm font-extrabold text-rose-600';
  }

  if (lucroDestaque) lucroDestaque.textContent = formatarMoeda(r.lucroLiquido);

  if (btnAceitar) btnAceitar.disabled = !r.prontoParaSalvar;
  if (btnRecusar) btnRecusar.disabled = !r.prontoParaSalvar;

  if (boxErros && listaErros) {
    if (r.veredito === 'invalido' && r.erros && r.erros.length > 0) {
      boxErros.classList.remove('hidden');
      listaErros.innerHTML = r.erros
        .map((err) => `<li>• ${escaparHTML(err)}</li>`)
        .join('');
    } else {
      boxErros.classList.add('hidden');
      listaErros.innerHTML = '';
    }
  }

  if (listaMotivos) {
    listaMotivos.innerHTML = (r.motivos || [])
      .map((m) => `<li class="text-[11px] leading-snug opacity-95">• ${escaparHTML(m)}</li>`)
      .join('');
  }

  if (r.veredito === 'compensa') {
    banner.style.backgroundColor = '#16A34A';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Excelente`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'COMPENSA';
    subtitulo.textContent = 'Acima das suas metas de ganho por km e por hora.';
  } else if (r.veredito === 'razoavel') {
    banner.style.backgroundColor = '#D97706';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Razoável`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'ATENÇÃO';
    if (!r.atingiuMetaKm && r.atingiuMetaHora) {
      subtitulo.textContent = 'Bom ganho por hora, mas o R$/km ficou abaixo da meta.';
    } else if (r.atingiuMetaKm && !r.atingiuMetaHora) {
      subtitulo.textContent = 'Bom R$/km, mas o tempo reduz seu ganho por hora.';
    } else {
      subtitulo.textContent = 'Lucro positivo, mas próximo do limite das suas metas.';
    }
  } else if (r.veredito === 'nao-compensa') {
    banner.style.backgroundColor = '#DC2626';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Recusar`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'NÃO COMPENSA';
    subtitulo.textContent =
      r.lucroLiquido <= 0
        ? 'Prejuízo estimado: os custos superam o valor da corrida.'
        : 'Ficou abaixo das suas metas de ganho por km e por hora.';
  } else if (r.veredito === 'invalido') {
    banner.style.backgroundColor = '#7F1D1D';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Dados inválidos`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'VERIFIQUE OS DADOS';
    subtitulo.textContent = 'Corrija os campos destacados antes de decidir.';
  } else {
    banner.style.backgroundColor = '#0A2623';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Simulador`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#3CE393]/20 text-[#3CE393]';
    titulo.textContent = 'AGUARDANDO OFERTA';
    subtitulo.textContent = 'Digite valor, distância e tempo para ver se compensa.';
  }
}

/**
 * Ação explícita do botão "Calcular": atualiza a simulação e centraliza o resultado na tela.
 */
function calcularEScrollVeredito() {
  atualizarSimulacao();
  const banner = document.getElementById('banner-veredito');
  if (banner && typeof banner.scrollIntoView === 'function') {
    banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  if (ultimaSimulacao && ultimaSimulacao.veredito === 'aguardando' && typeof mostrarSnackBar === 'function') {
    mostrarSnackBar('Informe valor, distância e tempo para calcular a oferta.');
  }
}

/**
 * Grava a decisão inicial do simulador como 'aceita' (em andamento) ou 'recusada'.
 * Nunca registra uma corrida diretamente como concluída no simulador.
 * @param {'aceita' | 'recusada'} status
 */
function registrarDecisaoCorrida(status) {
  if (!['aceita', 'recusada'].includes(status)) return;

  if (!ultimaSimulacao || !ultimaSimulacao.valido || !ultimaSimulacao.prontoParaSalvar) {
    mostrarSnackBar('Preencha dados válidos da corrida antes de registrar a decisão.');
    return;
  }

  const agoraISO = new Date().toISOString();
  const s = ultimaSimulacao;
  const registro = {
    versaoSchema: typeof VERSAO_SCHEMA_ATUAL === 'number' ? VERSAO_SCHEMA_ATUAL : 2,
    id: gerarId('ride'),
    dataHoraISO: agoraISO,
    atualizadoEmISO: agoraISO,
    plataforma: s.plataforma,
    status,
    migradoDeLegado: false,
    pendenteConfirmacao: false,
    estimativa: {
      modoValor: s.modoValor,
      valorInformado: Number(s.valorInformado.toFixed(2)),
      taxaPercentual: Number(s.taxaPercentual.toFixed(2)),
      taxaFixa: Number(s.taxaFixa.toFixed(2)),
      valorTaxa: Number(s.valorTaxa.toFixed(2)),
      receitaConsiderada: Number(s.receitaConsiderada.toFixed(2)),
      kmEmbarque: Number(s.kmEmbarque.toFixed(2)),
      kmViagem: Number(s.kmViagem.toFixed(2)),
      kmAdicional: Number(s.kmAdicional.toFixed(2)),
      distanciaTotal: Number(s.distanciaTotal.toFixed(2)),
      tempoEmbarqueMin: Math.round(s.tempoEmbarqueMin),
      tempoViagemMin: Math.round(s.tempoViagemMin),
      tempoAdicionalMin: Math.round(s.tempoAdicionalMin),
      tempoTotalMin: Math.round(s.tempoTotalMin),
      custoCombustivel: Number(s.custoCombustivel.toFixed(2)),
      custoManutencao: Number(s.custoManutencao.toFixed(2)),
      custoPneus: Number(s.custoPneus.toFixed(2)),
      rateioCustoFixo: Number(s.rateioCustoFixo.toFixed(2)),
      modeloRateio: s.modeloRateio,
      custoTotal: Number(s.custoTotal.toFixed(2)),
      lucroLiquido: Number(s.lucroLiquido.toFixed(2)),
      liquidoKm: Number(s.liquidoKm.toFixed(2)),
      ganhoHora: Number(s.ganhoHora.toFixed(2))
    },
    realizado: null,
    cancelamento: null
  };

  const res = adicionarCorrida(registro);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível salvar a corrida no histórico.');
    return;
  }

  if (typeof registrarOfertaCasoUso === 'function') {
    const origemOferta =
      document.getElementById('banner-oferta-ocr') &&
        !document.getElementById('banner-oferta-ocr').classList.contains('hidden')
        ? 'ocr_android'
        : 'manual';
    registrarOfertaCasoUso({
      corridaId: registro.id,
      plataforma: registro.plataforma,
      origem: origemOferta,
      status,
      valorInformado: s.valorInformado,
      distanciaTotalKm: s.distanciaTotal,
      tempoTotalMin: s.tempoTotalMin,
      veredito: s.veredito,
      lucroEstimado: s.lucroLiquido
    });
  }

  limparCamposSimulador();

  if (typeof renderizarDashboard === 'function') {
    renderizarDashboard();
  }

  const msg =
    status === 'aceita'
      ? `Corrida ${registro.plataforma} salva como EM ANDAMENTO. Conclua em Fechamento após finalizar.`
      : `Corrida ${registro.plataforma} registrada como RECUSADA.`;
  mostrarSnackBar(msg);
}

/**
 * Limpa os campos numéricos do simulador para a próxima oferta.
 */
function limparCamposSimulador() {
  const ids = [
    'sim-valor',
    'sim-km-embarque',
    'sim-km-viagem',
    'sim-km-adicional',
    'sim-tempo-embarque',
    'sim-tempo-viagem',
    'sim-tempo-adicional'
  ];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  atualizarSimulacao();
}

/* ==========================================================================
   INTEGRAÇÃO POR DEEP LINK (ANDROID COMPANION / OCR)
   ========================================================================== */

const PLATAFORMAS_SUPORTADAS_OFERTA = ['Uber', '99', 'InDrive', 'Particular'];
const PENDENCIAS_OFERTA_SUPORTADAS = ['valor', 'distancia', 'tempo', 'plataforma'];

/**
 * Formata número positivo para preenchimento nos campos textuais do simulador.
 * @param {number | null | undefined} valor
 * @returns {string}
 */
function formatarNumeroInputSimulador(valor) {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '';
  return String(Number(valor.toFixed(2))).replace('.', ',');
}

/**
 * Normaliza nome de plataforma informado via deep link contra a lista oficial.
 * @param {string | null | undefined} nome
 * @returns {{ plataforma: string, reconhecida: boolean }}
 */
function normalizarPlataformaOferta(nome) {
  const bruto = typeof nome === 'string' ? nome.trim().toLowerCase() : '';
  if (!bruto) {
    return { plataforma: 'Uber', reconhecida: false };
  }
  const encontrada = PLATAFORMAS_SUPORTADAS_OFERTA.find((p) => p.toLowerCase() === bruto);
  if (encontrada) {
    return { plataforma: encontrada, reconhecida: true };
  }
  return { plataforma: 'Uber', reconhecida: false };
}

/**
 * Interpreta e valida estritamente parâmetros de oferta recebidos via URL (?oferta= ou query direta).
 * Não inventa distância/tempo ausentes e não grava nada no histórico.
 * @param {string} searchString
 * @returns {Object}
 */
function interpretarParametrosOfertaURL(searchString) {
  const respostaVazia = {
    presente: false,
    valido: false,
    origem: '',
    conferido: false,
    oferta: null,
    pendencias: [],
    observacoes: [],
    avisos: []
  };

  if (!searchString || typeof searchString !== 'string') {
    return respostaVazia;
  }

  const queryLimpa = searchString.trim().startsWith('?')
    ? searchString.trim()
    : `?${searchString.trim()}`;
  if (queryLimpa === '?') {
    return respostaVazia;
  }

  let params;
  try {
    params = new URL(`https://compensa.local/${queryLimpa}`).searchParams;
  } catch (_) {
    return {
      ...respostaVazia,
      presente: true,
      avisos: ['Parâmetros de URL inválidos para oferta recebida.']
    };
  }

  const chavesDiretas = [
    'valor',
    'kmEmbarque',
    'kmViagem',
    'distancia',
    'distanciaTotal',
    'tempoEmbarque',
    'tempoEmbarqueMin',
    'tempoViagem',
    'tempoViagemMin',
    'tempo',
    'tempoTotalMin',
    'plataforma'
  ];
  const rawOferta = params.get('oferta');
  const temChaveDireta = chavesDiretas.some((k) => params.has(k));

  if (rawOferta === null && !temChaveDireta) {
    return respostaVazia;
  }

  let brutoObj = null;
  if (rawOferta !== null) {
    if (rawOferta.length > 2048) {
      return {
        ...respostaVazia,
        presente: true,
        avisos: ['Parâmetro oferta excede o tamanho máximo permitido (2048 caracteres).']
      };
    }
    try {
      const parsed = JSON.parse(rawOferta);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          ...respostaVazia,
          presente: true,
          avisos: ['Estrutura da oferta recebida é inválida.']
        };
      }
      brutoObj = parsed;
    } catch (_) {
      return {
        ...respostaVazia,
        presente: true,
        avisos: ['JSON da oferta recebida está malformado.']
      };
    }
  } else {
    brutoObj = {
      origem: params.get('origem') || 'android_ocr',
      conferido: params.get('conferido') === 'true' || params.get('conferido') === '1',
      plataforma: params.get('plataforma'),
      valor: params.get('valor'),
      kmEmbarque: params.get('kmEmbarque'),
      kmViagem: params.get('kmViagem') ?? params.get('distancia') ?? params.get('distanciaTotal'),
      tempoEmbarqueMin: params.get('tempoEmbarqueMin') ?? params.get('tempoEmbarque'),
      tempoViagemMin:
        params.get('tempoViagemMin') ??
        params.get('tempoViagem') ??
        params.get('tempo') ??
        params.get('tempoTotalMin')
    };
  }

  const avisos = [];
  const parseOpcional = (raw, nomeCampo, maxLimite) => {
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return { ok: true, valor: null };
    }
    const p = lerNumeroEstrito(raw);
    if (!p.valido || p.valor === null || !Number.isFinite(p.valor)) {
      avisos.push(`${nomeCampo} inválido no link recebido.`);
      return { ok: false, valor: null };
    }
    if (p.valor < 0 || p.valor > maxLimite) {
      avisos.push(`${nomeCampo} fora da faixa permitida (0 a ${maxLimite}).`);
      return { ok: false, valor: null };
    }
    return { ok: true, valor: p.valor };
  };

  const pValor = parseOpcional(brutoObj.valor, 'Valor', 100000);
  if (pValor.ok && (pValor.valor === null || pValor.valor <= 0)) {
    avisos.push('O valor da oferta deve ser maior que zero.');
  }

  const pKmEmb = parseOpcional(brutoObj.kmEmbarque, 'Distância de embarque', 10000);
  const rawKmViag =
    brutoObj.kmViagem !== undefined
      ? brutoObj.kmViagem
      : brutoObj.distancia !== undefined
        ? brutoObj.distancia
        : brutoObj.distanciaTotal;
  const pKmViag = parseOpcional(rawKmViag, 'Distância da viagem', 10000);

  const pTmpEmb = parseOpcional(
    brutoObj.tempoEmbarqueMin !== undefined ? brutoObj.tempoEmbarqueMin : brutoObj.tempoEmbarque,
    'Tempo de embarque',
    10000
  );
  const rawTmpViag =
    brutoObj.tempoViagemMin !== undefined
      ? brutoObj.tempoViagemMin
      : brutoObj.tempoViagem !== undefined
        ? brutoObj.tempoViagem
        : brutoObj.tempo !== undefined
          ? brutoObj.tempo
          : brutoObj.tempoTotalMin;
  const pTmpViag = parseOpcional(rawTmpViag, 'Tempo da viagem', 10000);

  const valorValido = pValor.ok && pValor.valor !== null && pValor.valor > 0;
  const tudoValido = valorValido && pKmEmb.ok && pKmViag.ok && pTmpEmb.ok && pTmpViag.ok;

  if (!tudoValido) {
    return {
      presente: true,
      valido: false,
      origem: typeof brutoObj.origem === 'string' ? brutoObj.origem.slice(0, 40) : '',
      conferido: Boolean(brutoObj.conferido),
      oferta: null,
      pendencias: [],
      observacoes: [],
      avisos
    };
  }

  const { plataforma, reconhecida } = normalizarPlataformaOferta(brutoObj.plataforma);
  if (!reconhecida && brutoObj.plataforma) {
    avisos.push('Plataforma não reconhecida; selecionada Uber para conferência.');
  }

  const pendencias = Array.isArray(brutoObj.pendencias)
    ? brutoObj.pendencias
      .map((x) => String(x || '').trim().toLowerCase())
      .filter((x) => PENDENCIAS_OFERTA_SUPORTADAS.includes(x))
    : [];

  if (pKmEmb.valor === null && pKmViag.valor === null && !pendencias.includes('distancia')) {
    pendencias.push('distancia');
  }
  if (pTmpEmb.valor === null && pTmpViag.valor === null && !pendencias.includes('tempo')) {
    pendencias.push('tempo');
  }

  const observacoes = Array.isArray(brutoObj.observacoes)
    ? brutoObj.observacoes
      .map((x) => String(x || '').trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 3)
    : [];

  return {
    presente: true,
    valido: true,
    origem: typeof brutoObj.origem === 'string' && brutoObj.origem.trim()
      ? brutoObj.origem.trim().slice(0, 40)
      : 'android_ocr',
    conferido: Boolean(brutoObj.conferido),
    oferta: {
      plataforma,
      valor: Number(pValor.valor.toFixed(2)),
      kmEmbarque: pKmEmb.valor !== null ? Number(pKmEmb.valor.toFixed(2)) : null,
      kmViagem: pKmViag.valor !== null ? Number(pKmViag.valor.toFixed(2)) : null,
      tempoEmbarqueMin: pTmpEmb.valor !== null ? Math.round(pTmpEmb.valor) : null,
      tempoViagemMin: pTmpViag.valor !== null ? Math.round(pTmpViag.valor) : null
    },
    pendencias,
    observacoes,
    avisos
  };
}

/**
 * Oculta o banner informativo de oferta importada via OCR.
 */
function ocultarBannerOfertaOCR() {
  const banner = document.getElementById('banner-oferta-ocr');
  if (banner) {
    banner.classList.add('hidden');
  }
}

/**
 * Aplica uma oferta validada e conferida pelo motorista nos campos do simulador existente,
 * disparando exclusivamente o motor financeiro oficial sem gravar corridas automaticamente.
 * @param {Object} dadosValidados
 * @returns {boolean}
 */
function aplicarOfertaRecebidaNoSimulador(dadosValidados) {
  if (!dadosValidados || !dadosValidados.presente) return false;

  const banner = document.getElementById('banner-oferta-ocr');
  const titulo = document.getElementById('banner-oferta-ocr-titulo');
  const texto = document.getElementById('banner-oferta-ocr-texto');
  const boxAvisos = document.getElementById('banner-oferta-ocr-avisos');

  if (!dadosValidados.valido || !dadosValidados.oferta) {
    if (banner && titulo && texto) {
      banner.className = 'bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-950';
      titulo.textContent = 'Oferta recebida com dados incompletos ou inválidos';
      texto.textContent =
        (dadosValidados.avisos && dadosValidados.avisos[0]) ||
        'Preencha os campos manualmente no simulador abaixo.';
      if (boxAvisos) boxAvisos.textContent = '';
    }
    return false;
  }

  const o = dadosValidados.oferta;
  selecionarPlataforma(o.plataforma);

  const preencher = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };

  preencher('sim-valor', formatarNumeroInputSimulador(o.valor));
  preencher('sim-km-embarque', formatarNumeroInputSimulador(o.kmEmbarque));
  preencher('sim-km-viagem', formatarNumeroInputSimulador(o.kmViagem));
  preencher('sim-km-adicional', '');
  preencher('sim-tempo-embarque', formatarNumeroInputSimulador(o.tempoEmbarqueMin));
  preencher('sim-tempo-viagem', formatarNumeroInputSimulador(o.tempoViagemMin));
  preencher('sim-tempo-adicional', '');

  atualizarSimulacao();

  if (banner && titulo && texto) {
    banner.className = 'bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs text-emerald-950';
    titulo.textContent = dadosValidados.conferido
      ? 'Oferta importada via captura Android (OCR conferido)'
      : 'Oferta importada para conferência no simulador';
    texto.textContent =
      'Os valores vieram de reconhecimento automático de tela e foram conferidos antes do cálculo oficial. Nenhuma corrida foi salva automaticamente.';

    const notas = [];
    if (dadosValidados.pendencias && dadosValidados.pendencias.length > 0) {
      const mapa = {
        valor: 'valor',
        distancia: 'distância',
        tempo: 'tempo',
        plataforma: 'plataforma'
      };
      notas.push(
        `Complete/revise no simulador: ${dadosValidados.pendencias.map((p) => mapa[p] || p).join(', ')}.`
      );
    }
    if (dadosValidados.observacoes && dadosValidados.observacoes.length > 0) {
      notas.push(dadosValidados.observacoes.join(' • '));
    }
    if (dadosValidados.avisos && dadosValidados.avisos.length > 0) {
      notas.push(dadosValidados.avisos.join(' '));
    }

    if (boxAvisos) {
      boxAvisos.textContent = notas.join(' ');
      boxAvisos.classList.toggle('hidden', notas.length === 0);
    }
  }

  if (
    typeof window !== 'undefined' &&
    window.history &&
    typeof window.history.replaceState === 'function' &&
    window.location
  ) {
    try {
      window.history.replaceState({}, '', window.location.pathname || './');
    } catch (_) {
      // Ignora restrições de ambiente em testes
    }
  }

  return true;
}

/**
 * Conecta os eventos de entrada em tempo real do Simulador e taxas de plataforma.
 */
function inicializarSimulador() {
  const ids = [
    'sim-valor',
    'sim-km-embarque',
    'sim-km-viagem',
    'sim-km-adicional',
    'sim-tempo-embarque',
    'sim-tempo-viagem',
    'sim-tempo-adicional'
  ];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', atualizarSimulacao);
    }
  });

  const formTaxa = document.getElementById('form-taxa-plataforma');
  if (formTaxa) {
    formTaxa.addEventListener('submit', salvarTaxaPlataforma);
  }

  ['plat-taxa-percentual', 'plat-taxa-fixa'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        const pPct = lerNumeroEstrito(document.getElementById('plat-taxa-percentual')?.value || 0);
        const pFixa = lerNumeroEstrito(document.getElementById('plat-taxa-fixa')?.value || 0);
        const pct = pPct.vazio ? 0 : pPct.valor;
        const fixa = pFixa.vazio ? 0 : pFixa.valor;
        if (
          pPct.valido &&
          pct !== null &&
          pct >= 0 &&
          pct < 100 &&
          pFixa.valido &&
          fixa !== null &&
          fixa >= 0
        ) {
          salvarTaxaPlataforma();
        }
      });
    }
  });

  selecionarPlataforma(plataformaSelecionada);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calcularCustosPorKm,
    calcularViabilidadeCorrida,
    calcularResultadoRealizado,
    selecionarPlataforma,
    renderizarConfigPlataforma,
    alternarPainelTaxaPlataforma,
    alterarModoValorPlataforma,
    salvarTaxaPlataforma,
    alternarCamposAdicionais,
    atualizarSimulacao,
    renderizarResultadoSimulador,
    registrarDecisaoCorrida,
    limparCamposSimulador,
    inicializarSimulador,
    interpretarParametrosOfertaURL,
    aplicarOfertaRecebidaNoSimulador,
    ocultarBannerOfertaOCR
  };
}
