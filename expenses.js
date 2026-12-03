/* ==========================================================================
   EXPENSES.JS — RATEIO DE CUSTOS FIXOS MENSAIS — COMPENSA RODAR?
   ========================================================================== */

/**
 * Calcula o total mensal das despesas fixas e o custo fixo diário.
 * @returns {{ totalMensal: number, diasTrabalhados: number, custoFixoDiario: number }}
 */
function calcularResumoDespesas() {
  const despesas = carregarDespesasFixas();
  const diasTrabalhados = carregarDiasTrabalhados();
  const totalMensal = despesas.reduce(
    (acc, d) => acc + (Number(d.valorMensal) || 0),
    0
  );
  const custoFixoDiario = diasTrabalhados > 0 ? totalMensal / diasTrabalhados : 0;

  return {
    totalMensal,
    diasTrabalhados,
    custoFixoDiario
  };
}

/**
 * Renderiza o resumo do rateio, o slider de dias trabalhados e a lista de despesas fixas.
 */
function renderizarDespesas() {
  const despesas = carregarDespesasFixas();
  const { totalMensal, diasTrabalhados, custoFixoDiario } = calcularResumoDespesas();

  const elTotalMensal = document.getElementById('custos-total-mensal');
  const elDiario = document.getElementById('custos-diario-calculado');
  const elDiasLabel = document.getElementById('custos-dias-label');
  const elSlider = document.getElementById('custos-dias-slider');
  const listaEl = document.getElementById('lista-despesas-fixas');
  const vazioEl = document.getElementById('despesas-vazio');

  if (elTotalMensal) elTotalMensal.textContent = formatarMoeda(totalMensal);
  if (elDiario) elDiario.textContent = formatarMoeda(custoFixoDiario);
  if (elDiasLabel) elDiasLabel.textContent = `${diasTrabalhados} dias/mês`;
  if (elSlider) elSlider.value = String(diasTrabalhados);

  if (!listaEl || !vazioEl) return;

  if (despesas.length === 0) {
    listaEl.innerHTML = '';
    vazioEl.classList.remove('hidden');
    atualizarIcones();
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

  atualizarIcones();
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
  const valorBruto = (campoValor?.value || '').replace(',', '.');
  const valorMensal = parseFloat(valorBruto);
  const categoria = campoCategoria?.value || 'Outros';

  if (!titulo) {
    mostrarSnackBar('Informe o título da despesa fixa.');
    campoTitulo?.focus();
    return;
  }

  if (!Number.isFinite(valorMensal) || valorMensal <= 0) {
    mostrarSnackBar('Informe um valor mensal válido maior que zero.');
    campoValor?.focus();
    return;
  }

  adicionarDespesaFixa({
    id: gerarId('desp'),
    titulo,
    valorMensal: Number(valorMensal.toFixed(2)),
    categoria
  });

  document.getElementById('form-despesa')?.reset();
  renderizarDespesas();
  mostrarSnackBar('Despesa fixa adicionada!');
}

/**
 * Remove uma despesa fixa mensal pelo ID.
 * @param {string} id
 */
function excluirDespesaFixa(id) {
  const confirmou = window.confirm('Deseja excluir esta despesa fixa?');
  if (!confirmou) return;

  excluirDespesaFixaStorage(id);
  renderizarDespesas();
  mostrarSnackBar('Despesa fixa removida.');
}

/**
 * Atualiza os dias trabalhados no mês em tempo real ao mover o slider.
 * @param {number|string} valor
 */
function atualizarDiasTrabalhados(valor) {
  const dias = Math.min(30, Math.max(15, parseInt(valor, 10) || 25));
  salvarDiasTrabalhados(dias);
  renderizarDespesas();
}

/**
 * Aplica o custo fixo diário calculado nas configurações do veículo,
 * recalcula o custo/km no cabeçalho e atualiza o simulador.
 */
function aplicarCustoFixoNaCalculadora() {
  const { custoFixoDiario } = calcularResumoDespesas();
  const config = carregarConfigVeiculo();

  config.custoFixoDiario = Number(custoFixoDiario.toFixed(2));
  salvarConfigVeiculo(config);

  if (typeof atualizarCabecalho === 'function') {
    atualizarCabecalho();
  }
  if (typeof preencherFormularioVeiculo === 'function') {
    preencherFormularioVeiculo();
  }
  if (typeof atualizarSimulacao === 'function') {
    atualizarSimulacao();
  }

  mostrarSnackBar(
    `Custo fixo diário de ${formatarMoeda(config.custoFixoDiario)} aplicado na calculadora!`
  );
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

  renderizarDespesas();
}
