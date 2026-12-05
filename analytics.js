/* ==========================================================================
   ANALYTICS.JS — CONSULTAS, PERÍODOS, PRODUTIVIDADE, METAS E SÉRIES TEMPORAIS
   ========================================================================== */

const PERIODOS_DASHBOARD = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: 'ontem', rotulo: 'Ontem' },
  { id: 'ultimos_7_dias', rotulo: 'Últimos 7 dias' },
  { id: 'ultimos_30_dias', rotulo: 'Últimos 30 dias' },
  { id: 'esta_semana', rotulo: 'Esta semana' },
  { id: 'este_mes', rotulo: 'Este mês' },
  { id: 'mes_anterior', rotulo: 'Mês anterior' },
  { id: 'personalizado', rotulo: 'Personalizado' }
];

/* ==========================================================================
   UTILITÁRIOS DE DATA EM HORÁRIO LOCAL (SEM DRIFT DE FUSO UTC)
   ========================================================================== */

/**
 * Cria uma data local à meia-noite (00:00:00.000).
 * @param {number} ano
 * @param {number} mes1a12
 * @param {number} dia
 * @returns {Date}
 */
function criarDataLocal(ano, mes1a12, dia) {
  return new Date(ano, mes1a12 - 1, dia, 0, 0, 0, 0);
}

/**
 * Converte um Date para chave local YYYY-MM-DD.
 * @param {Date} data
 * @returns {string}
 */
function formatarChaveDataLocal(data) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return '';
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Faz parsing estrito de string YYYY-MM-DD para Date local sem deslocamento UTC.
 * @param {string} str
 * @returns {Date | null}
 */
function parseDataLocalYYYYMMDD(str) {
  if (typeof str !== 'string') return null;
  const limpa = str.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(limpa);
  if (!match) return null;

  const ano = parseInt(match[1], 10);
  const mes = parseInt(match[2], 10);
  const dia = parseInt(match[3], 10);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;

  const d = criarDataLocal(ano, mes, dia);
  if (
    d.getFullYear() !== ano ||
    d.getMonth() !== mes - 1 ||
    d.getDate() !== dia
  ) {
    return null;
  }
  return d;
}

/**
 * Soma (ou subtrai) dias no calendário local preservando 00:00:00 local.
 * @param {Date} dataBase
 * @param {number} deltaDias
 * @returns {Date}
 */
function somarDiasLocal(dataBase, deltaDias) {
  return new Date(
    dataBase.getFullYear(),
    dataBase.getMonth(),
    dataBase.getDate() + deltaDias,
    0,
    0,
    0,
    0
  );
}

/**
 * Calcula a quantidade inclusiva de dias entre duas datas locais.
 * @param {Date} inicio
 * @param {Date} fim
 * @returns {number}
 */
