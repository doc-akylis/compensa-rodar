/* ==========================================================================
   CALCULATOR.JS — SIMULADOR DE CORRIDA EM TEMPO REAL — COMPENSA RODAR?
   ========================================================================== */

let plataformaSelecionada = 'Uber';
let ultimaSimulacao = null;

/**
 * Calcula o custo operacional total por km com base nas configurações do veículo.
 * @param {Object} config
 * @returns {{ combustivelKm: number, manutencaoKm: number, fixoKm: number, totalKm: number }}
 */
function calcularCustosPorKm(config) {
  const preco = Number(config.precoCombustivel) || 0;
  const consumo = Number(config.consumoMedio) || 0;
  const manutencaoKm = Number(config.reservaManutencaoKm) || 0;
  const custoFixoDiario = Number(config.custoFixoDiario) || 0;
  const metaKmDiaria = Number(config.metaKmDiaria) || 0;

  const combustivelKm = consumo > 0 ? preco / consumo : 0;
  const fixoKm = metaKmDiaria > 0 ? custoFixoDiario / metaKmDiaria : 0;
  const totalKm = combustivelKm + manutencaoKm + fixoKm;

  return {
    combustivelKm,
    manutencaoKm,
    fixoKm,
    totalKm
  };
}

/**
 * Executa os cálculos matemáticos de viabilidade de uma corrida.
 * @param {Object} oferta
 * @param {Object} config
 * @returns {Object}
 */
