/* ==========================================================================
   DASHBOARD.JS — FECHAMENTO FINANCEIRO, HISTÓRICO E EXPORTAÇÃO CSV
   ========================================================================== */

let filtroPeriodoAtual = 'hoje'; // 'hoje' | 'tudo'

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
 * Alterna o filtro rápido entre 'hoje' e 'tudo'.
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
 * Filtra as corridas conforme o período selecionado e ordena da mais recente para a mais antiga.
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
 * Calcula e renderiza os indicadores consolidados e a lista cronológica de corridas.
 */
function renderizarDashboard() {
  const corridas = obterCorridasFiltradas();
  const aceitas = corridas.filter((c) => c.status === 'aceita');

  const lucroLiquidoTotal = aceitas.reduce((acc, c) => acc + (Number(c.lucroLiquido) || 0), 0);
  const faturamentoBruto = aceitas.reduce((acc, c) => acc + (Number(c.valorBruto) || 0), 0);
  const custosTotais = aceitas.reduce((acc, c) => acc + (Number(c.custoTotal) || 0), 0);
  const distanciaTotal = aceitas.reduce((acc, c) => acc + (Number(c.distanciaTotal) || 0), 0);
  const tempoTotalMin = aceitas.reduce((acc, c) => acc + (Number(c.tempoMin) || 0), 0);
  const tempoHoras = tempoTotalMin / 60;
  const taxaAceitacao = corridas.length > 0 ? (aceitas.length / corridas.length) * 100 : 0;

  // Atualiza cards do resumo financeiro
  const elLucro = document.getElementById('dash-lucro-liquido');
  const elBruto = document.getElementById('dash-faturamento-bruto');
  const elCustos = document.getElementById('dash-custos-totais');
  const elTaxa = document.getElementById('dash-taxa-aceitacao');
  const elDistancia = document.getElementById('dash-distancia-total');
  const elTempo = document.getElementById('dash-tempo-rodado');
  const elQtd = document.getElementById('dash-qtd-aceitas');
  const elSubQtd = document.getElementById('dash-qtd-simuladas');

  if (elLucro) {
    elLucro.textContent = formatarMoeda(lucroLiquidoTotal);
    elLucro.className =
      lucroLiquidoTotal >= 0
        ? 'text-2xl font-extrabold text-[#3CE393]'
        : 'text-2xl font-extrabold text-rose-400';
  }
  if (elBruto) elBruto.textContent = formatarMoeda(faturamentoBruto);
  if (elCustos) elCustos.textContent = formatarMoeda(custosTotais);
  if (elTaxa) elTaxa.textContent = `${formatarNumero(taxaAceitacao, 0)}%`;
  if (elDistancia) elDistancia.textContent = `${formatarNumero(distanciaTotal, 1)} km`;
  if (elTempo) elTempo.textContent = `${formatarNumero(tempoHoras, 1)} h`;
  if (elQtd) elQtd.textContent = String(aceitas.length);
  if (elSubQtd) {
    elSubQtd.textContent = `${corridas.length} simulada(s)`;
  }

  // Renderiza a lista cronológica
  const listaEl = document.getElementById('lista-historico-corridas');
  const vazioEl = document.getElementById('historico-vazio');
  if (!listaEl || !vazioEl) return;

  if (corridas.length === 0) {
    listaEl.innerHTML = '';
    vazioEl.classList.remove('hidden');
    atualizarIcones();
    return;
  }

  vazioEl.classList.add('hidden');

  listaEl.innerHTML = corridas
    .map((c) => {
      const idSeguro = escaparHTML(c.id);
      const platSegura = escaparHTML(c.plataforma || 'App');
      const aceita = c.status === 'aceita';
      const dataObj = new Date(c.dataHoraISO);
      const dataFormatada = Number.isNaN(dataObj.getTime())
        ? ''
        : dataObj.toLocaleString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          });

      const badgeStatus = aceita
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">ACEITA</span>'
        : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">RECUSADA</span>';

      const corLucro =
        c.lucroLiquido >= 0 ? 'text-emerald-700' : 'text-rose-600';

      return `
        <article class="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200/80 animar-entrada">
          <div class="flex items-start justify-between gap-2 mb-2">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[#0A2623] text-[#3CE393]">
                ${platSegura}
              </span>
              ${badgeStatus}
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

          <div class="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-100">
            <div>
              <span class="block text-[10px] text-slate-400">Bruto</span>
              <strong class="text-slate-700">${formatarMoeda(c.valorBruto)}</strong>
            </div>
            <div>
              <span class="block text-[10px] text-slate-400">Custos</span>
              <strong class="text-slate-600">- ${formatarMoeda(c.custoTotal)}</strong>
            </div>
            <div>
              <span class="block text-[10px] text-slate-400">Lucro Líquido</span>
              <strong class="${corLucro}">${formatarMoeda(c.lucroLiquido)}</strong>
            </div>
          </div>

          <div class="flex items-center justify-between text-[11px] text-slate-500 mt-2 px-0.5">
            <span>${formatarNumero(c.distanciaTotal, 1)} km • ${c.tempoMin} min</span>
            <span class="font-semibold text-slate-700">
              ${formatarMoeda(c.liquidoKm)}/km • ${formatarMoeda(c.ganhoHora)}/h
            </span>
          </div>
        </article>
      `;
    })
    .join('');

  atualizarIcones();
}