function diferencaDiasInclusivos(inicio, fim) {
  const a = Date.UTC(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  const b = Date.UTC(fim.getFullYear(), fim.getMonth(), fim.getDate());
  return Math.round((b - a) / 86400000) + 1;
}

/**
 * Formata chave YYYY-MM-DD como DD/MM.
 * @param {string} chave
 * @returns {string}
 */
function formatarDataCurtaBR(chave) {
  if (typeof chave !== 'string' || chave.length < 10) return chave || '';
  return `${chave.slice(8, 10)}/${chave.slice(5, 7)}`;
}

/**
 * Formata chave YYYY-MM-DD como DD/MM/AAAA.
 * @param {string} chave
 * @returns {string}
 */
function formatarDataCompletaBR(chave) {
  if (typeof chave !== 'string' || chave.length < 10) return chave || '';
  return `${chave.slice(8, 10)}/${chave.slice(5, 7)}/${chave.slice(0, 4)}`;
}

/**
 * Resolve a data de referência oficial de uma corrida (conclusão real quando concluída).
 * @param {Object} corrida
 * @returns {string}
 */
function obterDataReferenciaCorrida(corrida) {
  if (!corrida || typeof corrida !== 'object') return '';
  if (
    corrida.status === 'concluida' &&
    corrida.realizado &&
    typeof corrida.realizado.concluidaEmISO === 'string' &&
    corrida.realizado.concluidaEmISO
  ) {
    return corrida.realizado.concluidaEmISO;
  }
  return typeof corrida.dataHoraISO === 'string' ? corrida.dataHoraISO : '';
}

/**
 * Retorna a chave de data local YYYY-MM-DD de uma corrida.
 * @param {Object} corrida
 * @returns {string}
 */
function obterChaveDataCorridaLocal(corrida) {
  const iso = obterDataReferenciaCorrida(corrida);
  if (!iso) return '';
  // Se já vier no formato YYYY-MM-DD puro, valida existência real no calendário (sem shift UTC)
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
    const validada = parseDataLocalYYYYMMDD(iso.trim());
    return validada ? formatarChaveDataLocal(validada) : '';
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return formatarChaveDataLocal(dt);
}

/**
 * Normaliza uma referência de "hoje" para Date local à meia-noite.
 * @param {Date | string} [referencia]
 * @returns {Date}
 */
function resolverDataReferencia(referencia) {
  if (referencia instanceof Date && !Number.isNaN(referencia.getTime())) {
    return criarDataLocal(
      referencia.getFullYear(),
      referencia.getMonth() + 1,
      referencia.getDate()
    );
  }
  if (typeof referencia === 'string') {
    const parsed = parseDataLocalYYYYMMDD(referencia);
    if (parsed) return parsed;
    const dt = new Date(referencia);
    if (!Number.isNaN(dt.getTime())) {
      return criarDataLocal(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    }
  }
  const agora = new Date();
  return criarDataLocal(agora.getFullYear(), agora.getMonth() + 1, agora.getDate());
}

/**
 * Calcula limites inclusivos locais para qualquer filtro de período do dashboard.
 * @param {string} tipoPeriodo
 * @param {Object} [opcoes]
 * @returns {Object}
 */
function obterIntervaloPeriodo(tipoPeriodo, opcoes = {}) {
  const hoje = resolverDataReferencia(opcoes.referencia);
  const tipo = tipoPeriodo || 'hoje';

  if (tipo === 'tudo') {
    return {
      valido: true,
      tipo: 'tudo',
      ilimitado: true,
      inicio: null,
      fim: null,
      inicioKey: null,
      fimKey: null,
      dias: null,
      rotulo: 'Todo o histórico',
      descricaoIntervalo: 'Todos os registros armazenados'
    };
  }

  let inicio = hoje;
  let fim = hoje;
  let rotulo = 'Hoje';

  if (tipo === 'hoje') {
    inicio = hoje;
    fim = hoje;
    rotulo = 'Hoje';
  } else if (tipo === 'ontem') {
    inicio = somarDiasLocal(hoje, -1);
    fim = inicio;
    rotulo = 'Ontem';
  } else if (tipo === 'ultimos_7_dias') {
    inicio = somarDiasLocal(hoje, -6);
    fim = hoje;
    rotulo = 'Últimos 7 dias';
  } else if (tipo === 'ultimos_30_dias') {
    inicio = somarDiasLocal(hoje, -29);
    fim = hoje;
    rotulo = 'Últimos 30 dias';
  } else if (tipo === 'esta_semana') {
    // Semana iniciando na segunda-feira até hoje
    const diaSemana = hoje.getDay(); // 0 = domingo, 1 = segunda...
    const deslocamentoSegunda = diaSemana === 0 ? 6 : diaSemana - 1;
    inicio = somarDiasLocal(hoje, -deslocamentoSegunda);
    fim = hoje;
    rotulo = 'Esta semana';
  } else if (tipo === 'este_mes') {
    inicio = criarDataLocal(hoje.getFullYear(), hoje.getMonth() + 1, 1);
    fim = hoje;
    rotulo = 'Este mês';
  } else if (tipo === 'mes_anterior') {
    inicio = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1, 0, 0, 0, 0);
    fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0, 0, 0, 0, 0);
    rotulo = 'Mês anterior';
  } else if (tipo === 'personalizado') {
    const parsedIni = parseDataLocalYYYYMMDD(opcoes.dataInicio || '');
    const parsedFim = parseDataLocalYYYYMMDD(opcoes.dataFim || '');
    if (!parsedIni || !parsedFim) {
      return {
        valido: false,
        tipo: 'personalizado',
        ilimitado: false,
        erro: 'Selecione data inicial e data final válidas para o período personalizado.'
      };
    }
    if (parsedIni.getTime() > parsedFim.getTime()) {
      return {
        valido: false,
        tipo: 'personalizado',
        ilimitado: false,
        erro: 'A data inicial não pode ser posterior à data final.'
      };
    }
    inicio = parsedIni;
    fim = parsedFim;
    rotulo = 'Período personalizado';
  } else {
    return {
      valido: false,
      tipo,
      ilimitado: false,
      erro: 'Período selecionado inválido.'
    };
  }

  const inicioKey = formatarChaveDataLocal(inicio);
  const fimKey = formatarChaveDataLocal(fim);
  const dias = diferencaDiasInclusivos(inicio, fim);
  const descricaoIntervalo =
    inicioKey === fimKey
      ? formatarDataCompletaBR(inicioKey)
      : `${formatarDataCompletaBR(inicioKey)} a ${formatarDataCompletaBR(fimKey)} (${dias} dias)`;

  return {
    valido: true,
    tipo,
    ilimitado: false,
    inicio,
    fim,
    inicioKey,
    fimKey,
    dias,
    rotulo,
    descricaoIntervalo
  };
}

/**
 * Calcula o período imediatamente anterior para comparação coerente.
 * @param {Object} intervalo
 * @returns {Object | null}
 */
