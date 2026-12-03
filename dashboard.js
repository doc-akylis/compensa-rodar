/* ==========================================================================
   DASHBOARD.JS — CICLO DE VIDA DAS CORRIDAS, FECHAMENTO REALIZADO E CSV
   ========================================================================== */

let filtroPeriodoAtual = 'hoje'; // 'hoje' | 'tudo'
let filtroStatusAtual = 'todas'; // 'todas' | 'concluida' | 'aceita' | 'recusada' | 'cancelada'
let corridaIdEmModal = null;

/**
 * Retorna a chave de data local YYYY-MM-DD de uma string ISO.
 * @param {string} isoString
 * @returns {string}
 */
function obterDataLocalYYYYMMDD(isoString) {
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
  const lista = Array.isArray(corridas) ? corridas : [];

  const concluidas = lista.filter((c) => c.status === 'concluida' && c.realizado);
  const aceitas = lista.filter((c) => c.status === 'aceita');
  const recusadas = lista.filter((c) => c.status === 'recusada');
  const canceladas = lista.filter((c) => c.status === 'cancelada');

  // Fechamento realizado: SOMENTE corridas efetivamente concluídas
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

  // Estimativas de corridas aceitas em andamento (não entram no realizado)
  const receitaEstimadaEmAndamento = aceitas.reduce(
    (acc, c) => acc + (Number(c.estimativa && c.estimativa.receitaConsiderada) || 0),
    0
  );
  const lucroEstimadoEmAndamento = aceitas.reduce(
    (acc, c) => acc + (Number(c.estimativa && c.estimativa.lucroLiquido) || 0),
    0
  );

  // Custos de cancelamento separados
  const custosCancelamento = canceladas.reduce(
    (acc, c) => acc + (Number(c.cancelamento && c.cancelamento.custoCancelamento) || 0),
    0
  );

  // Taxa de aceitação: decisões de aceitar (aceitas + concluídas + canceladas) / (aceitas + recusadas)
  // Cancelamentos posteriores não são tratados como recusas de oferta.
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

  const res = atualizarCorridaStorage(id, (corrida) => ({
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
      rateioCustoFixo: calc.rateioCustoFixo,
      modeloRateio: calc.modeloRateio,
      custoTotal: calc.custoTotal,
      lucroLiquido: calc.lucroLiquido,
      liquidoKm: calc.liquidoKm,
      ganhoHora: calc.ganhoHora,
      observacoes
    }
  }));

  return res;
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

/**
 * Alterna o filtro rápido de período entre 'hoje' e 'tudo'.
 * @param {'hoje' | 'tudo'} periodo
 */
function alterarFiltroPeriodo(periodo) {
  filtroPeriodoAtual = periodo;

  const btnHoje = document.getElementById('filtro-hoje');
  const btnTudo = document.getElementById('filtro-tudo');

  if (btnHoje && btnTudo) {
    if (periodo === 'hoje') {
      btnHoje.className =
        'py-2 px-3 rounded-xl text-xs font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
      btnTudo.className =
        'py-2 px-3 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 transition-all';
    } else {
      btnTudo.className =
        'py-2 px-3 rounded-xl text-xs font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
      btnHoje.className =
        'py-2 px-3 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 transition-all';
    }
  }

  renderizarDashboard();
}

/**
 * Alterna o filtro visual por estado das corridas na lista do histórico.
 * Não altera o cálculo do fechamento realizado do período.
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
  const ordenadas = [...todas].sort(
    (a, b) => new Date(b.dataHoraISO).getTime() - new Date(a.dataHoraISO).getTime()
  );

  if (filtroPeriodoAtual === 'hoje') {
    const hojeStr = obterDataLocalYYYYMMDD(new Date().toISOString());
    return ordenadas.filter((c) => obterDataLocalYYYYMMDD(c.dataHoraISO) === hojeStr);
  }

  return ordenadas;
}

/**
 * Calcula e renderiza os indicadores realizados/estimados e a lista de corridas.
 */
