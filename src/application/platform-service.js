/* ==========================================================================
   SRC/APPLICATION/PLATFORM-SERVICE.JS — CASOS DE USO E ORQUESTRAÇÃO ATÔMICA
   ========================================================================== */

(function (root) {
  function exigirUsuarioAtivo(userIdOverride) {
    if (userIdOverride) return userIdOverride;
    if (typeof obterIdUsuarioAtivo === 'function') {
      const uid = obterIdUsuarioAtivo();
      if (uid) return uid;
    }
    return null;
  }

  /**
   * Fachada controlada de leitura do estado completo do usuário ativo.
   * Alimenta Dashboard, Relatórios, Metas, Mapas e Assistente com isolamento estrito.
   */
  function obterContextoCompletoUsuario(userIdOverride) {
    const userId = exigirUsuarioAtivo(userIdOverride);
    if (!userId) {
      return { ok: false, erro: 'Usuário não autenticado na sessão ativa.' };
    }
    const veiculos = typeof carregarVeiculos === 'function' ? carregarVeiculos(userId) : [];
    const veiculoAtivo =
      typeof obterVeiculoAtivo === 'function' ? obterVeiculoAtivo(userId) : veiculos[0] || null;
    const configVeiculo =
      typeof carregarConfigVeiculo === 'function' ? carregarConfigVeiculo(userId) : veiculoAtivo;

    return {
      ok: true,
      userId,
      veiculos,
      veiculoAtivo,
      configVeiculo,
      configPlataformas:
        typeof carregarConfigPlataformas === 'function' ? carregarConfigPlataformas(userId) : {},
      configRateio:
        typeof carregarConfigRateio === 'function' ? carregarConfigRateio(userId) : {},
      despesasFixas:
        typeof carregarDespesasFixas === 'function' ? carregarDespesasFixas(userId) : [],
      corridas: typeof carregarCorridas === 'function' ? carregarCorridas(userId) : [],
      metasFinanceiras:
        typeof carregarMetasFinanceiras === 'function' ? carregarMetasFinanceiras(userId) : null,
      metasPlanejamento:
        typeof carregarMetasPlanejamento === 'function' ? carregarMetasPlanejamento(userId) : null,
      abastecimentos:
        typeof carregarAbastecimentos === 'function' ? carregarAbastecimentos(userId) : [],
      manutencoes:
        typeof carregarManutencoes === 'function' ? carregarManutencoes(userId) : [],
      lancamentosCaixa:
        typeof carregarLancamentosCaixa === 'function' ? carregarLancamentosCaixa(userId) : [],
      categoriasDespesa:
        typeof carregarCategoriasDespesa === 'function' ? carregarCategoriasDespesa(userId) : [],
      ofertas: typeof carregarOfertas === 'function' ? carregarOfertas(userId) : [],
      jornadas: typeof carregarJornadas === 'function' ? carregarJornadas(userId) : [],
      localizacoes:
        typeof carregarLocalizacoes === 'function' ? carregarLocalizacoes(userId) : [],
      auditoria: typeof carregarAuditoria === 'function' ? carregarAuditoria(userId) : [],
      configPlataformaV3:
        typeof carregarConfigPlataformaV3 === 'function'
          ? carregarConfigPlataformaV3(userId)
          : {}
    };
  }

  /**
   * Caso de Uso 1: Registrar Abastecimento -> atualiza preço/consumo do veículo + caixa único + auditoria.
   */
  function registrarAbastecimentoCasoUso(entrada, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    if (opcoes.mutationId && mutacaoJaProcessada(opcoes.mutationId, userId)) {
      return { ok: true, idempotente: true };
    }

    const veiculoAtivo = obterVeiculoAtivo(userId);
    const validacao = validarECriarAbastecimento({
      ...entrada,
      veiculoId: entrada.veiculoId || veiculoAtivo.id
    });
    if (!validacao.ok) {
      return { ok: false, erros: validacao.erros, erro: validacao.erros.join(' ') };
    }

    const novoFuel = validacao.dados;
    const listaAtual = carregarAbastecimentos(userId);
    // Proteção contra duplicação acidental de abastecimento idêntico
    if (
      !opcoes.permitirDuplicado &&
      listaAtual.some(
        (a) =>
          a &&
          a.id !== novoFuel.id &&
          a.veiculoId === novoFuel.veiculoId &&
          a.data === novoFuel.data &&
          Number(a.hodometroKm) === Number(novoFuel.hodometroKm) &&
          Number(a.litros) === Number(novoFuel.litros) &&
          Number(a.valorTotalCentavos) === Number(novoFuel.valorTotalCentavos)
      )
    ) {
      return {
        ok: false,
        erro: 'Abastecimento duplicado detectado (mesmo veículo, data, hodômetro, litros e valor).'
      };
    }

    const existe = listaAtual.some((a) => a.id === novoFuel.id);
    const novaListaFuel = existe
      ? listaAtual.map((a) => (a.id === novoFuel.id ? novoFuel : a))
      : [novoFuel, ...listaAtual];
    const stats = calcularEstatisticasAbastecimento(novaListaFuel, { veiculoId: novoFuel.veiculoId });

    // Atualiza parâmetros operacionais do veículo com base no abastecimento real
    const veiculos = carregarVeiculos(userId).map((v) => {
      if (v.id !== novoFuel.veiculoId) return v;
      const atualizado = {
        ...v,
        precoCombustivel: Number(novoFuel.precoPorLitro.toFixed(2)),
        hodometroAtualKm: Math.max(Number(v.hodometroAtualKm) || 0, novoFuel.hodometroKm),
        atualizadoEmISO: new Date().toISOString()
      };
      if (opcoes.sincronizarConsumo !== false && stats.consumoMedioRealKmL) {
        atualizado.consumoMedio = stats.consumoMedioRealKmL;
      }
      return atualizado;
    });

    // Cria lançamento único de caixa vinculado (origemContabil = 'abastecimento')
    const lancamentoRes = validarECriarLancamentoCaixa({
      id: `cx_fuel_${novoFuel.id}`,
      data: novoFuel.data,
      tipo: 'despesa',
      escopo: 'operacional',
      categoria: 'combustivel',
      titulo: `Abastecimento • ${novoFuel.posto} (${novoFuel.litros} L)`,
      valor: novoFuel.valorTotal,
      recorrencia: 'unica',
      origemContabil: 'abastecimento',
      origemId: novoFuel.id,
      veiculoId: novoFuel.veiculoId,
      observacoes: novoFuel.combustivel
    });
    if (!lancamentoRes.ok) {
      return { ok: false, erro: lancamentoRes.erros.join(' ') };
    }

    const novoCaixa = upsertLancamentoPorOrigem(carregarLancamentosCaixa(userId), lancamentoRes.dados);
    const novaAuditoria = [
      criarRegistroAuditoria({
        entidade: 'abastecimento',
        entidadeId: novoFuel.id,
        acao: 'criar',
        origem: opcoes.origem || 'manual',
        resumo: `Abastecimento ${novoFuel.combustivel} R$ ${novoFuel.valorTotal.toFixed(2)} (${novoFuel.litros}L)`
      }),
      ...carregarAuditoria(userId)
    ].slice(0, 500);

    const veiculoAtivoAtual = veiculos.find((v) => v.id === obterVeiculoAtivoId(userId)) || veiculos[0];
    const ops = [
      { chaveCompleta: obterChaveV3(CHAVES_V3.ABASTECIMENTOS, userId), valor: novaListaFuel },
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULOS, userId), valor: veiculos },
      { chaveCompleta: obterChaveV3(CHAVES_V3.LANCAMENTOS_CAIXA, userId), valor: novoCaixa },
      { chaveCompleta: obterChaveV3(CHAVES_V3.AUDITORIA, userId), valor: novaAuditoria }
    ];

    if (typeof CHAVE_CONFIG_VEICULO === 'string' && veiculoAtivoAtual) {
      ops.push({
        chaveCompleta: obterChaveV3(CHAVE_CONFIG_VEICULO, userId),
        valor: {
          versaoSchema: 2,
          modelo: veiculoAtivoAtual.modelo,
          precoCombustivel: veiculoAtivoAtual.precoCombustivel,
          consumoMedio: veiculoAtivoAtual.consumoMedio,
          metaKmDiaria: veiculoAtivoAtual.metaKmDiaria,
          reservaManutencaoKm: veiculoAtivoAtual.reservaManutencaoKm,
          reservaPneusKm: veiculoAtivoAtual.reservaPneusKm,
          depreciacaoKm: veiculoAtivoAtual.depreciacaoKm || 0,
          hodometroAtualKm: veiculoAtivoAtual.hodometroAtualKm || 0,
          metaLucroKm: veiculoAtivoAtual.metaLucroKm,
          metaLucroHora: veiculoAtivoAtual.metaLucroHora
        }
      });
    }

    const tx = executarTransacaoStorage(ops);
    if (!tx.ok) return tx;
    if (opcoes.mutationId) marcarMutacaoProcessada(opcoes.mutationId, userId);

    return { ok: true, abastecimento: novoFuel, estatisticas: stats };
  }

  function editarAbastecimentoCasoUso(id, alteracoes, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const atual = carregarAbastecimentos(userId).find((a) => a.id === id);
    if (!atual) return { ok: false, erro: 'Abastecimento não encontrado.' };
    return registrarAbastecimentoCasoUso(
      { ...atual, ...alteracoes, id: atual.id, criadoEmISO: atual.criadoEmISO },
      { ...opcoes, userId, permitirDuplicado: true }
    );
  }

  function excluirAbastecimentoCasoUso(id, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    const listaAntes = carregarAbastecimentos(userId);
    const removido = listaAntes.find((a) => a.id === id);
    const novaLista = listaAntes.filter((a) => a.id !== id);
    const novoCaixa = removerLancamentoPorOrigem(carregarLancamentosCaixa(userId), 'abastecimento', id);

    // Recalcula consumo e último preço do veículo afetado a partir dos abastecimentos restantes
    let veiculos = carregarVeiculos(userId);
    if (removido) {
      const statsRest = calcularEstatisticasAbastecimento(novaLista, { veiculoId: removido.veiculoId });
      veiculos = veiculos.map((v) => {
        if (v.id !== removido.veiculoId) return v;
        const atualizado = { ...v, atualizadoEmISO: new Date().toISOString() };
        if (statsRest.ultimoPrecoLitro) {
          atualizado.precoCombustivel = Number(statsRest.ultimoPrecoLitro.toFixed(2));
        }
        if (statsRest.consumoMedioRealKmL) {
          atualizado.consumoMedio = statsRest.consumoMedioRealKmL;
        }
        return atualizado;
      });
    }

    const novaAuditoria = [
      criarRegistroAuditoria({
        entidade: 'abastecimento',
        entidadeId: id,
        acao: 'excluir',
        resumo: 'Abastecimento e lançamento vinculado removidos'
      }),
      ...carregarAuditoria(userId)
    ].slice(0, 500);

    const veiculoAtivoAtual = veiculos.find((v) => v.id === obterVeiculoAtivoId(userId)) || veiculos[0];
    const ops = [
      { chaveCompleta: obterChaveV3(CHAVES_V3.ABASTECIMENTOS, userId), valor: novaLista },
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULOS, userId), valor: veiculos },
      { chaveCompleta: obterChaveV3(CHAVES_V3.LANCAMENTOS_CAIXA, userId), valor: novoCaixa },
      { chaveCompleta: obterChaveV3(CHAVES_V3.AUDITORIA, userId), valor: novaAuditoria }
    ];
    if (typeof CHAVE_CONFIG_VEICULO === 'string' && veiculoAtivoAtual) {
      ops.push({
        chaveCompleta: obterChaveV3(CHAVE_CONFIG_VEICULO, userId),
        valor: {
          versaoSchema: 2,
          modelo: veiculoAtivoAtual.modelo,
          precoCombustivel: veiculoAtivoAtual.precoCombustivel,
          consumoMedio: veiculoAtivoAtual.consumoMedio,
          metaKmDiaria: veiculoAtivoAtual.metaKmDiaria,
          reservaManutencaoKm: veiculoAtivoAtual.reservaManutencaoKm,
          reservaPneusKm: veiculoAtivoAtual.reservaPneusKm,
          depreciacaoKm: veiculoAtivoAtual.depreciacaoKm || 0,
          hodometroAtualKm: veiculoAtivoAtual.hodometroAtualKm || 0,
          metaLucroKm: veiculoAtivoAtual.metaLucroKm,
          metaLucroHora: veiculoAtivoAtual.metaLucroHora
        }
      });
    }

    return executarTransacaoStorage(ops);
  }

  /**
   * Caso de Uso 2: Registrar Manutenção -> atualiza veículo/alertas + caixa único + auditoria.
   */
  function registrarManutencaoCasoUso(entrada, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    if (opcoes.mutationId && mutacaoJaProcessada(opcoes.mutationId, userId)) {
      return { ok: true, idempotente: true };
    }

    const veiculoAtivo = obterVeiculoAtivo(userId);
    const validacao = validarECriarManutencao({
      ...entrada,
      veiculoId: entrada.veiculoId || veiculoAtivo.id
    });
    if (!validacao.ok) {
      return { ok: false, erros: validacao.erros, erro: validacao.erros.join(' ') };
    }

    const novaMnt = validacao.dados;
    const listaAtualMnt = carregarManutencoes(userId);
    const existeMnt = listaAtualMnt.some((m) => m.id === novaMnt.id);
    const novaLista = existeMnt
      ? listaAtualMnt.map((m) => (m.id === novaMnt.id ? novaMnt : m))
      : [novaMnt, ...listaAtualMnt];

    const veiculos = carregarVeiculos(userId).map((v) => {
      if (v.id !== novaMnt.veiculoId) return v;
      return {
        ...v,
        hodometroAtualKm: Math.max(Number(v.hodometroAtualKm) || 0, novaMnt.hodometroKm),
        atualizadoEmISO: new Date().toISOString()
      };
    });

    let novoCaixa = carregarLancamentosCaixa(userId);
    if (novaMnt.valor > 0) {
      const cxRes = validarECriarLancamentoCaixa({
        id: `cx_mnt_${novaMnt.id}`,
        data: novaMnt.data,
        tipo: 'despesa',
        escopo: 'operacional',
        categoria: 'manutencao',
        titulo: `Manutenção (${novaMnt.categoriaRotulo}): ${novaMnt.descricao}`,
        valor: novaMnt.valor,
        recorrencia: 'unica',
        origemContabil: 'manutencao',
        origemId: novaMnt.id,
        veiculoId: novaMnt.veiculoId
      });
      if (!cxRes.ok) return { ok: false, erro: cxRes.erros.join(' ') };
      novoCaixa = upsertLancamentoPorOrigem(novoCaixa, cxRes.dados);
    } else {
      // Se editada para valor 0, remove lançamento vinculado antigo para não manter despesa obsoleta
      novoCaixa = removerLancamentoPorOrigem(novoCaixa, 'manutencao', novaMnt.id);
    }

    const novaAuditoria = [
      criarRegistroAuditoria({
        entidade: 'manutencao',
        entidadeId: novaMnt.id,
        acao: 'criar',
        origem: opcoes.origem || 'manual',
        resumo: `${novaMnt.categoriaRotulo}: ${novaMnt.descricao} (R$ ${novaMnt.valor.toFixed(2)})`
      }),
      ...carregarAuditoria(userId)
    ].slice(0, 500);

    const tx = executarTransacaoStorage([
      { chaveCompleta: obterChaveV3(CHAVES_V3.MANUTENCOES, userId), valor: novaLista },
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULOS, userId), valor: veiculos },
      { chaveCompleta: obterChaveV3(CHAVES_V3.LANCAMENTOS_CAIXA, userId), valor: novoCaixa },
      { chaveCompleta: obterChaveV3(CHAVES_V3.AUDITORIA, userId), valor: novaAuditoria }
    ]);
    if (!tx.ok) return tx;
    if (opcoes.mutationId) marcarMutacaoProcessada(opcoes.mutationId, userId);

    const veiculoAtualizado = veiculos.find((v) => v.id === novaMnt.veiculoId) || veiculoAtivo;
    return {
      ok: true,
      manutencao: novaMnt,
      resumo: calcularResumoManutencao(novaLista, veiculoAtualizado)
    };
  }

  function editarManutencaoCasoUso(id, alteracoes, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const atual = carregarManutencoes(userId).find((m) => m.id === id);
    if (!atual) return { ok: false, erro: 'Manutenção não encontrada.' };
    return registrarManutencaoCasoUso(
      { ...atual, ...alteracoes, id: atual.id, criadoEmISO: atual.criadoEmISO },
      { ...opcoes, userId }
    );
  }

  function excluirManutencaoCasoUso(id, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    const novaLista = carregarManutencoes(userId).filter((m) => m.id !== id);
    const novoCaixa = removerLancamentoPorOrigem(carregarLancamentosCaixa(userId), 'manutencao', id);
    const novaAuditoria = [
      criarRegistroAuditoria({
        entidade: 'manutencao',
        entidadeId: id,
        acao: 'excluir',
        resumo: 'Manutenção e lançamento vinculado removidos'
      }),
      ...carregarAuditoria(userId)
    ].slice(0, 500);

    return executarTransacaoStorage([
      { chaveCompleta: obterChaveV3(CHAVES_V3.MANUTENCOES, userId), valor: novaLista },
      { chaveCompleta: obterChaveV3(CHAVES_V3.LANCAMENTOS_CAIXA, userId), valor: novoCaixa },
      { chaveCompleta: obterChaveV3(CHAVES_V3.AUDITORIA, userId), valor: novaAuditoria }
    ]);
  }

  /**
   * Caso de Uso 3: Sincroniza corrida concluída no fluxo de caixa sem duplicidade.
   */
  function sincronizarCorridaConcluidaNoCaixa(corrida, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId || !corrida || corrida.status !== 'concluida' || !corrida.realizado) {
      return { ok: false, erro: 'Somente corridas concluídas com bloco realizado entram no caixa.' };
    }
    const receitaLiq =
      corrida.realizado.receitaLiquida !== undefined
        ? Number(corrida.realizado.receitaLiquida)
        : Number(corrida.realizado.valorRecebido || 0) - Number(corrida.realizado.taxaDescontada || 0);
    if (receitaLiq <= 0) {
      const caixaLimpo = removerLancamentoPorOrigem(
        carregarLancamentosCaixa(userId),
        'corrida',
        corrida.id
      );
      salvarLancamentosCaixa(caixaLimpo, userId);
      return { ok: true, ignorado: true };
    }

    const dtISO = corrida.realizado.concluidaEmISO || corrida.dataHoraISO || new Date().toISOString();
    const dataChave =
      typeof formatarChaveDataLocal === 'function'
        ? formatarChaveDataLocal(new Date(dtISO))
        : dtISO.slice(0, 10);

    const cxRes = validarECriarLancamentoCaixa({
      id: `cx_ride_${corrida.id}`,
      data: dataChave,
      dataHoraISO: dtISO,
      tipo: 'receita',
      escopo: 'operacional',
      categoria: 'corrida',
      titulo: `Corrida ${corrida.plataforma || 'App'}`,
      valor: receitaLiq,
      origemContabil: 'corrida',
      origemId: corrida.id,
      veiculoId: corrida.veiculoId || obterVeiculoAtivoId(userId)
    });
    if (!cxRes.ok) return { ok: false, erro: cxRes.erros.join(' ') };

    const novoCaixa = upsertLancamentoPorOrigem(carregarLancamentosCaixa(userId), cxRes.dados);
    return salvarLancamentosCaixa(novoCaixa, userId);
  }

  function removerCorridaDoCaixa(corridaId, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId || !corridaId) return { ok: false };
    const novoCaixa = removerLancamentoPorOrigem(carregarLancamentosCaixa(userId), 'corrida', corridaId);
    return salvarLancamentosCaixa(novoCaixa, userId);
  }

  /**
   * Caso de Uso 4: Lançamento manual no fluxo de caixa (operacional ou pessoal).
   */
  function registrarLancamentoCaixaCasoUso(entrada, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    const validacao = validarECriarLancamentoCaixa({
      ...entrada,
      origemContabil: entrada.origemContabil || 'manual',
      veiculoId: entrada.veiculoId || obterVeiculoAtivoId(userId)
    });
    if (!validacao.ok) {
      return { ok: false, erros: validacao.erros, erro: validacao.erros.join(' ') };
    }

    const atual = carregarLancamentosCaixa(userId);
    if (existeDuplicidadeContabil(atual, validacao.dados)) {
      return {
        ok: false,
        erro: 'Lançamento já contabilizado pela entidade de origem (duplicidade bloqueada).'
      };
    }

    const novaLista = upsertLancamentoPorOrigem(atual, validacao.dados);
    const novaAuditoria = [
      criarRegistroAuditoria({
        entidade: 'lancamento_caixa',
        entidadeId: validacao.dados.id,
        acao: entrada.id ? 'editar' : 'criar',
        resumo: `${validacao.dados.tipo} (${validacao.dados.escopo}) ${validacao.dados.titulo}: R$ ${validacao.dados.valor.toFixed(2)}`
      }),
      ...carregarAuditoria(userId)
    ].slice(0, 500);

    const tx = executarTransacaoStorage([
      { chaveCompleta: obterChaveV3(CHAVES_V3.LANCAMENTOS_CAIXA, userId), valor: novaLista },
      { chaveCompleta: obterChaveV3(CHAVES_V3.AUDITORIA, userId), valor: novaAuditoria }
    ]);
    if (!tx.ok) return tx;

    return { ok: true, lancamento: validacao.dados };
  }

  function excluirLancamentoCaixaCasoUso(id, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const atual = carregarLancamentosCaixa(userId);
    const alvo = atual.find((l) => l.id === id);
    if (alvo && alvo.origemContabil !== 'manual') {
      return {
        ok: false,
        erro: `Este lançamento pertence a ${alvo.origemContabil}. Exclua no módulo de origem para manter consistência contábil.`
      };
    }
    return salvarLancamentosCaixa(atual.filter((l) => l.id !== id), userId);
  }

  /**
   * Caso de Uso 5: Cadastro e troca de veículo ativo (multi-veículos).
   */
  function salvarVeiculoCasoUso(dados, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    const val = criarVeiculoEntidade(dados);
    if (!val.ok) return { ok: false, erros: val.erros, erro: val.erros.join(' ') };

    const lista = carregarVeiculos(userId);
    const idx = lista.findIndex((v) => v.id === val.dados.id);
    const novaLista =
      idx >= 0 ? lista.map((v, i) => (i === idx ? val.dados : v)) : [...lista, val.dados];

    const res = salvarVeiculos(novaLista, opcoes.tornarAtivo !== false ? val.dados.id : obterVeiculoAtivoId(userId), userId);
    if (!res.ok) return res;
    registrarAuditoria(
      criarRegistroAuditoria({
        entidade: 'veiculo',
        entidadeId: val.dados.id,
        acao: idx >= 0 ? 'editar' : 'criar',
        resumo: `Veículo ${val.dados.modelo} (combustível R$ ${val.dados.precoCombustivel}, consumo ${val.dados.consumoMedio} km/L)`
      }),
      userId
    );
    return { ok: true, veiculo: val.dados, veiculos: novaLista };
  }

  function selecionarVeiculoAtivoCasoUso(veiculoId, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const lista = carregarVeiculos(userId);
    if (!lista.some((v) => v.id === veiculoId)) {
      return { ok: false, erro: 'Veículo não encontrado.' };
    }
    return salvarVeiculos(lista, veiculoId, userId);
  }

  /**
   * Caso de Uso 6: Histórico de ofertas e correções rastreáveis.
   */
  function registrarOfertaCasoUso(entrada, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const val = criarOfertaEntidade({
      ...entrada,
      veiculoId: entrada.veiculoId || obterVeiculoAtivoId(userId)
    });
    if (!val.ok) return { ok: false, erros: val.erros, erro: val.erros.join(' ') };

    const lista = [val.dados, ...carregarOfertas(userId)].slice(0, 300);
    const res = salvarOfertas(lista, userId);
    if (!res.ok) return res;
    return { ok: true, oferta: val.dados };
  }

  function corrigirOfertaCasoUso(ofertaId, alteracoes, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const lista = carregarOfertas(userId);
    const atual = lista.find((o) => o.id === ofertaId);
    if (!atual) return { ok: false, erro: 'Oferta não encontrada.' };

    if (alteracoes.status && alteracoes.status !== atual.status) {
      const tr = validarTransicaoStatusCorrida(atual.status, alteracoes.status);
      if (!tr.ok) return tr;
    }

    const val = criarOfertaEntidade({ ...atual, ...alteracoes, id: atual.id, criadoEmISO: atual.criadoEmISO });
    if (!val.ok) return { ok: false, erros: val.erros, erro: val.erros.join(' ') };

    const novaLista = lista.map((o) => (o.id === ofertaId ? val.dados : o));
    const tx = executarTransacaoStorage([
      { chaveCompleta: obterChaveV3(CHAVES_V3.OFERTAS, userId), valor: novaLista },
      {
        chaveCompleta: obterChaveV3(CHAVES_V3.AUDITORIA, userId),
        valor: [
          criarRegistroAuditoria({
            entidade: 'oferta',
            entidadeId: ofertaId,
            acao: 'corrigir',
            resumo: `Correção de oferta (${atual.status} → ${val.dados.status})`,
            antes: { valorInformado: atual.valorInformado, status: atual.status },
            depois: { valorInformado: val.dados.valorInformado, status: val.dados.status }
          }),
          ...carregarAuditoria(userId)
        ].slice(0, 500)
      }
    ]);
    if (!tx.ok) return tx;
    return { ok: true, oferta: val.dados };
  }

  /**
   * Caso de Uso 7: Registrar localização / rota (com controle explícito de privacidade).
   */
  function registrarLocalizacaoCasoUso(entrada, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };
    const cfg = carregarConfigPlataformaV3(userId);
    if (entrada.capturadoPorGPS && !cfg.consentimentoGeolocalizacao) {
      return { ok: false, erro: 'Consentimento de geolocalização não autorizado.' };
    }
    const val = validarECriarRegistroLocalizacao(entrada);
    if (!val.ok) return { ok: false, erros: val.erros, erro: val.erros.join(' ') };

    const novaLista = [val.dados, ...carregarLocalizacoes(userId)].slice(0, 400);
    const res = salvarLocalizacoes(novaLista, userId);
    if (!res.ok) return res;
    return { ok: true, registro: val.dados };
  }

  /**
   * Caso de Uso 8: Importação idempotente de corridas CSV usando o motor financeiro oficial.
   */
  function importarCorridasCSVCasoUso(textoCSV, opcoes = {}) {
    const userId = exigirUsuarioAtivo(opcoes.userId);
    if (!userId) return { ok: false, erro: 'Sessão de usuário obrigatória.' };

    const parsed = importarCorridasDeCSV(textoCSV);
    if (!parsed.ok) return { ok: false, importadas: 0, ignoradas: 0, erros: parsed.erros };

    const cfgVeiculo = carregarConfigVeiculo(userId);
    let importadas = 0;
    let ignoradas = 0;

    for (const item of parsed.registros) {
      if (mutacaoJaProcessada(item.idExterno, userId)) {
        ignoradas += 1;
        continue;
      }
      const calc = calcularResultadoRealizado(
        {
          valorRecebido: item.valorRecebido,
          taxaDescontada: item.taxaDescontada,
          distanciaPercorrida: item.distanciaPercorrida,
          tempoUtilizadoMin: item.tempoUtilizadoMin
        },
        cfgVeiculo
      );
      if (!calc.valido) {
        ignoradas += 1;
        continue;
      }

      const iso = `${item.data}T12:00:00`;
      const novaCorrida = {
        versaoSchema: 2,
        id: gerarIdDominio('ride'),
        dataHoraISO: iso,
        atualizadoEmISO: new Date().toISOString(),
        plataforma: item.plataforma,
        veiculoId: obterVeiculoAtivoId(userId),
        origem: 'importacao_csv',
        status: 'concluida',
        migradoDeLegado: false,
        pendenteConfirmacao: false,
        estimativa: null,
        realizado: {
          concluidaEmISO: iso,
          ...calc,
          observacoes: 'Importado via CSV autorizado'
        },
        cancelamento: null
      };

      const resAdd = adicionarCorrida(novaCorrida, userId);
      if (resAdd && resAdd.ok) {
        sincronizarCorridaConcluidaNoCaixa(novaCorrida, { userId });
        marcarMutacaoProcessada(item.idExterno, userId);
        importadas += 1;
      }
    }

    return { ok: true, importadas, ignoradas, erros: parsed.erros };
  }

  const PlatformService = {
    obterContextoCompletoUsuario,
    registrarAbastecimentoCasoUso,
    editarAbastecimentoCasoUso,
    excluirAbastecimentoCasoUso,
    registrarManutencaoCasoUso,
    editarManutencaoCasoUso,
    excluirManutencaoCasoUso,
    sincronizarCorridaConcluidaNoCaixa,
    removerCorridaDoCaixa,
    registrarLancamentoCaixaCasoUso,
    excluirLancamentoCaixaCasoUso,
    salvarVeiculoCasoUso,
    selecionarVeiculoAtivoCasoUso,
    registrarOfertaCasoUso,
    corrigirOfertaCasoUso,
    registrarLocalizacaoCasoUso,
    importarCorridasCSVCasoUso
  };

  if (root) {
    root.PlatformService = PlatformService;
    Object.assign(root, PlatformService);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PlatformService;
  }
})(typeof window !== 'undefined' ? window : globalThis);