function obterPeriodoAnterior(intervalo) {
  if (!intervalo || !intervalo.valido || intervalo.ilimitado) {
    return null;
  }

  let inicioAnt;
  let fimAnt;
  let rotulo = 'Período anterior';
  let duracaoDiferente = false;

  if (intervalo.tipo === 'este_mes') {
    inicioAnt = new Date(
      intervalo.inicio.getFullYear(),
      intervalo.inicio.getMonth() - 1,
      1,
      0,
      0,
      0,
      0
    );
    fimAnt = new Date(
      intervalo.inicio.getFullYear(),
      intervalo.inicio.getMonth(),
      0,
      0,
      0,
      0,
      0
    );
    rotulo = 'Mês anterior completo';
  } else if (intervalo.tipo === 'mes_anterior') {
    inicioAnt = new Date(
      intervalo.inicio.getFullYear(),
      intervalo.inicio.getMonth() - 1,
      1,
      0,
      0,
      0,
      0
    );
    fimAnt = new Date(
      intervalo.inicio.getFullYear(),
      intervalo.inicio.getMonth(),
      0,
      0,
      0,
      0,
      0
    );
    rotulo = '2 meses atrás';
  } else {
    fimAnt = somarDiasLocal(intervalo.inicio, -1);
    inicioAnt = somarDiasLocal(intervalo.inicio, -intervalo.dias);
    if (intervalo.tipo === 'hoje') rotulo = 'Ontem';
    else if (intervalo.tipo === 'ontem') rotulo = 'Anteontem';
    else rotulo = `${intervalo.dias} dias anteriores`;
  }

  const diasAnt = diferencaDiasInclusivos(inicioAnt, fimAnt);
  if (diasAnt !== intervalo.dias) {
    duracaoDiferente = true;
  }

  const inicioKey = formatarChaveDataLocal(inicioAnt);
  const fimKey = formatarChaveDataLocal(fimAnt);

  return {
    valido: true,
    tipo: `${intervalo.tipo}_anterior`,
    inicio: inicioAnt,
    fim: fimAnt,
    inicioKey,
    fimKey,
    dias: diasAnt,
    duracaoDiferente,
    rotulo,
    descricaoIntervalo:
      inicioKey === fimKey
        ? formatarDataCompletaBR(inicioKey)
        : `${formatarDataCompletaBR(inicioKey)} a ${formatarDataCompletaBR(fimKey)} (${diasAnt} dias)`
  };
}

/**
 * Filtra corridas pelo intervalo (inclusive) ordenando da mais recente para a mais antiga,
 * sem alterar os registros originais.
 * @param {Array<Object>} corridas
 * @param {Object} intervalo
 * @returns {Array<Object>}
 */
function filtrarCorridasPorIntervalo(corridas, intervalo) {
  const lista = Array.isArray(corridas) ? corridas : [];
  if (!intervalo || !intervalo.valido) return [];

  const filtradas = intervalo.ilimitado
    ? [...lista]
    : lista.filter((c) => {
        const chave = obterChaveDataCorridaLocal(c);
        if (!chave) return false;
        return chave >= intervalo.inicioKey && chave <= intervalo.fimKey;
      });

  const resolverTimestampOrdenacao = (c) => {
    const ref = obterDataReferenciaCorrida(c) || c.dataHoraISO || '';
    if (typeof ref === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ref.trim())) {
      const d = parseDataLocalYYYYMMDD(ref.trim());
      return d ? d.getTime() : 0;
    }
    return new Date(ref || 0).getTime() || 0;
  };

  return filtradas.sort((a, b) => resolverTimestampOrdenacao(b) - resolverTimestampOrdenacao(a));
}

/* ==========================================================================
   AGREGAÇÃO FINANCEIRA E PRODUTIVIDADE (SEM DUPLA CONTAGEM)
   ========================================================================== */

/**
 * Agrega indicadores financeiros, operacionais e de produtividade para um conjunto
 * já filtrado de corridas. Nunca mistura corridas não concluídas no realizado.
 * @param {Array<Object>} corridas
 * @returns {Object}
 */
