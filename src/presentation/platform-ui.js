/* ==========================================================================
   SRC/PRESENTATION/PLATFORM-UI.JS — INTERFACE DOS MÓDULOS INTEGRADOS v3
   Presentation Layer: consome exclusivamente PlatformService e Domain Layers.
   ========================================================================== */

let filtrosRelatorioV3 = {
  periodo: 'ultimos_30_dias',
  plataforma: 'todas',
  veiculoId: 'todos',
  escopoCaixa: 'todos'
};

let filtrosCaixaV3 = {
  escopo: 'todos',
  tipo: 'todos'
};

function fmtMoedaUI(v) {
  return typeof formatarMoeda === 'function'
    ? formatarMoeda(Number(v) || 0)
    : `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
}

function fmtNumUI(v, d = 1) {
  return typeof formatarNumero === 'function'
    ? formatarNumero(Number(v) || 0, d)
    : Number(v || 0).toFixed(d).replace('.', ',');
}

function escUI(s) {
  return typeof escaparHTML === 'function' ? escaparHTML(s) : String(s || '');
}

/**
 * Re-renderiza todos os painéis integrados v3 e sincroniza simulador/cabeçalho/dashboard.
 */
function sincronizarInterfacePlataformaCompleta() {
  if (typeof atualizarCabecalho === 'function') atualizarCabecalho();
  if (typeof preencherFormularioVeiculo === 'function') preencherFormularioVeiculo();
  if (typeof atualizarSimulacao === 'function') atualizarSimulacao();
  if (typeof renderizarDashboard === 'function') renderizarDashboard();
  if (typeof renderizarDespesas === 'function') renderizarDespesas();
  renderizarPlataformaV3();
  if (typeof atualizarIcones === 'function') atualizarIcones();
}

function renderizarPlataformaV3() {
  if (typeof obterContextoCompletoUsuario !== 'function') return;
  const ctx = obterContextoCompletoUsuario();
  if (!ctx.ok) return;

  renderizarBannerOnboarding(ctx);
  renderizarPanoramaConsolidadoDashboard(ctx);
  renderizarAbastecimentosUI(ctx);
  renderizarFrotaEManutencaoUI(ctx);
  renderizarFluxoCaixaUI(ctx);
  renderizarOfertasHistoricoUI(ctx);
  renderizarMetasPlanejamentoUI(ctx);
  renderizarRelatoriosUI(ctx);
  renderizarMapasUI(ctx);
  renderizarAssistenteUI(ctx);
  renderizarIntegracoesESyncUI(ctx);
  renderizarEstadoSupabaseUI();
  renderizarEstadoInstalacaoPWAUI();
  renderizarUsoStorageLocalUI();
  renderizarEstadoCapturaTelaUI();
}

function renderizarUsoStorageLocalUI() {
  const el = document.getElementById('perfil-uso-storage');
  if (!el || typeof estimarUsoStorageLocal !== 'function') return;
  const uso = estimarUsoStorageLocal();
  el.textContent = `Armazenamento local usado: ${fmtNumUI(uso.kbEstimados, 1)} KB (${uso.percentualCota5MB}% de 5 MB) • 100% salvo neste dispositivo.`;
}

/* ==========================================================================
   INSTALAÇÃO NATIVA PWA (CHROME / CHROMIUM)
   ========================================================================== */

function renderizarEstadoInstalacaoPWAUI(estadoRecebido) {
  const estado =
    estadoRecebido ||
    (typeof obterEstadoInstalacaoPWA === 'function'
      ? obterEstadoInstalacaoPWA()
      : { instalado: false, promptDisponivel: false, instrucoes: { titulo: '', passos: [] } });

  const btnHeader = document.getElementById('btn-instalar-pwa-header');
  const btnAuth = document.getElementById('btn-instalar-pwa-auth');
  const btnPerfil = document.getElementById('btn-instalar-pwa-perfil');
  const badgeInstalado = document.getElementById('pwa-install-badge');
  const statusEl = document.getElementById('pwa-install-status');
  const instrEl = document.getElementById('pwa-install-instrucoes');

  const mostrarPrompt = Boolean(estado.promptDisponivel && !estado.instalado);
  if (btnHeader) btnHeader.classList.toggle('hidden', !mostrarPrompt);
  if (btnAuth) btnAuth.classList.toggle('hidden', !mostrarPrompt);
  if (btnPerfil) btnPerfil.classList.toggle('hidden', !mostrarPrompt);

  if (badgeInstalado) {
    badgeInstalado.textContent = estado.instalado
      ? 'Instalado'
      : mostrarPrompt
        ? 'Pronto p/ instalar'
        : 'Via navegador';
    badgeInstalado.className = estado.instalado
      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800'
      : mostrarPrompt
        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#3CE393]/30 text-[#0A2623]'
        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600';
  }

  if (statusEl) {
    if (estado.instalado) {
      statusEl.textContent = 'O Compensa Rodar? já está instalado e rodando em modo aplicativo (standalone) neste aparelho.';
    } else if (mostrarPrompt) {
      statusEl.textContent = 'Instale direto na tela inicial pelo Chrome para abrir em tela cheia e usar sem internet.';
    } else {
      statusEl.textContent = 'Seu navegador ainda não liberou o botão automático agora. Você pode instalar manualmente em poucos segundos:';
    }
  }

  if (instrEl) {
    if (estado.instalado) {
      instrEl.classList.add('hidden');
      instrEl.innerHTML = '';
    } else {
      const info = estado.instrucoes || { titulo: 'Como instalar', passos: [] };
      instrEl.classList.remove('hidden');
      instrEl.innerHTML = `
        <strong class="block text-[11px] font-bold text-slate-700 mb-1">${escUI(info.titulo)}</strong>
        <ol class="list-decimal pl-4 space-y-0.5 text-[11px] text-slate-600">
          ${(info.passos || []).map((p) => `<li>${escUI(p)}</li>`).join('')}
        </ol>
      `;
    }
  }
}

async function instalarAppPWAUI() {
  if (typeof acionarInstalacaoPWA !== 'function') return;
  const res = await acionarInstalacaoPWA();
  renderizarEstadoInstalacaoPWAUI();
  if (typeof mostrarSnackBar === 'function') {
    mostrarSnackBar(res.mensagem);
  }
}

/* ==========================================================================
   CAPTURA EXPERIMENTAL DE TELA NO NAVEGADOR (GETDISPLAYMEDIA + PARSER LOCAL)
   ========================================================================== */

function aplicarOfertaParseadaNoSimuladorUI(oferta, origemRotulo) {
  if (!oferta || !oferta.ehOfertaProvavel || typeof aplicarOfertaRecebidaNoSimulador !== 'function') {
    return false;
  }
  const adaptada = {
    presente: true,
    valido: true,
    origem: origemRotulo || 'pwa_ocr_experimental',
    conferido: false,
    oferta: {
      plataforma: oferta.plataforma || 'Uber',
      valor: oferta.valor,
      kmEmbarque: oferta.kmEmbarque,
      kmViagem: oferta.kmViagem,
      tempoEmbarqueMin: oferta.tempoEmbarqueMin,
      tempoViagemMin: oferta.tempoViagemMin
    },
    pendencias: oferta.pendencias || [],
    observacoes: oferta.observacoes || [],
    avisos: oferta.avisos || []
  };
  return aplicarOfertaRecebidaNoSimulador(adaptada);
}

function renderizarEstadoCapturaTelaUI(estadoRecebido) {
  const estado =
    estadoRecebido ||
    (typeof obterEstadoCapturaTelaPWA === 'function'
      ? obterEstadoCapturaTelaPWA()
      : { suportado: false, ativo: false, status: 'inativa', mensagem: '' });

  const badge = document.getElementById('pwa-capture-badge');
  const msgEl = document.getElementById('pwa-capture-status');
  const btnStart = document.getElementById('btn-iniciar-captura-pwa');
  const btnStop = document.getElementById('btn-parar-captura-pwa');

  if (badge) {
    badge.textContent = estado.ativo ? 'Captura ativa' : estado.suportado ? 'Experimental' : 'Use no Android App';
    badge.className = estado.ativo
      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800'
      : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600';
  }
  if (msgEl) {
    msgEl.textContent = estado.ativo
      ? estado.mensagem
      : estado.motivoLimitacao || estado.mensagem || 'Compartilhamento de tela 100% local e sob sua autorização.';
  }
  if (btnStart) {
    btnStart.disabled = !estado.suportado || estado.ativo;
    btnStart.classList.toggle('hidden', estado.ativo);
  }
  if (btnStop) {
    btnStop.classList.toggle('hidden', !estado.ativo);
  }
}

async function iniciarCapturaTelaPWAUI() {
  if (typeof iniciarCapturaTelaPWA !== 'function') return;
  const res = await iniciarCapturaTelaPWA({
    intervaloMs: 2500,
    onOfertaDetectada: (oferta) => {
      aplicarOfertaParseadaNoSimuladorUI(oferta, 'pwa_screen_share');
    }
  });
  renderizarEstadoCapturaTelaUI();
  if (typeof mostrarSnackBar === 'function') {
    mostrarSnackBar(
      res.ok
        ? 'Compartilhamento de tela ativo (processamento 100% local).'
        : res.erro || 'Não foi possível compartilhar a tela.'
    );
  }
}

function pararCapturaTelaPWAUI() {
  if (typeof pararCapturaTelaPWA === 'function') {
    pararCapturaTelaPWA('Compartilhamento interrompido pelo motorista.');
  }
  renderizarEstadoCapturaTelaUI();
  if (typeof mostrarSnackBar === 'function') {
    mostrarSnackBar('Compartilhamento de tela encerrado.');
  }
}

function aplicarTextoOfertaManualPWAUI() {
  const campo = document.getElementById('PwaTextoOfertaColada');
  if (!campo || typeof interpretarTextoOfertaOCR !== 'function') return;
  const texto = String(campo.value || '').trim();
  if (!texto) {
    mostrarSnackBar('Cole o texto da oferta (ex.: UberX R$ 28,50 8,5 km 20 min).');
    return;
  }
  const parsed = interpretarTextoOfertaOCR(texto);
  if (!parsed.ehOfertaProvavel) {
    mostrarSnackBar('Não foi possível identificar uma oferta válida nesse texto. Preencha manualmente.');
    return;
  }
  aplicarOfertaParseadaNoSimuladorUI(parsed, 'pwa_parser_texto');
  campo.value = '';
  if (typeof mostrarSnackBar === 'function') {
    mostrarSnackBar(
      parsed.pendencias.length > 0
        ? 'Oferta lida! Confira os campos pendentes no simulador.'
        : 'Oferta preenchida no simulador! Confira o veredito.'
    );
  }
}

/* ==========================================================================
   ONBOARDING E GUIA
   ========================================================================== */

function renderizarBannerOnboarding(ctx) {
  const banner = document.getElementById('banner-onboarding');
  if (!banner) return;
  const concluido = Boolean(ctx.configPlataformaV3 && ctx.configPlataformaV3.onboardingConcluido);
  banner.classList.toggle('hidden', concluido);
}

function concluirOnboarding() {
  if (typeof salvarConfigPlataformaV3 === 'function') {
    salvarConfigPlataformaV3({ onboardingConcluido: true });
  }
  document.getElementById('banner-onboarding')?.classList.add('hidden');
  fecharModalOnboarding();
  if (typeof mostrarSnackBar === 'function') {
    mostrarSnackBar('Guia inicial concluído! Você pode reabri-lo em Configurações.');
  }
}

function abrirModalOnboarding() {
  const modal = document.getElementById('modal-onboarding');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function fecharModalOnboarding() {
  const modal = document.getElementById('modal-onboarding');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

/* ==========================================================================
   PANORAMA CONSOLIDADO (PONTO DE EQUILÍBRIO + MARGEM + OPERACIONAL NO DASHBOARD)
   ========================================================================== */

function renderizarPanoramaConsolidadoDashboard(ctx) {
  const box = document.getElementById('dash-panorama-v3');
  if (!box || typeof calcularPanoramaFinanceiroConsolidado !== 'function') return;

  const pan = calcularPanoramaFinanceiroConsolidado({
    configVeiculo: ctx.configVeiculo,
    despesasFixas: ctx.despesasFixas,
    configRateio: ctx.configRateio,
    corridasPeriodo: ctx.corridas,
    lancamentosCaixa: ctx.lancamentosCaixa,
    abastecimentos: ctx.abastecimentos,
    manutencoes: ctx.manutencoes
  });

  const margemTxt =
    pan.realizadoCorridas.margemLiquidaPct !== null
      ? `${fmtNumUI(pan.realizadoCorridas.margemLiquidaPct, 1)}%`
      : '—';
  const consumoTxt = pan.realizadoOperacional.consumoMedioRealKmL
    ? `${fmtNumUI(pan.realizadoOperacional.consumoMedioRealKmL, 1)} km/L`
    : 'Sem média real';
  const eqDiaTxt =
    pan.pontoEquilibrio && pan.pontoEquilibrio.viavel && pan.pontoEquilibrio.faturamentoEquilibrioDiario !== null
      ? `${fmtMoedaUI(pan.pontoEquilibrio.faturamentoEquilibrioDiario)}/dia (${fmtNumUI(pan.pontoEquilibrio.kmEquilibrioDiario, 0)} km)`
      : 'Conclua corridas para estimar';

  box.innerHTML = `
    <div class="grid grid-cols-2 gap-2 text-xs">
      <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
        <span class="block text-[10px] text-slate-500 font-semibold">Margem Líquida (Corridas)</span>
        <strong class="text-sm font-extrabold text-[#0A2623]">${escUI(margemTxt)}</strong>
      </div>
      <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
        <span class="block text-[10px] text-slate-500 font-semibold">Saldo Operacional Caixa</span>
        <strong class="text-sm font-extrabold ${pan.realizadoOperacional.fluxoCaixa.saldoOperacional >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${escUI(fmtMoedaUI(pan.realizadoOperacional.fluxoCaixa.saldoOperacional))}</strong>
      </div>
      <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
        <span class="block text-[10px] text-slate-500 font-semibold">Consumo Real (Tanque Cheio)</span>
        <strong class="text-xs font-extrabold text-slate-800">${escUI(consumoTxt)}</strong>
      </div>
      <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
        <span class="block text-[10px] text-slate-500 font-semibold">Ponto de Equilíbrio (Est.)</span>
        <strong class="text-xs font-extrabold text-slate-800">${escUI(eqDiaTxt)}</strong>
      </div>
    </div>
    ${
      pan.realizadoOperacional.alertasManutencaoUrgentes > 0
        ? `<p class="mt-2 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">Alerta: ${pan.realizadoOperacional.alertasManutencaoUrgentes} manutenção(ões) vencida(s) na aba Veículo e Manutenção.</p>`
        : ''
    }
  `;
}

/* ==========================================================================
   ABASTECIMENTO (TELA ABASTECIMENTO)
   ========================================================================== */

function renderizarAbastecimentosUI(ctx) {
  const resumoEl = document.getElementById('fuel-resumo-cards');
  const listaEl = document.getElementById('fuel-lista');
  const alertaEl = document.getElementById('fuel-inconsistencias');
  if (!resumoEl || !listaEl) return;

  const stats = calcularEstatisticasAbastecimento(ctx.abastecimentos, {
    veiculoId: ctx.veiculoAtivo ? ctx.veiculoAtivo.id : undefined
  });

  resumoEl.innerHTML = `
    <div class="bg-[#0A2623] text-white rounded-2xl p-3">
      <span class="block text-[10px] text-white/70">Total Gasto</span>
      <strong class="text-base font-extrabold text-[#3CE393]">${escUI(fmtMoedaUI(stats.totalGasto))}</strong>
      <span class="block text-[10px] text-white/70">${fmtNumUI(stats.totalLitros, 1)} L • ${stats.totalAbastecimentos} reg.</span>
    </div>
    <div class="bg-white rounded-2xl p-3 border border-slate-200">
      <span class="block text-[10px] text-slate-500">Consumo Real Médio</span>
      <strong class="text-base font-extrabold text-slate-900">${stats.consumoMedioRealKmL ? `${fmtNumUI(stats.consumoMedioRealKmL, 2)} km/L` : '—'}</strong>
      <span class="block text-[10px] text-slate-500">${stats.custoCombustivelRealPorKm ? `${fmtMoedaUI(stats.custoCombustivelRealPorKm)}/km real` : 'Requer 2 tanques cheios'}</span>
    </div>
  `;

  if (alertaEl) {
    if (stats.inconsistencias.length > 0) {
      alertaEl.classList.remove('hidden');
      alertaEl.innerHTML = stats.inconsistencias
        .slice(0, 3)
        .map((inc) => `<p>• ${escUI(inc.data)}: ${escUI(inc.motivo)}</p>`)
        .join('');
    } else {
      alertaEl.classList.add('hidden');
      alertaEl.innerHTML = '';
    }
  }

  if (ctx.abastecimentos.length === 0) {
    listaEl.innerHTML =
      '<p class="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center">Nenhum abastecimento registrado. Ao registrar, o preço/litro e o consumo real sincronizam automaticamente com o simulador e o fluxo de caixa.</p>';
    return;
  }

  listaEl.innerHTML = ctx.abastecimentos
    .slice(0, 20)
    .map(
      (a) => `
      <article class="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <strong class="text-xs font-bold text-slate-900">${escUI(a.posto)}</strong>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-bold ${a.tanqueCheio ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
              ${a.tanqueCheio ? 'Tanque cheio' : 'Parcial'}
            </span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5">
            ${escUI(a.data)} • ${escUI(a.combustivel)} • ${fmtNumUI(a.litros, 2)} L × ${fmtMoedaUI(a.precoPorLitro)} • ${fmtNumUI(a.hodometroKm, 0)} km
          </p>
        </div>
        <div class="text-right shrink-0">
          <strong class="block text-xs font-extrabold text-rose-700">${escUI(fmtMoedaUI(a.valorTotal))}</strong>
          <button type="button" onclick="removerAbastecimentoUI('${escUI(a.id)}')" class="text-[10px] font-bold text-slate-400 hover:text-rose-600 mt-0.5">Excluir</button>
        </div>
      </article>
    `
    )
    .join('');
}

function salvarFormularioAbastecimento(evento) {
  evento.preventDefault();
  const res = registrarAbastecimentoCasoUso({
    data: document.getElementById('FuelData')?.value,
    posto: document.getElementById('FuelPosto')?.value,
    combustivel: document.getElementById('FuelTipo')?.value,
    litros: document.getElementById('FuelLitros')?.value,
    precoPorLitro: document.getElementById('FuelPrecoLitro')?.value,
    valorTotal: document.getElementById('FuelValorTotal')?.value,
    hodometroKm: document.getElementById('FuelHodometro')?.value,
    tanqueCheio: Boolean(document.getElementById('FuelTanqueCheio')?.checked)
  });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Verifique os dados do abastecimento.');
    return;
  }

  ['FuelPosto', 'FuelLitros', 'FuelPrecoLitro', 'FuelValorTotal'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Abastecimento salvo! Combustível do veículo e caixa atualizados sem duplicidade.');
}

function removerAbastecimentoUI(id) {
  const res = excluirAbastecimentoCasoUso(id);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Erro ao excluir abastecimento.');
    return;
  }
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Abastecimento e lançamento de caixa vinculados removidos.');
}

/* ==========================================================================
   VEÍCULOS E MANUTENÇÃO (TELA VEÍCULO)
   ========================================================================== */

function renderizarFrotaEManutencaoUI(ctx) {
  const selVeiculos = document.getElementById('lista-veiculos-frota');
  const alertasEl = document.getElementById('manutencao-alertas');
  const listaMntEl = document.getElementById('manutencao-lista');
  const elDeprec = document.getElementById('ConfigDepreciacaoKm');
  const elHodo = document.getElementById('ConfigHodometroAtual');

  if (elDeprec && document.activeElement !== elDeprec && ctx.veiculoAtivo) {
    elDeprec.value = String(ctx.veiculoAtivo.depreciacaoKm || 0).replace('.', ',');
  }
  if (elHodo && document.activeElement !== elHodo && ctx.veiculoAtivo) {
    elHodo.value = String(ctx.veiculoAtivo.hodometroAtualKm || 0).replace('.', ',');
  }

  if (selVeiculos) {
    selVeiculos.innerHTML = ctx.veiculos
      .map((v) => {
        const ativo = ctx.veiculoAtivo && v.id === ctx.veiculoAtivo.id;
        return `
          <button
            type="button"
            onclick="trocarVeiculoAtivoUI('${escUI(v.id)}')"
            class="px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              ativo ? 'chip-plataforma-ativo' : 'chip-plataforma-inativo'
            }"
          >
            ${escUI(v.modelo)}${v.placa ? ` (${escUI(v.placa)})` : ''}
          </button>
        `;
      })
      .join('');
  }

  const resumo = calcularResumoManutencao(ctx.manutencoes, ctx.veiculoAtivo);
  if (alertasEl) {
    if (resumo.alertas.length === 0) {
      alertasEl.innerHTML =
        '<p class="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">Nenhuma revisão vencida ou próxima no veículo ativo.</p>';
    } else {
      alertasEl.innerHTML = resumo.alertas
        .map(
          (al) => `
          <div class="rounded-xl px-3 py-2 text-xs border ${
            al.severidade === 'vencida'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }">
            <strong class="block font-bold">${al.severidade === 'vencida' ? 'VENCIDA' : 'PRÓXIMA'} • ${escUI(al.categoriaRotulo)}: ${escUI(al.descricao)}</strong>
            <span class="text-[11px]">${escUI(al.motivo)}</span>
          </div>
        `
        )
        .join('');
    }
  }

  if (listaMntEl) {
    if (ctx.manutencoes.length === 0) {
      listaMntEl.innerHTML =
        '<p class="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center">Nenhuma manutenção registrada. Cadastre serviços para receber alertas por data e hodômetro.</p>';
    } else {
      listaMntEl.innerHTML = ctx.manutencoes
        .slice(0, 20)
        .map(
          (m) => `
          <article class="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <strong class="block text-xs font-bold text-slate-900">${escUI(m.categoriaRotulo)} — ${escUI(m.descricao)}</strong>
              <p class="text-[11px] text-slate-500">
                ${escUI(m.data)} • ${fmtNumUI(m.hodometroKm, 0)} km
                ${m.proximaRevisaoKm ? ` • Próx.: ${fmtNumUI(m.proximaRevisaoKm, 0)} km` : ''}
                ${m.proximaRevisaoData ? ` • Próx.: ${escUI(m.proximaRevisaoData)}` : ''}
              </p>
            </div>
            <div class="text-right shrink-0">
              <strong class="block text-xs font-extrabold text-rose-700">${escUI(fmtMoedaUI(m.valor))}</strong>
              <button type="button" onclick="removerManutencaoUI('${escUI(m.id)}')" class="text-[10px] font-bold text-slate-400 hover:text-rose-600">Excluir</button>
            </div>
          </article>
        `
        )
        .join('');
    }
  }
}

function trocarVeiculoAtivoUI(veiculoId) {
  const res = selecionarVeiculoAtivoCasoUso(veiculoId);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível alternar veículo.');
    return;
  }
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Veículo ativo atualizado no simulador e nos relatórios.');
}

function cadastrarNovoVeiculoUI(evento) {
  evento.preventDefault();
  const res = salvarVeiculoCasoUso({
    modelo: document.getElementById('NovoVeiculoModelo')?.value,
    placa: document.getElementById('NovoVeiculoPlaca')?.value,
    hodometroAtualKm: document.getElementById('NovoVeiculoHodometro')?.value || 0,
    depreciacaoKm: document.getElementById('NovoVeiculoDepreciacao')?.value || 0
  });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Informe os dados válidos do veículo.');
    return;
  }
  ['NovoVeiculoModelo', 'NovoVeiculoPlaca', 'NovoVeiculoHodometro', 'NovoVeiculoDepreciacao'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar(`Veículo "${res.veiculo.modelo}" cadastrado e ativado!`);
}

function salvarFormularioManutencao(evento) {
  evento.preventDefault();
  const res = registrarManutencaoCasoUso({
    categoria: document.getElementById('MntCategoria')?.value,
    data: document.getElementById('MntData')?.value,
    hodometroKm: document.getElementById('MntHodometro')?.value,
    descricao: document.getElementById('MntDescricao')?.value,
    valor: document.getElementById('MntValor')?.value,
    proximaRevisaoData: document.getElementById('MntProximaData')?.value,
    proximaRevisaoKm: document.getElementById('MntProximaKm')?.value
  });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Dados inválidos na manutenção.');
    return;
  }
  ['MntDescricao', 'MntValor', 'MntProximaData', 'MntProximaKm'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Manutenção registrada e integrada ao fluxo de caixa!');
}

function removerManutencaoUI(id) {
  const res = excluirManutencaoCasoUso(id);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Erro ao excluir manutenção.');
    return;
  }
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Manutenção e lançamento vinculado removidos.');
}

/* ==========================================================================
   FLUXO DE CAIXA E DESPESAS OPERACIONAIS x PESSOAIS (TELA CUSTOS / FINANCEIRO)
   ========================================================================== */

function filtrarCaixaUI(campo, valor) {
  filtrosCaixaV3[campo] = valor;
  renderizarPlataformaV3();
}

function renderizarFluxoCaixaUI(ctx) {
  const resumoEl = document.getElementById('caixa-resumo-cards');
  const listaEl = document.getElementById('caixa-lista-lancamentos');
  if (!resumoEl || !listaEl) return;

  const fluxo = calcularFluxoCaixa(ctx.lancamentosCaixa, filtrosCaixaV3);

  resumoEl.innerHTML = `
    <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5">
      <span class="block text-[10px] font-semibold text-emerald-800">Receitas Op.</span>
      <strong class="text-sm font-extrabold text-emerald-900">${escUI(fmtMoedaUI(fluxo.receitasOperacionais))}</strong>
    </div>
    <div class="bg-rose-50 border border-rose-200 rounded-2xl p-2.5">
      <span class="block text-[10px] font-semibold text-rose-800">Despesas Op.</span>
      <strong class="text-sm font-extrabold text-rose-900">${escUI(fmtMoedaUI(fluxo.despesasOperacionais))}</strong>
    </div>
    <div class="bg-amber-50 border border-amber-200 rounded-2xl p-2.5">
      <span class="block text-[10px] font-semibold text-amber-800">Pessoais</span>
      <strong class="text-sm font-extrabold text-amber-900">${escUI(fmtMoedaUI(fluxo.despesasPessoais))}</strong>
    </div>
    <div class="bg-[#0A2623] text-white rounded-2xl p-2.5">
      <span class="block text-[10px] text-white/70">Saldo Geral</span>
      <strong class="text-sm font-extrabold ${fluxo.saldoGeral >= 0 ? 'text-[#3CE393]' : 'text-rose-300'}">${escUI(fmtMoedaUI(fluxo.saldoGeral))}</strong>
    </div>
  `;

  if (fluxo.lancamentosFiltrados.length === 0) {
    listaEl.innerHTML =
      '<p class="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center">Nenhum lançamento de caixa no filtro selecionado.</p>';
    return;
  }

  listaEl.innerHTML = fluxo.lancamentosFiltrados
    .slice(0, 25)
    .map((l) => {
      const ehManual = l.origemContabil === 'manual';
      return `
        <article class="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <strong class="text-xs font-bold text-slate-900 truncate">${escUI(l.titulo)}</strong>
              <span class="text-[10px] px-1.5 py-0.5 rounded-md font-bold ${l.escopo === 'pessoal' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}">${escUI(l.escopo)}</span>
              <span class="text-[10px] text-slate-400">origem: ${escUI(l.origemContabil)}</span>
            </div>
            <p class="text-[11px] text-slate-500">${escUI(l.data)} • ${escUI(l.categoria)} • ${escUI(l.recorrencia)}</p>
          </div>
          <div class="text-right shrink-0">
            <strong class="block text-xs font-extrabold ${l.tipo === 'receita' ? 'text-emerald-700' : 'text-rose-700'}">
              ${l.tipo === 'receita' ? '+' : '-'} ${escUI(fmtMoedaUI(l.valor))}
            </strong>
            ${
              ehManual
                ? `<button type="button" onclick="removerLancamentoCaixaUI('${escUI(l.id)}')" class="text-[10px] font-bold text-slate-400 hover:text-rose-600">Excluir</button>`
                : '<span class="text-[9px] text-slate-400">Vinculado</span>'
            }
          </div>
        </article>
      `;
    })
    .join('');
}

function salvarFormularioCaixa(evento) {
  evento.preventDefault();
  const res = registrarLancamentoCaixaCasoUso({
    data: document.getElementById('CaixaData')?.value,
    tipo: document.getElementById('CaixaTipo')?.value,
    escopo: document.getElementById('CaixaEscopo')?.value,
    categoria: document.getElementById('CaixaCategoria')?.value,
    titulo: document.getElementById('CaixaTitulo')?.value,
    valor: document.getElementById('CaixaValor')?.value,
    recorrencia: document.getElementById('CaixaRecorrencia')?.value
  });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Verifique os dados do lançamento.');
    return;
  }
  ['CaixaTitulo', 'CaixaValor'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Lançamento registrado no fluxo de caixa!');
}

function removerLancamentoCaixaUI(id) {
  const res = excluirLancamentoCaixaCasoUso(id);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível excluir lançamento.');
    return;
  }
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Lançamento removido do caixa.');
}

/* ==========================================================================
   OFERTAS (TELA OFERTAS)
   ========================================================================== */

function renderizarOfertasHistoricoUI(ctx) {
  const listaEl = document.getElementById('ofertas-lista');
  if (!listaEl) return;

  if (ctx.ofertas.length === 0) {
    listaEl.innerHTML =
      '<p class="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center">Nenhuma oferta registrada ainda. Simule uma corrida ou encaminhe pelo Android Companion.</p>';
    return;
  }

  listaEl.innerHTML = ctx.ofertas
    .slice(0, 25)
    .map(
      (o) => `
      <article class="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <strong class="text-xs font-bold text-slate-900">${escUI(o.plataforma)} • ${escUI(fmtMoedaUI(o.valorInformado))}</strong>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-700">${escUI(o.status)}</span>
            <span class="text-[10px] text-emerald-700 font-semibold">${escUI(o.origem)}</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-0.5">
            ${fmtNumUI(o.distanciaTotalKm, 1)} km • ${o.tempoTotalMin} min • Lucro est.: ${escUI(fmtMoedaUI(o.lucroEstimado))}
          </p>
        </div>
        <span class="text-[10px] font-bold uppercase text-slate-500 shrink-0">${escUI(o.veredito)}</span>
      </article>
    `
    )
    .join('');
}

/* ==========================================================================
   METAS E PLANEJAMENTO (TELA METAS)
   ========================================================================== */

function renderizarMetasPlanejamentoUI(ctx) {
  const container = document.getElementById('metas-planejamento-conteudo');
  if (!container || typeof avaliarMetasPlanejamento !== 'function') return;

  const aval = avaliarMetasPlanejamento({
    metasConfig: ctx.metasPlanejamento,
    corridas: ctx.corridas,
    lancamentosCaixa: ctx.lancamentosCaixa
  });

  // Preenche inputs do formulário de planejamento mensal/semanal/diário
  const m = ctx.metasPlanejamento;
  if (m) {
    const mapa = {
      PlanMetaDiariaLucro: m.diaria.lucro,
      PlanMetaDiariaHoras: m.diaria.horas,
      PlanMetaSemanalLucro: m.semanal.lucro,
      PlanMetaSemanalKm: m.semanal.km,
      PlanMetaMensalLucro: m.mensal.lucro,
      PlanMetaMensalEconomia: m.mensal.economia
    };
    Object.entries(mapa).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) {
        el.value = String(val).replace('.', ',');
      }
    });
  }

  const fmtUnidade = (val, un) =>
    un === 'BRL' ? fmtMoedaUI(val) : `${fmtNumUI(val, 1)} ${un}`;

  container.innerHTML = ['diaria', 'semanal', 'mensal']
    .map((chave) => {
      const h = aval[chave];
      const itens = [
        ['Faturamento', h.metricas.faturamento],
        ['Lucro Líquido', h.metricas.lucro],
        ['Horas', h.metricas.horas],
        ['Quilômetros', h.metricas.km],
        ['Economia Líquida', h.metricas.economia]
      ];
      return `
        <div class="bg-white border border-slate-200 rounded-3xl p-4 space-y-2.5">
          <div class="flex items-center justify-between">
            <strong class="text-sm font-extrabold text-[#0A2623]">${escUI(h.rotulo)}</strong>
            <span class="text-[10px] text-slate-500">${h.diasDecorridos}/${h.diasTotais} dia(s)</span>
          </div>
          <div class="space-y-2">
            ${itens
              .map(([nome, met]) => {
                if (!met.ativa) {
                  return `<div class="text-[11px] text-slate-400 flex justify-between"><span>${escUI(nome)}</span><span>Desativada</span></div>`;
                }
                return `
                  <div class="space-y-1">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-semibold text-slate-700">${escUI(nome)}</span>
                      <span class="font-bold text-slate-900">${escUI(fmtUnidade(met.realizado, met.unidade))} / ${escUI(fmtUnidade(met.alvo, met.unidade))} (${fmtNumUI(met.percentual, 0)}%)</span>
                    </div>
                    <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div class="h-full ${met.atingida ? 'bg-emerald-600' : 'bg-[#0A2623]'}" style="width: ${met.percentualBarra}%"></div>
                    </div>
                    <p class="text-[10px] text-slate-500">
                      ${
                        met.ehEstimativa
                          ? `Projeção estimada: <strong>${escUI(fmtUnidade(met.projecaoEstimada, met.unidade))}</strong> — ${escUI(met.rotuloProjecao)}`
                          : escUI(met.rotuloProjecao)
                      }
                    </p>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    })
    .join('');
}

function salvarFormularioPlanejamentoMetas(evento) {
  evento.preventDefault();
  const atual = carregarMetasPlanejamento();
  const ler = (id, fallback) => {
    const p = parseNumeroBR(document.getElementById(id)?.value || '');
    return p.valido && !p.vazio && p.valor >= 0 ? p.valor : fallback;
  };
  const atualizado = {
    diaria: {
      ...atual.diaria,
      lucro: ler('PlanMetaDiariaLucro', atual.diaria.lucro),
      horas: ler('PlanMetaDiariaHoras', atual.diaria.horas)
    },
    semanal: {
      ...atual.semanal,
      lucro: ler('PlanMetaSemanalLucro', atual.semanal.lucro),
      km: ler('PlanMetaSemanalKm', atual.semanal.km)
    },
    mensal: {
      ...atual.mensal,
      lucro: ler('PlanMetaMensalLucro', atual.mensal.lucro),
      economia: ler('PlanMetaMensalEconomia', atual.mensal.economia)
    }
  };
  const res = salvarMetasPlanejamento(atualizado);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Falha ao salvar metas de planejamento.');
    return;
  }
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Planejamento de metas salvo e sincronizado!');
}

/* ==========================================================================
   RELATÓRIOS COMBINÁVEIS E IMPORTAÇÃO CSV (TELA RELATÓRIOS)
   ========================================================================== */

function atualizarFiltrosRelatorioUI() {
  filtrosRelatorioV3 = {
    periodo: document.getElementById('RelFiltroPeriodo')?.value || 'ultimos_30_dias',
    plataforma: document.getElementById('RelFiltroPlataforma')?.value || 'todas',
    veiculoId: document.getElementById('RelFiltroVeiculo')?.value || 'todos',
    escopoCaixa: document.getElementById('RelFiltroEscopo')?.value || 'todos'
  };
  renderizarPlataformaV3();
}

function renderizarRelatoriosUI(ctx) {
  const elResumo = document.getElementById('relatorio-resultado-box');
  const selVeh = document.getElementById('RelFiltroVeiculo');
  if (!elResumo) return;

  if (selVeh && selVeh.options.length <= 1 && ctx.veiculos.length > 0) {
    selVeh.innerHTML =
      '<option value="todos">Todos os veículos</option>' +
      ctx.veiculos.map((v) => `<option value="${escUI(v.id)}">${escUI(v.modelo)}</option>`).join('');
  }

  const rel = gerarRelatorioConsolidado(ctx, filtrosRelatorioV3);
  if (!rel.valido) {
    elResumo.innerHTML = `<p class="text-xs text-rose-700">${escUI(rel.erro)}</p>`;
    return;
  }

  const r = rel.resumoCorridas;
  const op = rel.panorama.realizadoOperacional;
  elResumo.innerHTML = `
    <div class="bg-slate-50 rounded-2xl p-3 border border-slate-200 space-y-2 text-xs">
      <div class="flex justify-between">
        <span class="text-slate-500">Período:</span>
        <strong class="text-slate-900">${escUI(rel.filtros.intervaloDescricao)}</strong>
      </div>
      <div class="flex justify-between">
        <span class="text-slate-500">Corridas concluídas:</span>
        <strong class="text-slate-900">${r.totalCorridasConcluidas}</strong>
      </div>
      <div class="flex justify-between">
        <span class="text-slate-500">Faturamento bruto / Lucro:</span>
        <strong class="text-emerald-700">${escUI(fmtMoedaUI(r.faturamentoBruto))} / ${escUI(fmtMoedaUI(r.lucroLiquido))}</strong>
      </div>
      <div class="flex justify-between">
        <span class="text-slate-500">Combustível / Manutenção pagos:</span>
        <strong class="text-rose-700">${escUI(fmtMoedaUI(op.combustivelPago))} / ${escUI(fmtMoedaUI(op.manutencaoPaga))}</strong>
      </div>
      <div class="flex justify-between">
        <span class="text-slate-500">Saldo operacional de caixa:</span>
        <strong class="${op.fluxoCaixa.saldoOperacional >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${escUI(fmtMoedaUI(op.fluxoCaixa.saldoOperacional))}</strong>
      </div>
    </div>
  `;
}

function exportarRelatorioConsolidadoCSVUI() {
  const ctx = obterContextoCompletoUsuario();
  if (!ctx.ok) return;
  const rel = gerarRelatorioConsolidado(ctx, filtrosRelatorioV3);
  const csv = gerarCSVRelatorioConsolidado(rel);
  if (!csv) {
    mostrarSnackBar('Não foi possível gerar o CSV do relatório.');
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `compensa-rodar-relatorio-${dataHojeLocalYYYYMMDD()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  mostrarSnackBar('Relatório consolidado CSV exportado!');
}

function importarCSVCorridasUI(evento) {
  const arquivo = evento.target?.files?.[0];
  if (!arquivo) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    const res = importarCorridasCSVCasoUso(String(leitor.result || ''));
    evento.target.value = '';
    if (!res.ok) {
      mostrarSnackBar((res.erros && res.erros[0]) || 'Nenhum registro válido encontrado no CSV.');
      return;
    }
    sincronizarInterfacePlataformaCompleta();
    mostrarSnackBar(`${res.importadas} corrida(s) importada(s), ${res.ignoradas} duplicada(s)/ignorada(s).`);
  };
  leitor.readAsText(arquivo, 'utf-8');
}

/* ==========================================================================
   MAPAS E INTELIGÊNCIA GEOGRÁFICA (TELA MAPAS)
   ========================================================================== */

function renderizarMapasUI(ctx) {
  const svgBox = document.getElementById('mapa-visualizacao-box');
  const regioesEl = document.getElementById('mapa-regioes-lista');
  const chkConsent = document.getElementById('MapaConsentimentoGPS');
  if (!svgBox || !regioesEl) return;

  if (chkConsent) {
    chkConsent.checked = Boolean(ctx.configPlataformaV3 && ctx.configPlataformaV3.consentimentoGeolocalizacao);
  }

  const provedor = obterProvedorMapaAtivo();
  svgBox.innerHTML = provedor.renderizar(ctx.localizacoes, { titulo: 'Histórico autorizado' });

  const analise = analisarDesempenhoPorRegiao(ctx.localizacoes);
  if (analise.regioes.length === 0) {
    regioesEl.innerHTML = `<p class="text-[11px] text-slate-500">${escUI(analise.avisoTransparencia)}</p>`;
    return;
  }

  regioesEl.innerHTML =
    analise.regioes
      .slice(0, 8)
      .map(
        (rg) => `
      <div class="bg-white border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2 text-xs">
        <div>
          <strong class="block font-bold text-slate-900">${escUI(rg.regiao)}</strong>
          <span class="text-[11px] text-slate-500">${rg.qtdRegistros} registro(s) • ${fmtNumUI(rg.distanciaTotalKm, 1)} km</span>
        </div>
        <div class="text-right">
          <strong class="block font-extrabold text-emerald-700">${escUI(fmtMoedaUI(rg.lucroTotal))}</strong>
          <span class="text-[10px] text-slate-500">média ${escUI(fmtMoedaUI(rg.mediaLucro))}</span>
        </div>
      </div>
    `
      )
      .join('') +
    `<p class="text-[10px] text-slate-400 pt-1">${escUI(analise.avisoTransparencia)}</p>`;
}

function alternarConsentimentoGPSUI() {
  const ativo = Boolean(document.getElementById('MapaConsentimentoGPS')?.checked);
  salvarConfigPlataformaV3({ consentimentoGeolocalizacao: ativo });
  mostrarSnackBar(
    ativo
      ? 'Consentimento de geolocalização ativado (uso local mediante ação explícita).'
      : 'Consentimento de geolocalização revogado.'
  );
}

async function preencherGPSAtualNoMapaUI() {
  const cfg = carregarConfigPlataformaV3();
  const res = await capturarPosicaoAtualComConsentimento(Boolean(cfg.consentimentoGeolocalizacao));
  if (!res.ok) {
    mostrarSnackBar(res.erro);
    return;
  }
  const elLat = document.getElementById('MapaLatOrigem');
  const elLng = document.getElementById('MapaLngOrigem');
  if (elLat) elLat.value = String(res.lat);
  if (elLng) elLng.value = String(res.lng);
  mostrarSnackBar(`Coordenadas capturadas localmente (precisão ~${res.precisaoMetros} m).`);
}

function salvarFormularioMapa(evento) {
  evento.preventDefault();
  const latRaw = document.getElementById('MapaLatOrigem')?.value || '';
  const lngRaw = document.getElementById('MapaLngOrigem')?.value || '';
  const res = registrarLocalizacaoCasoUso({
    regiaoOrigem: document.getElementById('MapaOrigem')?.value,
    regiaoDestino: document.getElementById('MapaDestino')?.value,
    plataforma: document.getElementById('MapaPlataforma')?.value,
    valor: parseNumeroBR(document.getElementById('MapaValor')?.value || '0').valor || 0,
    lucroLiquido: parseNumeroBR(document.getElementById('MapaLucro')?.value || '0').valor || 0,
    distanciaKm: parseNumeroBR(document.getElementById('MapaDistancia')?.value || '0').valor || 0,
    latOrigem: latRaw,
    lngOrigem: lngRaw,
    capturadoPorGPS: Boolean(latRaw && lngRaw)
  });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Preencha origem e destino válidos.');
    return;
  }
  ['MapaOrigem', 'MapaDestino', 'MapaValor', 'MapaLucro', 'MapaDistancia', 'MapaLatOrigem', 'MapaLngOrigem'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    }
  );
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Registro geográfico salvo com sucesso!');
}

