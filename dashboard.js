/* ==========================================================================
   DASHBOARD.JS — DASHBOARD FINANCEIRO, CICLO DE VIDA DAS CORRIDAS E CSV
   ========================================================================== */

let filtroPeriodoAtual = 'hoje'; // 'hoje' | 'ontem' | 'ultimos_7_dias' | 'ultimos_30_dias' | 'esta_semana' | 'este_mes' | 'mes_anterior' | 'personalizado' | 'tudo'
let dataInicioPersonalizada = '';
let dataFimPersonalizada = '';
let filtroStatusAtual = 'todas'; // 'todas' | 'concluida' | 'aceita' | 'recusada' | 'cancelada'
let corridaIdEmModal = null;

/**
 * Retorna a chave de data local YYYY-MM-DD de uma string ISO.
 * @param {string} isoString
 * @returns {string}
 */
function obterDataLocalYYYYMMDD(isoString) {
  if (typeof formatarChaveDataLocal === 'function') {
    const dt = isoString ? new Date(isoString) : new Date();
    return formatarChaveDataLocal(dt);
  }
  const data = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(data.getTime())) return '';
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Calcula indicadores financeiros realizados (EXCLUSIVO de corridas concluídas),
 * estimados em andamento (aceitas) e taxa de aceitação documentada.
 * @param {Array<Object>} corridas
 * @returns {Object}
 */
function calcularIndicadoresDashboard(corridas) {
  if (typeof agregarIndicadoresPeriodo === 'function') {
    return agregarIndicadoresPeriodo(corridas);
  }

  const lista = Array.isArray(corridas) ? corridas : [];
  const concluidas = lista.filter((c) => c.status === 'concluida' && c.realizado);
  const aceitas = lista.filter((c) => c.status === 'aceita');
  const recusadas = lista.filter((c) => c.status === 'recusada');
  const canceladas = lista.filter((c) => c.status === 'cancelada');

  const faturamentoRealizado = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.valorRecebido) || 0),
    0
  );
  const taxasRealizadas = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.taxaDescontada) || 0),
    0
  );
  const receitaLiquidaRealizada = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.receitaLiquida) || 0),
    0
  );
  const custosRealizados = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.custoTotal) || 0),
    0
  );
  const lucroRealizado = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.lucroLiquido) || 0),
    0
  );
  const distanciaRealizada = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.distanciaPercorrida) || 0),
    0
  );
  const tempoRealizadoMin = concluidas.reduce(
    (acc, c) => acc + (Number(c.realizado.tempoUtilizadoMin) || 0),
    0
  );
  const horasRealizadas = tempoRealizadoMin / 60;
  const receitaEstimadaEmAndamento = aceitas.reduce(
    (acc, c) => acc + (Number(c.estimativa && c.estimativa.receitaConsiderada) || 0),
    0
  );
  const lucroEstimadoEmAndamento = aceitas.reduce(
    (acc, c) => acc + (Number(c.estimativa && c.estimativa.lucroLiquido) || 0),
    0
  );
  const custosCancelamento = canceladas.reduce(
    (acc, c) => acc + (Number(c.cancelamento && c.cancelamento.custoCancelamento) || 0),
    0
  );
  const decisoesAceitas = aceitas.length + concluidas.length + canceladas.length;
  const decisoesRecusadas = recusadas.length;
  const totalDecisoes = decisoesAceitas + decisoesRecusadas;
  const taxaAceitacao = totalDecisoes > 0 ? (decisoesAceitas / totalDecisoes) * 100 : 0;

  return {
    totalSimuladas: lista.length,
    qtdConcluidas: concluidas.length,
    qtdAceitas: aceitas.length,
    qtdRecusadas: recusadas.length,
    qtdCanceladas: canceladas.length,
    faturamentoRealizado,
    taxasRealizadas,
    receitaLiquidaRealizada,
    custosRealizados,
    lucroRealizado,
    distanciaRealizada,
    tempoRealizadoMin,
    horasRealizadas,
    receitaEstimadaEmAndamento,
    lucroEstimadoEmAndamento,
    custosCancelamento,
    decisoesAceitas,
    decisoesRecusadas,
    totalDecisoes,
    taxaAceitacao
  };
}

/**
 * Conclui uma corrida aceita/em andamento com dados reais e recalcula custos/lucro.
 * @param {string} id
 * @param {Object} dadosReais
 * @param {Object} [opcoes]
 * @returns {{ ok: boolean, corrida?: Object, erros?: Array<string>, erro?: string }}
 */
function concluirCorrida(id, dadosReais, opcoes = {}) {
  const corridas = carregarCorridas();
  const alvo = corridas.find((c) => c.id === id);
  if (!alvo) {
    return { ok: false, erro: 'Corrida não encontrada no histórico.' };
  }
  if (alvo.status !== 'aceita') {
    return {
      ok: false,
      erro: 'Somente corridas aceitas / em andamento podem ser concluídas.'
    };
  }

  const config =
    opcoes.configVeiculo ||
    (typeof carregarConfigVeiculo === 'function' ? carregarConfigVeiculo() : {});
  const calc = calcularResultadoRealizado(dadosReais, config, opcoes);
  if (!calc.valido) {
    return { ok: false, erros: calc.erros, erro: calc.erros[0] };
  }

  const agoraISO = new Date().toISOString();
  const observacoes = String((dadosReais && dadosReais.observacoes) || '').trim();

  const resAtualizar = atualizarCorridaStorage(id, (corrida) => ({
    ...corrida,
    status: 'concluida',
    pendenteConfirmacao: false,
    atualizadoEmISO: agoraISO,
    realizado: {
      concluidaEmISO: agoraISO,
      valorRecebido: calc.valorRecebido,
      taxaDescontada: calc.taxaDescontada,
      receitaLiquida: calc.receitaLiquida,
      distanciaPercorrida: calc.distanciaPercorrida,
      tempoUtilizadoMin: calc.tempoUtilizadoMin,
      custoCombustivel: calc.custoCombustivel,
      custoManutencao: calc.custoManutencao,
      custoPneus: calc.custoPneus,
      custoDepreciacao: calc.custoDepreciacao || 0,
      rateioCustoFixo: calc.rateioCustoFixo,
      modeloRateio: calc.modeloRateio,
      custoTotal: calc.custoTotal,
      lucroLiquido: calc.lucroLiquido,
      margemPercentual: calc.margemPercentual ?? null,
      liquidoKm: calc.liquidoKm,
      ganhoHora: calc.ganhoHora,
      parametrosSnapshot: calc.parametrosSnapshot || null,
      classificacaoContabil: calc.classificacaoContabil || null,
      observacoes
    }
  }));

  if (resAtualizar && resAtualizar.ok && resAtualizar.corrida && typeof sincronizarCorridaConcluidaNoCaixa === 'function') {
    sincronizarCorridaConcluidaNoCaixa(resAtualizar.corrida);
  }
  return resAtualizar;
}

/**
 * Cancela uma corrida aceita/em andamento, sem contabilizar receita realizada.
 * @param {string} id
 * @param {Object} [dadosCancelamento]
 * @returns {{ ok: boolean, corrida?: Object, erro?: string }}
 */
function cancelarCorrida(id, dadosCancelamento = {}) {
  const corridas = carregarCorridas();
  const alvo = corridas.find((c) => c.id === id);
  if (!alvo) {
    return { ok: false, erro: 'Corrida não encontrada no histórico.' };
  }
  if (alvo.status !== 'aceita') {
    return {
      ok: false,
      erro: 'Somente corridas aceitas / em andamento podem ser canceladas.'
    };
  }

  const rawCusto =
    dadosCancelamento.custoCancelamento === undefined ||
      String(dadosCancelamento.custoCancelamento).trim() === ''
      ? 0
      : dadosCancelamento.custoCancelamento;

  const pCusto =
    typeof parseNumeroBR === 'function'
      ? parseNumeroBR(rawCusto)
      : { valido: Number.isFinite(Number(rawCusto)), vazio: false, valor: Number(rawCusto) };

  if (!pCusto.valido || pCusto.valor === null || pCusto.valor < 0) {
    return {
      ok: false,
      erro: 'Informe um custo de cancelamento válido (>= 0).'
    };
  }

  const agoraISO = new Date().toISOString();
  const motivo = String(dadosCancelamento.motivo || '').trim();
  const custoCancelamento = Number(pCusto.valor.toFixed(2));

  return atualizarCorridaStorage(id, (corrida) => ({
    ...corrida,
    status: 'cancelada',
    pendenteConfirmacao: false,
    atualizadoEmISO: agoraISO,
    cancelamento: {
      canceladaEmISO: agoraISO,
      custoCancelamento,
      motivo
    }
  }));
}