function agregarIndicadoresPeriodo(corridas) {
  const lista = Array.isArray(corridas) ? corridas : [];

  const concluidas = lista.filter((c) => c && c.status === 'concluida' && c.realizado);
  const aceitas = lista.filter((c) => c && c.status === 'aceita');
  const recusadas = lista.filter((c) => c && c.status === 'recusada');
  const canceladas = lista.filter((c) => c && c.status === 'cancelada');

  const toCents = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    const c = typeof paraCentavos === 'function' ? paraCentavos(n) : Math.round(n * 100);
    return c !== null ? c : 0;
  };
  const fromCents = (c) =>
    typeof deCentavos === 'function' ? deCentavos(c) : Number((c / 100).toFixed(2));

  let faturamentoBrutoCents = 0;
  let taxasPlataformasCents = 0;
  let faturamentoAposTaxasCents = 0;
  let despesasOperacionaisCents = 0;
  let custoCombustivelTotalCents = 0;
  let custoManutencaoTotalCents = 0;
  let custoPneusTotalCents = 0;
  let custoDepreciacaoTotalCents = 0;
  let custoFixoRateadoTotalCents = 0;
  let lucroLiquidoCents = 0;

  let distanciaTotalSum = 0;
  let tempoTotalMinSum = 0;
  let lucroComDistCents = 0;
  let custoComDistCents = 0;
  let lucroComTempoCents = 0;
  let brutoComTempoCents = 0;
  let qtdComDist = 0;
  let qtdComTempo = 0;

  concluidas.forEach((c) => {
    const r = c.realizado;
    const brutoC = toCents(r.valorRecebido);
    const taxaC = toCents(r.taxaDescontada);
    const recLiqC =
      r.receitaLiquida !== undefined && r.receitaLiquida !== null
        ? toCents(r.receitaLiquida)
        : brutoC - taxaC;
    const custoC = toCents(r.custoTotal);
    const lucroC =
      r.lucroLiquido !== undefined && r.lucroLiquido !== null
        ? toCents(r.lucroLiquido)
        : recLiqC - custoC;

    faturamentoBrutoCents += brutoC;
    taxasPlataformasCents += taxaC;
    faturamentoAposTaxasCents += recLiqC;
    despesasOperacionaisCents += custoC;
    lucroLiquidoCents += lucroC;

    custoCombustivelTotalCents += toCents(r.custoCombustivel);
    custoManutencaoTotalCents += toCents(r.custoManutencao);
    custoPneusTotalCents += toCents(r.custoPneus);
    custoDepreciacaoTotalCents += toCents(r.custoDepreciacao);
    custoFixoRateadoTotalCents += toCents(r.rateioCustoFixo);

    const dist = Number(r.distanciaPercorrida);
    if (Number.isFinite(dist) && dist > 0) {
      distanciaTotalSum += dist;
      lucroComDistCents += lucroC;
      custoComDistCents += custoC;
      qtdComDist += 1;
    }

    const tempo = Number(r.tempoUtilizadoMin);
    if (Number.isFinite(tempo) && tempo > 0) {
      tempoTotalMinSum += tempo;
      lucroComTempoCents += lucroC;
      brutoComTempoCents += brutoC;
      qtdComTempo += 1;
    }
  });

  const faturamentoBruto = fromCents(faturamentoBrutoCents);
  const taxasPlataformas = fromCents(taxasPlataformasCents);
  const faturamentoAposTaxas = fromCents(faturamentoAposTaxasCents);
  const despesasOperacionais = fromCents(despesasOperacionaisCents);
  const custoCombustivelTotal = fromCents(custoCombustivelTotalCents);
  const custoManutencaoTotal = fromCents(custoManutencaoTotalCents);
  const custoPneusTotal = fromCents(custoPneusTotalCents);
  const custoDepreciacaoTotal = fromCents(custoDepreciacaoTotalCents);
  const custoFixoRateadoTotal = fromCents(custoFixoRateadoTotalCents);
  const lucroLiquido = fromCents(lucroLiquidoCents);

  const totalCorridasConcluidas = concluidas.length;
  const distanciaTotalKm = qtdComDist > 0 ? Number(distanciaTotalSum.toFixed(2)) : null;
  const tempoTotalMin = qtdComTempo > 0 ? Number(tempoTotalMinSum.toFixed(2)) : null;
  const horasTrabalhadas = tempoTotalMin !== null ? tempoTotalMin / 60 : null;

  const ganhoLiquidoPorHora =
    horasTrabalhadas !== null && horasTrabalhadas > 0
      ? fromCents(lucroComTempoCents) / horasTrabalhadas
      : null;
  const faturamentoBrutoPorHora =
    horasTrabalhadas !== null && horasTrabalhadas > 0
      ? fromCents(brutoComTempoCents) / horasTrabalhadas
      : null;
  const ganhoLiquidoPorKm =
    distanciaTotalKm !== null && distanciaTotalKm > 0
      ? fromCents(lucroComDistCents) / distanciaTotalKm
      : null;
  const custoPorKm =
    distanciaTotalKm !== null && distanciaTotalKm > 0
      ? fromCents(custoComDistCents) / distanciaTotalKm
      : null;

  const mediaFaturamentoPorCorrida =
    totalCorridasConcluidas > 0 ? faturamentoBruto / totalCorridasConcluidas : null;
  const mediaLucroPorCorrida =
    totalCorridasConcluidas > 0 ? lucroLiquido / totalCorridasConcluidas : null;

  const receitaEstimadaEmAndamento = fromCents(
    aceitas.reduce((acc, c) => acc + toCents(c.estimativa && c.estimativa.receitaConsiderada), 0)
  );
  const lucroEstimadoEmAndamento = fromCents(
    aceitas.reduce((acc, c) => acc + toCents(c.estimativa && c.estimativa.lucroLiquido), 0)
  );
  const custosCancelamento = fromCents(
    canceladas.reduce((acc, c) => acc + toCents(c.cancelamento && c.cancelamento.custoCancelamento), 0)
  );

  // Fórmula documentada de taxa de aceitação: cancelamentos posteriores continuam contando como aceitação
  const decisoesAceitas = aceitas.length + concluidas.length + canceladas.length;
  const decisoesRecusadas = recusadas.length;
  const totalDecisoes = decisoesAceitas + decisoesRecusadas;
  const taxaAceitacao = totalDecisoes > 0 ? (decisoesAceitas / totalDecisoes) * 100 : 0;

  return {
    // Cards principais
    faturamentoBruto,
    taxasPlataformas,
    faturamentoAposTaxas,
    despesasOperacionais,
    custoCombustivelTotal,
    custoManutencaoTotal,
    custoPneusTotal,
    custoDepreciacaoTotal,
    custoFixoRateadoTotal,
    lucroLiquido,
    totalCorridasConcluidas,

    // Produtividade (null quando dado ausente ou denominador <= 0)
    ganhoLiquidoPorHora,
    faturamentoBrutoPorHora,
    ganhoLiquidoPorKm,
    custoPorKm,
    distanciaTotalKm,
    tempoTotalMin,
    horasTrabalhadas,
    mediaFaturamentoPorCorrida,
    mediaLucroPorCorrida,
    dadosParciaisTempo: totalCorridasConcluidas > 0 && qtdComTempo < totalCorridasConcluidas,
    dadosParciaisDistancia: totalCorridasConcluidas > 0 && qtdComDist < totalCorridasConcluidas,
    qtdComTempo,
    qtdComDist,

    // Compatibilidade com nomes da Etapa 1
    totalSimuladas: lista.length,
    qtdConcluidas: totalCorridasConcluidas,
    qtdAceitas: aceitas.length,
    qtdRecusadas: recusadas.length,
    qtdCanceladas: canceladas.length,
    faturamentoRealizado: faturamentoBruto,
    taxasRealizadas: taxasPlataformas,
    receitaLiquidaRealizada: faturamentoAposTaxas,
    custosRealizados: despesasOperacionais,
    lucroRealizado: lucroLiquido,
    distanciaRealizada: distanciaTotalKm || 0,
    tempoRealizadoMin: tempoTotalMin || 0,
    horasRealizadas: horasTrabalhadas || 0,
    receitaEstimadaEmAndamento,
    lucroEstimadoEmAndamento,
    custosCancelamento,
    decisoesAceitas,
    decisoesRecusadas,
    totalDecisoes,
    taxaAceitacao
  };
}