function calcularViabilidadeCorrida(oferta, config) {
  const valorBruto = Math.max(0, Number(oferta.valorBruto) || 0);
  const kmEmbarque = Math.max(0, Number(oferta.kmEmbarque) || 0);
  const kmViagem = Math.max(0, Number(oferta.kmViagem) || 0);
  const tempoMin = Math.max(0, Number(oferta.tempoMin) || 0);

  const distanciaTotal = kmEmbarque + kmViagem;
  const custosKm = calcularCustosPorKm(config);

  const custoCombustivel = distanciaTotal * custosKm.combustivelKm;
  const custoManutencao = distanciaTotal * custosKm.manutencaoKm;
  const rateioCustoFixo = distanciaTotal * custosKm.fixoKm;
  const custoTotal = custoCombustivel + custoManutencao + rateioCustoFixo;

  const lucroLiquido = valorBruto - custoTotal;
  const liquidoKm = distanciaTotal > 0 ? lucroLiquido / distanciaTotal : 0;
  const ganhoHora = tempoMin > 0 ? (lucroLiquido / tempoMin) * 60 : 0;

  const metaKm = Number(config.metaLucroKm) || 0;
  const metaHora = Number(config.metaLucroHora) || 0;

  const atingiuMetaKm = liquidoKm >= metaKm;
  const atingiuMetaHora = ganhoHora >= metaHora;
  const proximoDasMetas =
    liquidoKm >= metaKm * 0.8 && ganhoHora >= metaHora * 0.8;

  let veredito = 'aguardando';
  if (valorBruto > 0 && distanciaTotal > 0 && tempoMin > 0) {
    if (lucroLiquido > 0 && atingiuMetaKm && atingiuMetaHora) {
      veredito = 'compensa';
    } else if (
      lucroLiquido > 0 &&
      (atingiuMetaKm || atingiuMetaHora || proximoDasMetas)
    ) {
      veredito = 'razoavel';
    } else {
      veredito = 'nao-compensa';
    }
  }

  return {
    plataforma: oferta.plataforma || plataformaSelecionada,
    valorBruto,
    kmEmbarque,
    kmViagem,
    distanciaTotal,
    tempoMin,
    custoCombustivel,
    custoManutencao,
    rateioCustoFixo,
    custoTotal,
    lucroLiquido,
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

  atualizarSimulacao();
}

/**
 * Lê os inputs do simulador, calcula em tempo real e atualiza o DOM.
 */
function atualizarSimulacao() {
  const elValor = document.getElementById('sim-valor');
  const elEmbarque = document.getElementById('sim-km-embarque');
  const elViagem = document.getElementById('sim-km-viagem');
  const elMinutos = document.getElementById('sim-minutos');

  if (!elValor || !elEmbarque || !elViagem || !elMinutos) return;

  const parseInput = (el) => {
    const bruto = (el.value || '').replace(',', '.');
    const num = parseFloat(bruto);
    return Number.isFinite(num) ? num : 0;
  };

  const config = carregarConfigVeiculo();
  const resultado = calcularViabilidadeCorrida(
    {
      plataforma: plataformaSelecionada,
      valorBruto: parseInput(elValor),
      kmEmbarque: parseInput(elEmbarque),
      kmViagem: parseInput(elViagem),
      tempoMin: parseInput(elMinutos)
    },
    config
  );

  ultimaSimulacao = resultado;
  renderizarResultadoSimulador(resultado);
}

/**
 * Atualiza o Banner de Veredito, métricas e Raio-X detalhado na Tela 1.
 * @param {Object} r
 */
function renderizarResultadoSimulador(r) {
  const banner = document.getElementById('banner-veredito');
  const badge = document.getElementById('veredito-badge');
  const titulo = document.getElementById('veredito-titulo');
  const subtitulo = document.getElementById('veredito-subtitulo');
  const lucroDestaque = document.getElementById('veredito-lucro');

  const elLiquidoKm = document.getElementById('sim-liquido-km');
  const elGanhoHora = document.getElementById('sim-ganho-hora');
  const elDistanciaTotal = document.getElementById('sim-distancia-total');

  const elMetaKmRef = document.getElementById('sim-meta-km-ref');
  const elMetaHoraRef = document.getElementById('sim-meta-hora-ref');

  const rxBruto = document.getElementById('rx-bruto');
  const rxCombustivel = document.getElementById('rx-combustivel');
  const rxManutencao = document.getElementById('rx-manutencao');
  const rxFixo = document.getElementById('rx-fixo');
  const rxLiquido = document.getElementById('rx-liquido');

  const btnAceitar = document.getElementById('btn-aceitar-corrida');
  const btnRecusar = document.getElementById('btn-recusar-corrida');

  if (!banner) return;

  // Atualiza métricas principais
  elLiquidoKm.textContent = `${formatarMoeda(r.liquidoKm)}/km`;
  elGanhoHora.textContent = `${formatarMoeda(r.ganhoHora)}/h`;
  elDistanciaTotal.textContent = `${formatarNumero(r.distanciaTotal, 1)} km`;

  elMetaKmRef.textContent = `Meta: ${formatarMoeda(r.metaKm)}/km`;
  elMetaHoraRef.textContent = `Meta: ${formatarMoeda(r.metaHora)}/h`;

  // Atualiza Raio-X detalhado
  rxBruto.textContent = formatarMoeda(r.valorBruto);
  rxCombustivel.textContent = `- ${formatarMoeda(r.custoCombustivel)}`;
  rxManutencao.textContent = `- ${formatarMoeda(r.custoManutencao)}`;
  rxFixo.textContent = `- ${formatarMoeda(r.rateioCustoFixo)}`;
  rxLiquido.textContent = formatarMoeda(r.lucroLiquido);
  rxLiquido.className =
    r.lucroLiquido >= 0
      ? 'text-sm font-extrabold text-emerald-700'
      : 'text-sm font-extrabold text-rose-600';

  lucroDestaque.textContent = formatarMoeda(r.lucroLiquido);

  const prontoParaSalvar =
    r.valorBruto > 0 && r.distanciaTotal > 0 && r.tempoMin > 0;

  if (btnAceitar) btnAceitar.disabled = !prontoParaSalvar;
  if (btnRecusar) btnRecusar.disabled = !prontoParaSalvar;

  // Estilização dinâmica do Banner de Veredito
  if (r.veredito === 'compensa') {
    banner.style.backgroundColor = '#16A34A';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Excelente`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'COMPENSA RODAR!';
    subtitulo.textContent = 'Atingiu suas metas mínimas de R$/km e R$/hora.';
  } else if (r.veredito === 'razoavel') {
    banner.style.backgroundColor = '#D97706';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Atenção`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'CORRIDA RAZOÁVEL';
    if (!r.atingiuMetaKm && r.atingiuMetaHora) {
      subtitulo.textContent = 'Bom ganho por hora, mas o R$/km ficou abaixo da meta.';
    } else if (r.atingiuMetaKm && !r.atingiuMetaHora) {
      subtitulo.textContent = 'Bom R$/km, mas o trânsito reduz seu ganho por hora.';
    } else {
      subtitulo.textContent = 'Lucro positivo e próximo das suas metas mínimas.';
    }
  } else if (r.veredito === 'nao-compensa') {
    banner.style.backgroundColor = '#DC2626';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Alerta`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white';
    titulo.textContent = 'NÃO COMPENSA!';
    subtitulo.textContent =
      r.lucroLiquido <= 0
        ? 'Prejuízo real: os custos superam o valor oferecido.'
        : 'Abaixo das suas metas mínimas de R$/km e R$/hora.';
  } else {
    banner.style.backgroundColor = '#0A2623';
    banner.style.color = '#FFFFFF';
    badge.textContent = `${r.plataforma} • Simulador`;
    badge.className =
      'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#3CE393]/20 text-[#3CE393]';
    titulo.textContent = 'AGUARDANDO OFERTA';
    subtitulo.textContent = 'Informe valor, distâncias e tempo para ver o veredito.';
  }
}

/**
 * Grava a corrida simulada no histórico como 'aceita' ou 'recusada'.
 * @param {'aceita' | 'recusada'} status
 */
function registrarDecisaoCorrida(status) {
  if (
    !ultimaSimulacao ||
    ultimaSimulacao.valorBruto <= 0 ||
    ultimaSimulacao.distanciaTotal <= 0 ||
    ultimaSimulacao.tempoMin <= 0
  ) {
    mostrarSnackBar('Preencha valor, distância e tempo antes de salvar.');
    return;
  }

  const registro = {
    id: gerarId('ride'),
    dataHoraISO: new Date().toISOString(),
    plataforma: ultimaSimulacao.plataforma,
    valorBruto: Number(ultimaSimulacao.valorBruto.toFixed(2)),
    kmEmbarque: Number(ultimaSimulacao.kmEmbarque.toFixed(2)),
    kmViagem: Number(ultimaSimulacao.kmViagem.toFixed(2)),
    distanciaTotal: Number(ultimaSimulacao.distanciaTotal.toFixed(2)),
    tempoMin: Math.round(ultimaSimulacao.tempoMin),
    custoCombustivel: Number(ultimaSimulacao.custoCombustivel.toFixed(2)),
    custoManutencao: Number(ultimaSimulacao.custoManutencao.toFixed(2)),
    rateioCustoFixo: Number(ultimaSimulacao.rateioCustoFixo.toFixed(2)),
    custoTotal: Number(ultimaSimulacao.custoTotal.toFixed(2)),
    lucroLiquido: Number(ultimaSimulacao.lucroLiquido.toFixed(2)),
    liquidoKm: Number(ultimaSimulacao.liquidoKm.toFixed(2)),
    ganhoHora: Number(ultimaSimulacao.ganhoHora.toFixed(2)),
    status
  };

  adicionarCorrida(registro);
  limparCamposSimulador();

  if (typeof renderizarDashboard === 'function') {
    renderizarDashboard();
  }

  const msg =
    status === 'aceita'
      ? `Corrida ${registro.plataforma} salva como ACEITA!`
      : `Corrida ${registro.plataforma} registrada como RECUSADA.`;
  mostrarSnackBar(msg);
}

/**
 * Limpa os campos numéricos do simulador para a próxima oferta.
 */
function limparCamposSimulador() {
  const ids = ['sim-valor', 'sim-km-embarque', 'sim-km-viagem', 'sim-minutos'];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  atualizarSimulacao();
}

/**
 * Conecta os eventos de entrada em tempo real do Simulador.
 */
function inicializarSimulador() {
  const ids = ['sim-valor', 'sim-km-embarque', 'sim-km-viagem', 'sim-minutos'];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', atualizarSimulacao);
    }
  });
  selecionarPlataforma(plataformaSelecionada);
}
