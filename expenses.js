/* ==========================================================================
   EXPENSES.JS — FONTE ÚNICA DE VERDADE E RATEIO DE CUSTOS FIXOS MENSAIS
   ========================================================================== */

/**
 * Calcula o rateio de custos fixos com base exclusivamente no modelo ativo.
 * Nunca soma dois ou três modelos simultaneamente.
 * @param {Array<Object>} [despesasEntrada]
 * @param {Object} [configRateioEntrada]
 * @param {Object} [configVeiculoEntrada]
 * @returns {Object}
 */
function calcularRateioCustosFixos(
  despesasEntrada,
  configRateioEntrada,
  configVeiculoEntrada
) {
  const despesas = Array.isArray(despesasEntrada)
    ? despesasEntrada
    : typeof carregarDespesasFixas === 'function'
      ? carregarDespesasFixas()
      : [];

  const rateio =
    configRateioEntrada && typeof configRateioEntrada === 'object'
      ? configRateioEntrada
      : typeof carregarConfigRateio === 'function'
        ? carregarConfigRateio()
        : {
          modelo: 'diario',
          diasTrabalhadosMes: 25,
          kmMensalEstimado: 5000,
          horasMensaisEstimadas: 200
        };

  const veiculo =
    configVeiculoEntrada && typeof configVeiculoEntrada === 'object'
      ? configVeiculoEntrada
      : typeof carregarConfigVeiculo === 'function'
        ? carregarConfigVeiculo()
        : { metaKmDiaria: 200 };

  const totalMensalCentavos = despesas.reduce((acc, d) => {
    const val = Number(d && d.valorMensal);
    if (!Number.isFinite(val) || val < 0) return acc;
    const c = typeof paraCentavos === 'function' ? paraCentavos(val) : Math.round(val * 100);
    return acc + (c !== null ? c : 0);
  }, 0);
  const totalMensal =
    typeof deCentavos === 'function'
      ? deCentavos(totalMensalCentavos)
      : Number((totalMensalCentavos / 100).toFixed(2));

  const modelo = ['diario', 'por_km', 'por_hora'].includes(rateio.modelo)
    ? rateio.modelo
    : 'diario';

  const diasTrabalhadosMes = Number(rateio.diasTrabalhadosMes);
  const kmMensalEstimado = Number(rateio.kmMensalEstimado);
  const horasMensaisEstimadas = Number(rateio.horasMensaisEstimadas);
  const metaKmDiaria = Number(veiculo.metaKmDiaria);

  let valido = true;
  let erroRateio = '';
  let campoFaltante = null;
  let custoFixoDiario = 0;
  let custoFixoPorKm = 0;
  let custoFixoPorHora = 0;

  if (modelo === 'diario') {
    if (!Number.isFinite(diasTrabalhadosMes) || diasTrabalhadosMes < 1 || diasTrabalhadosMes > 31) {
      valido = false;
      campoFaltante = 'diasTrabalhadosMes';
      erroRateio =
        'Informe os dias trabalhados no mês (1 a 31) para calcular o rateio diário dos custos fixos.';
    } else if (!Number.isFinite(metaKmDiaria) || metaKmDiaria <= 0) {
      valido = false;
      campoFaltante = 'metaKmDiaria';
      erroRateio =
        'Informe uma meta de km/dia maior que zero na aba Veículo para converter o custo fixo diário em R$/km.';
    } else {
      custoFixoDiario = totalMensal / diasTrabalhadosMes;
      custoFixoPorKm = custoFixoDiario / metaKmDiaria;
    }
  } else if (modelo === 'por_km') {
    if (!Number.isFinite(kmMensalEstimado) || kmMensalEstimado <= 0) {
      valido = false;
      campoFaltante = 'kmMensalEstimado';
      erroRateio =
        'Informe a quilometragem mensal estimada (> 0 km) para calcular o rateio fixo por km.';
    } else {
      custoFixoPorKm = totalMensal / kmMensalEstimado;
    }
  } else if (modelo === 'por_hora') {
    if (!Number.isFinite(horasMensaisEstimadas) || horasMensaisEstimadas <= 0) {
      valido = false;
      campoFaltante = 'horasMensaisEstimadas';
      erroRateio =
        'Informe as horas trabalhadas estimadas no mês (> 0 h) para calcular o rateio fixo por hora.';
    } else {
      custoFixoPorHora = totalMensal / horasMensaisEstimadas;
    }
  }

  return {
    valido,
    erroRateio,
    campoFaltante,
    modelo,
    totalMensal,
    diasTrabalhadosMes: Number.isFinite(diasTrabalhadosMes) ? diasTrabalhadosMes : 0,
    kmMensalEstimado: Number.isFinite(kmMensalEstimado) ? kmMensalEstimado : 0,
    horasMensaisEstimadas: Number.isFinite(horasMensaisEstimadas) ? horasMensaisEstimadas : 0,
    metaKmDiaria: Number.isFinite(metaKmDiaria) ? metaKmDiaria : 0,
    custoFixoDiario,
    custoFixoPorKm,
    custoFixoPorHora
  };
}