/* ==========================================================================
   ASSISTENTE DE INTELIGÊNCIA FINANCEIRA (TELA ASSISTENTE)
   ========================================================================== */

function renderizarAssistenteUI(ctx) {
  const diagEl = document.getElementById('assistente-diagnostico');
  if (!diagEl || typeof gerarDiagnosticoFinanceiroLocal !== 'function') return;

  const diag = gerarDiagnosticoFinanceiroLocal(ctx);
  const blocoLista = (titulo, itens, cor) =>
    itens.length > 0
      ? `<div class="rounded-2xl p-3 border ${cor}"><strong class="block text-xs font-bold mb-1">${escUI(titulo)}</strong><ul class="space-y-1 text-[11px]">${itens.map((x) => `<li>• ${escUI(x)}</li>`).join('')}</ul></div>`
      : '';

  diagEl.innerHTML = `
    <div class="bg-[#0A2623] text-white rounded-2xl p-3.5 text-xs leading-relaxed">
      <span class="block text-[10px] font-bold text-[#3CE393] uppercase mb-1">Resumo do Analista Local (100% Offline)</span>
      ${escUI(diag.resumoExecutivo)}
    </div>
    ${blocoLista('Alertas de Custo e Manutenção', diag.alertasCusto, 'bg-rose-50 border-rose-200 text-rose-900')}
    ${blocoLista('Padrões Identificados nos Seus Dados', [...diag.insights, ...diag.padroes], 'bg-emerald-50 border-emerald-200 text-emerald-950')}
    ${blocoLista('Sugestões de Metas (Estimativas)', diag.sugestoesMetas, 'bg-amber-50 border-amber-200 text-amber-950')}
  `;
}

