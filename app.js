/* ==========================================================================
   APP.JS — ORQUESTRAÇÃO PRINCIPAL, VEÍCULO, BACKUP JSON E PWA OFFLINE
   ========================================================================== */

let temporizadorSnackBar = null;
let backupPendenteRestauracao = null;
let ofertaPendenteDeepLink = null;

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
  }, 3500);
}

/* ==========================================================================
   STATUS DE CONEXÃO OFFLINE E CABEÇALHO DINÂMICO
   ========================================================================== */

/**
 * Atualiza o indicador visual de modo offline no cabeçalho.
 */
function atualizarIndicadorOffline() {
  const badgeOffline = document.getElementById('badge-status-offline');
  if (!badgeOffline) return;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  badgeOffline.classList.toggle('hidden', !offline);
}

/**
 * Atualiza o subtítulo e o badge de custo operacional no cabeçalho (AppBar).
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
    if (!custosKm.valido) {
      elCustoKm.textContent = 'Config. pendente';
    } else if (custosKm.modeloRateio === 'por_hora') {
      elCustoKm.textContent = `${formatarMoeda(custosKm.totalKm)}/km + ${formatarMoeda(custosKm.fixoHora)}/h`;
    } else {
      elCustoKm.textContent = `${formatarMoeda(custosKm.totalKm)}/km`;
    }
  }
}

/* ==========================================================================
   NAVEGAÇÃO ENTRE TELAS (BOTTOM NAVBAR)
   ========================================================================== */

/**
 * Alterna entre as 5 telas do aplicativo e atualiza a Bottom NavBar.
 * @param {'simulador' | 'historico' | 'custos' | 'veiculo' | 'perfil'} nomeTela
 */
function mostrarTela(nomeTela) {
  const telas = {
    simulador: document.getElementById('tela-simulador'),
    historico: document.getElementById('tela-historico'),
    custos: document.getElementById('tela-custos'),
    veiculo: document.getElementById('tela-veiculo'),
    perfil: document.getElementById('tela-perfil'),
    ofertas: document.getElementById('tela-ofertas'),
    abastecimento: document.getElementById('tela-abastecimento'),
    metas: document.getElementById('tela-metas'),
    relatorios: document.getElementById('tela-relatorios'),
    mapas: document.getElementById('tela-mapas'),
    assistente: document.getElementById('tela-assistente')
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
    if (!secao) return;
    secao.classList.toggle('hidden', chave !== nomeTela);
  });

  Object.keys(botoesNav).forEach((chave) => {
    const botao = botoesNav[chave];
    if (!botao) return;
    if (chave === nomeTela) {
      botao.classList.remove('nav-inativa');
      botao.classList.add('nav-ativa');
      botao.setAttribute('aria-current', 'page');
    } else {
      botao.classList.remove('nav-ativa');
      botao.classList.add('nav-inativa');
      botao.removeAttribute('aria-current');
    }
  });

  document.querySelectorAll('[data-modulo-nav]').forEach((chip) => {
    const ativo = chip.getAttribute('data-modulo-nav') === nomeTela;
    chip.classList.remove('chip-plataforma-ativo', 'chip-plataforma-inativo');
    chip.classList.add(ativo ? 'chip-plataforma-ativo' : 'chip-plataforma-inativo');
    chip.setAttribute('aria-pressed', ativo ? 'true' : 'false');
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
    renderizarConfigPlataforma();
    atualizarSimulacao();
  }
  if (nomeTela === 'perfil' && typeof renderizarPerfil === 'function') {
    renderizarPerfil();
  }
  if (typeof renderizarPlataformaV3 === 'function') {
    renderizarPlataformaV3();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
  atualizarIcones();
}

/* ==========================================================================
   TELA 4: CONFIGURAÇÃO DO VEÍCULO E METAS
   ========================================================================== */

/**
 * Preenche o formulário da Tela 4 com os valores salvos e o rateio sincronizado.
 */
function preencherFormularioVeiculo() {
  const config = carregarConfigVeiculo();

  const map = {
    ConfigModelo: config.modelo,
    ConfigCombustivel: String(config.precoCombustivel).replace('.', ','),
    ConfigConsumo: String(config.consumoMedio).replace('.', ','),
    ConfigMetaKmDia: String(config.metaKmDiaria).replace('.', ','),
    ConfigManutencaoKm: String(config.reservaManutencaoKm).replace('.', ','),
    ConfigPneusKm: String(config.reservaPneusKm).replace('.', ','),
    ConfigMetaLucroKm: String(config.metaLucroKm).replace('.', ','),
    ConfigMetaLucroHora: String(config.metaLucroHora).replace('.', ',')
  };

  Object.keys(map).forEach((id) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) {
      el.value = map[id];
    }
  });

  atualizarResumoCustoKmConfig(config);
}