/* ==========================================================================
   COMPARAÇÃO DE PERÍODOS
   ========================================================================== */

/**
 * Compara o resumo do período atual com o período imediatamente anterior,
 * evitando percentuais enganosos quando a base anterior for zero ou sem dados.
 * @param {Object} resumoAtual
 * @param {Object} resumoAnterior
 * @param {Object} intervaloAtual
 * @param {Object | null} intervaloAnterior
 * @returns {Object}
 */
function calcularComparacaoPeriodos(
  resumoAtual,
  resumoAnterior,
  intervaloAtual,
  intervaloAnterior
) {
  if (!intervaloAnterior || !resumoAnterior) {
    return {
      aplicavel: false,
      motivo: 'Selecione um período com intervalo definido para comparar com o período anterior.'
    };
  }

  const temDadosAnterior = resumoAnterior.totalCorridasConcluidas > 0;
  const temDadosAtual = resumoAtual.totalCorridasConcluidas > 0;

  const compararMetrica = (atual, anterior) => {
    const dif = atual - anterior;
    if (!temDadosAnterior) {
      return {
        atual,
        anterior,
        diferenca: dif,
        variacaoPercentual: null,
        status: 'sem_dados_anterior',
        rotulo: 'Sem base anterior'
      };
    }
    if (anterior === 0) {
      if (atual === 0) {
        return {
          atual: 0,
          anterior: 0,
          diferenca: 0,
          variacaoPercentual: 0,
          status: 'zerado',
          rotulo: '0,0%'
        };
      }
      return {
        atual,
        anterior: 0,
        diferenca: dif,
        variacaoPercentual: null,
        status: 'base_zero',
        rotulo: 'Sem base % (anterior = 0)'
      };
    }
    const pct = ((atual - anterior) / Math.abs(anterior)) * 100;
    const sinal = pct > 0 ? '+' : '';
    return {
      atual,
      anterior,
      diferenca: dif,
      variacaoPercentual: pct,
      status: 'calculado',
      rotulo: `${sinal}${pct.toFixed(1).replace('.', ',')}%`
    };
  };

  let avisoDuracao = '';
  if (intervaloAnterior.duracaoDiferente) {
    avisoDuracao = `Atenção: ${intervaloAtual.rotulo} (${intervaloAtual.dias} dia${intervaloAtual.dias === 1 ? '' : 's'}) comparado a ${intervaloAnterior.rotulo.toLowerCase()} (${intervaloAnterior.dias} dias).`;
  }

  return {
    aplicavel: true,
    temDadosAtual,
    temDadosAnterior,
    rotuloAtual: intervaloAtual.rotulo,
    descricaoAtual: intervaloAtual.descricaoIntervalo,
    rotuloAnterior: intervaloAnterior.rotulo,
    descricaoAnterior: intervaloAnterior.descricaoIntervalo,
    duracaoDiferente: Boolean(intervaloAnterior.duracaoDiferente),
    avisoDuracao,
    faturamento: compararMetrica(resumoAtual.faturamentoBruto, resumoAnterior.faturamentoBruto),
    lucro: compararMetrica(resumoAtual.lucroLiquido, resumoAnterior.lucroLiquido),
    corridas: compararMetrica(
      resumoAtual.totalCorridasConcluidas,
      resumoAnterior.totalCorridasConcluidas
    ),
    despesas: compararMetrica(
      resumoAtual.despesasOperacionais,
      resumoAnterior.despesasOperacionais
    )
  };
}

/* ==========================================================================
   METAS FINANCEIRAS (FATURAMENTO x LUCRO LÍQUIDO)
   ========================================================================== */

/**
 * Avalia o progresso das metas diárias de faturamento e lucro líquido
 * de forma independente e compatível com qualquer período selecionado.
 * @param {Object} resumoAtual
 * @param {Object} metasConfig
 * @param {Object} intervalo
 * @returns {Object}
 */
