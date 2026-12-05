/* ==========================================================================
   SRC/DOMAIN/REPORTS.JS — RELATÓRIOS COMBINÁVEIS E EXPORTAÇÃO SEGURA (CSV/JSON)
   ========================================================================== */

(function (root) {
  /**
   * Neutraliza fórmulas de planilha (CSV Formula Injection: =, +, -, @) em exportações.
   * @param {*} valor
   * @returns {string}
   */
  function sanitizarCelulaCSV(valor) {
    let texto = String(valor === null || valor === undefined ? '' : valor).replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(texto)) {
      texto = `'${texto}`;
    }
    if (texto.includes(';') || texto.includes('"') || texto.includes(',')) {
      return `"${texto.replace(/"/g, '""')}"`;
    }
    return texto;
  }

  /**
   * Gera relatório consolidado consumindo exclusivamente os mesmos serviços de
   * agregação do domínio (sem cálculos duplicados na UI).
   * @param {Object} contexto
   * @param {Object} [filtros]
   * @returns {Object}
   */
  function gerarRelatorioConsolidado(contexto = {}, filtros = {}) {
    const periodo = filtros.periodo || 'ultimos_30_dias';
    const plataforma = filtros.plataforma || 'todas';
    const veiculoId = filtros.veiculoId || 'todos';
    const escopoCaixa = filtros.escopoCaixa || 'todos';
    const categoriaCaixa = filtros.categoriaCaixa || 'todas';

    const todasCorridas = Array.isArray(contexto.corridas) ? contexto.corridas : [];
    const corridasFiltradasMeta = todasCorridas.filter((c) => {
      if (!c) return false;
      if (plataforma !== 'todas' && c.plataforma !== plataforma) return false;
      if (veiculoId !== 'todos' && c.veiculoId && c.veiculoId !== veiculoId) return false;
      return true;
    });

    const dash =
      typeof construirDadosDashboard === 'function'
        ? construirDadosDashboard(corridasFiltradasMeta, {
            periodo,
            referencia: filtros.referencia,
            dataInicio: filtros.dataInicio,
            dataFim: filtros.dataFim,
            despesasFixas: contexto.despesasFixas,
            configRateio: contexto.configRateio,
            configVeiculo: contexto.configVeiculo,
            metasConfig: contexto.metasFinanceiras
          })
        : { valido: false, erro: 'Módulo analytics indisponível.' };

    if (!dash.valido) {
      return { valido: false, erro: dash.erro || 'Filtros de relatório inválidos.' };
    }

    const iniKey = dash.intervalo && !dash.intervalo.ilimitado ? dash.intervalo.inicioKey : null;
    const fimKey = dash.intervalo && !dash.intervalo.ilimitado ? dash.intervalo.fimKey : null;

    const abastecimentosPeriodo = (Array.isArray(contexto.abastecimentos) ? contexto.abastecimentos : []).filter(
      (a) => {
        if (!a) return false;
        if (veiculoId !== 'todos' && a.veiculoId !== veiculoId) return false;
        if (iniKey && a.data < iniKey) return false;
        if (fimKey && a.data > fimKey) return false;
        return true;
      }
    );

    const manutencoesPeriodo = (Array.isArray(contexto.manutencoes) ? contexto.manutencoes : []).filter(
      (m) => {
        if (!m) return false;
        if (veiculoId !== 'todos' && m.veiculoId !== veiculoId) return false;
        if (iniKey && m.data < iniKey) return false;
        if (fimKey && m.data > fimKey) return false;
        return true;
      }
    );

    const lancamentosCaixa = (Array.isArray(contexto.lancamentosCaixa) ? contexto.lancamentosCaixa : []).filter(
      (l) => {
        if (!l) return false;
        if (iniKey && l.data < iniKey) return false;
        if (fimKey && l.data > fimKey) return false;
        if (veiculoId !== 'todos' && l.veiculoId && l.veiculoId !== veiculoId) return false;
        if (escopoCaixa !== 'todos' && l.escopo !== escopoCaixa) return false;
        if (categoriaCaixa !== 'todas' && l.categoria !== categoriaCaixa) return false;
        return true;
      }
    );

    const panorama =
      typeof calcularPanoramaFinanceiroConsolidado === 'function'
        ? calcularPanoramaFinanceiroConsolidado({
            configVeiculo: contexto.configVeiculo,
            despesasFixas: contexto.despesasFixas,
            configRateio: contexto.configRateio,
            corridasPeriodo: dash.corridasPeriodo,
            lancamentosCaixa,
            abastecimentos: abastecimentosPeriodo,
            manutencoes: manutencoesPeriodo
          })
        : null;

    const metasPlanejamento =
      typeof avaliarMetasPlanejamento === 'function'
        ? avaliarMetasPlanejamento({
            metasConfig: contexto.metasPlanejamento,
            corridas: corridasFiltradasMeta,
            lancamentosCaixa: contexto.lancamentosCaixa,
            referencia: filtros.referencia
          })
        : null;

    return {
      valido: true,
      geradoEmISO: new Date().toISOString(),
      filtros: {
        periodo,
        plataforma,
        veiculoId,
        escopoCaixa,
        categoriaCaixa,
        intervaloDescricao: dash.intervalo.descricaoIntervalo
      },
      resumoCorridas: dash.resumo,
      comparacaoPeriodos: dash.comparacao,
      plataformas: dash.plataformas,
      serieTemporal: dash.serie,
      panorama,
      metasPlanejamento,
      abastecimentosPeriodo,
      manutencoesPeriodo,
      lancamentosCaixa
    };
  }

  /**
   * Exporta o relatório consolidado para CSV UTF-8 (com BOM e proteção contra injeção).
   * @param {Object} relatorio
   * @returns {string}
   */
  function gerarCSVRelatorioConsolidado(relatorio) {
    if (!relatorio || !relatorio.valido) return '';
    const r = relatorio.resumoCorridas;
    const p = relatorio.panorama;
    const linhas = [
      ['Seção', 'Indicador / Descrição', 'Valor', 'Detalhes'],
      ['Filtro', 'Período', relatorio.filtros.intervaloDescricao, `Plataforma: ${relatorio.filtros.plataforma}`],
      ['Corridas', 'Corridas Concluídas', r.totalCorridasConcluidas, `Aceitação: ${(r.taxaAceitacao || 0).toFixed(0)}%`],
      ['Corridas', 'Faturamento Bruto (R$)', r.faturamentoBruto.toFixed(2), 'Somente corridas concluídas'],
      ['Corridas', 'Taxas das Plataformas (R$)', r.taxasPlataformas.toFixed(2), 'Descontadas nas viagens'],
      ['Corridas', 'Faturamento após Taxas (R$)', r.faturamentoAposTaxas.toFixed(2), 'Receita líquida'],
      ['Corridas', 'Custos Alocados nas Corridas (Est./km) (R$)', r.despesasOperacionais.toFixed(2), 'Combustível + reserva manutenção + pneus + depreciação + rateio fixo (não somar com caixa)'],
      ['Corridas', 'Lucro Líquido Corridas (Alocação/km) (R$)', r.lucroLiquido.toFixed(2), p && p.realizadoCorridas.margemLiquidaPct !== null ? `Margem: ${p.realizadoCorridas.margemLiquidaPct}%` : 'Sem margem']
    ];

    if (p && p.realizadoOperacional) {
      const op = p.realizadoOperacional;
      linhas.push([
        'Operacional',
        'Combustível Abastecido (R$)',
        (op.combustivelPago || 0).toFixed(2),
        op.consumoMedioRealKmL ? `Consumo real: ${op.consumoMedioRealKmL} km/L` : 'Sem média entre tanques cheios'
      ]);
      linhas.push([
        'Operacional',
        'Manutenção Registrada (R$)',
        (op.manutencaoPaga || 0).toFixed(2),
        `Alertas urgentes: ${op.alertasManutencaoUrgentes || 0}`
      ]);
      if (op.fluxoCaixa) {
        linhas.push([
          'Caixa',
          'Saldo Operacional Caixa (R$)',
          op.fluxoCaixa.saldoOperacional.toFixed(2),
          `Receitas: ${op.fluxoCaixa.receitasOperacionais.toFixed(2)} | Despesas Op.: ${op.fluxoCaixa.despesasOperacionais.toFixed(2)}`
        ]);
        linhas.push([
          'Caixa',
          'Despesas Pessoais (R$)',
          op.fluxoCaixa.despesasPessoais.toFixed(2),
          `Saldo Geral: ${op.fluxoCaixa.saldoGeral.toFixed(2)}`
        ]);
      }
    }

    (relatorio.plataformas || []).forEach((pl) => {
      linhas.push([
        'Plataforma',
        pl.plataforma,
        pl.lucroLiquido.toFixed(2),
        `${pl.qtdConcluidas} corrida(s) | Bruto: ${pl.faturamentoBruto.toFixed(2)}`
      ]);
    });

    const csv = linhas
      .map((cols) => cols.map((c) => sanitizarCelulaCSV(c)).join(';'))
      .join('\n');
    return `\uFEFF${csv}`;
  }

  const ReportsDomain = {
    sanitizarCelulaCSV,
    gerarRelatorioConsolidado,
    gerarCSVRelatorioConsolidado,
    exportarRelatorioCSV: gerarCSVRelatorioConsolidado
  };

  if (root) {
    root.ReportsDomain = ReportsDomain;
    root.sanitizarCelulaCSV = sanitizarCelulaCSV;
    root.gerarRelatorioConsolidado = gerarRelatorioConsolidado;
    root.gerarCSVRelatorioConsolidado = gerarCSVRelatorioConsolidado;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      ReportsDomain,
      sanitizarCelulaCSV,
      gerarRelatorioConsolidado,
      gerarCSVRelatorioConsolidado
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