async function enviarPerguntaAssistenteUI(evento) {
  if (evento && typeof evento.preventDefault === 'function') evento.preventDefault();
  const input = document.getElementById('AssistentePergunta');
  const respostaBox = document.getElementById('assistente-resposta-box');
  if (!input || !respostaBox) return;

  const ctx = obterContextoCompletoUsuario();
  if (!ctx.ok) return;

  const res = await consultarAssistenteFinanceiro(input.value, ctx, {
    consentimentoIAExterna: Boolean(ctx.configPlataformaV3 && ctx.configPlataformaV3.consentimentoIAExterna)
  });

  const payload = res.ok ? res : res.fallback || { resposta: res.erro, detalhes: [] };
  respostaBox.classList.remove('hidden');
  respostaBox.innerHTML = `
    <strong class="block text-xs font-bold text-[#0A2623] mb-1">Resposta (${escUI(payload.provedor || 'local')})</strong>
    <p class="text-xs text-slate-800 leading-snug">${escUI(payload.resposta)}</p>
    ${
      payload.detalhes && payload.detalhes.length > 0
        ? `<ul class="mt-2 space-y-0.5 text-[11px] text-slate-600">${payload.detalhes.map((d) => `<li>• ${escUI(d)}</li>`).join('')}</ul>`
        : ''
    }
  `;
}