/**
 * Mantido por compatibilidade com chamadas legadas.
 * @returns {Object}
 */
function calcularResumoDespesas() {
  const resumo = calcularRateioCustosFixos();
  return {
    ...resumo,
    diasTrabalhados: resumo.diasTrabalhadosMes
  };
}

/**
 * Sincroniza automaticamente a fonte única de custos fixos em todas as telas do app.
 */
function sincronizarCustosFixosNoApp() {
  renderizarDespesas();
  if (typeof atualizarCabecalho === 'function') {
    atualizarCabecalho();
  }
  if (typeof preencherFormularioVeiculo === 'function') {
    preencherFormularioVeiculo();
  }
  if (typeof atualizarSimulacao === 'function') {
    atualizarSimulacao();
  }
  if (typeof renderizarDashboard === 'function') {
    renderizarDashboard();
  }
}

/**
 * Renderiza o resumo do rateio, seletor de modalidade, inputs e lista de despesas fixas.
 */
function renderizarDespesas() {
  const despesas = carregarDespesasFixas();
  const rateio = carregarConfigRateio();
  const resumo = calcularRateioCustosFixos(despesas, rateio);

  const elTotalMensal = document.getElementById('custos-total-mensal');
  const elValorLabel = document.getElementById('custos-rateio-label');
  const elValorPrincipal = document.getElementById('custos-diario-calculado');
  const elImpacto = document.getElementById('custos-impacto-simulador');
  const elAlerta = document.getElementById('custos-rateio-alerta');
  const elAlertaTexto = document.getElementById('custos-rateio-alerta-texto');

  const elDiasLabel = document.getElementById('custos-dias-label');
  const elSlider = document.getElementById('custos-dias-slider');
  const elKmMensal = document.getElementById('custos-km-mensal');
  const elHorasMensais = document.getElementById('custos-horas-mensais');

  const boxDiario = document.getElementById('rateio-config-diario');
  const boxKm = document.getElementById('rateio-config-km');
  const boxHora = document.getElementById('rateio-config-hora');

  const listaEl = document.getElementById('lista-despesas-fixas');
  const vazioEl = document.getElementById('despesas-vazio');

  if (elTotalMensal) elTotalMensal.textContent = formatarMoeda(resumo.totalMensal);

  // Atualiza estado visual dos 3 botões de modalidade
  document.querySelectorAll('[data-modelo-rateio]').forEach((btn) => {
    const ativo = btn.getAttribute('data-modelo-rateio') === resumo.modelo;
    btn.classList.remove('chip-plataforma-ativo', 'chip-plataforma-inativo');
    btn.classList.add(ativo ? 'chip-plataforma-ativo' : 'chip-plataforma-inativo');
    btn.setAttribute('aria-pressed', ativo ? 'true' : 'false');
  });

  if (boxDiario) boxDiario.classList.toggle('hidden', resumo.modelo !== 'diario');
  if (boxKm) boxKm.classList.toggle('hidden', resumo.modelo !== 'por_km');
  if (boxHora) boxHora.classList.toggle('hidden', resumo.modelo !== 'por_hora');

  if (elDiasLabel) elDiasLabel.textContent = `${resumo.diasTrabalhadosMes} dias/mês`;
  if (elSlider && document.activeElement !== elSlider) {
    elSlider.value = String(resumo.diasTrabalhadosMes || 25);
  }
  if (elKmMensal && document.activeElement !== elKmMensal) {
    elKmMensal.value =
      resumo.kmMensalEstimado > 0 ? String(resumo.kmMensalEstimado).replace('.', ',') : '';
  }
  if (elHorasMensais && document.activeElement !== elHorasMensais) {
    elHorasMensais.value =
      resumo.horasMensaisEstimadas > 0
        ? String(resumo.horasMensaisEstimadas).replace('.', ',')
        : '';
  }

  if (elValorLabel && elValorPrincipal) {
    if (resumo.modelo === 'diario') {
      elValorLabel.textContent = 'Custo Fixo Diário';
      elValorPrincipal.textContent = formatarMoeda(resumo.custoFixoDiario);
    } else if (resumo.modelo === 'por_km') {
      elValorLabel.textContent = 'Custo Fixo por KM';
      elValorPrincipal.textContent = `${formatarMoeda(resumo.custoFixoPorKm)}/km`;
    } else {
      elValorLabel.textContent = 'Custo Fixo por Hora';
      elValorPrincipal.textContent = `${formatarMoeda(resumo.custoFixoPorHora)}/h`;
    }
  }

  if (elImpacto) {
    if (!resumo.valido) {
      elImpacto.textContent = 'Preencha o parâmetro do rateio para sincronizar com o simulador.';
    } else if (resumo.modelo === 'diario') {
      elImpacto.textContent = `Sincronizado automaticamente: ${formatarMoeda(resumo.custoFixoPorKm)}/km (com meta de ${formatarNumero(resumo.metaKmDiaria, 0)} km/dia).`;
    } else if (resumo.modelo === 'por_km') {
      elImpacto.textContent = `Sincronizado automaticamente: ${formatarMoeda(resumo.custoFixoPorKm)}/km rodado no simulador.`;
    } else {
      elImpacto.textContent = `Sincronizado automaticamente: ${formatarMoeda(resumo.custoFixoPorHora)}/hora trabalhada no simulador.`;
    }
  }

  if (elAlerta && elAlertaTexto) {
    if (!resumo.valido) {
      elAlerta.classList.remove('hidden');
      elAlertaTexto.textContent = resumo.erroRateio;
    } else {
      elAlerta.classList.add('hidden');
      elAlertaTexto.textContent = '';
    }
  }

  if (!listaEl || !vazioEl) return;

  if (despesas.length === 0) {
    listaEl.innerHTML = '';
    vazioEl.classList.remove('hidden');
    if (typeof atualizarIcones === 'function') atualizarIcones();
    return;
  }

  vazioEl.classList.add('hidden');

  listaEl.innerHTML = despesas
    .map((d) => {
      const idSeguro = escaparHTML(d.id);
      const tituloSeguro = escaparHTML(d.titulo);
      const categoriaSegura = escaparHTML(d.categoria || 'Outros');

      return `
        <article class="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200/80 flex items-center justify-between gap-3 animar-entrada">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 mb-0.5">
              <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0A2623]/10 text-[#0A2623]">
                ${categoriaSegura}
              </span>
            </div>
            <h4 class="text-sm font-bold text-slate-800 truncate">${tituloSeguro}</h4>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <span class="text-sm font-extrabold text-slate-800">
              ${formatarMoeda(d.valorMensal)}
            </span>
            <button
              type="button"
              onclick="excluirDespesaFixa('${idSeguro}')"
              aria-label="Excluir despesa fixa"
              class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              title="Excluir despesa"
            >
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  if (typeof atualizarIcones === 'function') {
    atualizarIcones();
  }
}

/**
 * Seleciona a modalidade ativa de rateio (única por vez) e sincroniza o app.
 * @param {'diario' | 'por_km' | 'por_hora'} modelo
 */
function selecionarModeloRateio(modelo) {
  if (!['diario', 'por_km', 'por_hora'].includes(modelo)) return;

  const rateio = carregarConfigRateio();
  rateio.modelo = modelo;
  const res = salvarConfigRateio(rateio);

  if (!res.ok) {
    if (typeof mostrarSnackBar === 'function') {
      mostrarSnackBar(res.erro || 'Erro ao salvar modelo de rateio.');
    }
    return;
  }

  sincronizarCustosFixosNoApp();
}

/**
 * Atualiza um parâmetro do modelo de rateio (dias, km mensal ou horas mensais).
 * @param {'diasTrabalhadosMes' | 'kmMensalEstimado' | 'horasMensaisEstimadas'} campo
 * @param {string | number} valorBruto
 */
function atualizarParametroRateio(campo, valorBruto) {
  const parsed = parseNumeroBR(valorBruto);
  const rateio = carregarConfigRateio();

  if (!parsed.valido || parsed.vazio || parsed.valor === null) {
    // Em digitação vazia/inválida, exibe aviso claro no painel sem gravar lixo
    const elAlerta = document.getElementById('custos-rateio-alerta');
    const elAlertaTexto = document.getElementById('custos-rateio-alerta-texto');
    if (elAlerta && elAlertaTexto) {
      elAlerta.classList.remove('hidden');
      elAlertaTexto.textContent =
        'Informe um número válido maior que zero para calcular o rateio dos custos fixos.';
    }
    return;
  }

  if (campo === 'diasTrabalhadosMes') {
    const dias = Math.round(parsed.valor);
    if (dias < 1 || dias > 31) {
      if (typeof mostrarSnackBar === 'function') {
        mostrarSnackBar('Os dias trabalhados devem estar entre 1 e 31.');
      }
      return;
    }
    rateio.diasTrabalhadosMes = dias;
  } else if (campo === 'kmMensalEstimado') {
    if (parsed.valor <= 0) {
      const elAlerta = document.getElementById('custos-rateio-alerta');
      const elAlertaTexto = document.getElementById('custos-rateio-alerta-texto');
      if (elAlerta && elAlertaTexto) {
        elAlerta.classList.remove('hidden');
        elAlertaTexto.textContent =
          'A quilometragem mensal estimada deve ser maior que zero.';
      }
      return;
    }
    rateio.kmMensalEstimado = Number(parsed.valor.toFixed(1));
  } else if (campo === 'horasMensaisEstimadas') {
    if (parsed.valor <= 0) {
      const elAlerta = document.getElementById('custos-rateio-alerta');
      const elAlertaTexto = document.getElementById('custos-rateio-alerta-texto');
      if (elAlerta && elAlertaTexto) {
        elAlerta.classList.remove('hidden');
        elAlertaTexto.textContent =
          'As horas trabalhadas estimadas no mês devem ser maiores que zero.';
      }
      return;
    }
    rateio.horasMensaisEstimadas = Number(parsed.valor.toFixed(1));
  } else {
    return;
  }

  const res = salvarConfigRateio(rateio);
  if (!res.ok) {
    if (typeof mostrarSnackBar === 'function') {
      mostrarSnackBar(res.erro || 'Erro ao salvar parâmetro de rateio.');
    }
    return;
  }

  sincronizarCustosFixosNoApp();
}

/**
 * Atualiza os dias trabalhados no mês em tempo real ao mover o slider.
 * @param {number|string} valor
 */
function atualizarDiasTrabalhados(valor) {
  const parsed = parseNumeroBR(valor);
  if (!parsed.valido || parsed.valor === null) return;
  const dias = Math.min(31, Math.max(1, Math.round(parsed.valor)));
  const res = salvarDiasTrabalhados(dias);
  if (!res.ok) {
    if (typeof mostrarSnackBar === 'function') {
      mostrarSnackBar(res.erro || 'Erro ao salvar dias trabalhados.');
    }
    return;
  }
  sincronizarCustosFixosNoApp();
}

/**
 * Trata o envio do formulário de nova despesa fixa mensal.
 * @param {SubmitEvent} evento
 */
function cadastrarDespesaFixa(evento) {
  evento.preventDefault();

  const campoTitulo = document.getElementById('DespesaTitulo');
  const campoValor = document.getElementById('DespesaValor');
  const campoCategoria = document.getElementById('DespesaCategoria');

  const titulo = (campoTitulo?.value || '').trim();
  const parsedValor = parseNumeroBR(campoValor?.value || '');
  const categoria = campoCategoria?.value || 'Outros';

  if (!titulo) {
    mostrarSnackBar('Informe a descrição da despesa fixa.');
    campoTitulo?.focus();
    return;
  }

  if (!parsedValor.valido || parsedValor.vazio || parsedValor.valor === null || parsedValor.valor <= 0) {
    mostrarSnackBar('Informe um valor mensal válido maior que zero.');
    campoValor?.focus();
    return;
  }

  const res = adicionarDespesaFixa({
    id: gerarId('desp'),
    titulo,
    valorMensal: Number(parsedValor.valor.toFixed(2)),
    categoria
  });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Falha ao salvar despesa fixa no armazenamento local.');
    return;
  }

  document.getElementById('form-despesa')?.reset();
  sincronizarCustosFixosNoApp();
  mostrarSnackBar('Despesa fixa adicionada e sincronizada com a calculadora!');
}

/**
 * Remove uma despesa fixa mensal pelo ID.
 * @param {string} id
 */
function excluirDespesaFixa(id) {
  const confirmou = window.confirm('Deseja excluir esta despesa fixa?');
  if (!confirmou) return;

  const res = excluirDespesaFixaStorage(id);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível excluir a despesa fixa.');
    return;
  }

  sincronizarCustosFixosNoApp();
  mostrarSnackBar('Despesa fixa removida e rateio atualizado.');
}

/**
 * Inicializa os listeners da Tela 3 (Custos Fixos).
 */
function inicializarDespesas() {
  const formDespesa = document.getElementById('form-despesa');
  if (formDespesa) {
    formDespesa.addEventListener('submit', cadastrarDespesaFixa);
  }

  const slider = document.getElementById('custos-dias-slider');
  if (slider) {
    slider.addEventListener('input', (e) => {
      atualizarDiasTrabalhados(e.target.value);
    });
  }

  const inputKm = document.getElementById('custos-km-mensal');
  if (inputKm) {
    inputKm.addEventListener('input', (e) => {
      atualizarParametroRateio('kmMensalEstimado', e.target.value);
    });
  }

  const inputHoras = document.getElementById('custos-horas-mensais');
  if (inputHoras) {
    inputHoras.addEventListener('input', (e) => {
      atualizarParametroRateio('horasMensaisEstimadas', e.target.value);
    });
  }

  renderizarDespesas();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calcularRateioCustosFixos,
    calcularResumoDespesas,
    sincronizarCustosFixosNoApp,
    renderizarDespesas,
    selecionarModeloRateio,
    atualizarParametroRateio,
    atualizarDiasTrabalhados,
    cadastrarDespesaFixa,
    excluirDespesaFixa,
    inicializarDespesas
  };
}
