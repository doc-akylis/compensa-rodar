/* ==========================================================================
   SRC/DOMAIN/ASSISTANT.JS — ASSISTENTE FINANCEIRO LOCAL + PROVEDOR SUBSTITUÍVEL
   ========================================================================== */

(function (root) {
  function fmtBRL(v) {
    if (typeof formatarMoeda === 'function') return formatarMoeda(Number(v) || 0);
    return `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
  }

  /**
   * Analisa dados reais do motorista localmente (100% determinístico, offline e sem envio
   * de dados pessoais) para gerar diagnóstico, alertas de custo, padrões e sugestões.
   * @param {Object} dadosControlados
   * @returns {Object}
   */
  function gerarDiagnosticoFinanceiroLocal(dadosControlados = {}) {
    const relatorio =
      dadosControlados.relatorio ||
      (typeof gerarRelatorioConsolidado === 'function'
        ? gerarRelatorioConsolidado(dadosControlados, { periodo: 'ultimos_30_dias' })
        : null);

    if (!relatorio || !relatorio.valido) {
      return {
        origem: 'local_deterministico',
        resumoExecutivo: 'Ainda não há dados financeiros suficientes para análise.',
        insights: [],
        alertasCusto: [],
        sugestoesMetas: [],
        padroes: []
      };
    }

    const r = relatorio.resumoCorridas;
    const comp = relatorio.comparacaoPeriodos;
    const pan = relatorio.panorama;
    const plats = relatorio.plataformas || [];
    const geo =
      typeof analisarDesempenhoPorRegiao === 'function'
        ? analisarDesempenhoPorRegiao(dadosControlados.localizacoes || [])
        : { regioes: [] };

    const insights = [];
    const alertasCusto = [];
    const sugestoesMetas = [];
    const padroes = [];

    // 1. Resumo de desempenho real
    let resumoExecutivo = '';
    if (r.totalCorridasConcluidas === 0) {
      resumoExecutivo =
        'Nenhuma corrida concluída nos últimos 30 dias. Conclua viagens no Fechamento para gerar diagnósticos reais de rentabilidade.';
    } else {
      const margemTxt =
        pan && pan.realizadoCorridas.margemLiquidaPct !== null
          ? ` (margem líquida de ${pan.realizadoCorridas.margemLiquidaPct.toFixed(1).replace('.', ',')}%)`
          : '';
      const horaTxt =
        r.ganhoLiquidoPorHora !== null ? ` e média de ${fmtBRL(r.ganhoLiquidoPorHora)}/h` : '';
      resumoExecutivo = `Nos últimos 30 dias foram concluídas ${r.totalCorridasConcluidas} corrida(s), gerando ${fmtBRL(r.faturamentoBruto)} brutos e ${fmtBRL(r.lucroLiquido)} líquidos${margemTxt}${horaTxt}.`;
    }

    // 2. Comparação de períodos
    if (comp && comp.aplicavel && comp.temDadosAnterior) {
      if (comp.lucro.status === 'calculado') {
        const dir = comp.lucro.variacaoPercentual >= 0 ? 'cresceu' : 'recuou';
        insights.push(
          `Comparado ao período anterior, seu lucro líquido ${dir} ${comp.lucro.rotulo} (${fmtBRL(comp.lucro.anterior)} → ${fmtBRL(comp.lucro.atual)}).`
        );
      }
      if (comp.despesas.status === 'calculado' && comp.despesas.variacaoPercentual >= 15) {
        alertasCusto.push(
          `Aumento relevante de custos operacionais nas corridas (${comp.despesas.rotulo} em relação ao período anterior).`
        );
      }
    }

    // 3. Análise de custos reais (combustível, manutenção, taxa e caixa)
    if (r.faturamentoBruto > 0) {
      const pesoTaxasPct = (r.taxasPlataformas / r.faturamentoBruto) * 100;
      if (pesoTaxasPct >= 25) {
        alertasCusto.push(
          `As taxas das plataformas consumiram ${pesoTaxasPct.toFixed(1).replace('.', ',')}% do faturamento bruto (${fmtBRL(r.taxasPlataformas)}).`
        );
      }
      const pesoCustosPct = (r.despesasOperacionais / r.faturamentoBruto) * 100;
      if (pesoCustosPct >= 50) {
        alertasCusto.push(
          `Os custos operacionais representaram ${pesoCustosPct.toFixed(1).replace('.', ',')}% do faturamento bruto; revise critérios de aceitação por km.`
        );
      }
    }

    if (pan && pan.realizadoOperacional) {
      const op = pan.realizadoOperacional;
      if (op.consumoMedioRealKmL && dadosControlados.configVeiculo && dadosControlados.configVeiculo.consumoMedio) {
        const diff = op.consumoMedioRealKmL - dadosControlados.configVeiculo.consumoMedio;
        if (diff <= -1.2) {
          alertasCusto.push(
            `Seu consumo real nos abastecimentos (${op.consumoMedioRealKmL} km/L) está abaixo do configurado no simulador (${dadosControlados.configVeiculo.consumoMedio} km/L). Considere sincronizar o veículo.`
          );
        }
      }
      if (op.alertasManutencaoUrgentes > 0) {
        alertasCusto.push(
          `Existem ${op.alertasManutencaoUrgentes} manutenção(ões) vencida(s) por data ou hodômetro na aba Manutenção.`
        );
      }
      if (op.fluxoCaixa && op.fluxoCaixa.despesasPessoais > op.fluxoCaixa.saldoOperacional && op.fluxoCaixa.despesasPessoais > 0) {
        alertasCusto.push(
          `Suas despesas pessoais lançadas (${fmtBRL(op.fluxoCaixa.despesasPessoais)}) superam o saldo operacional de caixa (${fmtBRL(op.fluxoCaixa.saldoOperacional)}).`
        );
      }
    }

    // 4. Padrões de plataforma e região (apenas dados reais)
    if (plats.length > 0) {
      const melhor = plats[0];
      padroes.push(
        `Plataforma mais rentável no período: ${melhor.plataforma} (${fmtBRL(melhor.lucroLiquido)} líquidos em ${melhor.qtdConcluidas} corrida(s)).`
      );
      if (plats.length > 1) {
        const ultima = plats[plats.length - 1];
        padroes.push(
          `Menor lucro acumulado entre plataformas ativas: ${ultima.plataforma} (${fmtBRL(ultima.lucroLiquido)}).`
        );
      }
    }
    if (geo.regioes && geo.regioes.length > 0) {
      const topReg = geo.regioes[0];
      padroes.push(
        `Região com maior lucro registrado: ${topReg.regiao} (${fmtBRL(topReg.lucroTotal)} em ${topReg.qtdRegistros} registro(s)).`
      );
    }

    // 5. Sugestões de metas (explicitamente rotuladas como sugestões estimadas)
    if (r.totalCorridasConcluidas >= 3 && relatorio.serieTemporal && relatorio.serieTemporal.pontos) {
      const diasAtivos = relatorio.serieTemporal.pontos.filter((pt) => pt.qtdConcluidas > 0).length;
      if (diasAtivos > 0) {
        const mediaLucroDia = r.lucroLiquido / diasAtivos;
        const sugestaoConservadora = Number((Math.max(0, mediaLucroDia) * 1.1).toFixed(2));
        sugestoesMetas.push(
          `[Sugestão baseada no seu histórico] Sua média em ${diasAtivos} dia(s) ativo(s) foi ${fmtBRL(mediaLucroDia)}/dia de lucro; uma meta diária progressiva realista (+10%) seria ${fmtBRL(sugestaoConservadora)}/dia.`
        );
      }
    }
    if (pan && pan.pontoEquilibrio && pan.pontoEquilibrio.viavel && pan.pontoEquilibrio.faturamentoEquilibrioDiario > 0) {
      sugestoesMetas.push(
        `[Referência operacional] Seu ponto de equilíbrio diário estimado é ${fmtBRL(pan.pontoEquilibrio.faturamentoEquilibrioDiario)} (${pan.pontoEquilibrio.kmEquilibrioDiario} km/dia) para cobrir custos fixos e variáveis.`
      );
    }

    return {
      origem: 'local_deterministico',
      resumoExecutivo,
      insights,
      alertasCusto,
      sugestoesMetas,
      padroes
    };
  }

  /**
   * Provedor padrão 100% local que responde perguntas sobre o histórico financeiro real.
   */
  const AssistenteDeterministicoLocal = {
    id: 'local_deterministico',
    nome: 'Analista Financeiro Local (Offline)',
    externo: false,

    async responder(pergunta, dadosControlados = {}) {
      const q = String(pergunta || '').trim().toLowerCase();
      const diag = gerarDiagnosticoFinanceiroLocal(dadosControlados);
      const rel =
        dadosControlados.relatorio ||
        (typeof gerarRelatorioConsolidado === 'function'
          ? gerarRelatorioConsolidado(dadosControlados, { periodo: 'ultimos_30_dias' })
          : null);

      if (!q) {
        return {
          ok: true,
          provedor: this.id,
          resposta: diag.resumoExecutivo,
          detalhes: [...diag.insights, ...diag.alertasCusto, ...diag.padroes]
        };
      }

      if (q.includes('plataforma') || q.includes('uber') || q.includes('99') || q.includes('indrive')) {
        const plats = (rel && rel.plataformas) || [];
        if (plats.length === 0) {
          return {
            ok: true,
            provedor: this.id,
            resposta: 'Não há corridas concluídas nos últimos 30 dias para comparar plataformas.',
            detalhes: []
          };
        }
        return {
          ok: true,
          provedor: this.id,
          resposta: `A plataforma com melhor lucro líquido no período foi ${plats[0].plataforma} (${fmtBRL(plats[0].lucroLiquido)} em ${plats[0].qtdConcluidas} corrida(s)).`,
          detalhes: plats.map(
            (p) => `${p.plataforma}: ${fmtBRL(p.lucroLiquido)} líquidos (bruto ${fmtBRL(p.faturamentoBruto)}, taxas ${fmtBRL(p.taxas)}).`
          )
        };
      }

      if (q.includes('custo') || q.includes('despesa') || q.includes('combust') || q.includes('manuten')) {
        const pan = rel && rel.panorama;
        const detalhes = [...diag.alertasCusto];
        if (pan && pan.realizadoOperacional) {
          detalhes.unshift(
            `Combustível registrado: ${fmtBRL(pan.realizadoOperacional.combustivelPago)} | Manutenção: ${fmtBRL(pan.realizadoOperacional.manutencaoPaga)}.`
          );
          if (pan.realizadoOperacional.consumoMedioRealKmL) {
            detalhes.push(`Consumo real médio (entre tanques cheios): ${pan.realizadoOperacional.consumoMedioRealKmL} km/L.`);
          }
        }
        return {
          ok: true,
          provedor: this.id,
          resposta:
            rel && rel.resumoCorridas
              ? `Custos operacionais nas corridas: ${fmtBRL(rel.resumoCorridas.despesasOperacionais)} (custo estimado atual: ${fmtBRL(pan ? pan.estimadoSimulador.totalKm : 0)}/km).`
              : diag.resumoExecutivo,
          detalhes
        };
      }

      if (q.includes('meta') || q.includes('equil') || q.includes('proje')) {
        return {
          ok: true,
          provedor: this.id,
          resposta:
            diag.sugestoesMetas[0] ||
            'Registre pelo menos 3 corridas concluídas para gerar sugestões realistas de metas baseadas no seu histórico.',
          detalhes: diag.sugestoesMetas.slice(1)
        };
      }

      if (q.includes('regi') || q.includes('bairro') || q.includes('mapa') || q.includes('rota')) {
        const geo =
          typeof analisarDesempenhoPorRegiao === 'function'
            ? analisarDesempenhoPorRegiao(dadosControlados.localizacoes || [])
            : { regioes: [], avisoTransparencia: '' };
        if (geo.regioes.length === 0) {
          return {
            ok: true,
            provedor: this.id,
            resposta: 'Não há regiões ou rotas registradas ainda. Cadastre origens/destinos na aba Mapas.',
            detalhes: [geo.avisoTransparencia]
          };
        }
        return {
          ok: true,
          provedor: this.id,
          resposta: `Região líder nos seus registros: ${geo.regioes[0].regiao} (${fmtBRL(geo.regioes[0].lucroTotal)} líquidos em ${geo.regioes[0].qtdRegistros} registro(s)).`,
          detalhes: [geo.avisoTransparencia]
        };
      }

      if (q.includes('compar') || q.includes('anterior') || q.includes('evolu')) {
        const comp = rel && rel.comparacaoPeriodos;
        if (!comp || !comp.aplicavel || !comp.temDadosAnterior) {
          return {
            ok: true,
            provedor: this.id,
            resposta: 'Ainda não há base de corridas concluídas no período anterior para comparação percentual.',
            detalhes: []
          };
        }
        return {
          ok: true,
          provedor: this.id,
          resposta: `Comparação ${comp.rotuloAtual} vs ${comp.rotuloAnterior}: faturamento ${comp.faturamento.rotulo}, lucro ${comp.lucro.rotulo}.`,
          detalhes: comp.avisoDuracao ? [comp.avisoDuracao] : []
        };
      }

      return {
        ok: true,
        provedor: this.id,
        resposta: diag.resumoExecutivo,
        detalhes: [...diag.insights, ...diag.alertasCusto, ...diag.padroes, ...diag.sugestoesMetas].slice(0, 5)
      };
    }
  };

  let provedorIAAtivo = AssistenteDeterministicoLocal;

  function registrarProvedorIA(provider) {
    if (provider && typeof provider.responder === 'function' && provider.id) {
      provedorIAAtivo = provider;
      return { ok: true, id: provider.id };
    }
    return { ok: false, erro: 'Provedor de IA inválido (deve implementar id e responder()).' };
  }

  function obterProvedorIAAtivo() {
    return provedorIAAtivo;
  }

  /**
   * Consulta o assistente ativo garantindo isolamento e bloqueando envio externo sem consentimento.
   */
  async function consultarAssistenteFinanceiro(pergunta, dadosControlados = {}, opcoes = {}) {
    const provider = obterProvedorIAAtivo();
    if (provider.externo && !opcoes.consentimentoIAExterna) {
      return {
        ok: false,
        erro: 'Consentimento explícito não concedido para provedor de IA externo. Usando ou retorne ao modo local offline.',
        fallback: await AssistenteDeterministicoLocal.responder(pergunta, dadosControlados)
      };
    }
    // Remove campos identificadores pessoais antes de passar ao provedor
    const contextoSanitizado = { ...dadosControlados };
    delete contextoSanitizado.usuario;
    delete contextoSanitizado.email;
    return provider.responder(pergunta, contextoSanitizado);
  }

  const AssistantDomain = {
    AssistenteDeterministicoLocal,
    gerarDiagnosticoFinanceiroLocal,
    registrarProvedorIA,
    obterProvedorIAAtivo,
    consultarAssistenteFinanceiro
  };

  if (root) {
    root.AssistantDomain = AssistantDomain;
    Object.assign(root, AssistantDomain);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AssistantDomain;
  }
})(typeof window !== 'undefined' ? window : globalThis);