function aplicarPerguntaRapidaAssistente(texto) {
  const input = document.getElementById('AssistentePergunta');
  if (input) input.value = texto;
  enviarPerguntaAssistenteUI();
}

/* ==========================================================================
   INTEGRAÇÕES DE PLATAFORMAS, SYNC OPCIONAL E AUDITORIA (TELA CONFIGURAÇÕES/PERFIL)
   ========================================================================== */

function renderizarIntegracoesESyncUI(ctx) {
  const platBox = document.getElementById('config-plataformas-integracao');
  const auditBox = document.getElementById('config-auditoria-lista');
  const elSyncUrl = document.getElementById('ConfigSyncUrl');
  const elSyncStatus = document.getElementById('config-sync-status');

  if (platBox && typeof listarStatusIntegracoesPlataformas === 'function') {
    platBox.innerHTML = listarStatusIntegracoesPlataformas()
      .map(
        (p) => `
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px]">
          <div class="flex items-center justify-between gap-2">
            <strong class="font-bold text-slate-800">${escUI(p.nome)}</strong>
            <span class="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-900">${escUI(p.statusIntegracao)}</span>
          </div>
          <p class="text-slate-600 mt-1">${escUI(p.motivoTecnico)}</p>
          <p class="text-emerald-800 font-semibold mt-0.5">Canais ativos: ${escUI(p.canaisAutorizadosAtivos.join(', '))}</p>
        </div>
      `
      )
      .join('');
  }

  if (elSyncUrl && document.activeElement !== elSyncUrl) {
    elSyncUrl.value = (ctx.configPlataformaV3 && ctx.configPlataformaV3.syncEndpointUrl) || '';
  }
  if (elSyncStatus) {
    const ult = ctx.configPlataformaV3 && ctx.configPlataformaV3.ultimoSyncISO;
    elSyncStatus.textContent = ult
      ? `Última sincronização remota: ${new Date(ult).toLocaleString('pt-BR')}`
      : 'Modo 100% local offline ativo (nenhum servidor remoto conectado).';
  }

  if (auditBox) {
    if (ctx.auditoria.length === 0) {
      auditBox.innerHTML = '<p class="text-[11px] text-slate-400">Sem eventos recentes de auditoria financeira.</p>';
    } else {
      auditBox.innerHTML = ctx.auditoria
        .slice(0, 8)
        .map(
          (a) =>
            `<p class="text-[10px] text-slate-600 border-b border-slate-100 pb-1"><strong>[${escUI(a.entidade)}/${escUI(a.acao)}]</strong> ${escUI(a.resumo)}</p>`
        )
        .join('');
    }
  }
}

