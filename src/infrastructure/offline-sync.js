/* ==========================================================================
   SRC/INFRASTRUCTURE/OFFLINE-SYNC.JS — SINCRONIZAÇÃO OFFLINE-FIRST COM SUPABASE
   - Fila persistente isolada por usuário autenticado (localStorage).
   - Idempotência via mutation_id + payload_hash.
   - Retry controlado com backoff exponencial e tratamento de falhas parciais.
   - Tombstones (deleted_at) para sincronizar exclusões sem perda silenciosa.
   - Detecção e resolução EXPLÍCITA de conflitos financeiros (sem blind LWW).
   ========================================================================== */

(function (root) {
  const PREFIXO_FILA = 'compensa_rodar_sync_queue_v1';
  const PREFIXO_CONFLITOS = 'compensa_rodar_sync_conflicts_v1';
  const PREFIXO_META = 'compensa_rodar_sync_meta_v1';

  const ESTADOS_CONEXAO_SYNC = {
    LOCAL_OFFLINE: 'local_offline',
    CONECTADO_SUPABASE: 'conectado_supabase',
    SINCRONIZANDO: 'sincronizando',
    SINCRONIZADO: 'sincronizado',
    CONFLITO_PENDENTE: 'conflito_pendente',
    FALHA_SINCRONIZACAO: 'falha_sincronizacao'
  };

  const ENTIDADES_FINANCEIRAS_CONFLITO_ESTRITO = new Set([
    'rides',
    'fixed_expenses',
    'fuel_entries',
    'maintenance_entries',
    'cashflow_entries',
    'vehicles'
  ]);

  const TABELAS_SUPORTADAS = [
    'vehicles',
    'fixed_expenses',
    'rides',
    'offers',
    'fuel_entries',
    'maintenance_entries',
    'cashflow_entries',
    'financial_goals',
    'work_sessions',
    'location_entries',
    'user_settings',
    'audit_logs'
  ];

  const MAX_TENTATIVAS_SYNC = 5;
  const BACKOFF_BASE_MS = 1000;
  const BACKOFF_MAX_MS = 60000;

  let estadoSyncAtual = ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE;
  let ultimoErroSync = '';
  let listenersOnlineRegistrados = false;
  const ouvintesEstadoSync = new Set();

  function chaveEscopo(prefixo, userId) {
    return `${prefixo}::${String(userId || 'anonimo')}`;
  }

  function lerJSON(chave, padrao) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(chave) : null;
      return raw ? JSON.parse(raw) : padrao;
    } catch (_) {
      return padrao;
    }
  }

  function gravarJSON(chave, valor) {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
      return { ok: true };
    } catch (_) {
      return { ok: false, erro: 'Falha ao persistir fila de sincronização localmente.' };
    }
  }

  function hashPayloadDeterministico(obj) {
    if (typeof calcularChecksumSimples === 'function') {
      return calcularChecksumSimples(obj || {});
    }
    const texto = JSON.stringify(obj || {});
    let h = 0x811c9dc5;
    for (let i = 0; i < texto.length; i += 1) {
      h ^= texto.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function calcularBackoffMs(tentativas) {
    const n = Math.max(1, Number(tentativas) || 1);
    return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, n - 1));
  }

  function definirEstadoSync(novoEstado, erroMsg = '') {
    estadoSyncAtual = novoEstado;
    ultimoErroSync = erroMsg || '';
    const resumo = obterResumoEstadoSync();
    ouvintesEstadoSync.forEach((fn) => {
      try {
        fn(resumo);
      } catch (_) {}
    });
  }

  function registrarOuvinteEstadoSync(callback) {
    if (typeof callback !== 'function') return () => {};
    ouvintesEstadoSync.add(callback);
    return () => ouvintesEstadoSync.delete(callback);
  }

  function carregarFilaMutacoes(userId) {
    const lista = lerJSON(chaveEscopo(PREFIXO_FILA, userId), []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarFilaMutacoes(userId, lista) {
    return gravarJSON(chaveEscopo(PREFIXO_FILA, userId), Array.isArray(lista) ? lista : []);
  }

  function carregarConflitosSync(userId) {
    const lista = lerJSON(chaveEscopo(PREFIXO_CONFLITOS, userId), []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarConflitosSync(userId, lista) {
    return gravarJSON(chaveEscopo(PREFIXO_CONFLITOS, userId), Array.isArray(lista) ? lista : []);
  }

  function carregarMetaSync(userId) {
    const meta = lerJSON(chaveEscopo(PREFIXO_META, userId), null);
    return {
      ultimaSincronizacaoISO: (meta && meta.ultimaSincronizacaoISO) || null,
      ultimoPullISO: (meta && meta.ultimoPullISO) || null,
      ultimoErro: (meta && meta.ultimoErro) || ''
    };
  }

  function salvarMetaSync(userId, parcial) {
    const atual = carregarMetaSync(userId);
    return gravarJSON(chaveEscopo(PREFIXO_META, userId), { ...atual, ...parcial });
  }

  function obterResumoEstadoSync(userIdOverride) {
    const auth =
      typeof obterEstadoAuthSupabase === 'function'
        ? obterEstadoAuthSupabase()
        : { configurado: false, autenticado: false, usuario: null };
    const uid = userIdOverride || (auth.usuario && auth.usuario.id) || null;
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const fila = uid ? carregarFilaMutacoes(uid) : [];
    const conflitos = uid ? carregarConflitosSync(uid).filter((c) => c.status === 'pendente') : [];
    const meta = uid ? carregarMetaSync(uid) : { ultimaSincronizacaoISO: null, ultimoErro: '' };

    let estado = estadoSyncAtual;
    if (!auth.configurado || !auth.autenticado || !online) {
      estado = ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE;
    } else if (conflitos.length > 0 && estado !== ESTADOS_CONEXAO_SYNC.SINCRONIZANDO) {
      estado = ESTADOS_CONEXAO_SYNC.CONFLITO_PENDENTE;
    } else if (estado === ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE) {
      estado = meta.ultimaSincronizacaoISO
        ? ESTADOS_CONEXAO_SYNC.SINCRONIZADO
        : ESTADOS_CONEXAO_SYNC.CONECTADO_SUPABASE;
    }

    return {
      estado,
      online,
      configurado: Boolean(auth.configurado),
      autenticado: Boolean(auth.autenticado),
      pendentes: fila.length,
      conflitosPendentes: conflitos.length,
      ultimaSincronizacaoISO: meta.ultimaSincronizacaoISO,
      ultimoErro: ultimoErroSync || meta.ultimoErro || ''
    };
  }

  /**
   * Enfileira uma operação offline/online de forma persistente e idempotente.
   * Exclusões gravam tombstone (deleted_at) para propagar remoção segura entre dispositivos.
   */
  function enfileirarMutacaoOffline({
    userId,
    entityType,
    entityId,
    operation = 'upsert',
    payload = null,
    baseRevision = 0,
    clientUpdatedAt = new Date().toISOString(),
    mutationId = null
  } = {}) {
    if (!userId) {
      return { ok: false, erro: 'userId autenticado é obrigatório para enfileirar sincronização.' };
    }
    if (!TABELAS_SUPORTADAS.includes(entityType)) {
      return { ok: false, erro: `Entidade não suportada para sincronização: ${entityType}.` };
    }
    if (!entityId) {
      return { ok: false, erro: 'entityId obrigatório para sincronização.' };
    }

    const op = operation === 'delete' ? 'delete' : 'upsert';
    const idMutacao =
      mutationId ||
      (typeof gerarIdDominio === 'function'
        ? gerarIdDominio(`mut_${entityType}`)
        : `mut_${entityType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

    const payloadFinal =
      op === 'delete'
        ? {
            ...(payload && typeof payload === 'object' ? payload : {}),
            id: entityId,
            deleted_at: clientUpdatedAt,
            client_updated_at: clientUpdatedAt
          }
        : {
            ...(payload && typeof payload === 'object' ? payload : {}),
            id: entityId,
            deleted_at: null,
            client_updated_at: clientUpdatedAt
          };

    const payloadHash = hashPayloadDeterministico(payloadFinal);
    const fila = carregarFilaMutacoes(userId);

    // Idempotência local: não duplica exatamente o mesmo mutationId
    if (fila.some((m) => m.mutationId === idMutacao)) {
      return { ok: true, idempotente: true, mutationId: idMutacao };
    }

    const item = {
      mutationId: idMutacao,
      userId: String(userId),
      entityType,
      entityId: String(entityId),
      operation: op,
      payload: payloadFinal,
      payloadHash,
      baseRevision: Math.max(0, Number(baseRevision) || 0),
      clientUpdatedAt,
      tentativas: 0,
      proximaTentativaEmMs: 0,
      ultimoErro: '',
      enfileiradoEmISO: new Date().toISOString()
    };

    const res = salvarFilaMutacoes(userId, [...fila, item]);
    if (!res.ok) return res;
    return { ok: true, mutacao: item };
  }

  /**
   * Verifica se há conflito financeiro entre registro remoto e mutação local pendente.
   * Nunca sobrescreve silenciosamente registros financeiros divergentes!
   */
  function detectarConflitoFinanceiro(mutacao, registroRemoto) {
    if (!registroRemoto || !ENTIDADES_FINANCEIRAS_CONFLITO_ESTRITO.has(mutacao.entityType)) {
      return false;
    }
    const revRemota = Number(registroRemoto.revision || 0);
    const revBase = Number(mutacao.baseRevision || 0);

    // Se o registro remoto evoluiu além da revisão conhecida pelo cliente
    if (revRemota > revBase) {
      const hashRemoto = hashPayloadDeterministico(limparMetadadosParaHash(registroRemoto));
      const hashLocal = hashPayloadDeterministico(limparMetadadosParaHash(mutacao.payload));
      return hashRemoto !== hashLocal;
    }
    return false;
  }

  function limparMetadadosParaHash(reg) {
    if (!reg || typeof reg !== 'object') return {};
    const copia = { ...reg };
    delete copia.created_at;
    delete copia.updated_at;
    delete copia.client_updated_at;
    delete copia.revision;
    delete copia.user_id;
    return copia;
  }

  /**
   * Executa um ciclo completo de sincronização offline-first contra o cliente Supabase.
   * - Respeita backoff exponencial de retries.
   * - Isola falhas parciais sem bloquear itens saudáveis.
   * - Detecta conflitos financeiros explicitamente sem perda silenciosa.
   * - Nunca apaga nem bloqueia dados locais em falha de rede.
   */
  async function executarSincronizacaoOfflineFirst({
    userId,
    client,
    force = false,
    agoraMs = Date.now()
  } = {}) {
    const authCheck =
      !userId && typeof exigirSessaoSupabaseValida === 'function'
        ? exigirSessaoSupabaseValida()
        : { ok: Boolean(userId), usuario: { id: userId } };

    if (!authCheck.ok) {
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE, authCheck.erro || '');
      return { ok: false, erro: authCheck.erro || 'Usuário não autenticado no Supabase.' };
    }

    const uid = String(userId || authCheck.usuario.id);
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (!online) {
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE);
      return { ok: false, offline: true, erro: 'Sem conexão com a internet. Fila local preservada.' };
    }

    const sb =
      client || (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);
    if (!sb) {
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE);
      return { ok: false, erro: 'Cliente Supabase não configurado.' };
    }

    const filaOriginal = carregarFilaMutacoes(uid);
    const conflitosAtuais = carregarConflitosSync(uid);

    if (filaOriginal.length === 0) {
      const agoraISO = new Date(agoraMs).toISOString();
      salvarMetaSync(uid, { ultimaSincronizacaoISO: agoraISO, ultimoErro: '' });
      const temConflito = conflitosAtuais.some((c) => c.status === 'pendente');
      definirEstadoSync(
        temConflito ? ESTADOS_CONEXAO_SYNC.CONFLITO_PENDENTE : ESTADOS_CONEXAO_SYNC.SINCRONIZADO
      );
      return {
        ok: true,
        aplicadas: 0,
        idempotentes: 0,
        conflitos: 0,
        falhas: 0,
        pendentes: 0
      };
    }

    definirEstadoSync(ESTADOS_CONEXAO_SYNC.SINCRONIZANDO);

    const filaRestante = [];
    const novosConflitos = [...conflitosAtuais];
    let aplicadas = 0;
    let idempotentes = 0;
    let conflitosDetectados = 0;
    let falhas = 0;

    for (const item of filaOriginal) {
      if (!force && item.proximaTentativaEmMs && agoraMs < item.proximaTentativaEmMs) {
        filaRestante.push(item);
        continue;
      }
      if (!force && item.tentativas >= MAX_TENTATIVAS_SYNC) {
        filaRestante.push(item);
        falhas += 1;
        continue;
      }

      try {
        // 1. Verifica idempotência no banco (sync_mutations)
        const checkIdemp = await sb
          .from('sync_mutations')
          .select('mutation_id, status')
          .eq('mutation_id', item.mutationId)
          .maybeSingle();

        if (checkIdemp.error) {
          throw new Error(checkIdemp.error.message || 'Falha ao consultar idempotência.');
        }

        if (checkIdemp.data && checkIdemp.data.mutation_id) {
          idempotentes += 1;
          continue; // Já aplicada anteriormente no servidor — remove da fila
        }

        // 2. Consulta registro remoto atual para detectar conflito financeiro antes de gravar
        const pkCol = item.entityType === 'user_settings' ? 'user_id' : item.entityType === 'financial_goals' ? 'horizon' : 'id';
        const pkVal = item.entityType === 'user_settings' ? uid : item.entityId;

        let queryRemoto = sb.from(item.entityType).select('*').eq(pkCol, pkVal);
        if (typeof queryRemoto.maybeSingle === 'function') {
          const remRes = await queryRemoto.maybeSingle();
          if (remRes.error) {
            throw new Error(remRes.error.message || 'Falha ao ler estado remoto.');
          }
          if (remRes.data && detectarConflitoFinanceiro(item, remRes.data)) {
            const jaExisteConf = novosConflitos.some(
              (c) => c.mutationId === item.mutationId && c.status === 'pendente'
            );
            if (!jaExisteConf) {
              novosConflitos.push({
                id: `conf_${item.mutationId}`,
                mutationId: item.mutationId,
                userId: uid,
                entityType: item.entityType,
                entityId: item.entityId,
                operation: item.operation,
                baseRevision: item.baseRevision,
                remoteRevision: Number(remRes.data.revision || 1),
                localRecord: item.payload,
                remoteRecord: remRes.data,
                detectedAtISO: new Date(agoraMs).toISOString(),
                status: 'pendente'
              });
            }
            conflitosDetectados += 1;
            continue; // Retira da fila normal enquanto aguarda decisão explícita do usuário
          }
        }

        // 3. Aplica escrita no Supabase (sempre sem confiar em user_id arbitrário — RLS valida auth.uid())
        const rowComOwner = {
          ...item.payload,
          user_id: uid
        };
        const conflictTarget =
          item.entityType === 'user_settings'
            ? 'user_id'
            : item.entityType === 'financial_goals'
            ? 'user_id,horizon'
            : 'user_id,id';

        const writeRes = await sb
          .from(item.entityType)
          .upsert(rowComOwner, { onConflict: conflictTarget });

        if (writeRes.error) {
          throw new Error(writeRes.error.message || 'Erro ao gravar registro no Supabase.');
        }

        // 4. Registra mutation_id em sync_mutations para garantir idempotência futura
        const logMutRes = await sb.from('sync_mutations').insert({
          user_id: uid,
          mutation_id: item.mutationId,
          entity_type: item.entityType,
          entity_id: item.entityId,
          operation: item.operation,
          payload_hash: item.payloadHash,
          status: 'applied'
        });

        if (logMutRes.error && !String(logMutRes.error.code || '') === '23505') {
          throw new Error(logMutRes.error.message || 'Erro ao registrar idempotência.');
        }

        aplicadas += 1;
      } catch (erro) {
        const novasTentativas = (Number(item.tentativas) || 0) + 1;
        const esperaMs = calcularBackoffMs(novasTentativas);
        filaRestante.push({
          ...item,
          tentativas: novasTentativas,
          proximaTentativaEmMs: agoraMs + esperaMs,
          ultimoErro: erro.message || 'Falha transitória de rede'
        });
        falhas += 1;
      }
    }

    salvarFilaMutacoes(uid, filaRestante);
    salvarConflitosSync(uid, novosConflitos);

    const pendentesConflito = novosConflitos.filter((c) => c.status === 'pendente').length;
    const agoraISO = new Date(agoraMs).toISOString();

    if (pendentesConflito > 0) {
      salvarMetaSync(uid, { ultimoErro: `${pendentesConflito} conflito(s) aguardando resolução.` });
      definirEstadoSync(
        ESTADOS_CONEXAO_SYNC.CONFLITO_PENDENTE,
        `${pendentesConflito} conflito(s) financeiro(s) aguardando decisão.`
      );
    } else if (falhas > 0) {
      const msgErro = (filaRestante[0] && filaRestante[0].ultimoErro) || 'Falha parcial de sincronização.';
      salvarMetaSync(uid, { ultimoErro: msgErro });
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.FALHA_SINCRONIZACAO, msgErro);
    } else {
      salvarMetaSync(uid, { ultimaSincronizacaoISO: agoraISO, ultimoErro: '' });
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.SINCRONIZADO);
    }

    return {
      ok: falhas === 0 && pendentesConflito === 0,
      aplicadas,
      idempotentes,
      conflitos: conflitosDetectados,
      falhas,
      pendentes: filaRestante.length,
      conflitosPendentes: pendentesConflito
    };
  }

  /**
   * Resolução explícita de conflito financeiro escolhida pelo usuário.
   * @param {{ userId: string, conflictId: string, estrategia: 'manter_local' | 'aceitar_remoto' | 'mesclar_manual', payloadMesclado?: Object }} params
   */
  function resolverConflitoSincronizacao({
    userId,
    conflictId,
    estrategia,
    payloadMesclado = null
  } = {}) {
    if (!userId || !conflictId) {
      return { ok: false, erro: 'Parâmetros obrigatórios ausentes para resolver conflito.' };
    }
    if (!['manter_local', 'aceitar_remoto', 'mesclar_manual'].includes(estrategia)) {
      return { ok: false, erro: 'Estratégia de resolução de conflito inválida.' };
    }

    const conflitos = carregarConflitosSync(userId);
    const alvo = conflitos.find((c) => c.id === conflictId && c.status === 'pendente');
    if (!alvo) {
      return { ok: false, erro: 'Conflito pendente não encontrado.' };
    }

    let registroResolvido = null;
    if (estrategia === 'aceitar_remoto') {
      registroResolvido = alvo.remoteRecord;
    } else if (estrategia === 'manter_local') {
      registroResolvido = alvo.localRecord;
      enfileirarMutacaoOffline({
        userId,
        entityType: alvo.entityType,
        entityId: alvo.entityId,
        operation: alvo.operation,
        payload: { ...alvo.localRecord, revision: Number(alvo.remoteRevision || 1) + 1 },
        baseRevision: Number(alvo.remoteRevision || 1)
      });
    } else if (estrategia === 'mesclar_manual') {
      if (!payloadMesclado || typeof payloadMesclado !== 'object') {
        return { ok: false, erro: 'Informe o registro mesclado manualmente.' };
      }
      registroResolvido = { ...alvo.remoteRecord, ...payloadMesclado };
      enfileirarMutacaoOffline({
        userId,
        entityType: alvo.entityType,
        entityId: alvo.entityId,
        operation: 'upsert',
        payload: { ...registroResolvido, revision: Number(alvo.remoteRevision || 1) + 1 },
        baseRevision: Number(alvo.remoteRevision || 1)
      });
    }

    const atualizados = conflitos.map((c) =>
      c.id === conflictId
        ? {
            ...c,
            status: 'resolvido',
            estrategia,
            resolvidoEmISO: new Date().toISOString()
          }
        : c
    );
    salvarConflitosSync(userId, atualizados);

    const restantes = atualizados.filter((c) => c.status === 'pendente').length;
    if (restantes === 0) {
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.CONECTADO_SUPABASE);
    }

    return { ok: true, estrategia, registroResolvido, conflitosRestantes: restantes };
  }

  /**
   * Registra ouvintes de recuperação de conectividade (window online/offline).
   */
  function inicializarMonitorConectividadeSync() {
    if (listenersOnlineRegistrados || typeof window === 'undefined' || !window.addEventListener) {
      return;
    }
    listenersOnlineRegistrados = true;
    window.addEventListener('online', () => {
      const auth =
        typeof obterEstadoAuthSupabase === 'function'
          ? obterEstadoAuthSupabase()
          : { autenticado: false };
      if (auth.autenticado && auth.usuario) {
        executarSincronizacaoOfflineFirst({ userId: auth.usuario.id });
      }
    });
    window.addEventListener('offline', () => {
      definirEstadoSync(ESTADOS_CONEXAO_SYNC.LOCAL_OFFLINE);
    });
  }

  const OfflineSyncInfra = {
    ESTADOS_CONEXAO_SYNC,
    MAX_TENTATIVAS_SYNC,
    TABELAS_SUPORTADAS,
    calcularBackoffMs,
    hashPayloadDeterministico,
    carregarFilaMutacoes,
    salvarFilaMutacoes,
    carregarConflitosSync,
    salvarConflitosSync,
    carregarMetaSync,
    obterResumoEstadoSync,
    definirEstadoSync,
    registrarOuvinteEstadoSync,
    enfileirarMutacaoOffline,
    detectarConflitoFinanceiro,
    executarSincronizacaoOfflineFirst,
    resolverConflitoSincronizacao,
    inicializarMonitorConectividadeSync
  };

  if (root) {
    root.OfflineSyncInfra = OfflineSyncInfra;
    Object.assign(root, OfflineSyncInfra);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = OfflineSyncInfra;
  }
})(typeof window !== 'undefined' ? window : globalThis);