/**
 * Exclui uma corrida individual do histórico após confirmação.
 * @param {string} id
 */
function excluirCorrida(id) {
  const confirmou = window.confirm('Deseja excluir este registro do histórico?');
  if (!confirmou) return;

  excluirCorridaStorage(id);
  renderizarDashboard();
  mostrarSnackBar('Registro removido do histórico.');
}

/**
 * Exporta o histórico filtrado para um arquivo CSV compatível com Excel (UTF-8 BOM).
 */
function exportarRelatorioCSV() {
  const corridas = obterCorridasFiltradas();
  if (corridas.length === 0) {
    mostrarSnackBar('Não há corridas no filtro atual para exportar.');
    return;
  }

  const cabecalhos = [
    'ID',
    'Data/Hora ISO',
    'Plataforma',
    'Status',
    'Valor Bruto (R$)',
    'Distância Total (km)',
    'Tempo (min)',
    'Custo Combustível (R$)',
    'Custo Manutenção (R$)',
    'Rateio Custo Fixo (R$)',
    'Custo Total (R$)',
    'Lucro Líquido (R$)',
    'Líquido/km (R$)',
    'Ganho/hora (R$)'
  ];

  const formatarCelulaCSV = (valor) => {
    const str = String(valor ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };

  const linhas = corridas.map((c) => [
    c.id,
    c.dataHoraISO,
    c.plataforma,
    c.status,
    Number(c.valorBruto || 0).toFixed(2).replace('.', ','),
    Number(c.distanciaTotal || 0).toFixed(2).replace('.', ','),
    c.tempoMin,
    Number(c.custoCombustivel || 0).toFixed(2).replace('.', ','),
    Number(c.custoManutencao || 0).toFixed(2).replace('.', ','),
    Number(c.rateioCustoFixo || 0).toFixed(2).replace('.', ','),
    Number(c.custoTotal || 0).toFixed(2).replace('.', ','),
    Number(c.lucroLiquido || 0).toFixed(2).replace('.', ','),
    Number(c.liquidoKm || 0).toFixed(2).replace('.', ','),
    Number(c.ganhoHora || 0).toFixed(2).replace('.', ',')
  ]);

  const conteudoCSV =
    '\uFEFF' +
    [cabecalhos, ...linhas]
      .map((linha) => linha.map(formatarCelulaCSV).join(';'))
      .join('\r\n');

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
