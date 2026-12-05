/* ==========================================================================
   SRC/DOMAIN/GOALS.JS — METAS MULTI-PERÍODO (DIÁRIA/SEMANAL/MENSAL) E PROJEÇÕES
   ========================================================================== */

(function (root) {
  /**
   * Avalia progresso e projeções (sempre rotuladas como estimativas com base nos
   * dados realmente observados) para metas diárias, semanais e mensais de:
   * faturamento, lucro, horas, quilômetros e economia.
   * @param {Object} params
   * @returns {Object}
   */
  function avaliarMetasPlanejamento({
    metasConfig,
    corridas = [],
    lancamentosCaixa = [],
    referencia = new Date()
  } = {}) {
    const cfg =
      metasConfig && typeof metasConfig === 'object'
        ? metasConfig
        : typeof carregarMetasPlanejamento === 'function'
        ? carregarMetasPlanejamento()
        : {
            diaria: { faturamento: 250, lucro: 150, horas: 8, km: 200, economia: 30, ativa: true },
            semanal: { faturamento: 1500, lucro: 900, horas: 48, km: 1200, economia: 180, ativa: true },
            mensal: { faturamento: 6000, lucro: 3600, horas: 200, km: 5000, economia: 750, ativa: true }
          };

    const refDate = referencia instanceof Date && !Number.isNaN(referencia.getTime()) ? referencia : new Date();
    const diasMesTotal = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0).getDate();
    const diaDoMes = refDate.getDate();
    const diaSemana = refDate.getDay() === 0 ? 7 : refDate.getDay(); // 1=Seg .. 7=Dom

    const horizontes = [
      { chave: 'diaria', periodoFiltro: 'hoje', rotulo: 'Hoje (Diária)', diasDecorridos: 1, diasTotais: 1 },
      { chave: 'semanal', periodoFiltro: 'esta_semana', rotulo: 'Esta semana', diasDecorridos: diaSemana, diasTotais: 7 },
      { chave: 'mensal', periodoFiltro: 'este_mes', rotulo: 'Este mês', diasDecorridos: diaDoMes, diasTotais: diasMesTotal }
    ];

    const resultado = {};

    for (const h of horizontes) {
      const alvoCfg = cfg[h.chave] || { faturamento: 0, lucro: 0, horas: 0, km: 0, economia: 0, ativa: false };
      const intervalo =
        typeof obterIntervaloPeriodo === 'function'
          ? obterIntervaloPeriodo(h.periodoFiltro, { referencia: refDate })
          : { valido: true, inicioKey: '', fimKey: '', dias: h.diasDecorridos };

      const corridasPeriodo =
        typeof filtrarCorridasPorIntervalo === 'function'
          ? filtrarCorridasPorIntervalo(corridas, intervalo)
          : corridas;
      const resumo =
        typeof agregarIndicadoresPeriodo === 'function'
          ? agregarIndicadoresPeriodo(corridasPeriodo)
          : { faturamentoBruto: 0, lucroLiquido: 0, horasTrabalhadas: 0, distanciaTotalKm: 0, totalCorridasConcluidas: 0 };

      const caixaPeriodo =
        typeof calcularFluxoCaixa === 'function'
          ? calcularFluxoCaixa(lancamentosCaixa, {
              dataInicio: intervalo.inicioKey,
              dataFim: intervalo.fimKey
            })
          : { despesasPessoais: 0, saldoGeral: 0 };

      // Economia real estimada no horizonte = lucro líquido operacional das corridas menos gastos pessoais lançados
      const economiaRealizada = Number(
        Math.max(0, (resumo.lucroLiquido || 0) - (caixaPeriodo.despesasPessoais || 0)).toFixed(2)
      );

      const avaliarItem = (alvo, realizado, unidade) => {
        const meta = Math.max(0, Number(alvo) || 0);
        const atual = Number.isFinite(Number(realizado)) ? Number(realizado) : 0;
        if (!alvoCfg.ativa || meta <= 0) {
          return {
            ativa: false,
            alvo: meta,
            realizado: atual,
            unidade,
            diferenca: null,
            percentual: null,
            atingida: false,
            projecaoEstimada: null,
            ehEstimativa: false,
            rotuloProjecao: 'Meta desativada ou zerada.'
          };
        }

        const diferenca = Number((meta - atual).toFixed(2));
        const percentual = Number(Math.max(0, (atual / meta) * 100).toFixed(1));
        const atingida = atual >= meta;

        // Projeção linear transparente (somente quando há dados reais > 0 e janela > 1 dia)
        let projecaoEstimada = null;
        let rotuloProjecao = 'Sem dados suficientes para projeção.';
        if (resumo.totalCorridasConcluidas > 0 && h.diasDecorridos > 0) {
          if (h.diasTotais === 1) {
            projecaoEstimada = Number(atual.toFixed(2));
            rotuloProjecao = 'Ritmo do dia atual (estimativa com base nas corridas concluídas hoje).';
          } else {
            const mediaDiaria = atual / h.diasDecorridos;
            projecaoEstimada = Number((mediaDiaria * h.diasTotais).toFixed(2));
            rotuloProjecao = `Estimativa linear (${h.diasDecorridos}/${h.diasTotais} dias decorridos, apenas dados registrados).`;
          }
        }

        return {
          ativa: true,
          alvo: meta,
          realizado: Number(atual.toFixed(2)),
          unidade,
          diferenca: Math.max(0, diferenca),
          excedente: diferenca < 0 ? Math.abs(diferenca) : 0,
          percentual,
          percentualBarra: Math.min(100, percentual),
          atingida,
          projecaoEstimada,
          ehEstimativa: projecaoEstimada !== null,
          rotuloProjecao
        };
      };

      resultado[h.chave] = {
        horizonte: h.chave,
        rotulo: h.rotulo,
        ativa: Boolean(alvoCfg.ativa),
        diasDecorridos: h.diasDecorridos,
        diasTotais: h.diasTotais,
        corridasConcluidas: resumo.totalCorridasConcluidas,
        metricas: {
          faturamento: avaliarItem(alvoCfg.faturamento, resumo.faturamentoBruto, 'BRL'),
          lucro: avaliarItem(alvoCfg.lucro, resumo.lucroLiquido, 'BRL'),
          horas: avaliarItem(alvoCfg.horas, resumo.horasTrabalhadas || 0, 'h'),
          km: avaliarItem(alvoCfg.km, resumo.distanciaTotalKm || 0, 'km'),
          economia: avaliarItem(alvoCfg.economia, economiaRealizada, 'BRL')
        }
      };
    }

    return resultado;
  }

  const GoalsDomain = {
    avaliarMetasPlanejamento
  };

  if (root) {
    root.GoalsDomain = GoalsDomain;
    Object.assign(root, GoalsDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GoalsDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
