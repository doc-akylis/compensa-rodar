/* ==========================================================================
   APP.JS — ORQUESTRAÇÃO PRINCIPAL, NAVEGAÇÃO E CONFIGURAÇÃO DO VEÍCULO
   ========================================================================== */

let temporizadorSnackBar = null;

/* ==========================================================================
   NOTIFICAÇÃO FLUTUANTE (SNACKBAR / TOAST)
   ========================================================================== */

/**
 * Exibe a notificação flutuante na parte inferior da tela.
 * @param {string} mensagem
 */
function mostrarSnackBar(mensagem) {
  const snackbar = document.getElementById('snackbar');
  const texto = document.getElementById('snackbar-texto');

  if (!snackbar || !texto) return;

  texto.textContent = mensagem;
  snackbar.classList.remove('snackbar-oculto');
  snackbar.classList.add('snackbar-visivel');

  if (temporizadorSnackBar) {
    clearTimeout(temporizadorSnackBar);
  }

  temporizadorSnackBar = setTimeout(() => {
    snackbar.classList.remove('snackbar-visivel');
    snackbar.classList.add('snackbar-oculto');
  }, 3000);
}

/* ==========================================================================
   CABEÇALHO DINÂMICO (MODELO DO VEÍCULO E CUSTO POR KM)
   ========================================================================== */

/**
 * Atualiza o subtítulo e o badge de custo por km no cabeçalho (AppBar).
 */
function atualizarCabecalho() {
  const config = carregarConfigVeiculo();
  const custosKm = calcularCustosPorKm(config);

  const elModelo = document.getElementById('header-modelo-veiculo');
  const elCustoKm = document.getElementById('header-custo-km');

  if (elModelo) {
    elModelo.textContent = config.modelo || 'Meu Veículo';
  }
  if (elCustoKm) {
    elCustoKm.textContent = `${formatarMoeda(custosKm.totalKm)}/km`;
  }
}

/* ==========================================================================
   NAVEGAÇÃO ENTRE TELAS (BOTTOM NAVBAR)
   ========================================================================== */

/**
 * Alterna entre as 4 telas do aplicativo e atualiza a Bottom NavBar.
 * @param {'simulador' | 'historico' | 'custos' | 'veiculo'} nomeTela
 */
function mostrarTela(nomeTela) {
  const telas = {
    simulador: document.getElementById('tela-simulador'),
    historico: document.getElementById('tela-historico'),
    custos: document.getElementById('tela-custos'),
    veiculo: document.getElementById('tela-veiculo'),
    perfil: document.getElementById('tela-perfil')
  };

  const botoesNav = {
    simulador: document.getElementById('nav-simulador'),
    historico: document.getElementById('nav-historico'),
    custos: document.getElementById('nav-custos'),
    veiculo: document.getElementById('nav-veiculo'),
    perfil: document.getElementById('nav-perfil')
  };

  Object.keys(telas).forEach((chave) => {
    const secao = telas[chave];
    const botao = botoesNav[chave];
    if (!secao || !botao) return;

    if (chave === nomeTela) {
      secao.classList.remove('hidden');
      botao.classList.remove('nav-inativa');
      botao.classList.add('nav-ativa');
      botao.setAttribute('aria-current', 'page');
    } else {
      secao.classList.add('hidden');
      botao.classList.remove('nav-ativa');
      botao.classList.add('nav-inativa');
      botao.removeAttribute('aria-current');
    }
  });

  if (nomeTela === 'historico' && typeof renderizarDashboard === 'function') {
    renderizarDashboard();
  }
  if (nomeTela === 'custos' && typeof renderizarDespesas === 'function') {
    renderizarDespesas();
  }
  if (nomeTela === 'veiculo') {
    preencherFormularioVeiculo();
  }
  if (nomeTela === 'simulador' && typeof atualizarSimulacao === 'function') {
    atualizarSimulacao();
  }
  if (nomeTela === 'perfil' && typeof renderizarPerfil === 'function') {
    renderizarPerfil();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
  atualizarIcones();
}

/* ==========================================================================
   TELA 4: CONFIGURAÇÃO DO VEÍCULO E METAS
   ========================================================================== */

/**
 * Preenche o formulário da Tela 4 com os valores salvos no localStorage.
 */
function preencherFormularioVeiculo() {
  const config = carregarConfigVeiculo();

  const map = {
    ConfigModelo: config.modelo,
    ConfigCombustivel: config.precoCombustivel,
    ConfigConsumo: config.consumoMedio,
    ConfigCustoFixo: config.custoFixoDiario,
    ConfigMetaKmDia: config.metaKmDiaria,
    ConfigManutencaoKm: config.reservaManutencaoKm,
    ConfigMetaLucroKm: config.metaLucroKm,
    ConfigMetaLucroHora: config.metaLucroHora
  };

  Object.keys(map).forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = map[id];
  });

  atualizarResumoCustoKmConfig(config);
}

/**
 * Atualiza o card informativo de custo/km dentro da Tela 4.
 * @param {Object} config
 */
