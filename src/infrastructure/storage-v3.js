/* ==========================================================================
   SRC/INFRASTRUCTURE/STORAGE-V3.JS — PERSISTÊNCIA v3, MIGRAÇÃO, TRANSAÇÕES E BACKUP
   ========================================================================== */

(function (root) {
  const VERSAO_SCHEMA_V3 = 3;
  const VERSAO_BACKUP_V3 = 3;

  const CHAVES_V3 = {
    SCHEMA_V3: 'compensa_rodar_schema_versao_v3',
    BACKUP_PRE_V3: 'compensa_rodar_backup_pre_v3',
    VEICULOS: 'compensa_rodar_veiculos',
    VEICULO_ATIVO_ID: 'compensa_rodar_veiculo_ativo_id',
    ABASTECIMENTOS: 'compensa_rodar_abastecimentos',
    MANUTENCOES: 'compensa_rodar_manutencoes',
    LANCAMENTOS_CAIXA: 'compensa_rodar_lancamentos_caixa',
    CATEGORIAS_DESPESA: 'compensa_rodar_categorias_despesa',
    OFERTAS: 'compensa_rodar_ofertas',
    METAS_PLANEJAMENTO: 'compensa_rodar_metas_planejamento',
    JORNADAS: 'compensa_rodar_jornadas',
    LOCALIZACOES: 'compensa_rodar_localizacoes',
    AUDITORIA: 'compensa_rodar_auditoria',
    CONFIG_PLATAFORMA_V3: 'compensa_rodar_config_plataforma_v3'
  };

  const CONFIG_PLATAFORMA_V3_PADRAO = {
    versaoSchema: VERSAO_SCHEMA_V3,
    onboardingConcluido: false,
    consentimentoGeolocalizacao: false,
    provedorMapaAtivo: 'offline_svg',
    syncEndpointUrl: '',
    syncHabilitado: false,
    ultimoSyncISO: null,
    mutacoesProcessadas: []
  };

  const METAS_PLANEJAMENTO_PADRAO = {
    versaoSchema: VERSAO_SCHEMA_V3,
    diaria: { faturamento: 250, lucro: 150, horas: 8, km: 200, economia: 30, ativa: true },
    semanal: { faturamento: 1500, lucro: 900, horas: 48, km: 1200, economia: 180, ativa: true },
    mensal: { faturamento: 6000, lucro: 3600, horas: 200, km: 5000, economia: 750, ativa: true }
  };

  function obterChaveV3(base, userIdOverride) {
    if (typeof obterChavePorUsuario === 'function') {
      return obterChavePorUsuario(base, userIdOverride);
    }
    const uid = userIdOverride || 'local';
    return `${base}__${uid}`;
  }

  function lerV3(base, padrao, userIdOverride) {
    const chave = obterChaveV3(base, userIdOverride);
    if (typeof lerStorageSeguro === 'function') {
      return lerStorageSeguro(chave, padrao).dados;
    }
    try {
      const raw = localStorage.getItem(chave);
      return raw ? JSON.parse(raw) : padrao;
    } catch (_) {
      return padrao;
    }
  }

  function gravarV3(base, valor, userIdOverride) {
    const chave = obterChaveV3(base, userIdOverride);
    if (typeof gravarStorageSeguro === 'function') {
      return gravarStorageSeguro(chave, valor);
    }
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro: erro.message || 'Falha ao gravar no armazenamento local.' };
    }
  }

  /**
   * Executa múltiplas gravações relacionadas com snapshot e rollback atômico em caso de erro.
   * @param {Array<{ chaveCompleta: string, valor: * }>} operacoes
   * @returns {{ ok: boolean, erro?: string }}
   */
  function executarTransacaoStorage(operacoes) {
    if (!Array.isArray(operacoes) || operacoes.length === 0) {
      return { ok: true };
    }

    const snapshots = operacoes.map((op) => ({
      chaveCompleta: op.chaveCompleta,
      anterior: localStorage.getItem(op.chaveCompleta)
    }));

    for (const op of operacoes) {
      const res =
        typeof gravarStorageSeguro === 'function'
          ? gravarStorageSeguro(op.chaveCompleta, op.valor)
          : (() => {
              try {
                localStorage.setItem(op.chaveCompleta, JSON.stringify(op.valor));
                return { ok: true };
              } catch (e) {
                return { ok: false, erro: e.message || 'Erro de gravação' };
              }
            })();

      if (!res.ok) {
        // Rollback completo
        for (const snap of snapshots) {
          try {
            if (snap.anterior === null) {
              localStorage.removeItem(snap.chaveCompleta);
            } else {
              localStorage.setItem(snap.chaveCompleta, snap.anterior);
            }
          } catch (_) {
            // Melhor esforço no rollback
          }
        }
        return {
          ok: false,
          erro: res.erro || 'Falha durante transação local; alterações revertidas.'
        };
      }
    }

    return { ok: true };
  }

  /* ========================================================================
     CARREGAMENTO E GRAVAÇÃO DAS COLEÇÕES V3
     ======================================================================== */

  function carregarVeiculos(userIdOverride) {
    const lista = lerV3(CHAVES_V3.VEICULOS, null, userIdOverride);
    if (Array.isArray(lista) && lista.length > 0) {
      return lista;
    }
    const cfgAtual =
      typeof carregarConfigVeiculo === 'function'
        ? carregarConfigVeiculo(userIdOverride)
        : { modelo: 'Chevrolet Onix 1.0' };
    return [
      {
        id: 'veh_principal',
        modelo: cfgAtual.modelo || 'Chevrolet Onix 1.0',
        placa: '',
        ano: null,
        combustivelPadrao: 'Gasolina',
        precoCombustivel: Number(cfgAtual.precoCombustivel ?? 5.89),
        consumoMedio: Number(cfgAtual.consumoMedio ?? 11.5),
        reservaManutencaoKm: Number(cfgAtual.reservaManutencaoKm ?? 0.18),
        reservaPneusKm: Number(cfgAtual.reservaPneusKm ?? 0.07),
        depreciacaoKm: Number(cfgAtual.depreciacaoKm ?? 0),
        metaKmDiaria: Number(cfgAtual.metaKmDiaria ?? 200),
        metaLucroKm: Number(cfgAtual.metaLucroKm ?? 1.5),
        metaLucroHora: Number(cfgAtual.metaLucroHora ?? 35),
        hodometroAtualKm: Number(cfgAtual.hodometroAtualKm ?? 0),
        ativo: true,
        criadoEmISO: new Date().toISOString(),
        atualizadoEmISO: new Date().toISOString()
      }
    ];
  }

  function obterVeiculoAtivoId(userIdOverride) {
    const salvo = lerV3(CHAVES_V3.VEICULO_ATIVO_ID, null, userIdOverride);
    const veiculos = carregarVeiculos(userIdOverride);
    if (typeof salvo === 'string' && veiculos.some((v) => v.id === salvo)) {
      return salvo;
    }
    return veiculos[0].id;
  }

  function obterVeiculoAtivo(userIdOverride) {
    const veiculos = carregarVeiculos(userIdOverride);
    const ativoId = obterVeiculoAtivoId(userIdOverride);
    return veiculos.find((v) => v.id === ativoId) || veiculos[0];
  }

  function salvarVeiculos(lista, veiculoAtivoId, userIdOverride) {
    if (!Array.isArray(lista) || lista.length === 0) {
      return { ok: false, erro: 'É necessário manter ao menos um veículo cadastrado.' };
    }
    const idAtivo =
      veiculoAtivoId && lista.some((v) => v.id === veiculoAtivoId)
        ? veiculoAtivoId
        : lista[0].id;
    const ativo = lista.find((v) => v.id === idAtivo) || lista[0];

    const ops = [
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULOS, userIdOverride), valor: lista },
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULO_ATIVO_ID, userIdOverride), valor: idAtivo }
    ];

    if (typeof CHAVE_CONFIG_VEICULO === 'string') {
      ops.push({
        chaveCompleta: obterChaveV3(CHAVE_CONFIG_VEICULO, userIdOverride),
        valor: {
          versaoSchema: 2,
          modelo: ativo.modelo,
          precoCombustivel: ativo.precoCombustivel,
          consumoMedio: ativo.consumoMedio,
          metaKmDiaria: ativo.metaKmDiaria,
          reservaManutencaoKm: ativo.reservaManutencaoKm,
          reservaPneusKm: ativo.reservaPneusKm,
          depreciacaoKm: ativo.depreciacaoKm || 0,
          hodometroAtualKm: ativo.hodometroAtualKm || 0,
          metaLucroKm: ativo.metaLucroKm,
          metaLucroHora: ativo.metaLucroHora
        }
      });
    }

    return executarTransacaoStorage(ops);
  }

  function carregarAbastecimentos(userIdOverride) {
    const dados = lerV3(CHAVES_V3.ABASTECIMENTOS, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function salvarAbastecimentos(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.ABASTECIMENTOS, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function carregarManutencoes(userIdOverride) {
    const dados = lerV3(CHAVES_V3.MANUTENCOES, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function salvarManutencoes(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.MANUTENCOES, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function carregarLancamentosCaixa(userIdOverride) {
    const dados = lerV3(CHAVES_V3.LANCAMENTOS_CAIXA, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function salvarLancamentosCaixa(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.LANCAMENTOS_CAIXA, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function carregarCategoriasDespesa(userIdOverride) {
    const padrao =
      typeof CATEGORIAS_DESPESA_PADRAO !== 'undefined' ? CATEGORIAS_DESPESA_PADRAO : [];
    const dados = lerV3(CHAVES_V3.CATEGORIAS_DESPESA, null, userIdOverride);
    return Array.isArray(dados) && dados.length > 0 ? dados : [...padrao];
  }

  function salvarCategoriasDespesa(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.CATEGORIAS_DESPESA, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function carregarOfertas(userIdOverride) {
    const dados = lerV3(CHAVES_V3.OFERTAS, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function salvarOfertas(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.OFERTAS, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function normalizarMetasPlanejamento(entrada, metasDiariasLegadas) {
    const base = JSON.parse(JSON.stringify(METAS_PLANEJAMENTO_PADRAO));
    if (metasDiariasLegadas && typeof metasDiariasLegadas === 'object') {
      if (metasDiariasLegadas.metaDiariaFaturamento) {
        base.diaria.faturamento = Number(metasDiariasLegadas.metaDiariaFaturamento.valor) || 0;
      }
      if (metasDiariasLegadas.metaDiariaLucro) {
        base.diaria.lucro = Number(metasDiariasLegadas.metaDiariaLucro.valor) || 0;
      }
    }
    if (!entrada || typeof entrada !== 'object') return base;
    ['diaria', 'semanal', 'mensal'].forEach((periodo) => {
      if (entrada[periodo] && typeof entrada[periodo] === 'object') {
        const src = entrada[periodo];
        base[periodo] = {
          faturamento: Math.max(0, Number(src.faturamento ?? base[periodo].faturamento) || 0),
          lucro: Math.max(0, Number(src.lucro ?? base[periodo].lucro) || 0),
          horas: Math.max(0, Number(src.horas ?? base[periodo].horas) || 0),
          km: Math.max(0, Number(src.km ?? base[periodo].km) || 0),
          economia: Math.max(0, Number(src.economia ?? base[periodo].economia) || 0),
          ativa: src.ativa !== false
        };
      }
    });
    return base;
  }

  function carregarMetasPlanejamento(userIdOverride) {
    const salvo = lerV3(CHAVES_V3.METAS_PLANEJAMENTO, null, userIdOverride);
    const diarias =
      typeof carregarMetasFinanceiras === 'function'
        ? carregarMetasFinanceiras(userIdOverride)
        : null;
    return normalizarMetasPlanejamento(salvo, diarias);
  }

  function salvarMetasPlanejamento(metas, userIdOverride) {
    const norm = normalizarMetasPlanejamento(metas);
    const ops = [
      { chaveCompleta: obterChaveV3(CHAVES_V3.METAS_PLANEJAMENTO, userIdOverride), valor: norm }
    ];
    // Sincroniza metas diárias com storage v2 para manter o Dashboard 100% consistente
    if (typeof CHAVE_METAS_FINANCEIRAS === 'string') {
      const atualDiaria =
        typeof carregarMetasFinanceiras === 'function'
          ? carregarMetasFinanceiras(userIdOverride)
          : { metaDiariaFaturamento: { ativa: true, valor: 250 }, metaDiariaLucro: { ativa: true, valor: 150 } };
      ops.push({
        chaveCompleta: obterChaveV3(CHAVE_METAS_FINANCEIRAS, userIdOverride),
        valor: {
          versaoSchema: 2,
          metaDiariaFaturamento: {
            ativa: norm.diaria.ativa && norm.diaria.faturamento > 0 ? true : atualDiaria.metaDiariaFaturamento.ativa,
            valor: norm.diaria.faturamento
          },
          metaDiariaLucro: {
            ativa: norm.diaria.ativa && norm.diaria.lucro > 0 ? true : atualDiaria.metaDiariaLucro.ativa,
            valor: norm.diaria.lucro
          }
        }
      });
    }
    return executarTransacaoStorage(ops);
  }

  function carregarJornadas(userIdOverride) {
    const dados = lerV3(CHAVES_V3.JORNADAS, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function salvarJornadas(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.JORNADAS, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function carregarLocalizacoes(userIdOverride) {
    const dados = lerV3(CHAVES_V3.LOCALIZACOES, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function salvarLocalizacoes(lista, userIdOverride) {
    return gravarV3(CHAVES_V3.LOCALIZACOES, Array.isArray(lista) ? lista : [], userIdOverride);
  }

  function carregarAuditoria(userIdOverride) {
    const dados = lerV3(CHAVES_V3.AUDITORIA, [], userIdOverride);
    return Array.isArray(dados) ? dados : [];
  }

  function registrarAuditoria(registro, userIdOverride) {
    const atual = carregarAuditoria(userIdOverride);
    const nova = [registro, ...atual].slice(0, 500);
    return gravarV3(CHAVES_V3.AUDITORIA, nova, userIdOverride);
  }

  function carregarConfigPlataformaV3(userIdOverride) {
    const salvo = lerV3(CHAVES_V3.CONFIG_PLATAFORMA_V3, null, userIdOverride);
    const cfg = {
      ...CONFIG_PLATAFORMA_V3_PADRAO,
      ...(salvo && typeof salvo === 'object' ? salvo : {}),
      mutacoesProcessadas: Array.isArray(salvo && salvo.mutacoesProcessadas)
        ? salvo.mutacoesProcessadas.slice(-300)
        : []
    };
    delete cfg.consentimentoIAExterna;
    delete cfg.provedorIAAtivo;
    return cfg;
  }

  function salvarConfigPlataformaV3(cfg, userIdOverride) {
    const atual = carregarConfigPlataformaV3(userIdOverride);
    const merged = {
      ...atual,
      ...(cfg && typeof cfg === 'object' ? cfg : {}),
      versaoSchema: VERSAO_SCHEMA_V3
    };
    delete merged.consentimentoIAExterna;
    delete merged.provedorIAAtivo;
    if (Array.isArray(merged.mutacoesProcessadas)) {
      merged.mutacoesProcessadas = merged.mutacoesProcessadas.slice(-300);
    }
    return gravarV3(CHAVES_V3.CONFIG_PLATAFORMA_V3, merged, userIdOverride);
  }

  /**
   * Garante idempotência de mutações externas (importação, deep link, sync).
   * @param {string} mutationId
   * @param {string} [userIdOverride]
   * @returns {boolean} true se já foi processada antes
   */
  function mutacaoJaProcessada(mutationId, userIdOverride) {
    if (!mutationId || typeof mutationId !== 'string') return false;
    const cfg = carregarConfigPlataformaV3(userIdOverride);
    return cfg.mutacoesProcessadas.includes(mutationId);
  }

  function marcarMutacaoProcessada(mutationId, userIdOverride) {
    if (!mutationId || typeof mutationId !== 'string') return { ok: true };
    const cfg = carregarConfigPlataformaV3(userIdOverride);
    if (cfg.mutacoesProcessadas.includes(mutationId)) return { ok: true };
    cfg.mutacoesProcessadas.push(mutationId);
    return salvarConfigPlataformaV3(cfg, userIdOverride);
  }

  /* ========================================================================
     MIGRAÇÃO INCREMENTAL V1/V2 -> V3 (IDEMPOTENTE COM BACKUP PRÉVIO)
     ======================================================================== */

  function executarMigracaoV3(userIdOverride) {
    // 1. Executa migração v1 -> v2 preservando integridade anterior
    if (typeof executarMigracoesUsuario === 'function') {
      const m2 = executarMigracoesUsuario(userIdOverride);
      if (m2 && !m2.ok) {
        return { ok: false, erro: m2.erro || 'Falha na migração base v2.' };
      }
    }

    const versaoAtualV3 = lerV3(CHAVES_V3.SCHEMA_V3, 0, userIdOverride);
    if (Number(versaoAtualV3) >= VERSAO_SCHEMA_V3) {
      return { ok: true, migrado: false, versao: VERSAO_SCHEMA_V3 };
    }

    // 2. Backup de segurança antes da evolução v2 -> v3
    if (typeof gerarBackupUsuario === 'function') {
      const snapPre = gerarBackupUsuario(null);
      gravarV3(CHAVES_V3.BACKUP_PRE_V3, snapPre, userIdOverride);
    }

    // 3. Constrói coleções v3 a partir dos dados existentes sem alterar registros antigos
    const veiculos = carregarVeiculos(userIdOverride);
    const veiculoAtivoId = veiculos[0].id;
    const metasPlanejamento = carregarMetasPlanejamento(userIdOverride);
    const categorias = carregarCategoriasDespesa(userIdOverride);
    const configV3 = carregarConfigPlataformaV3(userIdOverride);

    // 4. Sincroniza corridas concluídas existentes no livro-caixa sem duplicidade
    const corridas =
      typeof carregarCorridas === 'function' ? carregarCorridas(userIdOverride) : [];
    const lancamentosAtuais = carregarLancamentosCaixa(userIdOverride);
    const idsJaLancados = new Set(
      lancamentosAtuais
        .filter((l) => l && l.origemContabil === 'corrida' && l.origemId)
        .map((l) => l.origemId)
    );

    const novosLancamentos = [...lancamentosAtuais];
    corridas.forEach((c) => {
      if (c && c.status === 'concluida' && c.realizado && !idsJaLancados.has(c.id)) {
        const valorLiquido =
          c.realizado.receitaLiquida !== undefined
            ? Number(c.realizado.receitaLiquida)
            : Number(c.realizado.valorRecebido || 0) - Number(c.realizado.taxaDescontada || 0);
        const dtISO = c.realizado.concluidaEmISO || c.dataHoraISO || new Date().toISOString();
        const dataChave =
          typeof formatarChaveDataLocal === 'function'
            ? formatarChaveDataLocal(new Date(dtISO))
            : dtISO.slice(0, 10);
        novosLancamentos.push({
          id: `cx_ride_${c.id}`,
          data: dataChave,
          dataHoraISO: dtISO,
          tipo: 'receita',
          escopo: 'operacional',
          categoria: 'corrida',
          titulo: `Corrida ${c.plataforma || 'App'}`,
          valor: Number(valorLiquido.toFixed(2)),
          valorCentavos:
            typeof paraCentavos === 'function'
              ? paraCentavos(valorLiquido)
              : Math.round(valorLiquido * 100),
          recorrencia: 'unica',
          origemContabil: 'corrida',
          origemId: c.id,
          veiculoId: veiculoAtivoId,
          observacoes: 'Migrado automaticamente de corrida concluída v2'
        });
        idsJaLancados.add(c.id);
      }
    });

    const ops = [
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULOS, userIdOverride), valor: veiculos },
      { chaveCompleta: obterChaveV3(CHAVES_V3.VEICULO_ATIVO_ID, userIdOverride), valor: veiculoAtivoId },
      { chaveCompleta: obterChaveV3(CHAVES_V3.METAS_PLANEJAMENTO, userIdOverride), valor: metasPlanejamento },
      { chaveCompleta: obterChaveV3(CHAVES_V3.CATEGORIAS_DESPESA, userIdOverride), valor: categorias },
      { chaveCompleta: obterChaveV3(CHAVES_V3.LANCAMENTOS_CAIXA, userIdOverride), valor: novosLancamentos },
      { chaveCompleta: obterChaveV3(CHAVES_V3.CONFIG_PLATAFORMA_V3, userIdOverride), valor: configV3 },
      { chaveCompleta: obterChaveV3(CHAVES_V3.SCHEMA_V3, userIdOverride), valor: VERSAO_SCHEMA_V3 }
    ];

    const resTx = executarTransacaoStorage(ops);
    if (!resTx.ok) return resTx;

    return {
      ok: true,
      migrado: true,
      versao: VERSAO_SCHEMA_V3,
      lancamentosMigrados: novosLancamentos.length - lancamentosAtuais.length
    };
  }

  /**
   * Valida integridade referencial e ausência de duplicidade contábil no usuário ativo.
   */
  function validarIntegridadeDadosUsuario(userIdOverride) {
    const problemas = [];
    const veiculos = carregarVeiculos(userIdOverride);
    const idsVeiculos = new Set(veiculos.map((v) => v.id));
    const lancamentos = carregarLancamentosCaixa(userIdOverride);

    const chavesOrigem = new Set();
    for (const l of lancamentos) {
      if (l && l.origemContabil && l.origemContabil !== 'manual' && l.origemId) {
        const chave = `${l.origemContabil}:${l.origemId}`;
        if (chavesOrigem.has(chave)) {
          problemas.push(`Duplicidade contábil detectada em caixa para ${chave}.`);
        }
        chavesOrigem.add(chave);
      }
    }

    for (const a of carregarAbastecimentos(userIdOverride)) {
      if (a && a.veiculoId && !idsVeiculos.has(a.veiculoId)) {
        problemas.push(`Abastecimento ${a.id} referencia veículo inexistente (${a.veiculoId}).`);
      }
    }
    for (const m of carregarManutencoes(userIdOverride)) {
      if (m && m.veiculoId && !idsVeiculos.has(m.veiculoId)) {
        problemas.push(`Manutenção ${m.id} referencia veículo inexistente (${m.veiculoId}).`);
      }
    }

    return { valido: problemas.length === 0, problemas };
  }

  /* ========================================================================
     BACKUP COMPLETO V3 (RETROCOMPATÍVEL COM BACKUPS V1 E V2)
     ======================================================================== */

  function gerarBackupCompletoV3(perfilOuUserId, userIdExplicito) {
    const ehObjetoPerfil = perfilOuUserId && typeof perfilOuUserId === 'object';
    const perfilUsuario = ehObjetoPerfil ? perfilOuUserId : null;
    const userIdOverride =
      userIdExplicito !== undefined
        ? userIdExplicito
        : ehObjetoPerfil
        ? perfilOuUserId.id
        : perfilOuUserId;

    const baseV2 =
      typeof gerarBackupUsuario === 'function' ? gerarBackupUsuario(perfilUsuario) : { dados: {} };

    const dadosV3 = {
      ...baseV2.dados,
      veiculos: carregarVeiculos(userIdOverride),
      veiculoAtivoId: obterVeiculoAtivoId(userIdOverride),
      abastecimentos: carregarAbastecimentos(userIdOverride),
      manutencoes: carregarManutencoes(userIdOverride),
      lancamentosCaixa: carregarLancamentosCaixa(userIdOverride),
      categoriasDespesa: carregarCategoriasDespesa(userIdOverride),
      ofertas: carregarOfertas(userIdOverride),
      metasPlanejamento: carregarMetasPlanejamento(userIdOverride),
      jornadas: carregarJornadas(userIdOverride),
      localizacoes: carregarLocalizacoes(userIdOverride),
      auditoria: carregarAuditoria(userIdOverride),
      configPlataformaV3: carregarConfigPlataformaV3(userIdOverride)
    };

    const checksum =
      typeof calcularChecksumSimples === 'function'
        ? calcularChecksumSimples(dadosV3)
        : '';

    return {
      app: 'compensa-rodar',
      versaoBackup: VERSAO_BACKUP_V3,
      versaoSchema: VERSAO_SCHEMA_V3,
      exportadoEmISO: new Date().toISOString(),
      perfil: baseV2.perfil || null,
      integridade: {
        algoritmo: 'FNV-1a-32',
        totalCorridas: Array.isArray(dadosV3.corridas) ? dadosV3.corridas.length : 0,
        totalDespesas: Array.isArray(dadosV3.despesasFixas) ? dadosV3.despesasFixas.length : 0,
        totalAbastecimentos: dadosV3.abastecimentos.length,
        totalManutencoes: dadosV3.manutencoes.length,
        totalLancamentosCaixa: dadosV3.lancamentosCaixa.length,
        checksum
      },
      dados: dadosV3
    };
  }

  function restaurarBackupCompletoV3(textoOuObj, userIdOverride) {
    let obj = textoOuObj;
    if (typeof textoOuObj === 'string') {
      try {
        obj = JSON.parse(textoOuObj);
      } catch (_) {
        return { ok: false, erro: 'JSON de backup malformado.' };
      }
    }

    if (!obj || typeof obj !== 'object' || !obj.dados) {
      return { ok: false, erro: 'Estrutura de backup inválida.' };
    }

    // Backups v1 e v2 continuam passando pelo restaurador oficial v2 e migram para v3
    if (Number(obj.versaoBackup || 1) < 3) {
      if (typeof validarBackup === 'function' && typeof restaurarBackup === 'function') {
        const val = validarBackup(JSON.stringify(obj));
        if (!val.valido) {
          return { ok: false, erro: (val.erros || []).join(' ') };
        }
        const rest = restaurarBackup(val.backupNormalizado, userIdOverride);
        if (!rest.ok) return rest;
        gravarV3(CHAVES_V3.SCHEMA_V3, 0, userIdOverride);
        const mig = executarMigracaoV3(userIdOverride);
        return { ok: mig.ok, versaoOrigem: val.versaoOrigem, avisos: val.avisos || [] };
      }
    }

    // Valida checksum v3
    if (
      obj.integridade &&
      typeof obj.integridade.checksum === 'string' &&
      typeof calcularChecksumSimples === 'function'
    ) {
      const esperado = calcularChecksumSimples(obj.dados);
      if (esperado !== obj.integridade.checksum) {
        return {
          ok: false,
          erro: 'Checksum FNV-1a divergente no backup v3. Arquivo possivelmente corrompido.'
        };
      }
    }

    const d = obj.dados;
    const ops = [];
    if (typeof CHAVE_CONFIG_VEICULO === 'string' && d.configVeiculo) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_CONFIG_VEICULO, userIdOverride), valor: d.configVeiculo });
    }
    if (typeof CHAVE_CONFIG_PLATAFORMAS === 'string' && d.configPlataformas) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_CONFIG_PLATAFORMAS, userIdOverride), valor: d.configPlataformas });
    }
    if (typeof CHAVE_CONFIG_RATEIO === 'string' && d.configRateio) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_CONFIG_RATEIO, userIdOverride), valor: d.configRateio });
    }
    if (typeof CHAVE_DESPESAS_FIXAS === 'string' && Array.isArray(d.despesasFixas)) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_DESPESAS_FIXAS, userIdOverride), valor: d.despesasFixas });
    }
    if (typeof CHAVE_HISTORICO_CORRIDAS === 'string' && Array.isArray(d.corridas)) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_HISTORICO_CORRIDAS, userIdOverride), valor: d.corridas });
    }
    if (typeof CHAVE_PREFERENCIAS === 'string' && d.preferencias) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_PREFERENCIAS, userIdOverride), valor: d.preferencias });
    }
    if (typeof CHAVE_METAS_FINANCEIRAS === 'string' && d.metasFinanceiras) {
      ops.push({ chaveCompleta: obterChaveV3(CHAVE_METAS_FINANCEIRAS, userIdOverride), valor: d.metasFinanceiras });
    }

    const colecoesV3 = [
      [CHAVES_V3.VEICULOS, Array.isArray(d.veiculos) ? d.veiculos : carregarVeiculos(userIdOverride)],
      [CHAVES_V3.VEICULO_ATIVO_ID, d.veiculoAtivoId || 'veh_principal'],
      [CHAVES_V3.ABASTECIMENTOS, Array.isArray(d.abastecimentos) ? d.abastecimentos : []],
      [CHAVES_V3.MANUTENCOES, Array.isArray(d.manutencoes) ? d.manutencoes : []],
      [CHAVES_V3.LANCAMENTOS_CAIXA, Array.isArray(d.lancamentosCaixa) ? d.lancamentosCaixa : []],
      [CHAVES_V3.CATEGORIAS_DESPESA, Array.isArray(d.categoriasDespesa) ? d.categoriasDespesa : carregarCategoriasDespesa(userIdOverride)],
      [CHAVES_V3.OFERTAS, Array.isArray(d.ofertas) ? d.ofertas : []],
      [CHAVES_V3.METAS_PLANEJAMENTO, normalizarMetasPlanejamento(d.metasPlanejamento, d.metasFinanceiras)],
      [CHAVES_V3.JORNADAS, Array.isArray(d.jornadas) ? d.jornadas : []],
      [CHAVES_V3.LOCALIZACOES, Array.isArray(d.localizacoes) ? d.localizacoes : []],
      [CHAVES_V3.AUDITORIA, Array.isArray(d.auditoria) ? d.auditoria : []],
      [CHAVES_V3.CONFIG_PLATAFORMA_V3, { ...CONFIG_PLATAFORMA_V3_PADRAO, ...(d.configPlataformaV3 || {}) }],
      [CHAVES_V3.SCHEMA_V3, VERSAO_SCHEMA_V3]
    ];

    colecoesV3.forEach(([base, val]) => {
      ops.push({ chaveCompleta: obterChaveV3(base, userIdOverride), valor: val });
    });

    const tx = executarTransacaoStorage(ops);
    if (!tx.ok) return tx;

    const integridade = validarIntegridadeDadosUsuario(userIdOverride);
    return {
      ok: true,
      restaurado: true,
      versaoOrigem: 3,
      integridade
    };
  }

  /**
   * Estima o espaço ocupado pelo aplicativo no localStorage (UTF-16 aprox.)
   * para diagnóstico de capacidade frente à cota típica de 5 MB.
   */
  function estimarUsoStorageLocal() {
    if (typeof localStorage === 'undefined') {
      return { chavesApp: 0, bytesEstimados: 0, kbEstimados: 0, percentualCota5MB: 0 };
    }
    let chavesApp = 0;
    let caracteres = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('compensa_rodar_')) {
        chavesApp += 1;
        const v = localStorage.getItem(k) || '';
        caracteres += k.length + v.length;
      }
    }
    const bytesEstimados = caracteres * 2;
    const kbEstimados = Number((bytesEstimados / 1024).toFixed(1));
    const percentualCota5MB = Number(((bytesEstimados / (5 * 1024 * 1024)) * 100).toFixed(2));
    return { chavesApp, bytesEstimados, kbEstimados, percentualCota5MB };
  }

  const StorageV3 = {
    VERSAO_SCHEMA_V3,
    VERSAO_BACKUP_V3,
    CHAVES_V3,
    CONFIG_PLATAFORMA_V3_PADRAO,
    METAS_PLANEJAMENTO_PADRAO,
    obterChaveV3,
    executarTransacaoStorage,
    carregarVeiculos,
    obterVeiculoAtivoId,
    obterVeiculoAtivo,
    salvarVeiculos,
    carregarAbastecimentos,
    salvarAbastecimentos,
    carregarManutencoes,
    salvarManutencoes,
    carregarLancamentosCaixa,
    salvarLancamentosCaixa,
    carregarCategoriasDespesa,
    salvarCategoriasDespesa,
    carregarOfertas,
    salvarOfertas,
    normalizarMetasPlanejamento,
    carregarMetasPlanejamento,
    salvarMetasPlanejamento,
    carregarJornadas,
    salvarJornadas,
    carregarLocalizacoes,
    salvarLocalizacoes,
    carregarAuditoria,
    registrarAuditoria,
    carregarConfigPlataformaV3,
    salvarConfigPlataformaV3,
    mutacaoJaProcessada,
    marcarMutacaoProcessada,
    executarMigracaoV3,
    validarIntegridadeDadosUsuario,
    gerarBackupCompletoV3,
    restaurarBackupCompletoV3,
    estimarUsoStorageLocal
  };

  if (root) {
    root.StorageV3 = StorageV3;
    Object.assign(root, StorageV3);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StorageV3;
  }
})(typeof window !== 'undefined' ? window : globalThis);
