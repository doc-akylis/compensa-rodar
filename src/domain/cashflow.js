/* ==========================================================================
   SRC/DOMAIN/CASHFLOW.JS — FLUXO DE CAIXA, ESCOPO OPERACIONAL/PESSOAL E ANTI-DUPLICIDADE
   ========================================================================== */

(function (root) {
  /**
   * Valida e cria um lançamento financeiro no livro-caixa com origem contábil explícita.
   * @param {Object} entrada
   * @returns {{ ok: boolean, dados?: Object, erros?: Array<string> }}
   */
  function validarECriarLancamentoCaixa(entrada = {}) {
    const erros = [];
    const titulo = String(entrada.titulo || '').trim().slice(0, 100);
    if (!titulo) erros.push('Informe a descrição do lançamento.');

    const tipo = entrada.tipo === 'receita' ? 'receita' : 'despesa';
    const escopo = entrada.escopo === 'pessoal' ? 'pessoal' : 'operacional';
    const categoria = String(entrada.categoria || 'outros').trim().slice(0, 40) || 'outros';
    const recorrencia = ['unica', 'diaria', 'semanal', 'mensal', 'anual'].includes(entrada.recorrencia)
      ? entrada.recorrencia
      : 'unica';
    const origemContabil = ['manual', 'corrida', 'abastecimento', 'manutencao', 'despesa_fixa'].includes(
      entrada.origemContabil
    )
      ? entrada.origemContabil
      : 'manual';

    const dataBruta =
      entrada.data !== undefined && entrada.data !== null ? String(entrada.data).trim() : '';
    const validarData = (s) => {
      if (typeof validarDataYYYYMMDD === 'function') return validarDataYYYYMMDD(s);
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!m) return false;
      const a = Number(m[1]), mes = Number(m[2]), d = Number(m[3]);
      const dt = new Date(a, mes - 1, d);
      return dt.getFullYear() === a && dt.getMonth() === mes - 1 && dt.getDate() === d;
    };
    let data;
    if (!dataBruta) {
      data =
        typeof dataHojeLocalYYYYMMDD === 'function'
          ? dataHojeLocalYYYYMMDD()
          : new Date().toISOString().slice(0, 10);
    } else if (!validarData(dataBruta)) {
      erros.push('Data do lançamento inválida no calendário (use AAAA-MM-DD real).');
      data = dataBruta;
    } else {
      data = dataBruta;
    }

    const ler = (v) =>
      typeof lerNumeroDominio === 'function'
        ? lerNumeroDominio(v)
        : { valido: true, vazio: v === '' || v === null || v === undefined, valor: Number(v) };

    const pValor = ler(entrada.valor);
    if (!pValor.valido || pValor.vazio || pValor.valor <= 0 || pValor.valor > 1000000) {
      erros.push('Informe um valor válido maior que zero.');
    }

    if (origemContabil !== 'manual' && !entrada.origemId) {
      erros.push('Lançamentos derivados de outra entidade exigem origemId rastreável.');
    }

    if (erros.length > 0) return { ok: false, erros };

    const valorCentavos =
      typeof paraCentavos === 'function'
        ? paraCentavos(pValor.valor)
        : Math.round(pValor.valor * 100);
    const valor = typeof deCentavos === 'function' ? deCentavos(valorCentavos) : valorCentavos / 100;
    const agora = new Date().toISOString();

    return {
      ok: true,
      dados: {
        id:
          entrada.id ||
          (typeof gerarIdDominio === 'function' ? gerarIdDominio('cx') : `cx_${Date.now()}`),
        data,
        dataHoraISO: entrada.dataHoraISO || agora,
        tipo,
        escopo,
        categoria,
        titulo,
        valor,
        valorCentavos,
        recorrencia,
        origemContabil,
        origemId: entrada.origemId ? String(entrada.origemId) : null,
        veiculoId: entrada.veiculoId || 'veh_principal',
        observacoes: String(entrada.observacoes || '').trim().slice(0, 140),
        criadoEmISO: entrada.criadoEmISO || agora,
        atualizadoEmISO: agora
      }
    };
  }

  /**
   * Verifica se já existe lançamento vinculado à mesma origem contábil (evita duplicidade
   * entre abastecimento/manutenção/corrida e despesas manuais).
   * @param {Array<Object>} listaExistente
   * @param {Object} candidato
   * @returns {boolean}
   */
  function existeDuplicidadeContabil(listaExistente, candidato) {
    if (!Array.isArray(listaExistente) || !candidato) return false;
    if (!candidato.origemContabil || candidato.origemContabil === 'manual' || !candidato.origemId) {
      return false;
    }
    return listaExistente.some(
      (item) =>
        item &&
        item.id !== candidato.id &&
        item.origemContabil === candidato.origemContabil &&
        item.origemId === candidato.origemId
    );
  }

  /**
   * Insere ou atualiza de forma idempotente um lançamento derivado de outra entidade
   * (abastecimento, manutenção ou corrida concluída), garantindo zero duplicação.
   * @param {Array<Object>} listaExistente
   * @param {Object} lancamento
   * @returns {Array<Object>}
   */
  function upsertLancamentoPorOrigem(listaExistente, lancamento) {
    const lista = Array.isArray(listaExistente) ? [...listaExistente] : [];
    if (!lancamento) return lista;

    const idx =
      lancamento.origemContabil && lancamento.origemContabil !== 'manual' && lancamento.origemId
        ? lista.findIndex(
            (i) =>
              i &&
              i.origemContabil === lancamento.origemContabil &&
              i.origemId === lancamento.origemId
          )
        : lista.findIndex((i) => i && i.id === lancamento.id);

    if (idx >= 0) {
      lista[idx] = { ...lista[idx], ...lancamento, id: lista[idx].id };
      return lista;
    }
    return [lancamento, ...lista];
  }

  /**
   * Remove o lançamento contábil vinculado quando a entidade de origem é excluída.
   */
  function removerLancamentoPorOrigem(listaExistente, origemContabil, origemId) {
    const lista = Array.isArray(listaExistente) ? listaExistente : [];
    return lista.filter(
      (i) => !(i && i.origemContabil === origemContabil && i.origemId === origemId)
    );
  }

  /**
   * Calcula fluxo de caixa com separação estrita entre operacional e pessoal em centavos exatos.
   * @param {Array<Object>} lancamentos
   * @param {Object} [filtros]
   * @returns {Object}
   */
  function calcularFluxoCaixa(lancamentos, filtros = {}) {
    const lista = Array.isArray(lancamentos) ? lancamentos.filter(Boolean) : [];
    const filtrados = lista.filter((l) => {
      if (filtros.dataInicio && l.data < filtros.dataInicio) return false;
      if (filtros.dataFim && l.data > filtros.dataFim) return false;
      if (filtros.escopo && filtros.escopo !== 'todos' && l.escopo !== filtros.escopo) return false;
      if (filtros.tipo && filtros.tipo !== 'todos' && l.tipo !== filtros.tipo) return false;
      if (filtros.categoria && filtros.categoria !== 'todas' && l.categoria !== filtros.categoria) {
        return false;
      }
      if (filtros.veiculoId && filtros.veiculoId !== 'todos' && l.veiculoId !== filtros.veiculoId) {
        return false;
      }
      return true;
    });

    let recOpCents = 0;
    let despOpCents = 0;
    let recPesCents = 0;
    let despPesCents = 0;
    const porCategoria = {};
    const porOrigem = {};

    for (const l of filtrados) {
      const cents =
        l.valorCentavos !== undefined
          ? Math.round(Number(l.valorCentavos) || 0)
          : typeof paraCentavosSeguro === 'function'
          ? paraCentavosSeguro(l.valor, 0)
          : Math.round((Number(l.valor) || 0) * 100);

      if (l.escopo === 'pessoal') {
        if (l.tipo === 'receita') recPesCents += cents;
        else despPesCents += cents;
      } else {
        if (l.tipo === 'receita') recOpCents += cents;
        else despOpCents += cents;
      }

      if (l.tipo === 'despesa') {
        const catKey = `${l.escopo}:${l.categoria}`;
        porCategoria[catKey] = (porCategoria[catKey] || 0) + cents;
        const origKey = l.origemContabil || 'manual';
        porOrigem[origKey] = (porOrigem[origKey] || 0) + cents;
      }
    }

    const toReais = (c) => (typeof deCentavos === 'function' ? deCentavos(c) : c / 100);
    const saldoOpCents = recOpCents - despOpCents;
    const saldoGeralCents = recOpCents + recPesCents - (despOpCents + despPesCents);

    return {
      totalLancamentos: filtrados.length,
      lancamentosFiltrados: [...filtrados].sort((a, b) =>
        String(b.data || '').localeCompare(String(a.data || '')) ||
        String(b.dataHoraISO || '').localeCompare(String(a.dataHoraISO || ''))
      ),
      receitasOperacionais: toReais(recOpCents),
      despesasOperacionais: toReais(despOpCents),
      saldoOperacional: toReais(saldoOpCents),
      receitasPessoais: toReais(recPesCents),
      despesasPessoais: toReais(despPesCents),
      saldoGeral: toReais(saldoGeralCents),
      despesasPorCategoria: Object.entries(porCategoria).map(([chave, c]) => {
        const [escopo, categoria] = chave.split(':');
        return { escopo, categoria, valor: toReais(c) };
      }),
      despesasPorOrigem: Object.fromEntries(
        Object.entries(porOrigem).map(([k, c]) => [k, toReais(c)])
      )
    };
  }

  const CashflowDomain = {
    validarECriarLancamentoCaixa,
    existeDuplicidadeContabil,
    upsertLancamentoPorOrigem,
    removerLancamentoPorOrigem,
    calcularFluxoCaixa
  };

  if (root) {
    root.CashflowDomain = CashflowDomain;
    Object.assign(root, CashflowDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CashflowDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