/* ==========================================================================
   FILTROS DE PERÍODO E STATUS
   ========================================================================== */

/**
 * Alterna o filtro de período do Dashboard Financeiro.
 * @param {string} periodo
 */
function alterarFiltroPeriodo(periodo) {
  filtroPeriodoAtual = periodo || 'hoje';

  if (filtroPeriodoAtual === 'personalizado' && (!dataInicioPersonalizada || !dataFimPersonalizada)) {
    const hojeKey = obterDataLocalYYYYMMDD(new Date().toISOString());
    if (!dataFimPersonalizada) dataFimPersonalizada = hojeKey;
    if (!dataInicioPersonalizada) {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      dataInicioPersonalizada = obterDataLocalYYYYMMDD(d.toISOString());
    }
    const elIni = document.getElementById('filtro-data-inicio');
    const elFim = document.getElementById('filtro-data-fim');
    if (elIni && !elIni.value) elIni.value = dataInicioPersonalizada;
    if (elFim && !elFim.value) elFim.value = dataFimPersonalizada;
  }

  document.querySelectorAll('[data-filtro-periodo]').forEach((btn) => {
    const ativo = btn.getAttribute('data-filtro-periodo') === filtroPeriodoAtual;
    btn.classList.remove('chip-plataforma-ativo', 'chip-plataforma-inativo');
    btn.classList.add(ativo ? 'chip-plataforma-ativo' : 'chip-plataforma-inativo');
    btn.setAttribute('aria-pressed', ativo ? 'true' : 'false');
  });

  const boxPers = document.getElementById('dash-periodo-personalizado');
  if (boxPers) {
    boxPers.classList.toggle('hidden', filtroPeriodoAtual !== 'personalizado');
  }

  renderizarDashboard();
}

/**
 * Atualiza as datas do período personalizado e re-renderiza o dashboard.
 */
function atualizarPeriodoPersonalizado() {
  const elIni = document.getElementById('filtro-data-inicio');
  const elFim = document.getElementById('filtro-data-fim');
  dataInicioPersonalizada = (elIni && elIni.value) || '';
  dataFimPersonalizada = (elFim && elFim.value) || '';
  filtroPeriodoAtual = 'personalizado';
  renderizarDashboard();
}

/**
 * Alterna o filtro visual por estado das corridas na lista do histórico.
 * Não altera os indicadores financeiros realizados do período.
 * @param {'todas' | 'concluida' | 'aceita' | 'recusada' | 'cancelada'} status
 */
function alterarFiltroStatus(status) {
  filtroStatusAtual = status;
  document.querySelectorAll('[data-filtro-status]').forEach((btn) => {
    const ativo = btn.getAttribute('data-filtro-status') === status;
    btn.classList.remove('chip-plataforma-ativo', 'chip-plataforma-inativo');
    btn.classList.add(ativo ? 'chip-plataforma-ativo' : 'chip-plataforma-inativo');
  });
  renderizarDashboard();
}

/**
 * Filtra as corridas pelo período selecionado e ordena da mais recente para a mais antiga.
 * @returns {Array<Object>}
 */
function obterCorridasFiltradas() {
  const todas = carregarCorridas();
  if (
    typeof obterIntervaloPeriodo === 'function' &&
    typeof filtrarCorridasPorIntervalo === 'function'
  ) {
    const intervalo = obterIntervaloPeriodo(filtroPeriodoAtual, {
      dataInicio: dataInicioPersonalizada,
      dataFim: dataFimPersonalizada
    });
    if (!intervalo.valido) return [];
    return filtrarCorridasPorIntervalo(todas, intervalo);
  }

  const ordenadas = [...todas].sort(
    (a, b) => new Date(b.dataHoraISO).getTime() - new Date(a.dataHoraISO).getTime()
  );
  if (filtroPeriodoAtual === 'hoje') {
    const hojeStr = obterDataLocalYYYYMMDD(new Date().toISOString());
    return ordenadas.filter((c) => obterDataLocalYYYYMMDD(c.dataHoraISO) === hojeStr);
  }
  return ordenadas;
}

/* ==========================================================================
   METAS FINANCEIRAS INTERATIVAS
   ========================================================================== */

/**
 * Alterna visibilidade do formulário de edição das metas financeiras.
 */
function alternarPainelMetas() {
  const painel = document.getElementById('form-metas-financeiras');
  if (!painel) return;
  const oculto = painel.classList.toggle('hidden');
  if (!oculto) {
    preencherFormularioMetas();
  }
}

/**
 * Preenche o formulário de metas diárias com os valores salvos.
 */
function preencherFormularioMetas() {
  if (typeof carregarMetasFinanceiras !== 'function') return;
  const metas = carregarMetasFinanceiras();
  const elFatAtiva = document.getElementById('MetaFaturamentoAtiva');
  const elFatValor = document.getElementById('MetaFaturamentoValor');
  const elLucAtiva = document.getElementById('MetaLucroAtivo');
  const elLucValor = document.getElementById('MetaLucroValor');

  if (elFatAtiva) elFatAtiva.checked = Boolean(metas.metaDiariaFaturamento.ativa);
  if (elFatValor && document.activeElement !== elFatValor) {
    elFatValor.value = String(metas.metaDiariaFaturamento.valor).replace('.', ',');
  }
  if (elLucAtiva) elLucAtiva.checked = Boolean(metas.metaDiariaLucro.ativa);
  if (elLucValor && document.activeElement !== elLucValor) {
    elLucValor.value = String(metas.metaDiariaLucro.valor).replace('.', ',');
  }
}

/**
 * Salva as metas financeiras diárias editadas pelo motorista.
 * @param {SubmitEvent} evento
 */
function salvarFormularioMetas(evento) {
  evento.preventDefault();
  if (typeof salvarMetasFinanceiras !== 'function') return;

  const lerVal = (id) =>
    typeof parseNumeroBR === 'function'
      ? parseNumeroBR(document.getElementById(id)?.value || '')
      : { valido: true, vazio: false, valor: Number(document.getElementById(id)?.value) };

  const fatAtiva = Boolean(document.getElementById('MetaFaturamentoAtiva')?.checked);
  const lucAtiva = Boolean(document.getElementById('MetaLucroAtivo')?.checked);
  const pFat = lerVal('MetaFaturamentoValor');
  const pLuc = lerVal('MetaLucroValor');

  if (!pFat.valido || pFat.vazio || pFat.valor === null || pFat.valor < 0) {
    mostrarSnackBar('Informe um valor válido (>= 0) para a meta de faturamento.');
    return;
  }
  if (!pLuc.valido || pLuc.vazio || pLuc.valor === null || pLuc.valor < 0) {
    mostrarSnackBar('Informe um valor válido (>= 0) para a meta de lucro líquido.');
    return;
  }

  const res = salvarMetasFinanceiras({
    metaDiariaFaturamento: { ativa: fatAtiva, valor: Number(pFat.valor.toFixed(2)) },
    metaDiariaLucro: { ativa: lucAtiva, valor: Number(pLuc.valor.toFixed(2)) }
  });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível salvar as metas financeiras.');
    return;
  }

  document.getElementById('form-metas-financeiras')?.classList.add('hidden');
  renderizarDashboard();
  mostrarSnackBar('Metas financeiras salvas e atualizadas!');
}

/* ==========================================================================
   GRÁFICOS NATIVOS EM SVG (ZERO BIBLIOTECA EXTERNA)
   ========================================================================== */

/**
 * Renderiza estado vazio padronizado para os gráficos quando não há dados reais.
 * @param {string} mensagem
 * @returns {string}
 */
function renderizarEstadoVazioGrafico(mensagem) {
  return `
    <div class="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center text-xs text-slate-500">
      ${escaparHTML(mensagem)}
    </div>
  `;
}

/**
 * Gráfico 1: Evolução do Faturamento Bruto ao longo do período (SVG nativo).
 * @param {{ granularidade: string, pontos: Array<Object> }} serie
 * @returns {string}
 */