/**
 * Atualiza o card informativo de custo operacional na Tela 4.
 * @param {Object} config
 */
function atualizarResumoCustoKmConfig(config) {
  const custos = calcularCustosPorKm(config);
  const elTotal = document.getElementById('config-resumo-custo-km');
  const elDetalhes = document.getElementById('config-resumo-detalhes');
  const elFixoSinc = document.getElementById('config-custo-fixo-sincronizado');

  if (elTotal) {
    elTotal.textContent = !custos.valido
      ? 'Pendente'
      : custos.modeloRateio === 'por_hora'
        ? `${formatarMoeda(custos.totalKm)}/km + ${formatarMoeda(custos.fixoHora)}/h`
        : `${formatarMoeda(custos.totalKm)}/km`;
  }
  if (elDetalhes) {
    const parteFixa =
      custos.modeloRateio === 'por_hora'
        ? `Fixo ${formatarMoeda(custos.fixoHora)}/h`
        : `Fixo ${formatarMoeda(custos.fixoKm)}/km`;
    elDetalhes.textContent = `Combustível ${formatarMoeda(custos.combustivelKm)} + Manutenção ${formatarMoeda(custos.manutencaoKm)} + Pneus ${formatarMoeda(custos.pneusKm)} + ${parteFixa}`;
  }
  if (elFixoSinc && custos.rateio) {
    const r = custos.rateio;
    if (!r.valido) {
      elFixoSinc.textContent = r.erroRateio;
    } else if (r.modelo === 'diario') {
      elFixoSinc.textContent = `Modelo Diário (${r.diasTrabalhadosMes} dias/mês): ${formatarMoeda(r.custoFixoDiario)}/dia = ${formatarMoeda(r.custoFixoPorKm)}/km`;
    } else if (r.modelo === 'por_km') {
      elFixoSinc.textContent = `Modelo por KM (${formatarNumero(r.kmMensalEstimado, 0)} km/mês): ${formatarMoeda(r.custoFixoPorKm)}/km`;
    } else {
      elFixoSinc.textContent = `Modelo por Hora (${formatarNumero(r.horasMensaisEstimadas, 0)} h/mês): ${formatarMoeda(r.custoFixoPorHora)}/h`;
    }
  }
}

/**
 * Valida estritamente e salva as configurações do veículo e metas no localStorage.
 * @param {SubmitEvent} evento
 */