function salvarConfigSyncUI(evento) {
  evento.preventDefault();
  const url = (document.getElementById('ConfigSyncUrl')?.value || '').trim();
  if (!url) {
    salvarConfigPlataformaV3({ syncEndpointUrl: '', syncHabilitado: false });
    sincronizarInterfacePlataformaCompleta();
    mostrarSnackBar('Sincronização remota desativada. Operando em modo 100% local.');
    return;
  }
  const val = validarUrlBackendSegura(url);
  if (!val.ok) {
    mostrarSnackBar(val.erro);
    return;
  }
  salvarConfigPlataformaV3({ syncEndpointUrl: val.urlBase, syncHabilitado: true });
  sincronizarInterfacePlataformaCompleta();
  mostrarSnackBar('Endpoint de backend salvo (HTTPS/localhost). Use seu token de sessão para sincronizar.');
}

/* ==========================================================================
   SUPABASE AUTH, CONEXÃO/SYNC, MIGRAÇÃO CONTROLADA E RESOLUÇÃO DE CONFLITOS
   ========================================================================== */

let planoMigracaoSupabasePendente = null;

const ROTULOS_ESTADO_SYNC = {
  local_offline: { texto: 'Local/offline', classeBadge: 'bg-slate-100 text-slate-700' },
  conectado_supabase: { texto: 'Conectado ao Supabase', classeBadge: 'bg-sky-100 text-sky-900' },
  sincronizando: { texto: 'Sincronizando...', classeBadge: 'bg-indigo-100 text-indigo-900' },
  sincronizado: { texto: 'Sincronizado', classeBadge: 'bg-emerald-100 text-emerald-900' },
  conflito_pendente: { texto: 'Conflito pendente', classeBadge: 'bg-amber-100 text-amber-900' },
  falha_sincronizacao: { texto: 'Falha de sincronização', classeBadge: 'bg-rose-100 text-rose-900' }
};