function calcularProgressoMetas(resumoAtual, metasConfig, intervalo) {
  const cfg =
    metasConfig && typeof metasConfig === 'object'
      ? metasConfig
      : {
          metaDiariaFaturamento: { ativa: true, valor: 250 },
          metaDiariaLucro: { ativa: true, valor: 150 }
        };

  const diasMultiplicador =
    intervalo && !intervalo.ilimitado && Number.isFinite(intervalo.dias) && intervalo.dias > 0
      ? intervalo.dias
      : 1;

  const avaliar = (metaObj, realizado, tipoIndicador) => {
    const ativa = metaObj ? Boolean(metaObj.ativa) : false;
    const valorDiario = metaObj && Number.isFinite(Number(metaObj.valor)) ? Number(metaObj.valor) : 0;

    if (!ativa) {
      return {
        tipoIndicador,
        ativa: false,
        status: 'desativada',
        valorDiario,
        valorAlvoPeriodo: null,
        realizado,
        restante: null,
        percentual: null,
        percentualBarra: 0,
        atingida: false,
        aviso: 'Meta desativada.'
      };
    }

    if (valorDiario <= 0) {
      return {
        tipoIndicador,
        ativa: true,
        status: 'valor_zero',
        valorDiario: 0,
        valorAlvoPeriodo: 0,
        realizado,
        restante: null,
        percentual: null,
        percentualBarra: 0,
        atingida: false,
        aviso: 'Informe uma meta diária maior que zero para acompanhar o progresso.'
      };
    }

    const valorAlvoPeriodo = Number((valorDiario * diasMultiplicador).toFixed(2));
    const atingida = realizado >= valorAlvoPeriodo;
    const restante = Math.max(0, Number((valorAlvoPeriodo - realizado).toFixed(2)));
    const percentual =
      realizado <= 0 ? 0 : Number(((realizado / valorAlvoPeriodo) * 100).toFixed(1));
    const percentualBarra = Math.min(100, Math.max(0, percentual));

    return {
      tipoIndicador,
      ativa: true,
      status: atingida ? 'atingida' : 'pendente',
      valorDiario,
      valorAlvoPeriodo,
      realizado,
      restante,
      percentual,
      percentualBarra,
      atingida,
      aviso: ''
    };
  };

  return {
    diasMultiplicador,
    escalaPeriodoIlimitado: Boolean(intervalo && intervalo.ilimitado),
    faturamento: avaliar(
      cfg.metaDiariaFaturamento,
      resumoAtual.faturamentoBruto,
      'Faturamento Bruto'
    ),
    lucro: avaliar(
      cfg.metaDiariaLucro,
      resumoAtual.lucroLiquido,
      'Lucro Líquido'
    )
  };
}

/* ==========================================================================
   DESEMPENHO POR PLATAFORMA (ORDENADO POR RENTABILIDADE LÍQUIDA)
   ========================================================================== */

/**
 * Agrega desempenho individual por plataforma usando exclusivamente corridas concluídas.
 * Corridas sem plataforma aparecem agrupadas em "Sem identificação".
 * @param {Array<Object>} corridas
 * @returns {Array<Object>}
 */
function agregarDesempenhoPorPlataforma(corridas) {
  const lista = Array.isArray(corridas) ? corridas : [];
  const concluidas = lista.filter((c) => c && c.status === 'concluida' && c.realizado);
  const mapa = new Map();

  concluidas.forEach((c) => {
    const nomeBruto = typeof c.plataforma === 'string' ? c.plataforma.trim() : '';
    const semIdentificacao = !nomeBruto;
    const chave = semIdentificacao ? 'Sem identificação' : nomeBruto;

    if (!mapa.has(chave)) {
      mapa.set(chave, {
        plataforma: chave,
        semIdentificacao,
        qtdConcluidas: 0,
        faturamentoBruto: 0,
        taxas: 0,
        faturamentoAposTaxas: 0,
        despesasOperacionais: 0,
        lucroLiquido: 0,
        distanciaSum: 0,
        tempoSum: 0,
        lucroComDist: 0,
        lucroComTempo: 0,
        qtdComDist: 0,
        qtdComTempo: 0
      });
    }

    const grupo = mapa.get(chave);
    const toC = (v) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return 0;
      const c = typeof paraCentavos === 'function' ? paraCentavos(n) : Math.round(n * 100);
      return c !== null ? c : 0;
    };
    const r = c.realizado;
    const brutoC = toC(r.valorRecebido);
    const taxaC = toC(r.taxaDescontada);
    const recLiqC =
      r.receitaLiquida !== undefined && r.receitaLiquida !== null
        ? toC(r.receitaLiquida)
        : brutoC - taxaC;
    const custoC = toC(r.custoTotal);
    const lucroC =
      r.lucroLiquido !== undefined && r.lucroLiquido !== null
        ? toC(r.lucroLiquido)
        : recLiqC - custoC;

    grupo.qtdConcluidas += 1;
    grupo.faturamentoBruto += brutoC;
    grupo.taxas += taxaC;
    grupo.faturamentoAposTaxas += recLiqC;
    grupo.despesasOperacionais += custoC;
    grupo.lucroLiquido += lucroC;

    const dist = Number(r.distanciaPercorrida);
    if (Number.isFinite(dist) && dist > 0) {
      grupo.distanciaSum += dist;
      grupo.lucroComDist += lucroC;
      grupo.qtdComDist += 1;
    }

    const tempo = Number(r.tempoUtilizadoMin);
    if (Number.isFinite(tempo) && tempo > 0) {
      grupo.tempoSum += tempo;
      grupo.lucroComTempo += lucroC;
      grupo.qtdComTempo += 1;
    }
  });

  const fromC = (c) => (typeof deCentavos === 'function' ? deCentavos(c) : Number((c / 100).toFixed(2)));
  const resultado = Array.from(mapa.values()).map((g) => {
    const horas = g.qtdComTempo > 0 ? g.tempoSum / 60 : null;
    const dist = g.qtdComDist > 0 ? Number(g.distanciaSum.toFixed(2)) : null;
    return {
      plataforma: g.plataforma,
      semIdentificacao: g.semIdentificacao,
      qtdConcluidas: g.qtdConcluidas,
      faturamentoBruto: fromC(g.faturamentoBruto),
      taxas: fromC(g.taxas),
      faturamentoAposTaxas: fromC(g.faturamentoAposTaxas),
      despesasOperacionais: fromC(g.despesasOperacionais),
      lucroLiquido: fromC(g.lucroLiquido),
      distanciaKm: dist,
      tempoMin: g.qtdComTempo > 0 ? Number(g.tempoSum.toFixed(2)) : null,
      ganhoLiquidoPorHora: horas && horas > 0 ? fromC(g.lucroComTempo) / horas : null,
      ganhoLiquidoPorKm: dist && dist > 0 ? fromC(g.lucroComDist) / dist : null
    };
  });

  // Ordenação principal por rentabilidade líquida (lucro líquido decrescente)
  return resultado.sort((a, b) => {
    if (b.lucroLiquido !== a.lucroLiquido) return b.lucroLiquido - a.lucroLiquido;
    const hA = a.ganhoLiquidoPorHora ?? -Infinity;
    const hB = b.ganhoLiquidoPorHora ?? -Infinity;
    if (hB !== hA) return hB - hA;
    return b.faturamentoBruto - a.faturamentoBruto;
  });
}