function renderizarDashboard() {
  const corridasPeriodo = obterCorridasFiltradas();
  const ind = calcularIndicadoresDashboard(corridasPeriodo);

  const elLucro = document.getElementById('dash-lucro-liquido');
  const elBruto = document.getElementById('dash-faturamento-bruto');
  const elCustos = document.getElementById('dash-custos-totais');
  const elTaxasLinha = document.getElementById('dash-taxas-linha');
  const elTaxas = document.getElementById('dash-taxas-realizadas');
  const elTaxa = document.getElementById('dash-taxa-aceitacao');
  const elDistancia = document.getElementById('dash-distancia-total');
  const elTempo = document.getElementById('dash-tempo-rodado');
  const elQtdConcluidas = document.getElementById('dash-qtd-concluidas');
  const elSubQtd = document.getElementById('dash-qtd-simuladas');

  const elQtdAceitas = document.getElementById('dash-qtd-aceitas');
  const elLucroAndamento = document.getElementById('dash-lucro-estimado-andamento');
  const elQtdRecusadas = document.getElementById('dash-qtd-recusadas');
  const elQtdCanceladas = document.getElementById('dash-qtd-canceladas');
  const elCustoCancel = document.getElementById('dash-custos-cancelamento');

  if (elLucro) {
    elLucro.textContent = formatarMoeda(ind.lucroRealizado);
    elLucro.className =
      ind.lucroRealizado >= 0
        ? 'text-2xl font-extrabold text-[#3CE393]'
        : 'text-2xl font-extrabold text-rose-400';
  }
  if (elBruto) elBruto.textContent = formatarMoeda(ind.faturamentoRealizado);
  if (elCustos) elCustos.textContent = formatarMoeda(ind.custosRealizados);
  if (elTaxas) elTaxas.textContent = `- ${formatarMoeda(ind.taxasRealizadas)}`;
  if (elTaxasLinha) {
    elTaxasLinha.classList.toggle('hidden', ind.taxasRealizadas <= 0);
  }
  if (elTaxa) elTaxa.textContent = `${formatarNumero(ind.taxaAceitacao, 0)}%`;
  if (elDistancia) elDistancia.textContent = `${formatarNumero(ind.distanciaRealizada, 1)} km`;
  if (elTempo) elTempo.textContent = `${formatarNumero(ind.horasRealizadas, 1)} h`;
  if (elQtdConcluidas) elQtdConcluidas.textContent = String(ind.qtdConcluidas);
  if (elSubQtd) elSubQtd.textContent = `${ind.totalSimuladas} simulada(s)`;

  if (elQtdAceitas) elQtdAceitas.textContent = String(ind.qtdAceitas);
  if (elLucroAndamento) {
    elLucroAndamento.textContent = formatarMoeda(ind.lucroEstimadoEmAndamento);
  }
  if (elQtdRecusadas) elQtdRecusadas.textContent = String(ind.qtdRecusadas);
  if (elQtdCanceladas) elQtdCanceladas.textContent = String(ind.qtdCanceladas);
  if (elCustoCancel) elCustoCancel.textContent = formatarMoeda(ind.custosCancelamento);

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
      const platSegura = escaparHTML(c.plataforma || 'App');
      const est = c.estimativa || {};
      const real = c.realizado || null;
      const cancel = c.cancelamento || null;

      const dataObj = new Date(c.dataHoraISO);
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
          ${
            real.observacoes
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
  elPreview.innerHTML = `Receita líquida: <strong>${formatarMoeda(calc.receitaLiquida)}</strong> • Custos reais: <strong>${formatarMoeda(calc.custoTotal)}</strong> • Lucro real: <strong class="${corLucro}">${formatarMoeda(calc.lucroLiquido)}</strong>`;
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

  renderizarDashboard();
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
    alterarFiltroStatus,
    obterCorridasFiltradas,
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