function salvarFormularioVeiculo(evento) {
  evento.preventDefault();

  const lerCampo = (id) => parseNumeroBR(document.getElementById(id)?.value || '');

  const modelo = (document.getElementById('ConfigModelo')?.value || '').trim();
  const pCombustivel = lerCampo('ConfigCombustivel');
  const pConsumo = lerCampo('ConfigConsumo');
  const pMetaKmDia = lerCampo('ConfigMetaKmDia');
  const pManutencaoKm = lerCampo('ConfigManutencaoKm');
  const pPneusKm = lerCampo('ConfigPneusKm');
  const pMetaLucroKm = lerCampo('ConfigMetaLucroKm');
  const pMetaLucroHora = lerCampo('ConfigMetaLucroHora');

  if (!modelo) {
    mostrarSnackBar('Informe o modelo do veículo.');
    return;
  }
  if (!pCombustivel.valido || pCombustivel.vazio || pCombustivel.valor < 0) {
    mostrarSnackBar('Informe um preço de combustível válido (>= 0).');
    return;
  }
  if (!pConsumo.valido || pConsumo.vazio || pConsumo.valor <= 0) {
    mostrarSnackBar('Informe um consumo médio (km/L) maior que zero.');
    return;
  }
  if (!pMetaKmDia.valido || pMetaKmDia.vazio || pMetaKmDia.valor <= 0) {
    mostrarSnackBar('Informe uma meta de quilometragem diária maior que zero.');
    return;
  }
  if (!pManutencaoKm.valido || pManutencaoKm.vazio || pManutencaoKm.valor < 0) {
    mostrarSnackBar('Informe uma reserva de manutenção válida (>= 0).');
    return;
  }
  if (!pPneusKm.valido || pPneusKm.vazio || pPneusKm.valor < 0) {
    mostrarSnackBar('Informe uma reserva para pneus válida (>= 0).');
    return;
  }
  if (!pMetaLucroKm.valido || pMetaLucroKm.vazio || pMetaLucroKm.valor <= 0) {
    mostrarSnackBar('Informe uma meta mínima de lucro por km maior que zero.');
    return;
  }
  if (!pMetaLucroHora.valido || pMetaLucroHora.vazio || pMetaLucroHora.valor <= 0) {
    mostrarSnackBar('Informe uma meta mínima de lucro por hora maior que zero.');
    return;
  }

  const pDeprec = parseNumeroBR(document.getElementById('ConfigDepreciacaoKm')?.value || '0');
  const pHodo = parseNumeroBR(document.getElementById('ConfigHodometroAtual')?.value || '0');

  const novaConfig = {
    versaoSchema: VERSAO_SCHEMA_ATUAL,
    modelo,
    precoCombustivel: Number(pCombustivel.valor.toFixed(2)),
    consumoMedio: Number(pConsumo.valor.toFixed(2)),
    metaKmDiaria: Number(pMetaKmDia.valor.toFixed(1)),
    reservaManutencaoKm: Number(pManutencaoKm.valor.toFixed(2)),
    reservaPneusKm: Number(pPneusKm.valor.toFixed(2)),
    depreciacaoKm: pDeprec.valido && !pDeprec.vazio && pDeprec.valor >= 0 ? Number(pDeprec.valor.toFixed(2)) : 0,
    hodometroAtualKm: pHodo.valido && !pHodo.vazio && pHodo.valor >= 0 ? Number(pHodo.valor.toFixed(1)) : 0,
    metaLucroKm: Number(pMetaLucroKm.valor.toFixed(2)),
    metaLucroHora: Number(pMetaLucroHora.valor.toFixed(2))
  };

  const res = salvarConfigVeiculo(novaConfig);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível salvar as configurações no dispositivo.');
    return;
  }

  // Sincroniza também o veículo ativo na coleção v3 de frota
  if (typeof obterVeiculoAtivo === 'function' && typeof salvarVeiculoCasoUso === 'function') {
    const ativo = obterVeiculoAtivo();
    if (ativo) {
      salvarVeiculoCasoUso({ ...ativo, ...novaConfig, id: ativo.id });
    }
  }

  atualizarCabecalho();
  if (typeof renderizarDespesas === 'function') {
    renderizarDespesas();
  }
  atualizarResumoCustoKmConfig(novaConfig);
  atualizarSimulacao();
  if (typeof renderizarDashboard === 'function') {
    renderizarDashboard();
  }

  mostrarSnackBar('Configurações do veículo e metas salvas localmente!');
}

/* ==========================================================================
   BACKUP E RESTAURAÇÃO EM JSON (TELA PERFIL)
   ========================================================================== */

/**
 * Exporta todos os dados do perfil ativo em um arquivo JSON com checksum FNV-1a
 * para detecção de corrupção acidental (não criptográfico).
 */