function renderizarGraficoFaturamentoSVG(serie) {
  const pontos = serie && Array.isArray(serie.pontos) ? serie.pontos : [];
  if (pontos.length === 0 || pontos.every((p) => p.qtdConcluidas === 0)) {
    return renderizarEstadoVazioGrafico('Sem corridas concluídas no período para exibir o faturamento.');
  }

  const W = 360;
  const H = 175;
  const padL = 48;
  const padR = 14;
  const padT = 22;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxVal = Math.max(1, ...pontos.map((p) => p.faturamentoBruto));

  let conteudoPlot = '';
  if (pontos.length <= 12) {
    const step = plotW / pontos.length;
    const barW = Math.min(34, Math.max(8, step * 0.58));
    pontos.forEach((p, idx) => {
      const h = (p.faturamentoBruto / maxVal) * plotH;
      const x = padL + idx * step + (step - barW) / 2;
      const y = padT + plotH - h;
      conteudoPlot += `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, h).toFixed(1)}" rx="4" fill="#0A2623" />
        <text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(12, y - 4).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0A2623">
          ${p.faturamentoBruto > 0 ? escaparHTML(formatarNumero(p.faturamentoBruto, 0)) : ''}
        </text>
      `;
    });
  } else {
    const coords = pontos.map((p, idx) => {
      const x = padL + (pontos.length === 1 ? plotW / 2 : (idx / (pontos.length - 1)) * plotW);
      const y = padT + plotH - (p.faturamentoBruto / maxVal) * plotH;
      return { x, y, p };
    });
    const dLinha = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const dArea = `${dLinha} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    conteudoPlot += `<path d="${dArea}" fill="#3CE393" fill-opacity="0.22" />`;
    conteudoPlot += `<path d="${dLinha}" fill="none" stroke="#0A2623" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
    coords.forEach((c) => {
      if (c.p.qtdConcluidas > 0) {
        conteudoPlot += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3" fill="#0A2623" />`;
      }
    });
  }

  // Rótulos do eixo X (primeiro, meio e último quando muitos pontos)
  const indicesX =
    pontos.length <= 6
      ? pontos.map((_, i) => i)
      : [0, Math.floor((pontos.length - 1) / 2), pontos.length - 1];
  const labelsX = indicesX
    .map((idx) => {
      const x =
        pontos.length <= 12
          ? padL + idx * (plotW / pontos.length) + plotW / pontos.length / 2
          : padL + (pontos.length === 1 ? plotW / 2 : (idx / (pontos.length - 1)) * plotW);
      return `<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="9" fill="#64748B">${escaparHTML(pontos[idx].rotulo)}</text>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Evolução do faturamento bruto no período">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#CBD5E1" stroke-width="1" />
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#CBD5E1" stroke-width="1" />
      <text x="${padL - 5}" y="${padT + 6}" text-anchor="end" font-size="8.5" fill="#64748B">${escaparHTML(formatarMoeda(maxVal))}</text>
      <text x="${padL - 5}" y="${padT + plotH}" text-anchor="end" font-size="8.5" fill="#64748B">R$ 0</text>
      ${conteudoPlot}
      ${labelsX}
    </svg>
    <div class="flex items-center justify-between text-[10px] text-slate-500 mt-1 px-1">
      <span>■ Faturamento bruto (R$) • Eixo: ${escaparHTML(serie.granularidade)}</span>
      <span>Máx: ${escaparHTML(formatarMoeda(maxVal))}</span>
    </div>
  `;
}

/**
 * Gráfico 2: Evolução do Lucro Líquido com linha base R$ 0 (SVG nativo).
 * @param {{ granularidade: string, pontos: Array<Object> }} serie
 * @returns {string}
 */
function renderizarGraficoLucroSVG(serie) {
  const pontos = serie && Array.isArray(serie.pontos) ? serie.pontos : [];
  if (pontos.length === 0 || pontos.every((p) => p.qtdConcluidas === 0)) {
    return renderizarEstadoVazioGrafico('Sem corridas concluídas no período para exibir o lucro líquido.');
  }

  const W = 360;
  const H = 185;
  const padL = 50;
  const padR = 14;
  const padT = 22;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const valores = pontos.map((p) => p.lucroLiquido);
  const maxV = Math.max(0, ...valores);
  const minV = Math.min(0, ...valores);
  const span = Math.max(1, maxV - minV);
  const yZero = padT + (maxV / span) * plotH;

  let conteudoPlot = '';
  if (pontos.length <= 12) {
    const step = plotW / pontos.length;
    const barW = Math.min(34, Math.max(8, step * 0.58));
    pontos.forEach((p, idx) => {
      const yVal = padT + ((maxV - p.lucroLiquido) / span) * plotH;
      const yTop = Math.min(yZero, yVal);
      const h = Math.max(p.qtdConcluidas > 0 ? 2 : 0, Math.abs(yVal - yZero));
      const x = padL + idx * step + (step - barW) / 2;
      const positivo = p.lucroLiquido >= 0;
      const fill = positivo ? '#16A34A' : 'url(#hatchPrejuizo)';
      const stroke = positivo ? '#16A34A' : '#DC2626';
      conteudoPlot += `
        <rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="1" />
        ${p.qtdConcluidas > 0
          ? `<text x="${(x + barW / 2).toFixed(1)}" y="${(positivo ? Math.max(11, yTop - 4) : Math.min(padT + plotH + 10, yTop + h + 9)).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="700" fill="${positivo ? '#166534' : '#991B1B'}">${positivo ? '+' : ''}${escaparHTML(formatarNumero(p.lucroLiquido, 0))}</text>`
          : ''
        }
      `;
    });
  } else {
    const coords = pontos.map((p, idx) => {
      const x = padL + (pontos.length === 1 ? plotW / 2 : (idx / (pontos.length - 1)) * plotW);
      const y = padT + ((maxV - p.lucroLiquido) / span) * plotH;
      return { x, y, p };
    });
    const dLinha = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    conteudoPlot += `<path d="${dLinha}" fill="none" stroke="#16A34A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
    coords.forEach((c) => {
      if (c.p.qtdConcluidas > 0) {
        const cor = c.p.lucroLiquido >= 0 ? '#16A34A' : '#DC2626';
        conteudoPlot += `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.2" fill="${cor}" />`;
      }
    });
  }

  const indicesX =
    pontos.length <= 6
      ? pontos.map((_, i) => i)
      : [0, Math.floor((pontos.length - 1) / 2), pontos.length - 1];
  const labelsX = indicesX
    .map((idx) => {
      const x =
        pontos.length <= 12
          ? padL + idx * (plotW / pontos.length) + plotW / pontos.length / 2
          : padL + (pontos.length === 1 ? plotW / 2 : (idx / (pontos.length - 1)) * plotW);
      return `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#64748B">${escaparHTML(pontos[idx].rotulo)}</text>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Evolução do lucro líquido no período">
      <defs>
        <pattern id="hatchPrejuizo" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#FEE2E2" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#DC2626" stroke-width="2" />
        </pattern>
      </defs>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#CBD5E1" stroke-width="1" />
      <line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="#64748B" stroke-width="1" stroke-dasharray="4 3" />
      <text x="${padL - 5}" y="${padT + 6}" text-anchor="end" font-size="8.5" fill="#64748B">${escaparHTML(formatarMoeda(maxV))}</text>
      ${minV < 0 ? `<text x="${padL - 5}" y="${padT + plotH}" text-anchor="end" font-size="8.5" fill="#991B1B">${escaparHTML(formatarMoeda(minV))}</text>` : ''}
      ${conteudoPlot}
      ${labelsX}
    </svg>
    <div class="flex items-center justify-between text-[10px] text-slate-500 mt-1 px-1">
      <span>▲ Lucro (+) • ▧ Prejuízo (-) • Base R$ 0 tracejada</span>
      <span>${escaparHTML(serie.granularidade)}</span>
    </div>
  `;
}

/**
 * Gráfico 3: Comparação Faturamento Bruto x Taxas x Despesas Operacionais x Lucro (SVG nativo).
 * @param {Object} resumo
 * @returns {string}
 */
function renderizarGraficoFaturamentoVsDespesasSVG(resumo) {
  if (!resumo || resumo.totalCorridasConcluidas === 0) {
    return renderizarEstadoVazioGrafico('Conclua ao menos uma corrida para comparar faturamento e despesas.');
  }

  const baseMax = Math.max(
    1,
    resumo.faturamentoBruto,
    resumo.despesasOperacionais + resumo.taxasPlataformas,
    Math.abs(resumo.lucroLiquido)
  );
  const linhas = [
    { rotulo: 'Bruto', valor: resumo.faturamentoBruto, fill: '#0A2623', padrao: '' },
    { rotulo: 'Taxas', valor: resumo.taxasPlataformas, fill: '#D97706', padrao: '' },
    { rotulo: 'Despesas', valor: resumo.despesasOperacionais, fill: 'url(#hatchDespesa)', padrao: '#DC2626' },
    {
      rotulo: resumo.lucroLiquido >= 0 ? 'Lucro' : 'Prejuízo',
      valor: Math.abs(resumo.lucroLiquido),
      valorReal: resumo.lucroLiquido,
      fill: resumo.lucroLiquido >= 0 ? '#16A34A' : '#DC2626',
      padrao: ''
    }
  ];

  const W = 360;
  const H = 148;
  const barX = 76;
  const maxBarW = 188;

  const rowsSvg = linhas
    .map((item, idx) => {
      const y = 16 + idx * 32;
      const w = Math.max(item.valor > 0 ? 3 : 0, (item.valor / baseMax) * maxBarW);
      const valDisplay = item.valorReal !== undefined ? item.valorReal : item.valor;
      const pctBruto =
        resumo.faturamentoBruto > 0
          ? `${((valDisplay / resumo.faturamentoBruto) * 100).toFixed(0)}%`
          : '—';

      return `
        <text x="4" y="${y + 13}" font-size="10.5" font-weight="700" fill="#334155">${escaparHTML(item.rotulo)}</text>
        <rect x="${barX}" y="${y}" width="${maxBarW}" height="18" rx="5" fill="#F1F5F9" />
        <rect x="${barX}" y="${y}" width="${w.toFixed(1)}" height="18" rx="5" fill="${item.fill}" ${item.padrao ? `stroke="${item.padrao}" stroke-width="1"` : ''} />
        <text x="${barX + maxBarW + 6}" y="${y + 13}" font-size="10" font-weight="700" fill="#0F172A">
          ${escaparHTML(formatarMoeda(valDisplay))} (${pctBruto})
        </text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Comparação entre faturamento bruto, taxas, despesas operacionais e lucro líquido">
      <defs>
        <pattern id="hatchDespesa" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#FEE2E2" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#DC2626" stroke-width="2" />
        </pattern>
      </defs>
      ${rowsSvg}
    </svg>
    <p class="text-[10px] text-slate-500 mt-1 px-1">
      Valores em R$ e proporção (%) sobre o faturamento bruto realizado no período.
    </p>
  `;
}

/**
 * Gráfico 4: Distribuição de resultados líquidos por plataforma (SVG nativo).
 * @param {Array<Object>} plataformas
 * @returns {string}
 */
function renderizarGraficoPlataformasSVG(plataformas) {
  if (!Array.isArray(plataformas) || plataformas.length === 0) {
    return renderizarEstadoVazioGrafico('Nenhuma corrida concluída para distribuir por plataforma.');
  }

  const maxAbs = Math.max(1, ...plataformas.map((p) => Math.abs(p.lucroLiquido)));
  const totalPos = plataformas.reduce((acc, p) => acc + Math.max(0, p.lucroLiquido), 0);
  const W = 360;
  const rowH = 34;
  const H = 18 + plataformas.length * rowH;
  const barX = 96;
  const maxBarW = 160;
  const cores = ['#0A2623', '#16A34A', '#0284C7', '#D97706', '#64748B'];

  const rows = plataformas
    .map((p, idx) => {
      const y = 12 + idx * rowH;
      const w = Math.max(p.lucroLiquido !== 0 ? 3 : 0, (Math.abs(p.lucroLiquido) / maxAbs) * maxBarW);
      const cor = p.lucroLiquido < 0 ? '#DC2626' : cores[idx % cores.length];
      const share =
        totalPos > 0 && p.lucroLiquido > 0
          ? `${((p.lucroLiquido / totalPos) * 100).toFixed(0)}%`
          : '—';

      return `
        <text x="4" y="${y + 13}" font-size="10" font-weight="700" fill="#1E293B">${escaparHTML(p.plataforma.slice(0, 14))}</text>
        <rect x="${barX}" y="${y}" width="${maxBarW}" height="17" rx="4" fill="#F1F5F9" />
        <rect x="${barX}" y="${y}" width="${w.toFixed(1)}" height="17" rx="4" fill="${cor}" />
        <text x="${barX + maxBarW + 6}" y="${y + 12}" font-size="9.5" font-weight="700" fill="${p.lucroLiquido >= 0 ? '#0F172A' : '#991B1B'}">
          ${escaparHTML(formatarMoeda(p.lucroLiquido))} (${share})
        </text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Distribuição do lucro líquido por plataforma">
      ${rows}
    </svg>
    <p class="text-[10px] text-slate-500 mt-1 px-1">
      Ordenado por lucro líquido (R$). Percentual indica participação no lucro positivo total.
    </p>
  `;
}

/* ==========================================================================
   RENDERIZAÇÃO COMPLETA DO DASHBOARD FINANCEIRO E HISTÓRICO
   ========================================================================== */

/**
 * Renderiza indicadores financeiros, metas, comparação, produtividade,
 * plataformas, gráficos SVG nativos e lista cronológica de corridas.
 */
function renderizarDashboard() {
  const todasCorridas = carregarCorridas();

  const dados =
    typeof construirDadosDashboard === 'function'
      ? construirDadosDashboard(todasCorridas, {
        periodo: filtroPeriodoAtual,
        dataInicio: dataInicioPersonalizada,
        dataFim: dataFimPersonalizada
      })
      : null;

  const ind = dados && dados.valido ? dados.resumo : calcularIndicadoresDashboard(obterCorridasFiltradas());
  const corridasPeriodo = dados && dados.valido ? dados.corridasPeriodo : obterCorridasFiltradas();

  const elErroPeriodo = document.getElementById('dash-periodo-erro');
  if (elErroPeriodo) {
    if (dados && !dados.valido) {
      elErroPeriodo.classList.remove('hidden');
      elErroPeriodo.textContent = dados.erro;
    } else {
      elErroPeriodo.classList.add('hidden');
      elErroPeriodo.textContent = '';
    }
  }

  const elPeriodoResumo = document.getElementById('dash-periodo-resumo');
  if (elPeriodoResumo && dados && dados.intervalo && dados.intervalo.valido) {
    elPeriodoResumo.textContent = `${dados.intervalo.rotulo} • ${dados.intervalo.descricaoIntervalo}`;
  }

  // Resposta central: está valendo a pena rodar?
  const elVereditoGeral = document.getElementById('dash-veredito-geral');
  if (elVereditoGeral) {
    if (ind.qtdConcluidas === 0) {
      elVereditoGeral.textContent =
        'Conclua corridas no histórico para descobrir se está valendo a pena rodar neste período.';
    } else if (ind.lucroLiquido > 0) {
      const horaTxt =
        ind.ganhoLiquidoPorHora !== null
          ? ` (${formatarMoeda(ind.ganhoLiquidoPorHora)}/h)`
          : '';
      elVereditoGeral.textContent = `Sim: lucro líquido realizado de ${formatarMoeda(ind.lucroLiquido)}${horaTxt} em ${ind.qtdConcluidas} corrida(s).`;
    } else {
      elVereditoGeral.textContent = `Atenção: resultado líquido de ${formatarMoeda(ind.lucroLiquido)} não cobriu os custos no período.`;
    }
  }

  // Cards financeiros principais (6 indicadores + compatibilidade Stage 1)
  const elLucro = document.getElementById('dash-lucro-liquido');
  const elBruto = document.getElementById('dash-faturamento-bruto');
  const elAposTaxas = document.getElementById('dash-faturamento-apos-taxas');
  const elCustos = document.getElementById('dash-custos-totais');
  const elCustosDetalhe = document.getElementById('dash-custos-detalhe');
  const elTaxasLinha = document.getElementById('dash-taxas-linha');
  const elTaxas = document.getElementById('dash-taxas-realizadas');
  const elTaxaAceitacao = document.getElementById('dash-taxa-aceitacao');
  const elDistancia = document.getElementById('dash-distancia-total');
  const elTempo = document.getElementById('dash-tempo-rodado');
  const elHeroGanhoHora = document.getElementById('dash-hero-ganho-hora');
  const elHeroGanhoKm = document.getElementById('dash-hero-ganho-km');
  const elQtdConcluidas = document.getElementById('dash-qtd-concluidas');
  const elSubQtd = document.getElementById('dash-qtd-simuladas');
  const elRateioCtx = document.getElementById('dash-rateio-contexto');

  if (elLucro) {
    elLucro.textContent = formatarMoeda(ind.lucroRealizado);
    elLucro.className =
      ind.lucroRealizado >= 0
        ? 'text-3xl font-extrabold text-[#3CE393]'
        : 'text-3xl font-extrabold text-rose-400';
  }
  if (elBruto) elBruto.textContent = formatarMoeda(ind.faturamentoRealizado);
  if (elAposTaxas) elAposTaxas.textContent = formatarMoeda(ind.receitaLiquidaRealizada);
  if (elCustos) elCustos.textContent = formatarMoeda(ind.custosRealizados);
  if (elCustosDetalhe && ind.custoCombustivelTotal !== undefined) {
    elCustosDetalhe.textContent = `Combustível ${formatarMoeda(ind.custoCombustivelTotal)} • Manut. ${formatarMoeda(ind.custoManutencaoTotal)} • Pneus ${formatarMoeda(ind.custoPneusTotal)} • Fixo ${formatarMoeda(ind.custoFixoRateadoTotal)}`;
  }
  if (elTaxas) elTaxas.textContent = formatarMoeda(ind.taxasRealizadas);
  if (elTaxasLinha) {
    elTaxasLinha.classList.toggle('hidden', false);
  }
  if (elTaxaAceitacao) elTaxaAceitacao.textContent = `${formatarNumero(ind.taxaAceitacao, 0)}%`;
  if (elDistancia) {
    elDistancia.textContent =
      ind.distanciaTotalKm !== null
        ? `${formatarNumero(ind.distanciaTotalKm, 1)} km`
        : '—';
  }
  if (elTempo) {
    elTempo.textContent =
      ind.horasTrabalhadas !== null
        ? `${formatarNumero(ind.horasTrabalhadas, 1)} h`
        : '—';
  }
  if (elHeroGanhoHora) {
    elHeroGanhoHora.textContent =
      ind.ganhoLiquidoPorHora !== null
        ? `${formatarMoeda(ind.ganhoLiquidoPorHora)}/h`
        : '—';
  }
  if (elHeroGanhoKm) {
    elHeroGanhoKm.textContent =
      ind.ganhoLiquidoPorKm !== null
        ? `${formatarMoeda(ind.ganhoLiquidoPorKm)}/km`
        : '—';
  }
  if (elQtdConcluidas) elQtdConcluidas.textContent = String(ind.qtdConcluidas);
  if (elSubQtd) elSubQtd.textContent = `${ind.totalSimuladas} simulada(s)`;

  if (elRateioCtx && dados && dados.custosFixosContexto && dados.custosFixosContexto.rateio) {
    const r = dados.custosFixosContexto.rateio;
    if (!r.valido) {
      elRateioCtx.textContent = `Rateio pendente: ${r.erroRateio}`;
    } else if (r.modelo === 'diario') {
      elRateioCtx.textContent = `Rateio ativo (Diário): ${formatarMoeda(r.totalMensal)}/mês ÷ ${r.diasTrabalhadosMes} dias = ${formatarMoeda(r.custoFixoPorKm)}/km.`;
    } else if (r.modelo === 'por_km') {
      elRateioCtx.textContent = `Rateio ativo (Por KM): ${formatarMoeda(r.totalMensal)}/mês ÷ ${formatarNumero(r.kmMensalEstimado, 0)} km = ${formatarMoeda(r.custoFixoPorKm)}/km.`;
    } else {
      elRateioCtx.textContent = `Rateio ativo (Por Hora): ${formatarMoeda(r.totalMensal)}/mês ÷ ${formatarNumero(r.horasMensaisEstimadas, 0)} h = ${formatarMoeda(r.custoFixoPorHora)}/h.`;
    }
  }

  // Decisões / Em andamento / Recusadas / Canceladas
  const elQtdAceitas = document.getElementById('dash-qtd-aceitas');
  const elLucroAndamento = document.getElementById('dash-lucro-estimado-andamento');
  const elQtdRecusadas = document.getElementById('dash-qtd-recusadas');
  const elQtdCanceladas = document.getElementById('dash-qtd-canceladas');
  const elCustoCancel = document.getElementById('dash-custos-cancelamento');

  if (elQtdAceitas) elQtdAceitas.textContent = String(ind.qtdAceitas);
  if (elLucroAndamento) {
    elLucroAndamento.textContent = formatarMoeda(ind.lucroEstimadoEmAndamento);
  }
  if (elQtdRecusadas) elQtdRecusadas.textContent = String(ind.qtdRecusadas);
  if (elQtdCanceladas) elQtdCanceladas.textContent = String(ind.qtdCanceladas);
  if (elCustoCancel) elCustoCancel.textContent = formatarMoeda(ind.custosCancelamento);

  // Renderização das seções analíticas (Produtividade, Metas, Comparação, Plataformas e Gráficos)
  renderizarSecaoMetas(dados && dados.metas);
  renderizarSecaoComparacao(dados && dados.comparacao);
  renderizarSecaoProdutividade(ind);
  renderizarSecaoPlataformas(dados && dados.plataformas);
  renderizarSecaoGraficos(dados);

  // Lista cronológica filtrada por status
  const listaVisivel =
    filtroStatusAtual === 'todas'
      ? corridasPeriodo
      : corridasPeriodo.filter((c) => c.status === filtroStatusAtual);

  const listaEl = document.getElementById('lista-historico-corridas');
  const vazioEl = document.getElementById('historico-vazio');
  if (!listaEl || !vazioEl) return;

  if (listaVisivel.length === 0) {
    listaEl.innerHTML = '';
    vazioEl.classList.remove('hidden');
    if (typeof atualizarIcones === 'function') atualizarIcones();
    return;
  }

  vazioEl.classList.add('hidden');

  const badges = {
    concluida:
      '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>',
    aceita:
      '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>',
    recusada:
      '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">RECUSADA</span>',
    cancelada:
      '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">CANCELADA</span>'
  };

  listaEl.innerHTML = listaVisivel
    .map((c) => {
      const idSeguro = escaparHTML(c.id);
      const platSegura = escaparHTML(c.plataforma || 'Sem identificação');
      const est = c.estimativa || {};
      const real = c.realizado || null;
      const cancel = c.cancelamento || null;

      const dataRef =
        typeof obterDataReferenciaCorrida === 'function'
          ? obterDataReferenciaCorrida(c)
          : c.dataHoraISO;
      const dataObj = new Date(dataRef);
      const dataFormatada = Number.isNaN(dataObj.getTime())
        ? ''
        : dataObj.toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        });

      const badgeStatus = badges[c.status] || badges.aceita;
      const badgeLegado =
        c.migradoDeLegado && c.pendenteConfirmacao
          ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">Legado • Confirmar</span>'
          : '';

      let blocoMetricas = '';
      if (c.status === 'concluida' && real) {
        const corReal = real.lucroLiquido >= 0 ? 'text-emerald-700' : 'text-rose-600';
        blocoMetricas = `
          <div class="grid grid-cols-3 gap-2 text-xs bg-emerald-50/70 rounded-xl p-2.5 border border-emerald-200/70">
            <div>
              <span class="block text-[10px] text-slate-500">Recebido</span>
              <strong class="text-slate-800">${formatarMoeda(real.valorRecebido)}</strong>
            </div>
            <div>
              <span class="block text-[10px] text-slate-500">Custos + Taxa</span>
              <strong class="text-slate-700">- ${formatarMoeda(real.custoTotal + real.taxaDescontada)}</strong>
            </div>
            <div>
              <span class="block text-[10px] text-slate-500">Lucro Realizado</span>
              <strong class="${corReal}">${formatarMoeda(real.lucroLiquido)}</strong>
            </div>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-600 mt-2 px-0.5">
            <span>Real: ${formatarNumero(real.distanciaPercorrida, 1)} km • ${real.tempoUtilizadoMin} min</span>
            <span class="font-semibold text-slate-800">${formatarMoeda(real.liquidoKm)}/km • ${formatarMoeda(real.ganhoHora)}/h</span>
          </div>
          <div class="text-[10px] text-slate-400 mt-1 px-0.5">
            Estimativa inicial: ${formatarMoeda(est.receitaConsiderada)} | Lucro est.: ${formatarMoeda(est.lucroLiquido)}
          </div>
          ${real.observacoes
            ? `<p class="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 mt-2">${escaparHTML(real.observacoes)}</p>`
            : ''
          }
        `;
      } else {
        const corEst = (est.lucroLiquido || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600';
        blocoMetricas = `
          <div class="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-100">
            <div>
              <span class="block text-[10px] text-slate-400">Estimado</span>
              <strong class="text-slate-700">${formatarMoeda(est.receitaConsiderada || 0)}</strong>
            </div>
            <div>
              <span class="block text-[10px] text-slate-400">Custos est.</span>
              <strong class="text-slate-600">- ${formatarMoeda(est.custoTotal || 0)}</strong>
            </div>
            <div>
              <span class="block text-[10px] text-slate-400">Lucro est.</span>
              <strong class="${corEst}">${formatarMoeda(est.lucroLiquido || 0)}</strong>
            </div>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-500 mt-2 px-0.5">
            <span>${formatarNumero(est.distanciaTotal || 0, 1)} km • ${est.tempoTotalMin || 0} min</span>
            <span class="font-semibold text-slate-700">${formatarMoeda(est.liquidoKm || 0)}/km • ${formatarMoeda(est.ganhoHora || 0)}/h</span>
          </div>
        `;
      }

      const blocoCancelamento =
        c.status === 'cancelada' && cancel
          ? `<div class="text-[11px] text-slate-600 bg-slate-100 rounded-xl px-2.5 py-1.5 mt-2">
              Custo cancelamento: <strong>${formatarMoeda(cancel.custoCancelamento || 0)}</strong>
              ${cancel.motivo ? ` • ${escaparHTML(cancel.motivo)}` : ''}
            </div>`
          : '';

      const acoesEmAndamento =
        c.status === 'aceita'
          ? `<div class="grid grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-slate-100">
              <button
                type="button"
                onclick="abrirModalCancelarCorrida('${idSeguro}')"
                class="py-2 px-3 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Cancelar Corrida
              </button>
              <button
                type="button"
                onclick="abrirModalConcluirCorrida('${idSeguro}')"
                class="btn-destaque py-2 px-3 rounded-xl text-xs font-extrabold shadow-sm"
              >
                Concluir Viagem
              </button>
            </div>`
          : '';

      return `
        <article class="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200/80 animar-entrada">
          <div class="flex items-start justify-between gap-2 mb-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[#0A2623] text-[#3CE393]">
                ${platSegura}
              </span>
              ${badgeStatus}
              ${badgeLegado}
              <span class="text-[11px] text-slate-400">${escaparHTML(dataFormatada)}</span>
            </div>

            <button
              type="button"
              onclick="excluirCorrida('${idSeguro}')"
              aria-label="Excluir registro da corrida"
              class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              title="Excluir corrida"
            >
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>

          ${blocoMetricas}
          ${blocoCancelamento}
          ${acoesEmAndamento}
        </article>
      `;
    })
    .join('');

  if (typeof atualizarIcones === 'function') {
    atualizarIcones();
  }
}

/**
 * Renderiza a seção de metas financeiras diárias (faturamento bruto e lucro líquido).
 * @param {Object | null} metas
 */
function renderizarSecaoMetas(metas) {
  const container = document.getElementById('dash-metas-conteudo');
  if (!container) return;
  if (!metas) {
    container.innerHTML = '';
    return;
  }

  const renderCardMeta = (titulo, meta, subInfo) => {
    if (!meta.ativa) {
      return `
        <div class="bg-slate-50 rounded-2xl p-3 border border-slate-200 text-xs">
          <div class="flex items-center justify-between gap-2">
            <strong class="text-slate-700">${escaparHTML(titulo)}</strong>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">Desativada</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-1">Meta diária configurada: ${formatarMoeda(meta.valorDiario)} (atualmente desativada).</p>
        </div>
      `;
    }

    if (meta.status === 'valor_zero') {
      return `
        <div class="bg-amber-50 rounded-2xl p-3 border border-amber-200 text-xs">
          <div class="flex items-center justify-between gap-2">
            <strong class="text-amber-900">${escaparHTML(titulo)}</strong>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">R$ 0,00</span>
          </div>
          <p class="text-[11px] text-amber-800 mt-1">${escaparHTML(meta.aviso)}</p>
        </div>
      `;
    }

    const badge = meta.atingida
      ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Meta atingida</span>'
      : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Pendente</span>';
    const corBarra = meta.atingida ? 'bg-[#16A34A]' : 'bg-[#0A2623]';

    return `
      <div class="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 space-y-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div>
            <strong class="text-slate-800 block">${escaparHTML(titulo)}</strong>
            <span class="text-[10px] text-slate-500">${escaparHTML(subInfo)}</span>
          </div>
          ${badge}
        </div>

        <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
          <div class="${corBarra} h-full rounded-full transition-all" style="width: ${meta.percentualBarra}%"></div>
        </div>

        <div class="flex items-center justify-between text-[11px]">
          <span class="text-slate-600">
            Realizado: <strong class="text-slate-900">${formatarMoeda(meta.realizado)}</strong> / ${formatarMoeda(meta.valorAlvoPeriodo)}
          </span>
          <strong class="${meta.atingida ? 'text-emerald-700' : 'text-slate-800'}">
            ${formatarNumero(meta.percentual, 1)}%
          </strong>
        </div>

        <div class="text-[11px] text-slate-500">
          ${meta.atingida
        ? `Superávit sobre a meta: <strong>${formatarMoeda(Math.max(0, meta.realizado - meta.valorAlvoPeriodo))}</strong>`
        : `Falta para alcançar: <strong class="text-slate-800">${formatarMoeda(meta.restante)}</strong>`
      }
        </div>
      </div>
    `;
  };

  const escalaTxt =
    metas.escalaPeriodoIlimitado || metas.diasMultiplicador === 1
      ? 'Base: 1 dia'
      : `Escala do período: ${metas.diasMultiplicador} dias`;

  container.innerHTML = `
    <div class="text-[11px] text-slate-500 mb-2">
      Metas configuráveis por dia (${escalaTxt}) — faturamento e lucro acompanhados separadamente:
    </div>
    <div class="space-y-2.5">
      ${renderCardMeta('Meta de Faturamento Bruto', metas.faturamento, `Meta diária: ${formatarMoeda(metas.faturamento.valorDiario)}`)}
      ${renderCardMeta('Meta de Lucro Líquido', metas.lucro, `Meta diária: ${formatarMoeda(metas.lucro.valorDiario)}`)}
    </div>
  `;
}

/**
 * Renderiza a seção de comparação com o período anterior.
 * @param {Object | null} comp
 */
function renderizarSecaoComparacao(comp) {
  const container = document.getElementById('dash-comparacao-conteudo');
  if (!container) return;

  if (!comp || !comp.aplicavel) {
    container.innerHTML = `<p class="text-xs text-slate-500">${escaparHTML((comp && comp.motivo) || 'Comparação indisponível.')}</p>`;
    return;
  }

  const cardItem = (titulo, metric, formatador, inversoBom = false) => {
    let corBadge = 'bg-slate-100 text-slate-700';
    if (metric.status === 'calculado' && metric.variacaoPercentual !== null) {
      const subiu = metric.variacaoPercentual > 0;
      const bom = inversoBom ? !subiu : subiu;
      if (metric.variacaoPercentual !== 0) {
        corBadge = bom
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-rose-100 text-rose-800';
      }
    }

    return `
      <div class="bg-slate-50 rounded-2xl p-2.5 border border-slate-200/80">
        <span class="block text-[10px] font-semibold text-slate-500">${escaparHTML(titulo)}</span>
        <strong class="block text-sm font-extrabold text-slate-900 mt-0.5">${escaparHTML(formatador(metric.atual))}</strong>
        <div class="mt-1 flex items-center justify-between gap-1 flex-wrap">
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold ${corBadge}">${escaparHTML(metric.rotulo)}</span>
          <span class="text-[10px] text-slate-500">Ant: ${escaparHTML(formatador(metric.anterior))}</span>
        </div>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="text-[11px] text-slate-500 mb-2.5">
      <strong>${escaparHTML(comp.rotuloAtual)}</strong> (${escaparHTML(comp.descricaoAtual)}) vs.
      <strong>${escaparHTML(comp.rotuloAnterior)}</strong> (${escaparHTML(comp.descricaoAnterior)})
    </div>
    ${comp.avisoDuracao
      ? `<div class="mb-2.5 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-2 text-[11px] text-amber-900">${escaparHTML(comp.avisoDuracao)}</div>`
      : ''
    }
    ${!comp.temDadosAnterior
      ? '<p class="text-[11px] text-slate-500 mb-2">Sem corridas concluídas no período anterior para calcular variação percentual.</p>'
      : ''
    }
    <div class="grid grid-cols-2 gap-2">
      ${cardItem('Faturamento Bruto', comp.faturamento, formatarMoeda)}
      ${cardItem('Lucro Líquido', comp.lucro, formatarMoeda)}
      ${cardItem('Corridas Concluídas', comp.corridas, (v) => String(Math.round(v)))}
      ${cardItem('Despesas Operacionais', comp.despesas, formatarMoeda, true)}
    </div>
  `;
}

/**
 * Renderiza os 8 indicadores de produtividade com unidades e explicação curta.
 * @param {Object} ind
 */
function renderizarSecaoProdutividade(ind) {
  const grid = document.getElementById('dash-produtividade-grid');
  if (!grid || !ind) return;

  const fmtOpt = (val, fn) => (val === null || val === undefined ? '—' : fn(val));

  const cards = [
    {
      titulo: 'Ganho Líquido / Hora',
      valor: fmtOpt(ind.ganhoLiquidoPorHora, (v) => `${formatarMoeda(v)}/h`),
      nota: 'Lucro líquido por hora efetiva trabalhada'
    },
    {
      titulo: 'Faturamento Bruto / Hora',
      valor: fmtOpt(ind.faturamentoBrutoPorHora, (v) => `${formatarMoeda(v)}/h`),
      nota: 'Receita bruta realizada por hora trabalhada'
    },
    {
      titulo: 'Ganho Líquido / KM',
      valor: fmtOpt(ind.ganhoLiquidoPorKm, (v) => `${formatarMoeda(v)}/km`),
      nota: 'Lucro líquido por km percorrido'
    },
    {
      titulo: 'Custo / KM Realizado',
      valor: fmtOpt(ind.custoPorKm, (v) => `${formatarMoeda(v)}/km`),
      nota: 'Despesas operacionais médias por km'
    },
    {
      titulo: 'Distância Total',
      valor: fmtOpt(ind.distanciaTotalKm, (v) => `${formatarNumero(v, 1)} km`),
      nota: ind.dadosParciaisDistancia ? 'Soma parcial (há corridas sem km)' : 'Soma dos km das concluídas'
    },
    {
      titulo: 'Tempo Trabalhado',
      valor: fmtOpt(ind.horasTrabalhadas, (v) => `${formatarNumero(v, 1)} h`),
      nota: ind.dadosParciaisTempo ? 'Soma parcial (há corridas sem tempo)' : 'Horas efetivas em concluídas'
    },
    {
      titulo: 'Média Bruto / Corrida',
      valor: fmtOpt(ind.mediaFaturamentoPorCorrida, formatarMoeda),
      nota: 'Faturamento médio por corrida concluída'
    },
    {
      titulo: 'Média Lucro / Corrida',
      valor: fmtOpt(ind.mediaLucroPorCorrida, formatarMoeda),
      nota: 'Lucro líquido médio por corrida concluída'
    }
  ];

  grid.innerHTML = cards
    .map(
      (c) => `
      <div class="bg-slate-50 rounded-2xl p-2.5 border border-slate-200/80">
        <span class="block text-[10px] font-semibold text-slate-500">${escaparHTML(c.titulo)}</span>
        <strong class="block text-sm font-extrabold text-slate-900 mt-0.5">${escaparHTML(c.valor)}</strong>
        <span class="block text-[10px] text-slate-400 leading-tight mt-0.5">${escaparHTML(c.nota)}</span>
      </div>
    `
    )
    .join('');
}

/**
 * Renderiza o ranking de desempenho individual por plataforma (ordenado por lucro líquido).
 * @param {Array<Object> | null} plataformas
 */
function renderizarSecaoPlataformas(plataformas) {
  const container = document.getElementById('dash-plataformas-lista');
  if (!container) return;

  if (!Array.isArray(plataformas) || plataformas.length === 0) {
    container.innerHTML =
      '<p class="text-xs text-slate-500">Sem corridas concluídas no período para comparar plataformas.</p>';
    return;
  }

  container.innerHTML = plataformas
    .map((p, idx) => {
      const corLucro = p.lucroLiquido >= 0 ? 'text-emerald-700' : 'text-rose-600';
      const horaTxt = p.ganhoLiquidoPorHora !== null ? `${formatarMoeda(p.ganhoLiquidoPorHora)}/h` : '—';
      const kmTxt = p.ganhoLiquidoPorKm !== null ? `${formatarMoeda(p.ganhoLiquidoPorKm)}/km` : '—';

      return `
        <div class="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 text-xs space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="w-5 h-5 rounded-full bg-[#0A2623] text-[#3CE393] text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                ${idx + 1}
              </span>
              <strong class="text-slate-900 truncate">${escaparHTML(p.plataforma)}</strong>
              <span class="text-[10px] text-slate-500 shrink-0">(${p.qtdConcluidas} concl.)</span>
            </div>
            <strong class="text-sm font-extrabold ${corLucro} shrink-0">${formatarMoeda(p.lucroLiquido)}</strong>
          </div>

          <div class="grid grid-cols-3 gap-1.5 text-[10px] text-slate-600">
            <span>Bruto: <strong>${formatarMoeda(p.faturamentoBruto)}</strong></span>
            <span>Taxas: <strong>${formatarMoeda(p.taxas)}</strong></span>
            <span>Desp.: <strong>${formatarMoeda(p.despesasOperacionais)}</strong></span>
          </div>

          <div class="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-200/70">
            <span>Produtividade:</span>
            <strong class="text-slate-700">${horaTxt} • ${kmTxt}</strong>
          </div>
        </div>
      `;
    })
    .join('');
}

/**
 * Renderiza os 4 gráficos SVG nativos do Dashboard.
 * @param {Object | null} dados
 */
function renderizarSecaoGraficos(dados) {
  const elFat = document.getElementById('grafico-faturamento');
  const elLuc = document.getElementById('grafico-lucro');
  const elComp = document.getElementById('grafico-faturamento-despesas');
  const elPlat = document.getElementById('grafico-plataformas');

  if (!dados || !dados.valido) {
    const msg = renderizarEstadoVazioGrafico('Selecione um período válido para visualizar os gráficos.');
    if (elFat) elFat.innerHTML = msg;
    if (elLuc) elLuc.innerHTML = msg;
    if (elComp) elComp.innerHTML = msg;
    if (elPlat) elPlat.innerHTML = msg;
    return;
  }

  if (elFat) elFat.innerHTML = renderizarGraficoFaturamentoSVG(dados.serie);
  if (elLuc) elLuc.innerHTML = renderizarGraficoLucroSVG(dados.serie);
  if (elComp) elComp.innerHTML = renderizarGraficoFaturamentoVsDespesasSVG(dados.resumo);
  if (elPlat) elPlat.innerHTML = renderizarGraficoPlataformasSVG(dados.plataformas);
}

/* ==========================================================================
   MODAIS DE CONCLUSÃO E CANCELAMENTO DE CORRIDA ACEITA
   ========================================================================== */

/**
 * Abre o modal de conclusão pré-preenchido com os valores estimados da oferta.
 * @param {string} id
 */
function abrirModalConcluirCorrida(id) {
  const corrida = carregarCorridas().find((c) => c.id === id);
  if (!corrida || corrida.status !== 'aceita') return;

  corridaIdEmModal = id;
  const est = corrida.estimativa || {};

  const modal = document.getElementById('modal-concluir-corrida');
  const elValor = document.getElementById('ConcluirValorRecebido');
  const elTaxa = document.getElementById('ConcluirTaxaDescontada');
  const elDist = document.getElementById('ConcluirDistancia');
  const elTempo = document.getElementById('ConcluirTempo');
  const elObs = document.getElementById('ConcluirObservacoes');

  if (elValor) elValor.value = String(est.valorInformado ?? '').replace('.', ',');
  if (elTaxa) elTaxa.value = String(est.valorTaxa ?? 0).replace('.', ',');
  if (elDist) elDist.value = String(est.distanciaTotal ?? '').replace('.', ',');
  if (elTempo) elTempo.value = String(est.tempoTotalMin ?? '');
  if (elObs) elObs.value = '';

  atualizarPreviewConclusao();

  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

/**
 * Atualiza a prévia ao vivo de receita líquida, custos reais e lucro real no modal de conclusão.
 */
function atualizarPreviewConclusao() {
  const elPreview = document.getElementById('concluir-preview');
  if (!elPreview) return;

  const calc = calcularResultadoRealizado(
    {
      valorRecebido: document.getElementById('ConcluirValorRecebido')?.value,
      taxaDescontada: document.getElementById('ConcluirTaxaDescontada')?.value,
      distanciaPercorrida: document.getElementById('ConcluirDistancia')?.value,
      tempoUtilizadoMin: document.getElementById('ConcluirTempo')?.value
    },
    carregarConfigVeiculo()
  );

  if (!calc.valido) {
    elPreview.className =
      'rounded-2xl p-2.5 text-[11px] bg-rose-50 border border-rose-200 text-rose-700';
    elPreview.textContent = calc.erros[0] || 'Preencha valores reais válidos.';
    return;
  }

  const corLucro = calc.lucroLiquido >= 0 ? 'text-emerald-700' : 'text-rose-700';
  elPreview.className =
    'rounded-2xl p-2.5 text-[11px] bg-slate-50 border border-slate-200 text-slate-700';
  elPreview.innerHTML = `Receita líquida: <strong>${formatarMoeda(calc.receitaLiquida)}</strong> • Custos alocados (km): <strong>${formatarMoeda(calc.custoTotal)}</strong> • Lucro líquido: <strong class="${corLucro}">${formatarMoeda(calc.lucroLiquido)}</strong>`;
}

/**
 * Fecha o modal de conclusão de corrida.
 */
function fecharModalConcluirCorrida() {
  corridaIdEmModal = null;
  const modal = document.getElementById('modal-concluir-corrida');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

/**
 * Submete os dados reais da viagem e conclui a corrida.
 * @param {SubmitEvent} evento
 */
function confirmarConclusaoCorrida(evento) {
  evento.preventDefault();
  if (!corridaIdEmModal) return;

  const res = concluirCorrida(corridaIdEmModal, {
    valorRecebido: document.getElementById('ConcluirValorRecebido')?.value,
    taxaDescontada: document.getElementById('ConcluirTaxaDescontada')?.value,
    distanciaPercorrida: document.getElementById('ConcluirDistancia')?.value,
    tempoUtilizadoMin: document.getElementById('ConcluirTempo')?.value,
    observacoes: document.getElementById('ConcluirObservacoes')?.value
  });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Verifique os valores informados.');
    return;
  }

  fecharModalConcluirCorrida();
  renderizarDashboard();
  if (typeof renderizarPerfil === 'function') renderizarPerfil();
  mostrarSnackBar('Viagem concluída e contabilizada no fechamento realizado!');
}

/**
 * Abre o modal de cancelamento para uma corrida aceita.
 * @param {string} id
 */
function abrirModalCancelarCorrida(id) {
  const corrida = carregarCorridas().find((c) => c.id === id);
  if (!corrida || corrida.status !== 'aceita') return;

  corridaIdEmModal = id;
  const modal = document.getElementById('modal-cancelar-corrida');
  const elCusto = document.getElementById('CancelarCusto');
  const elMotivo = document.getElementById('CancelarMotivo');

  if (elCusto) elCusto.value = '0';
  if (elMotivo) elMotivo.value = '';

  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

/**
 * Fecha o modal de cancelamento.
 */
function fecharModalCancelarCorrida() {
  corridaIdEmModal = null;
  const modal = document.getElementById('modal-cancelar-corrida');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

/**
 * Submete o cancelamento da corrida aceita.
 * @param {SubmitEvent} evento
 */
function confirmarCancelamentoCorrida(evento) {
  evento.preventDefault();
  if (!corridaIdEmModal) return;

  const res = cancelarCorrida(corridaIdEmModal, {
    custoCancelamento: document.getElementById('CancelarCusto')?.value,
    motivo: document.getElementById('CancelarMotivo')?.value
  });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível cancelar a corrida.');
    return;
  }

  fecharModalCancelarCorrida();
  renderizarDashboard();
  mostrarSnackBar('Corrida marcada como cancelada.');
}

/**
 * Exclui uma corrida individual do histórico após confirmação.
 * @param {string} id
 */
function excluirCorrida(id) {
  const confirmou = window.confirm('Deseja excluir este registro do histórico?');
  if (!confirmou) return;

  const res = excluirCorridaStorage(id);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Falha ao remover registro do histórico.');
    return;
  }

  if (typeof removerCorridaDoCaixa === 'function') {
    removerCorridaDoCaixa(id);
  }
  renderizarDashboard();
  if (typeof renderizarPlataformaV3 === 'function') {
    renderizarPlataformaV3();
  }
  mostrarSnackBar('Registro removido do histórico.');
}

/* ==========================================================================
   EXPORTAÇÃO CSV COMPLETA (PRESERVA TODOS OS ESTADOS E ESTIMADO x REALIZADO)
   ========================================================================== */

/**
 * Neutraliza fórmulas potenciais em planilhas e escapa aspas CSV.
 * @param {*} valor
 * @returns {string}
 */
function formatarCelulaCSV(valor) {
  let str = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(str) && !/^-\s*\d/.test(str) && !/^-\d/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Gera string CSV UTF-8 BOM com todas as colunas do ciclo de vida v2.
 * @param {Array<Object>} corridas
 * @returns {string}
 */
function gerarConteudoCSV(corridas) {
  const cabecalhos = [
    'ID',
    'Data/Hora ISO',
    'Plataforma',
    'Status',
    'Migrado de Legado',
    'Modo Valor',
    'Valor Informado Est. (R$)',
    'Taxa Plataforma Est. (R$)',
    'Receita Considerada Est. (R$)',
    'Distância Est. (km)',
    'Tempo Est. (min)',
    'Custo Total Est. (R$)',
    'Lucro Est. (R$)',
    'Valor Recebido Real (R$)',
    'Taxa Real (R$)',
    'Receita Líquida Real (R$)',
    'Distância Real (km)',
    'Tempo Real (min)',
    'Custo Total Real (R$)',
    'Lucro Realizado (R$)',
    'Líquido/km Real (R$)',
    'Ganho/hora Real (R$)',
    'Custo Cancelamento (R$)',
    'Observações / Motivo'
  ];

  const fmtNum = (val) =>
    val === null || val === undefined || val === ''
      ? ''
      : Number(val).toFixed(2).replace('.', ',');

  const linhas = (corridas || []).map((c) => {
    const est = c.estimativa || {};
    const real = c.realizado || null;
    const cancel = c.cancelamento || null;
    const obsOuMotivo =
      (real && real.observacoes) || (cancel && cancel.motivo) || '';

    return [
      c.id,
      c.dataHoraISO,
      c.plataforma,
      c.status,
      c.migradoDeLegado ? 'Sim' : 'Não',
      est.modoValor || 'liquido',
      fmtNum(est.valorInformado),
      fmtNum(est.valorTaxa),
      fmtNum(est.receitaConsiderada),
      fmtNum(est.distanciaTotal),
      est.tempoTotalMin ?? '',
      fmtNum(est.custoTotal),
      fmtNum(est.lucroLiquido),
      real ? fmtNum(real.valorRecebido) : '',
      real ? fmtNum(real.taxaDescontada) : '',
      real ? fmtNum(real.receitaLiquida) : '',
      real ? fmtNum(real.distanciaPercorrida) : '',
      real ? real.tempoUtilizadoMin : '',
      real ? fmtNum(real.custoTotal) : '',
      real ? fmtNum(real.lucroLiquido) : '',
      real ? fmtNum(real.liquidoKm) : '',
      real ? fmtNum(real.ganhoHora) : '',
      cancel ? fmtNum(cancel.custoCancelamento) : '',
      obsOuMotivo
    ];
  });

  return (
    '\uFEFF' +
    [cabecalhos, ...linhas]
      .map((linha) => linha.map(formatarCelulaCSV).join(';'))
      .join('\r\n')
  );
}

/**
 * Exporta o histórico filtrado para um arquivo CSV compatível com Excel (UTF-8 BOM).
 */
function exportarRelatorioCSV() {
  const corridas = obterCorridasFiltradas();
  if (corridas.length === 0) {
    mostrarSnackBar('Não há corridas no período atual para exportar.');
    return;
  }

  const conteudoCSV = gerarConteudoCSV(corridas);
  const blob = new Blob([conteudoCSV], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const hoje = obterDataLocalYYYYMMDD(new Date().toISOString());

  link.href = url;
  link.download = `compensa-rodar-relatorio-${hoje}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  mostrarSnackBar('Relatório CSV exportado com sucesso!');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    obterDataLocalYYYYMMDD,
    calcularIndicadoresDashboard,
    concluirCorrida,
    cancelarCorrida,
    alterarFiltroPeriodo,
    atualizarPeriodoPersonalizado,
    alterarFiltroStatus,
    obterCorridasFiltradas,
    alternarPainelMetas,
    preencherFormularioMetas,
    salvarFormularioMetas,
    renderizarGraficoFaturamentoSVG,
    renderizarGraficoLucroSVG,
    renderizarGraficoFaturamentoVsDespesasSVG,
    renderizarGraficoPlataformasSVG,
    renderizarDashboard,
    abrirModalConcluirCorrida,
    atualizarPreviewConclusao,
    fecharModalConcluirCorrida,
    confirmarConclusaoCorrida,
    abrirModalCancelarCorrida,
    fecharModalCancelarCorrida,
    confirmarCancelamentoCorrida,
    excluirCorrida,
    gerarConteudoCSV,
    exportarRelatorioCSV
  };
}