function atualizarResumoCustoKmConfig(config) {
  const custos = calcularCustosPorKm(config);
  const elTotal = document.getElementById('config-resumo-custo-km');
  const elDetalhes = document.getElementById('config-resumo-detalhes');

  if (elTotal) {
    elTotal.textContent = `${formatarMoeda(custos.totalKm)}/km`;
  }
  if (elDetalhes) {
    elDetalhes.textContent = `Combustível ${formatarMoeda(custos.combustivelKm)} + Manutenção ${formatarMoeda(custos.manutencaoKm)} + Fixo ${formatarMoeda(custos.fixoKm)}`;
  }
}

/**
 * Valida e salva as configurações do veículo e metas no localStorage.
 * @param {SubmitEvent} evento
 */
function salvarFormularioVeiculo(evento) {
  evento.preventDefault();

  const lerNumero = (id) => {
    const val = (document.getElementById(id)?.value || '').replace(',', '.');
    return parseFloat(val);
  };

  const modelo = (document.getElementById('ConfigModelo')?.value || '').trim();
  const precoCombustivel = lerNumero('ConfigCombustivel');
  const consumoMedio = lerNumero('ConfigConsumo');
  const custoFixoDiario = lerNumero('ConfigCustoFixo');
  const metaKmDiaria = lerNumero('ConfigMetaKmDia');
  const reservaManutencaoKm = lerNumero('ConfigManutencaoKm');
  const metaLucroKm = lerNumero('ConfigMetaLucroKm');
  const metaLucroHora = lerNumero('ConfigMetaLucroHora');

  if (!modelo) {
    mostrarSnackBar('Informe o modelo do veículo.');
    return;
  }
  if (!Number.isFinite(precoCombustivel) || precoCombustivel <= 0) {
    mostrarSnackBar('Informe um preço de combustível válido.');
    return;
  }
  if (!Number.isFinite(consumoMedio) || consumoMedio <= 0) {
    mostrarSnackBar('Informe um consumo médio (km/L) válido.');
    return;
  }
  if (!Number.isFinite(custoFixoDiario) || custoFixoDiario < 0) {
    mostrarSnackBar('Informe um custo fixo diário válido.');
    return;
  }
  if (!Number.isFinite(metaKmDiaria) || metaKmDiaria <= 0) {
    mostrarSnackBar('Informe uma meta de quilometragem diária maior que zero.');
    return;
  }
  if (!Number.isFinite(reservaManutencaoKm) || reservaManutencaoKm < 0) {
    mostrarSnackBar('Informe uma reserva de manutenção válida.');
    return;
  }
  if (!Number.isFinite(metaLucroKm) || metaLucroKm <= 0) {
    mostrarSnackBar('Informe uma meta mínima de lucro por km válida.');
    return;
  }
  if (!Number.isFinite(metaLucroHora) || metaLucroHora <= 0) {
    mostrarSnackBar('Informe uma meta mínima de lucro por hora válida.');
    return;
  }

  const novaConfig = {
    modelo,
    precoCombustivel: Number(precoCombustivel.toFixed(2)),
    consumoMedio: Number(consumoMedio.toFixed(2)),
    custoFixoDiario: Number(custoFixoDiario.toFixed(2)),
    metaKmDiaria: Number(metaKmDiaria.toFixed(1)),
    reservaManutencaoKm: Number(reservaManutencaoKm.toFixed(2)),
    metaLucroKm: Number(metaLucroKm.toFixed(2)),
    metaLucroHora: Number(metaLucroHora.toFixed(2))
  };

  salvarConfigVeiculo(novaConfig);
  atualizarCabecalho();
  atualizarResumoCustoKmConfig(novaConfig);
  atualizarSimulacao();

  mostrarSnackBar('Configurações do veículo e metas salvas!');
}

/* ==========================================================================
   ÍCONES LUCIDE E SERVICE WORKER (PWA)
   ========================================================================== */

/**
 * Atualiza os ícones SVG do Lucide sem gerar erros caso esteja offline.
 */
function atualizarIcones() {
  if (
    typeof window.lucide !== 'undefined' &&
    typeof window.lucide.createIcons === 'function'
  ) {
    window.lucide.createIcons();
  }
}

/**
 * Registra o Service Worker de forma segura.
 */
function registrarServiceWorker() {
  const ambienteSeguro =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if ('serviceWorker' in navigator && ambienteSeguro) {
    navigator.serviceWorker.register('./sw.js').catch((erro) => {
      console.warn('Registro do Service Worker ignorado:', erro);
    });
  }
}

/* ==========================================================================
   INICIALIZAÇÃO DO APLICATIVO
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const formVeiculo = document.getElementById('form-veiculo');
  if (formVeiculo) {
    formVeiculo.addEventListener('submit', salvarFormularioVeiculo);
  }

  atualizarCabecalho();
  inicializarSimulador();
  renderizarDashboard();
  inicializarDespesas();
  preencherFormularioVeiculo();
  if (typeof inicializarAuth === 'function') {
    inicializarAuth();
  }
  if (typeof verificarAutenticacao === 'function') {
    verificarAutenticacao();
  } else {
    mostrarTela('simulador');
  }
  registrarServiceWorker();
});