function renderizarEstadoSupabaseUI() {
  const cfg =
    typeof obterConfigSupabaseAtiva === 'function'
      ? obterConfigSupabaseAtiva()
      : { configurado: false, url: '', publishableKey: '' };
  const auth =
    typeof obterEstadoAuthSupabase === 'function'
      ? obterEstadoAuthSupabase()
      : { configurado: false, autenticado: false, sessaoExpirada: false, usuario: null };
  const sync =
    typeof obterResumoEstadoSync === 'function'
      ? obterResumoEstadoSync()
      : { estado: 'local_offline', pendentes: 0, conflitosPendentes: 0, ultimaSincronizacaoISO: null, ultimoErro: '' };

  const metaEstado = ROTULOS_ESTADO_SYNC[sync.estado] || ROTULOS_ESTADO_SYNC.local_offline;

  const badgeHeader = document.getElementById('badge-status-sync');
  if (badgeHeader) {
    badgeHeader.textContent = metaEstado.texto;
    // Modo local padrão não polui o cabeçalho com avisos desnecessários de sincronização
    const mostrarNoHeader = Boolean(cfg.configurado || sync.estado !== 'local_offline');
    badgeHeader.classList.toggle('hidden', !mostrarNoHeader);
  }

  const badgePerfil = document.getElementById('supabase-estado-badge');
  if (badgePerfil) {
    badgePerfil.textContent = metaEstado.texto;
    badgePerfil.className = `px-2 py-0.5 rounded-full text-[10px] font-bold ${metaEstado.classeBadge}`;
  }

  const detalheEl = document.getElementById('supabase-estado-detalhe');
  if (detalheEl) {
    if (!cfg.configurado) {
      detalheEl.textContent =
        'Modo 100% local offline ativo. Nenhum projeto Supabase configurado (nenhum dado remoto fictício exibido).';
    } else if (auth.sessaoExpirada) {
      detalheEl.textContent =
        'Sessão Supabase expirada. Entre novamente na aba Conta Nuvem para retomar a sincronização; seus dados locais seguem preservados.';
    } else if (!auth.autenticado) {
      detalheEl.textContent =
        `Projeto configurado (${cfg.url}), aguardando login em Conta Nuvem (Supabase Auth). Dados locais isolados até autorização explícita.`;
    } else {
      const ult = sync.ultimaSincronizacaoISO
        ? `Última sync: ${new Date(sync.ultimaSincronizacaoISO).toLocaleString('pt-BR')}`
        : 'Ainda não sincronizado';
      detalheEl.textContent =
        `Conta ${auth.usuario.email} • ${ult} • Fila: ${sync.pendentes} pend. • Conflitos: ${sync.conflitosPendentes}${sync.ultimoErro ? ` • ${sync.ultimoErro}` : ''}`;
    }
  }

  const avisoAuth = document.getElementById('supabase-auth-aviso');
  if (avisoAuth) {
    avisoAuth.innerHTML = cfg.configurado
      ? `<strong>Supabase Auth ativo (${escUI(cfg.url)}):</strong> autentique sua conta em nuvem com RLS. Perfis locais nunca são mesclados automaticamente por e-mail.`
      : '<strong>Supabase Auth desabilitado:</strong> configure <code>SUPABASE_URL</code> e <code>SUPABASE_PUBLISHABLE_KEY</code> em Configurações ou continue usando perfis locais offline.';
  }

  const elUrl = document.getElementById('ConfigSupabaseUrl');
  const elKey = document.getElementById('ConfigSupabaseKey');
  if (elUrl && document.activeElement !== elUrl) elUrl.value = cfg.url || '';
  if (elKey && document.activeElement !== elKey) elKey.value = cfg.publishableKey || '';

  const btnConf = document.getElementById('btn-abrir-conflitos-sync');
  if (btnConf) {
    btnConf.classList.toggle('hidden', !(sync.conflitosPendentes > 0));
    if (sync.conflitosPendentes > 0) {
      btnConf.textContent = `Resolver ${sync.conflitosPendentes} Conflito(s) Financeiro(s)`;
    }
  }
}