/* ==========================================================================
   AGRUPAMENTO TEMPORAL PARA GRÁFICOS NATIVOS (SEM DADOS FICTÍCIOS)
   ========================================================================== */

/**
 * Agrupa corridas concluídas por dia, semana ou mês preservando a soma exata dos totais.
 * @param {Array<Object>} corridas
 * @param {Object} intervalo
 * @returns {{ granularidade: 'dia' | 'semana' | 'mes', pontos: Array<Object> }}
 */
function agruparSerieTemporal(corridas, intervalo) {
  const lista = Array.isArray(corridas) ? corridas : [];
  const concluidas = lista.filter((c) => c && c.status === 'concluida' && c.realizado);

  let granularidade = 'dia';
  if (!intervalo || intervalo.ilimitado || intervalo.dias > 120) {
    granularidade = 'mes';
  } else if (intervalo.dias > 31) {
    granularidade = 'semana';
  }

  if (concluidas.length === 0) {
    return { granularidade, pontos: [] };
  }

  const obterChaveERotulo = (chaveDia) => {
    if (granularidade === 'mes') {
      const ym = chaveDia.slice(0, 7);
      return {
        chave: ym,
        rotulo: `${ym.slice(5, 7)}/${ym.slice(2, 4)}`
      };
    }
    if (granularidade === 'semana') {
      const dt = parseDataLocalYYYYMMDD(chaveDia);
      if (!dt) return { chave: chaveDia, rotulo: chaveDia };
      const dow = dt.getDay();
      const seg = somarDiasLocal(dt, -(dow === 0 ? 6 : dow - 1));
      const chaveSeg = formatarChaveDataLocal(seg);
      return {
        chave: chaveSeg,
        rotulo: `Sem ${formatarDataCurtaBR(chaveSeg)}`
      };
    }
    return {
      chave: chaveDia,
      rotulo: formatarDataCurtaBR(chaveDia)
    };
  };

  const buckets = new Map();

  // Em janelas diárias curtas (<= 31 dias), pré-cria os dias do intervalo para preservar continuidade temporal
  if (
    granularidade === 'dia' &&
    intervalo &&
    !intervalo.ilimitado &&
    intervalo.inicio &&
    intervalo.dias <= 31
  ) {
    for (let i = 0; i < intervalo.dias; i += 1) {
      const d = somarDiasLocal(intervalo.inicio, i);
      const chave = formatarChaveDataLocal(d);
      buckets.set(chave, {
        chave,
        rotulo: formatarDataCurtaBR(chave),
        faturamentoBruto: 0,
        taxas: 0,
        despesasOperacionais: 0,
        lucroLiquido: 0,
        qtdConcluidas: 0
      });
    }
  }

  concluidas.forEach((c) => {
    const chaveDia = obterChaveDataCorridaLocal(c);
    if (!chaveDia) return;
    const { chave, rotulo } = obterChaveERotulo(chaveDia);

    if (!buckets.has(chave)) {
      buckets.set(chave, {
        chave,
        rotulo,
        faturamentoBruto: 0,
        taxas: 0,
        despesasOperacionais: 0,
        lucroLiquido: 0,
        qtdConcluidas: 0
      });
    }

    const b = buckets.get(chave);
    const toC = (v) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return 0;
      const c = typeof paraCentavos === 'function' ? paraCentavos(n) : Math.round(n * 100);
      return c !== null ? c : 0;
    };
    const r = c.realizado;
    const brutoC = toC(r.valorRecebido);
    const taxaC = toC(r.taxaDescontada);
    const custoC = toC(r.custoTotal);
    const lucroC =
      r.lucroLiquido !== undefined && r.lucroLiquido !== null
        ? toC(r.lucroLiquido)
        : brutoC - taxaC - custoC;

    b.faturamentoBruto += brutoC;
    b.taxas += taxaC;
    b.despesasOperacionais += custoC;
    b.lucroLiquido += lucroC;
    b.qtdConcluidas += 1;
  });

  const fromC = (c) => (typeof deCentavos === 'function' ? deCentavos(c) : Number((c / 100).toFixed(2)));
  const pontos = Array.from(buckets.values())
    .sort((a, b) => a.chave.localeCompare(b.chave))
    .map((b) => ({
      ...b,
      faturamentoBruto: fromC(b.faturamentoBruto),
      taxas: fromC(b.taxas),
      despesasOperacionais: fromC(b.despesasOperacionais),
      lucroLiquido: fromC(b.lucroLiquido)
    }));

  return { granularidade, pontos };
}

