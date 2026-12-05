/* ==========================================================================
   SRC/DOMAIN/MAINTENANCE.JS — MANUTENÇÃO DE VEÍCULOS E ALERTAS PREVENTIVOS
   ========================================================================== */

(function (root) {
  const CATEGORIAS_IDS = [
    'oleo_filtros',
    'pneus',
    'freios',
    'suspensao',
    'alinhamento',
    'bateria',
    'revisoes',
    'documentacao',
    'seguro',
    'outros'
  ];

  function obterRotuloCategoriaManutencao(catId) {
    if (typeof CATEGORIAS_MANUTENCAO !== 'undefined' && Array.isArray(CATEGORIAS_MANUTENCAO)) {
      const found = CATEGORIAS_MANUTENCAO.find((c) => c.id === catId);
      if (found) return found.rotulo;
    }
    return catId || 'Outros serviços';
  }

  function dataCalendarioValidaMnt(str) {
    if (typeof validarDataYYYYMMDD === 'function') return validarDataYYYYMMDD(str);
    if (typeof str !== 'string') return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return false;
    const a = Number(m[1]), mes = Number(m[2]), d = Number(m[3]);
    const dt = new Date(a, mes - 1, d);
    return dt.getFullYear() === a && dt.getMonth() === mes - 1 && dt.getDate() === d;
  }

  function diasCalendarioDiffUTC(chaveOrigem, chaveAlvo) {
    const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chaveOrigem);
    const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chaveAlvo);
    if (!a || !b) return null;
    const msA = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
    const msB = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
    return Math.round((msB - msA) / 86400000);
  }

  /**
   * Valida e cria registro de manutenção do veículo.
   * @param {Object} entrada
   * @returns {{ ok: boolean, dados?: Object, erros?: Array<string> }}
   */
  function validarECriarManutencao(entrada = {}) {
    const erros = [];
    const categoria = CATEGORIAS_IDS.includes(entrada.categoria) ? entrada.categoria : 'outros';
    const descricao = String(entrada.descricao || '').trim().slice(0, 120);
    if (!descricao) {
      erros.push('Informe a descrição do serviço ou item de manutenção.');
    }

    const dataBruta =
      entrada.data !== undefined && entrada.data !== null ? String(entrada.data).trim() : '';
    let data;
    if (!dataBruta) {
      data =
        typeof dataHojeLocalYYYYMMDD === 'function'
          ? dataHojeLocalYYYYMMDD()
          : new Date().toISOString().slice(0, 10);
    } else if (!dataCalendarioValidaMnt(dataBruta)) {
      erros.push('Data da manutenção inválida no calendário (use AAAA-MM-DD real).');
      data = dataBruta;
    } else {
      data = dataBruta;
    }

    const ler = (v) =>
      typeof lerNumeroDominio === 'function'
        ? lerNumeroDominio(v)
        : { valido: true, vazio: v === '' || v === null || v === undefined, valor: Number(v) };

    const pValor = ler(entrada.valor);
    const pHodo = ler(entrada.hodometroKm ?? 0);
    const pProxKm = ler(entrada.proximaRevisaoKm);

    if (!pValor.valido || pValor.vazio || pValor.valor < 0 || pValor.valor > 500000) {
      erros.push('Informe um valor de manutenção válido (>= 0).');
    }
    if (!pHodo.valido || pHodo.vazio || pHodo.valor < 0 || pHodo.valor > 3000000) {
      erros.push('Informe uma quilometragem válida (>= 0 km).');
    }
    if (!pProxKm.vazio && (!pProxKm.valido || pProxKm.valor <= 0)) {
      erros.push('Próxima revisão por km deve ser maior que zero.');
    }
    if (
      !pProxKm.vazio &&
      pProxKm.valido &&
      pHodo.valido &&
      !pHodo.vazio &&
      pProxKm.valor <= pHodo.valor
    ) {
      erros.push('Quilometragem da próxima revisão deve ser maior que o hodômetro atual do serviço.');
    }

    const proximaRevisaoData =
      typeof entrada.proximaRevisaoData === 'string' && entrada.proximaRevisaoData.trim()
        ? entrada.proximaRevisaoData.trim()
        : null;
    if (proximaRevisaoData && !dataCalendarioValidaMnt(proximaRevisaoData)) {
      erros.push('Data da próxima revisão inválida no calendário (use AAAA-MM-DD real).');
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
          (typeof gerarIdDominio === 'function' ? gerarIdDominio('mnt') : `mnt_${Date.now()}`),
        veiculoId: entrada.veiculoId || 'veh_principal',
        categoria,
        categoriaRotulo: obterRotuloCategoriaManutencao(categoria),
        data,
        hodometroKm: Number(pHodo.valor.toFixed(1)),
        descricao,
        valor,
        valorCentavos,
        proximaRevisaoData,
        proximaRevisaoKm: pProxKm.vazio ? null : Number(pProxKm.valor.toFixed(1)),
        oficina: String(entrada.oficina || '').trim().slice(0, 80),
        criadoEmISO: entrada.criadoEmISO || agora,
        atualizadoEmISO: agora
      }
    };
  }

  /**
   * Avalia alertas preventivos por data (janela de 15 dias) e por hodômetro (janela de 500 km).
   * @param {Array<Object>} manutencoes
   * @param {Object} veiculo
   * @param {Date} [referencia]
   * @returns {Object}
   */
  function calcularResumoManutencao(manutencoes, veiculo, referencia = new Date()) {
    const lista = Array.isArray(manutencoes) ? manutencoes.filter(Boolean) : [];
    const filtradas =
      veiculo && veiculo.id ? lista.filter((m) => m.veiculoId === veiculo.id) : lista;

    const hojeChave =
      typeof dataHojeLocalYYYYMMDD === 'function'
        ? dataHojeLocalYYYYMMDD(referencia)
        : referencia.toISOString().slice(0, 10);
    const hodoAtual = Number(veiculo && veiculo.hodometroAtualKm) || 0;

    let totalGastoCentavos = 0;
    const porCategoria = {};
    const alertas = [];

    for (const m of filtradas) {
      const cents =
        m.valorCentavos !== undefined
          ? Math.round(Number(m.valorCentavos) || 0)
          : typeof paraCentavosSeguro === 'function'
          ? paraCentavosSeguro(m.valor, 0)
          : Math.round((Number(m.valor) || 0) * 100);
      totalGastoCentavos += cents;

      const cat = m.categoria || 'outros';
      porCategoria[cat] = (porCategoria[cat] || 0) + cents;

      let severidade = null;
      const motivos = [];

      if (m.proximaRevisaoData && dataCalendarioValidaMnt(m.proximaRevisaoData)) {
        const diasRestantes = diasCalendarioDiffUTC(hojeChave, m.proximaRevisaoData);
        if (diasRestantes !== null && diasRestantes <= 0) {
          severidade = 'vencida';
          motivos.push(
            diasRestantes === 0
              ? 'Revisão vence hoje'
              : `Revisão vencida há ${Math.abs(diasRestantes)} dia(s)`
          );
        } else if (diasRestantes !== null && diasRestantes <= 15) {
          severidade = severidade || 'proxima';
          motivos.push(`Vence em ${diasRestantes} dia(s) (${m.proximaRevisaoData})`);
        }
      }

      if (m.proximaRevisaoKm && Number(m.proximaRevisaoKm) > 0 && hodoAtual > 0) {
        const kmRestantes = Number(m.proximaRevisaoKm) - hodoAtual;
        if (kmRestantes <= 0) {
          severidade = 'vencida';
          motivos.push(
            `Hodômetro atingiu/ultrapassou ${Number(m.proximaRevisaoKm).toFixed(0)} km (${Math.abs(kmRestantes).toFixed(0)} km excedidos)`
          );
        } else if (kmRestantes <= 500) {
          severidade = severidade || 'proxima';
          motivos.push(`Faltam ${kmRestantes.toFixed(0)} km para revisão (${Number(m.proximaRevisaoKm).toFixed(0)} km)`);
        }
      }

      if (severidade) {
        alertas.push({
          manutencaoId: m.id,
          categoria: cat,
          categoriaRotulo: obterRotuloCategoriaManutencao(cat),
          descricao: m.descricao,
          severidade,
          motivo: motivos.join(' • '),
          proximaRevisaoData: m.proximaRevisaoData,
          proximaRevisaoKm: m.proximaRevisaoKm
        });
      }
    }

    alertas.sort((a, b) => {
      if (a.severidade === b.severidade) return 0;
      return a.severidade === 'vencida' ? -1 : 1;
    });

    const totalGasto =
      typeof deCentavos === 'function' ? deCentavos(totalGastoCentavos) : totalGastoCentavos / 100;

    const distribuicaoCategorias = Object.entries(porCategoria)
      .map(([catId, cents]) => ({
        categoria: catId,
        rotulo: obterRotuloCategoriaManutencao(catId),
        valor: typeof deCentavos === 'function' ? deCentavos(cents) : cents / 100
      }))
      .sort((a, b) => b.valor - a.valor);

    return {
      totalRegistros: filtradas.length,
      totalGastoCentavos,
      totalGasto,
      alertas,
      alertasUrgentes: alertas.filter((a) => a.severidade === 'vencida').length,
      alertasProximos: alertas.filter((a) => a.severidade === 'proxima').length,
      distribuicaoCategorias
    };
  }

  const MaintenanceDomain = {
    obterRotuloCategoriaManutencao,
    validarECriarManutencao,
    calcularResumoManutencao
  };

  if (root) {
    root.MaintenanceDomain = MaintenanceDomain;
    Object.assign(root, MaintenanceDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MaintenanceDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
