/* ==========================================================================
   SRC/DOMAIN/FINANCIAL-ENGINE.JS — CONSOLIDAÇÃO DO MOTOR FINANCEIRO ÚNICO
   ========================================================================== */

(function (root) {
  /**
   * Calcula margem líquida percentual segura (retorna null se receita <= 0).
   * @param {number} lucroLiquido
   * @param {number} receitaLiquida
   * @returns {number | null}
   */
  function calcularMargemLiquidaPercentual(lucroLiquido, receitaLiquida) {
    if (!Number.isFinite(lucroLiquido) || !Number.isFinite(receitaLiquida) || receitaLiquida <= 0) {
      return null;
    }
    return Number(((lucroLiquido / receitaLiquida) * 100).toFixed(2));
  }

  /**
   * Calcula o ponto de equilíbrio operacional (diário e mensal) com base nos
   * custos fixos oficiais, custos variáveis por km e receita média observada ou meta.
   * @param {Object} params
   * @returns {Object}
   */
  function calcularPontoEquilibrio({
    custosFixosMensais = 0,
    diasTrabalhadosMes = 25,
    custoVariavelKm = 0,
    receitaMediaPorKm = null,
    metaKmDiaria = 200
  } = {}) {
    const fixoMensalCents =
      typeof paraCentavosSeguro === 'function'
        ? paraCentavosSeguro(custosFixosMensais, 0)
        : Math.round((Number(custosFixosMensais) || 0) * 100);
    const dias = Math.max(1, Number(diasTrabalhadosMes) || 25);
    const fixoDiarioCents =
      typeof dividirCentavos === 'function'
        ? dividirCentavos(fixoMensalCents, dias)
        : Math.round(fixoMensalCents / dias);

    const varKm = Math.max(0, Number(custoVariavelKm) || 0);
    const recKm =
      receitaMediaPorKm !== null && Number.isFinite(Number(receitaMediaPorKm)) && Number(receitaMediaPorKm) > 0
        ? Number(receitaMediaPorKm)
        : null;

    const margemContribuicaoKm = recKm !== null ? Number((recKm - varKm).toFixed(4)) : null;

    let kmEquilibrioMensal = null;
    let kmEquilibrioDiario = null;
    let faturamentoEquilibrioMensal = null;
    let faturamentoEquilibrioDiario = null;
    let viavel = false;
    let aviso = '';

    const fixoMensal = typeof deCentavos === 'function' ? deCentavos(fixoMensalCents) : fixoMensalCents / 100;
    const fixoDiario = typeof deCentavos === 'function' ? deCentavos(fixoDiarioCents) : fixoDiarioCents / 100;

    if (fixoMensal === 0) {
      viavel = true;
      kmEquilibrioMensal = 0;
      kmEquilibrioDiario = 0;
      faturamentoEquilibrioMensal = 0;
      faturamentoEquilibrioDiario = 0;
    } else if (recKm === null) {
      aviso = 'Conclua corridas ou informe receita média/km para estimar a quilometragem de equilíbrio.';
    } else if (margemContribuicaoKm <= 0) {
      aviso = 'Receita média/km não cobre o custo variável/km; o ponto de equilíbrio não é atingível nessa tarifa.';
    } else {
      viavel = true;
      kmEquilibrioMensal = Number((fixoMensal / margemContribuicaoKm).toFixed(1));
      kmEquilibrioDiario = Number((fixoDiario / margemContribuicaoKm).toFixed(1));
      faturamentoEquilibrioMensal = Number((kmEquilibrioMensal * recKm).toFixed(2));
      faturamentoEquilibrioDiario = Number((kmEquilibrioDiario * recKm).toFixed(2));
    }

    const custoTotalEstimadoDia = Number((fixoDiario + varKm * Math.max(0, Number(metaKmDiaria) || 0)).toFixed(2));

    return {
      viavel,
      aviso,
      custoFixoMensal: fixoMensal,
      custoFixoDiario: fixoDiario,
      custoVariavelKm: Number(varKm.toFixed(4)),
      receitaMediaPorKm: recKm !== null ? Number(recKm.toFixed(2)) : null,
      margemContribuicaoKm: margemContribuicaoKm !== null ? Number(margemContribuicaoKm.toFixed(2)) : null,
      kmEquilibrioDiario,
      kmEquilibrioMensal,
      faturamentoEquilibrioDiario,
      faturamentoEquilibrioMensal,
      custoTotalEstimadoDia
    };
  }

  /**
   * Consolida visão unificada do motor financeiro sem duplicar fórmulas:
   * separa explicitamente parâmetros ESTIMADOS (simulador) de valores REALIZADOS (corridas + caixa).
   * @param {Object} contexto
   * @returns {Object}
   */
  function calcularPanoramaFinanceiroConsolidado({
    configVeiculo,
    despesasFixas,
    configRateio,
    corridasPeriodo = [],
    lancamentosCaixa = [],
    abastecimentos = [],
    manutencoes = []
  } = {}) {
    const custosEstimados =
      typeof calcularCustosPorKm === 'function'
        ? calcularCustosPorKm(configVeiculo || {}, { despesasFixas, configRateio })
        : {
            valido: false,
            combustivelKm: 0,
            manutencaoKm: 0,
            pneusKm: 0,
            depreciacaoKm: 0,
            fixoKm: 0,
            fixoHora: 0,
            variavelKm: 0,
            totalKm: 0,
            rateio: { totalMensal: 0, diasTrabalhadosMes: 25, custoFixoDiario: 0 }
          };

    const resumoCorridas =
      typeof agregarIndicadoresPeriodo === 'function'
        ? agregarIndicadoresPeriodo(corridasPeriodo)
        : {
            faturamentoBruto: 0,
            taxasPlataformas: 0,
            faturamentoAposTaxas: 0,
            despesasOperacionais: 0,
            lucroLiquido: 0,
            distanciaTotalKm: null,
            horasTrabalhadas: null,
            totalCorridasConcluidas: 0
          };

    const statsCombustivel =
      typeof calcularEstatisticasAbastecimento === 'function'
        ? calcularEstatisticasAbastecimento(abastecimentos)
        : { totalGasto: 0, consumoMedioRealKmL: null, custoCombustivelRealPorKm: null };

    const statsManutencao =
      typeof calcularResumoManutencao === 'function'
        ? calcularResumoManutencao(manutencoes, configVeiculo)
        : { totalGasto: 0, alertasUrgentes: 0 };

    const fluxoCaixa =
      typeof calcularFluxoCaixa === 'function'
        ? calcularFluxoCaixa(lancamentosCaixa)
        : {
            receitasOperacionais: 0,
            despesasOperacionais: 0,
            saldoOperacional: 0,
            despesasPessoais: 0,
            saldoGeral: 0
          };

    const margemCorridasPct = calcularMargemLiquidaPercentual(
      resumoCorridas.lucroLiquido,
      resumoCorridas.faturamentoAposTaxas
    );

    const custoPorHoraRealizado =
      resumoCorridas.horasTrabalhadas && resumoCorridas.horasTrabalhadas > 0
        ? Number((resumoCorridas.despesasOperacionais / resumoCorridas.horasTrabalhadas).toFixed(2))
        : null;

    const receitaMediaPorKm =
      resumoCorridas.distanciaTotalKm && resumoCorridas.distanciaTotalKm > 0
        ? resumoCorridas.faturamentoAposTaxas / resumoCorridas.distanciaTotalKm
        : null;

    const pontoEquilibrio = calcularPontoEquilibrio({
      custosFixosMensais: custosEstimados.rateio ? custosEstimados.rateio.totalMensal : 0,
      diasTrabalhadosMes: custosEstimados.rateio ? custosEstimados.rateio.diasTrabalhadosMes : 25,
      custoVariavelKm: custosEstimados.variavelKm,
      receitaMediaPorKm,
      metaKmDiaria: configVeiculo ? configVeiculo.metaKmDiaria : 200
    });

    const toC = (v) =>
      typeof paraCentavos === 'function' ? paraCentavos(v) || 0 : Math.round((Number(v) || 0) * 100);
    const fromC = (c) =>
      typeof deCentavos === 'function' ? deCentavos(c) : Number((c / 100).toFixed(2));

    const reservasTecnicasAlocadas = fromC(
      toC(resumoCorridas.custoManutencaoTotal || 0) +
        toC(resumoCorridas.custoPneusTotal || 0) +
        toC(resumoCorridas.custoDepreciacaoTotal || 0) +
        toC(resumoCorridas.custoFixoRateadoTotal || 0)
    );

    const separacaoContabil = {
      lucroEstimadoEmAndamento: Number(resumoCorridas.lucroEstimadoEmAndamento || 0),
      lucroRealizadoCorridasPorAlocacao: Number(resumoCorridas.lucroLiquido || 0),
      custosAlocadosPorKmNasCorridas: Number(resumoCorridas.despesasOperacionais || 0),
      combustivelAlocadoPorKmNasCorridas: Number(resumoCorridas.custoCombustivelTotal || 0),
      reservasTecnicasAlocadas,
      desembolsoEfetivoCaixaOperacional: Number(fluxoCaixa.despesasOperacionais || 0),
      saldoEfetivoCaixaOperacional: Number(fluxoCaixa.saldoOperacional || 0),
      desembolsoPessoalCaixa: Number(fluxoCaixa.despesasPessoais || 0),
      saldoGeralCaixa: Number(fluxoCaixa.saldoGeral || 0),
      avisoAntiDuplaContagem:
        'Lucro por corrida usa alocação estimada por km/reservas; Fluxo de Caixa usa desembolsos reais pagos (combustível, manutenção e manuais). As duas visões contábeis são mantidas separadas e nunca são somadas.'
    };

    return {
      estimadoSimulador: {
        valido: custosEstimados.valido,
        modeloRateio: custosEstimados.modeloRateio,
        combustivelKm: custosEstimados.combustivelKm,
        manutencaoKm: custosEstimados.manutencaoKm,
        pneusKm: custosEstimados.pneusKm,
        depreciacaoKm: custosEstimados.depreciacaoKm || 0,
        fixoKm: custosEstimados.fixoKm,
        fixoHora: custosEstimados.fixoHora,
        variavelKm: custosEstimados.variavelKm,
        totalKm: custosEstimados.totalKm
      },
      realizadoCorridas: {
        ...resumoCorridas,
        margemLiquidaPct: margemCorridasPct,
        custoPorHoraRealizado
      },
      realizadoOperacional: {
        combustivelPago: statsCombustivel.totalGasto,
        consumoMedioRealKmL: statsCombustivel.consumoMedioRealKmL,
        custoCombustivelRealPorKm: statsCombustivel.custoCombustivelRealPorKm,
        manutencaoPaga: statsManutencao.totalGasto,
        alertasManutencaoUrgentes: statsManutencao.alertasUrgentes,
        fluxoCaixa
      },
      separacaoContabil,
      pontoEquilibrio
    };
  }

  const FinancialEngineDomain = {
    calcularMargemLiquidaPercentual,
    calcularPontoEquilibrio,
    calcularPanoramaFinanceiroConsolidado
  };

  if (root) {
    root.FinancialEngineDomain = FinancialEngineDomain;
    Object.assign(root, FinancialEngineDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FinancialEngineDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