function salvarConfigSupabaseUI(evento) {
  evento.preventDefault();
  if (typeof salvarConfigSupabaseRuntime !== 'function') return;
  const url = (document.getElementById('ConfigSupabaseUrl')?.value || '').trim();
  const publishableKey = (document.getElementById('ConfigSupabaseKey')?.value || '').trim();
  const res = salvarConfigSupabaseRuntime({ url, publishableKey });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Configuração Supabase inválida.');
    return;
  }
  renderizarEstadoSupabaseUI();
  mostrarSnackBar(
    res.configurado
      ? 'Configuração pública Supabase salva (HTTPS + Publishable Key). Faça login na aba Conta Nuvem.'
      : 'Supabase desabilitado. Operando em modo 100% local offline.'
  );
}

async function submeterAuthSupabaseUI(evento) {
  evento.preventDefault();
  const modo = document.getElementById('SupabaseAuthModo')?.value || 'login';
  const nome = document.getElementById('SupabaseAuthNome')?.value || '';
  const email = document.getElementById('SupabaseAuthEmail')?.value || '';
  const senha = document.getElementById('SupabaseAuthSenha')?.value || '';

  const res =
    modo === 'registro'
      ? await cadastrarContaSupabase({ nome, email, senha })
      : await entrarContaSupabase({ email, senha });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível autenticar no Supabase.');
    renderizarEstadoSupabaseUI();
    return;
  }

  if (res.aguardaConfirmacaoEmail) {
    mostrarSnackBar(res.mensagem);
    renderizarEstadoSupabaseUI();
    return;
  }

  // Salva apenas metadados públicos da sessão autenticada (JAMAIS a senha!)
  if (res.usuario && typeof salvarUsuarioLogado === 'function') {
    salvarUsuarioLogado(res.usuario);
    document.getElementById('form-supabase-auth')?.reset();
    if (typeof verificarAutenticacao === 'function') verificarAutenticacao();
    renderizarEstadoSupabaseUI();
    mostrarSnackBar(`Autenticado no Supabase como ${res.usuario.nome}!`);
  }
}