function exportarBackupJSON() {
  const usuario = typeof obterUsuarioLogado === 'function' ? obterUsuarioLogado() : null;
  const backup =
    typeof gerarBackupCompletoV3 === 'function'
      ? gerarBackupCompletoV3(usuario)
      : gerarBackupUsuario(usuario);
  const json = JSON.stringify(backup, null, 2);

  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const hoje =
    typeof obterDataLocalYYYYMMDD === 'function'
      ? obterDataLocalYYYYMMDD(new Date().toISOString())
      : new Date().toISOString().slice(0, 10);

  link.href = url;
  link.download = `compensa-rodar-backup-${hoje}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  const prefs = carregarPreferencias();
  prefs.ultimoBackupISO = backup.exportadoEmISO;
  const resPref = salvarPreferencias(prefs);
  if (typeof renderizarPerfil === 'function') {
    renderizarPerfil();
  }

  mostrarSnackBar(
    resPref.ok
      ? 'Backup JSON exportado com sucesso!'
      : 'Arquivo exportado, mas não foi possível registrar a data do backup localmente.'
  );
}

/**
 * Lê o arquivo JSON selecionado, valida estrutura/integridade e exibe prévia antes de sobrescrever.
 * @param {Event} evento
 */
function selecionarArquivoBackup(evento) {
  const input = evento.target;
  const arquivo = input && input.files && input.files[0];
  if (!arquivo) return;

  const leitor = new FileReader();
  leitor.onload = function (e) {
    const conteudo = String((e.target && e.target.result) || '');
    const validacao = validarBackup(conteudo);

    if (!validacao.valido) {
      backupPendenteRestauracao = null;
      mostrarSnackBar(validacao.erros[0] || 'Arquivo de backup inválido.');
      input.value = '';
      return;
    }

    let dadosV3Resumo = null;
    try {
      const parsedBruto = JSON.parse(conteudo);
      if (parsedBruto && parsedBruto.dados && Number(parsedBruto.versaoBackup || 1) >= 3) {
        dadosV3Resumo = {
          totalVeiculos: Array.isArray(parsedBruto.dados.veiculos) ? parsedBruto.dados.veiculos.length : 0,
          totalAbastecimentos: Array.isArray(parsedBruto.dados.abastecimentos)
            ? parsedBruto.dados.abastecimentos.length
            : 0,
          totalManutencoes: Array.isArray(parsedBruto.dados.manutencoes)
            ? parsedBruto.dados.manutencoes.length
            : 0,
          totalLancamentosCaixa: Array.isArray(parsedBruto.dados.lancamentosCaixa)
            ? parsedBruto.dados.lancamentosCaixa.length
            : 0
        };
      }
    } catch (_) {
      dadosV3Resumo = null;
    }

    backupPendenteRestauracao = {
      ...validacao,
      conteudoBruto: conteudo,
      resumoV3: dadosV3Resumo
    };
    abrirModalRestaurarBackup(backupPendenteRestauracao);
    input.value = '';
  };

  leitor.onerror = function () {
    mostrarSnackBar('Não foi possível ler o arquivo selecionado.');
    input.value = '';
  };

  leitor.readAsText(arquivo, 'utf-8');
}

/**
 * Abre o modal de confirmação detalhando o que será importado.
 * @param {Object} validacao
 */
function abrirModalRestaurarBackup(validacao) {
  const modal = document.getElementById('modal-restaurar-backup');
  const elResumo = document.getElementById('backup-resumo-importacao');
  const elAvisos = document.getElementById('backup-avisos-importacao');
  if (!modal || !elResumo) return;

  const r = validacao.resumo;
  const dataExp = r.exportadoEmISO
    ? new Date(r.exportadoEmISO).toLocaleString('pt-BR')
    : 'Não informada';

  const perfilOrigemTxt =
    r.perfilOrigem && (r.perfilOrigem.nome || r.perfilOrigem.email)
      ? `<li>• <strong>Perfil de origem:</strong> ${escaparHTML(r.perfilOrigem.nome || '')}${r.perfilOrigem.email ? ` (${escaparHTML(r.perfilOrigem.email)})` : ''}</li>`
      : '';

  const v3Itens = validacao.resumoV3
    ? `
    <li>• <strong>Veículos / Abastecimentos:</strong> ${validacao.resumoV3.totalVeiculos} / ${validacao.resumoV3.totalAbastecimentos}</li>
    <li>• <strong>Manutenções / Livro-caixa:</strong> ${validacao.resumoV3.totalManutencoes} / ${validacao.resumoV3.totalLancamentosCaixa}</li>`
    : '';

  elResumo.innerHTML = `
    ${perfilOrigemTxt}
    <li>• <strong>Veículo:</strong> ${escaparHTML(r.modeloVeiculo)}</li>
    <li>• <strong>Modelo de rateio:</strong> ${escaparHTML(r.modeloRateio)}</li>
    <li>• <strong>Corridas no histórico:</strong> ${r.totalCorridas}</li>
    <li>• <strong>Despesas fixas:</strong> ${r.totalDespesas}</li>${v3Itens}
    <li>• <strong>Versão do backup:</strong> v${validacao.versaoOrigem}</li>
    <li>• <strong>Exportado em:</strong> ${escaparHTML(dataExp)}</li>
  `;

  if (elAvisos) {
    if (validacao.avisos && validacao.avisos.length > 0) {
      elAvisos.classList.remove('hidden');
      elAvisos.textContent = validacao.avisos.join(' ');
    } else {
      elAvisos.classList.add('hidden');
      elAvisos.textContent = '';
    }
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

/**
 * Fecha o modal de restauração de backup e limpa pendência.
 */
function fecharModalRestaurarBackup() {
  backupPendenteRestauracao = null;
  const modal = document.getElementById('modal-restaurar-backup');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

/**
 * Confirma e aplica a restauração com rollback em caso de erro.
 */
function confirmarRestauracaoBackup() {
  if (!backupPendenteRestauracao) return;

  const pendente = backupPendenteRestauracao;
  const res =
    typeof restaurarBackupCompletoV3 === 'function' && pendente.conteudoBruto
      ? restaurarBackupCompletoV3(pendente.conteudoBruto)
      : restaurarBackup(pendente);
  fecharModalRestaurarBackup();

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Erro ao restaurar backup. Dados anteriores preservados.');
    return;
  }

  atualizarCabecalho();
  if (typeof renderizarDashboard === 'function') renderizarDashboard();
  if (typeof renderizarDespesas === 'function') renderizarDespesas();
  preencherFormularioVeiculo();
  if (typeof renderizarConfigPlataforma === 'function') renderizarConfigPlataforma();
  if (typeof atualizarSimulacao === 'function') atualizarSimulacao();
  if (typeof renderizarPerfil === 'function') renderizarPerfil();
  if (typeof renderizarPlataformaV3 === 'function') renderizarPlataformaV3();

  mostrarSnackBar('Backup restaurado com sucesso!');
}

/* ==========================================================================
   ÍCONES LOCAIS E SERVICE WORKER (PWA)
   ========================================================================== */

/**
 * Lê e valida parâmetros de oferta (?oferta=...) na URL inicial para preencher o simulador
 * assim que houver perfil ativo, sem criar cálculos paralelos nem salvar corrida automaticamente.
 */
function capturarOfertaDeepLinkInicial() {
  if (
    typeof window === 'undefined' ||
    !window.location ||
    !window.location.search ||
    typeof interpretarParametrosOfertaURL !== 'function'
  ) {
    return null;
  }
  const interpretada = interpretarParametrosOfertaURL(window.location.search);
  if (interpretada && interpretada.presente) {
    ofertaPendenteDeepLink = interpretada;
    return interpretada;
  }
  return null;
}

/**
 * Consome uma oferta pendente vinda de deep link e aplica no simulador ativo.
 */
function consumirOfertaPendenteDeepLink() {
  if (!ofertaPendenteDeepLink) return false;
  const pendente = ofertaPendenteDeepLink;
  ofertaPendenteDeepLink = null;
  mostrarTela('simulador');
  if (typeof aplicarOfertaRecebidaNoSimulador === 'function') {
    const ok = aplicarOfertaRecebidaNoSimulador(pendente);
    atualizarIcones();
    return ok;
  }
  return false;
}

/**
 * Atualiza os ícones SVG locais sem depender de rede.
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
  if (typeof registrarObservadorPersistencia === 'function') {
    registrarObservadorPersistencia((evento) => {
      if (evento && evento.erro) {
        mostrarSnackBar(evento.erro);
      }
    });
  }

  const formVeiculo = document.getElementById('form-veiculo');
  if (formVeiculo) {
    formVeiculo.addEventListener('submit', salvarFormularioVeiculo);
  }

  const formConcluir = document.getElementById('form-concluir-corrida');
  if (formConcluir) {
    formConcluir.addEventListener('submit', confirmarConclusaoCorrida);
  }

  [
    'ConcluirValorRecebido',
    'ConcluirTaxaDescontada',
    'ConcluirDistancia',
    'ConcluirTempo'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el && typeof atualizarPreviewConclusao === 'function') {
      el.addEventListener('input', atualizarPreviewConclusao);
    }
  });

  const formCancelar = document.getElementById('form-cancelar-corrida');
  if (formCancelar) {
    formCancelar.addEventListener('submit', confirmarCancelamentoCorrida);
  }

  const inputBackup = document.getElementById('input-restaurar-backup');
  if (inputBackup) {
    inputBackup.addEventListener('change', selecionarArquivoBackup);
  }

  const formMetas = document.getElementById('form-metas-financeiras');
  if (formMetas && typeof salvarFormularioMetas === 'function') {
    formMetas.addEventListener('submit', salvarFormularioMetas);
  }

  // Bindings dos módulos integrados v3
  const bindSubmit = (id, fn) => {
    const el = document.getElementById(id);
    if (el && typeof fn === 'function') el.addEventListener('submit', fn);
  };
  bindSubmit('form-abastecimento', typeof salvarFormularioAbastecimento === 'function' ? salvarFormularioAbastecimento : null);
  bindSubmit('form-novo-veiculo', typeof cadastrarNovoVeiculoUI === 'function' ? cadastrarNovoVeiculoUI : null);
  bindSubmit('form-manutencao', typeof salvarFormularioManutencao === 'function' ? salvarFormularioManutencao : null);
  bindSubmit('form-lancamento-caixa', typeof salvarFormularioCaixa === 'function' ? salvarFormularioCaixa : null);
  bindSubmit('form-planejamento-metas', typeof salvarFormularioPlanejamentoMetas === 'function' ? salvarFormularioPlanejamentoMetas : null);
  bindSubmit('form-mapa-registro', typeof salvarFormularioMapa === 'function' ? salvarFormularioMapa : null);
  bindSubmit('form-assistente', typeof enviarPerguntaAssistenteUI === 'function' ? enviarPerguntaAssistenteUI : null);
  bindSubmit('form-sync-config', typeof salvarConfigSyncUI === 'function' ? salvarConfigSyncUI : null);
  bindSubmit('form-supabase-auth', typeof submeterAuthSupabaseUI === 'function' ? submeterAuthSupabaseUI : null);
  bindSubmit('form-supabase-config', typeof salvarConfigSupabaseUI === 'function' ? salvarConfigSupabaseUI : null);

  if (typeof registrarOuvinteAuthSupabase === 'function' && typeof renderizarEstadoSupabaseUI === 'function') {
    registrarOuvinteAuthSupabase(() => renderizarEstadoSupabaseUI());
  }
  if (typeof registrarOuvinteEstadoSync === 'function' && typeof renderizarEstadoSupabaseUI === 'function') {
    registrarOuvinteEstadoSync(() => renderizarEstadoSupabaseUI());
  }
  if (typeof inicializarMonitorConectividadeSync === 'function') {
    inicializarMonitorConectividadeSync();
  }
  if (typeof inicializarSessaoSupabase === 'function') {
    inicializarSessaoSupabase().then(() => {
      if (typeof renderizarEstadoSupabaseUI === 'function') renderizarEstadoSupabaseUI();
    });
  }
  if (typeof registrarOuvinteInstalacaoPWA === 'function' && typeof renderizarEstadoInstalacaoPWAUI === 'function') {
    registrarOuvinteInstalacaoPWA(renderizarEstadoInstalacaoPWAUI);
  }
  if (typeof inicializarInstalacaoPWA === 'function') {
    inicializarInstalacaoPWA();
  }
  if (typeof registrarOuvinteCapturaTelaPWA === 'function' && typeof renderizarEstadoCapturaTelaUI === 'function') {
    registrarOuvinteCapturaTelaPWA(renderizarEstadoCapturaTelaUI);
  }
  if (typeof renderizarEstadoCapturaTelaUI === 'function') {
    renderizarEstadoCapturaTelaUI();
  }

  const inputCsv = document.getElementById('input-importar-csv');
  if (inputCsv && typeof importarCSVCorridasUI === 'function') {
    inputCsv.addEventListener('change', importarCSVCorridasUI);
  }

  ['RelFiltroPeriodo', 'RelFiltroPlataforma', 'RelFiltroVeiculo', 'RelFiltroEscopo'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && typeof atualizarFiltrosRelatorioUI === 'function') {
      el.addEventListener('change', atualizarFiltrosRelatorioUI);
    }
  });

  if (typeof dataHojeLocalYYYYMMDD === 'function') {
    const hoje = dataHojeLocalYYYYMMDD();
    ['FuelData', 'MntData', 'CaixaData'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && !el.value) el.value = hoje;
    });
  }

  ['filtro-data-inicio', 'filtro-data-fim'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && typeof atualizarPeriodoPersonalizado === 'function') {
      el.addEventListener('change', atualizarPeriodoPersonalizado);
    }
  });

  window.addEventListener('online', atualizarIndicadorOffline);
  window.addEventListener('offline', atualizarIndicadorOffline);
  atualizarIndicadorOffline();

  atualizarCabecalho();
  inicializarSimulador();
  renderizarDashboard();
  inicializarDespesas();
  preencherFormularioVeiculo();
  capturarOfertaDeepLinkInicial();
  if (typeof inicializarAuth === 'function') {
    inicializarAuth();
  }
  if (typeof verificarAutenticacao === 'function') {
    verificarAutenticacao();
  } else {
    mostrarTela('simulador');
    consumirOfertaPendenteDeepLink();
  }
  registrarServiceWorker();
});