/* ==========================================================================
   CONSTRUTOR CENTRAL DO DASHBOARD FINANCEIRO
   ========================================================================== */

/**
 * Monta o pacote completo de dados do Dashboard Financeiro reutilizando os registros
 * persistidos e o contexto do motor financeiro/rateio sem mutar os originais.
 * @param {Array<Object>} todasCorridas
 * @param {Object} [opcoes]
 * @returns {Object}
 */
function construirDadosDashboard(todasCorridas, opcoes = {}) {
  const corridas = Array.isArray(todasCorridas) ? todasCorridas : [];
  const intervalo = obterIntervaloPeriodo(opcoes.periodo || 'hoje', {
    referencia: opcoes.referencia,
    dataInicio: opcoes.dataInicio,
    dataFim: opcoes.dataFim
  });

  if (!intervalo.valido) {
    return {
      valido: false,
      erro: intervalo.erro,
      intervalo,
      corridasPeriodo: [],
      resumo: agregarIndicadoresPeriodo([]),
      comparacao: { aplicavel: false, motivo: intervalo.erro },
      metas: null,
      plataformas: [],
      serie: { granularidade: 'dia', pontos: [] },
      custosFixosContexto: null
    };
  }

  const corridasPeriodo = filtrarCorridasPorIntervalo(corridas, intervalo);
  const resumo = agregarIndicadoresPeriodo(corridasPeriodo);

  const intervaloAnterior = obterPeriodoAnterior(intervalo);
  const corridasAnterior = intervaloAnterior
    ? filtrarCorridasPorIntervalo(corridas, intervaloAnterior)
    : [];
  const resumoAnterior = intervaloAnterior
    ? agregarIndicadoresPeriodo(corridasAnterior)
    : null;

  const comparacao = calcularComparacaoPeriodos(
    resumo,
    resumoAnterior,
    intervalo,
    intervaloAnterior
  );

  const metasConfig =
    opcoes.metasConfig ||
    (typeof carregarMetasFinanceiras === 'function' ? carregarMetasFinanceiras() : null);
  const metas = calcularProgressoMetas(resumo, metasConfig, intervalo);

  const plataformas = agregarDesempenhoPorPlataforma(corridasPeriodo);
  const serie = agruparSerieTemporal(corridasPeriodo, intervalo);

  let custosFixosContexto = null;
  if (typeof calcularRateioCustosFixos === 'function') {
    const rateio = calcularRateioCustosFixos(
      opcoes.despesasFixas,
      opcoes.configRateio,
      opcoes.configVeiculo
    );
    const custosKm =
      typeof calcularCustosPorKm === 'function'
        ? calcularCustosPorKm(opcoes.configVeiculo || (typeof carregarConfigVeiculo === 'function' ? carregarConfigVeiculo() : {}), {
            despesasFixas: opcoes.despesasFixas,
            configRateio: opcoes.configRateio
          })
        : null;
    custosFixosContexto = {
      rateio,
      custosKm
    };
  }

  return {
    valido: true,
    erro: '',
    intervalo,
    intervaloAnterior,
    corridasPeriodo,
    resumo,
    resumoAnterior,
    comparacao,
    metas,
    plataformas,
    serie,
    custosFixosContexto
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PERIODOS_DASHBOARD,
    criarDataLocal,
    formatarChaveDataLocal,
    parseDataLocalYYYYMMDD,
    somarDiasLocal,
    diferencaDiasInclusivos,
    formatarDataCurtaBR,
    formatarDataCompletaBR,
    obterDataReferenciaCorrida,
    obterChaveDataCorridaLocal,
    obterIntervaloPeriodo,
    obterPeriodoAnterior,
    filtrarCorridasPorIntervalo,
    agregarIndicadoresPeriodo,
    calcularComparacaoPeriodos,
    calcularProgressoMetas,
    agregarDesempenhoPorPlataforma,
    agruparSerieTemporal,
    construirDadosDashboard
  };
}