async function recuperarSenhaSupabaseUI() {
  const email = (document.getElementById('SupabaseAuthEmail')?.value || '').trim();
  const res = await solicitarRecuperacaoSenhaSupabase(email);
  mostrarSnackBar(res.ok ? res.mensagem : res.erro || 'Falha na recuperação de senha.');
}

async function sincronizarSupabaseManualUI() {
  if (typeof executarSincronizacaoOfflineFirst !== 'function') return;
  const auth = obterEstadoAuthSupabase();
  if (!auth.configurado) {
    mostrarSnackBar('Supabase não configurado. Seus dados seguem salvos localmente.');
    return;
  }
  if (!auth.autenticado || !auth.usuario) {
    mostrarSnackBar('Entre em uma conta Supabase antes de sincronizar.');
    return;
  }
  const res = await executarSincronizacaoOfflineFirst({ userId: auth.usuario.id, force: true });
  renderizarEstadoSupabaseUI();
  mostrarSnackBar(
    res.ok
      ? `Sincronização concluída (${res.aplicadas} aplicada(s), ${res.idempotentes} idempotente(s)).`
      : res.erro || 'Sincronização com pendências ou conflitos. Dados locais preservados.'
  );
}

function abrirWizardMigracaoSupabaseUI() {
  const auth = typeof obterEstadoAuthSupabase === 'function' ? obterEstadoAuthSupabase() : null;
  if (!auth || !auth.autenticado || !auth.session) {
    mostrarSnackBar('Autentique-se no Supabase primeiro para importar um perfil local para a nuvem.');
    return;
  }
  const localUserId = typeof obterIdUsuarioAtivo === 'function' ? obterIdUsuarioAtivo() : null;
  const plano = prepararPlanoMigracaoLocalParaSupabase({
    localUserId,
    supabaseSession: auth.session
  });
  if (!plano.ok) {
    mostrarSnackBar(plano.erro || 'Não foi possível preparar o plano de importação.');
    return;
  }
  planoMigracaoSupabasePendente = plano;
  const box = document.getElementById('migracao-supabase-resumo');
  if (box) {
    const r = plano.resumo;
    box.innerHTML = `
      <p><strong>Backup local de segurança criado automaticamente.</strong></p>
      <p>• Veículos: <strong>${r.veiculos}</strong> • Despesas fixas: <strong>${r.despesasFixas}</strong></p>
      <p>• Corridas: <strong>${r.corridas}</strong> • Ofertas: <strong>${r.ofertas}</strong></p>
      <p>• Abastecimentos: <strong>${r.abastecimentos}</strong> • Manutenções: <strong>${r.manutencoes}</strong></p>
      <p>• Lançamentos Caixa: <strong>${r.lancamentosCaixa}</strong> • Metas: <strong>${r.metas}</strong></p>
      <p class="text-[11px] text-slate-500 pt-1">IDs preservados e proteção contra duplicidade ativa. Dados locais não serão apagados.</p>
    `;
  }
  const chk = document.getElementById('MigracaoSupabaseConsentimento');
  if (chk) chk.checked = false;
  const modal = document.getElementById('modal-migracao-supabase');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function fecharModalMigracaoSupabase() {
  planoMigracaoSupabasePendente = null;
  const modal = document.getElementById('modal-migracao-supabase');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

async function confirmarMigracaoSupabaseUI() {
  const chk = document.getElementById('MigracaoSupabaseConsentimento');
  if (!chk || !chk.checked) {
    mostrarSnackBar('Marque a autorização explícita antes de iniciar a importação.');
    return;
  }
  const auth = obterEstadoAuthSupabase();
  const res = await executarMigracaoLocalParaSupabase({
    plano: planoMigracaoSupabasePendente,
    autorizacaoExplicita: true,
    supabaseSession: auth.session
  });
  fecharModalMigracaoSupabase();
  renderizarEstadoSupabaseUI();
  mostrarSnackBar(
    res.ok
      ? 'Importação para o Supabase concluída e verificada com sucesso!'
      : res.erro || 'Falha na importação. Seus dados locais foram preservados.'
  );
}

function abrirModalConflitosSyncUI() {
  const auth = typeof obterEstadoAuthSupabase === 'function' ? obterEstadoAuthSupabase() : null;
  if (!auth || !auth.usuario) return;
  const conflitos = carregarConflitosSync(auth.usuario.id).filter((c) => c.status === 'pendente');
  const box = document.getElementById('lista-conflitos-sync');
  if (box) {
    if (conflitos.length === 0) {
      box.innerHTML = '<p class="text-xs text-slate-500">Nenhum conflito financeiro pendente.</p>';
    } else {
      box.innerHTML = conflitos
        .map(
          (c) => `
          <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs space-y-2">
            <div>
              <strong class="block text-amber-950">${escUI(c.entityType)} • ID ${escUI(c.entityId)}</strong>
              <span class="text-[11px] text-amber-800">Revisão base local: v${c.baseRevision} vs Remoto: v${c.remoteRevision}</span>
            </div>
            <div class="grid grid-cols-2 gap-1.5">
              <button type="button" onclick="resolverConflitoSyncUI('${escUI(c.id)}', 'manter_local')" class="py-1.5 rounded-lg bg-[#0A2623] text-[#3CE393] font-bold text-[11px]">Manter Local</button>
              <button type="button" onclick="resolverConflitoSyncUI('${escUI(c.id)}', 'aceitar_remoto')" class="py-1.5 rounded-lg bg-white border border-slate-300 text-slate-800 font-bold text-[11px]">Aceitar Remoto</button>
            </div>
          </div>
        `
        )
        .join('');
    }
  }
  const modal = document.getElementById('modal-conflitos-sync');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function fecharModalConflitosSync() {
  const modal = document.getElementById('modal-conflitos-sync');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function resolverConflitoSyncUI(conflictId, estrategia) {
  const auth = obterEstadoAuthSupabase();
  if (!auth || !auth.usuario) return;
  const res = resolverConflitoSincronizacao({
    userId: auth.usuario.id,
    conflictId,
    estrategia
  });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível resolver o conflito.');
    return;
  }
  renderizarEstadoSupabaseUI();
  abrirModalConflitosSyncUI();
  mostrarSnackBar(`Conflito resolvido (${estrategia === 'manter_local' ? 'versão local mantida' : 'versão remota aceita'}).`);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    sincronizarInterfacePlataformaCompleta,
    renderizarPlataformaV3,
    concluirOnboarding,
    abrirModalOnboarding,
    fecharModalOnboarding,
    salvarFormularioAbastecimento,
    removerAbastecimentoUI,
    trocarVeiculoAtivoUI,
    cadastrarNovoVeiculoUI,
    salvarFormularioManutencao,
    removerManutencaoUI,
    filtrarCaixaUI,
    salvarFormularioCaixa,
    removerLancamentoCaixaUI,
    salvarFormularioPlanejamentoMetas,
    atualizarFiltrosRelatorioUI,
    exportarRelatorioConsolidadoCSVUI,
    importarCSVCorridasUI,
    alternarConsentimentoGPSUI,
    preencherGPSAtualNoMapaUI,
    salvarFormularioMapa,
    enviarPerguntaAssistenteUI,
    aplicarPerguntaRapidaAssistente,
    salvarConfigSyncUI,
    renderizarEstadoSupabaseUI,
    salvarConfigSupabaseUI,
    submeterAuthSupabaseUI,
    recuperarSenhaSupabaseUI,
    sincronizarSupabaseManualUI,
    abrirWizardMigracaoSupabaseUI,
    fecharModalMigracaoSupabase,
    confirmarMigracaoSupabaseUI,
    abrirModalConflitosSyncUI,
    fecharModalConflitosSync,
    resolverConflitoSyncUI,
    renderizarUsoStorageLocalUI,
    renderizarEstadoInstalacaoPWAUI,
    instalarAppPWAUI,
    renderizarEstadoCapturaTelaUI,
    iniciarCapturaTelaPWAUI,
    pararCapturaTelaPWAUI,
    aplicarTextoOfertaManualPWAUI
  };
}
