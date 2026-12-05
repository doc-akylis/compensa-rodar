/* ==========================================================================
   SRC/INFRASTRUCTURE/SYNC-CLIENT.JS — ADAPTADOR DE SINCRONIZAÇÃO IDEMPOTENTE
   ========================================================================== */

(function (root) {
  /**
   * Cliente HTTP opcional para sincronização com backend próprio (backend/server.js).
   * - Modo local permanece 100% operacional offline quando syncEndpointUrl está vazio.
   * - Não armazena credenciais ou segredos fixos no frontend.
   * - Todas as sincronizações enviam mutationId estável e resolvem conflitos explicitamente.
   */
  function validarUrlBackendSegura(url) {
    if (typeof url !== 'string' || !url.trim()) return { ok: false, erro: 'URL de backend não informada.' };
    try {
      const parsed = new URL(url.trim());
      const permitida =
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (!permitida) {
        return {
          ok: false,
          erro: 'Use HTTPS em produção (HTTP é permitido apenas em localhost/127.0.0.1).'
        };
      }
      return { ok: true, urlBase: parsed.origin + parsed.pathname.replace(/\/+$/, '') };
    } catch (_) {
      return { ok: false, erro: 'URL de backend inválida.' };
    }
  }

  /**
   * Mescla coleções por ID estável com resolução explícita de conflitos (estratégia: mais recente
   * por atualizadoEmISO ou detecção de conflito quando divergem no mesmo timestamp).
   * Nunca duplica entidades já presentes.
   */
  function mesclarColecaoSemDuplicidade(localLista, remotaLista) {
    const mapa = new Map();
    const conflitos = [];

    (Array.isArray(localLista) ? localLista : []).forEach((item) => {
      if (item && item.id) mapa.set(item.id, item);
    });

    (Array.isArray(remotaLista) ? remotaLista : []).forEach((remoto) => {
      if (!remoto || !remoto.id) return;
      const local = mapa.get(remoto.id);
      if (!local) {
        mapa.set(remoto.id, remoto);
        return;
      }
      const tsLocal = new Date(local.atualizadoEmISO || local.criadoEmISO || 0).getTime() || 0;
      const tsRemoto = new Date(remoto.atualizadoEmISO || remoto.criadoEmISO || 0).getTime() || 0;

      if (tsRemoto > tsLocal) {
        mapa.set(remoto.id, remoto);
      } else if (tsRemoto === tsLocal && JSON.stringify(local) !== JSON.stringify(remoto)) {
        conflitos.push({
          id: remoto.id,
          resolucao: 'mantido_local_revisar',
          localAtualizadoEm: local.atualizadoEmISO || null,
          remotoAtualizadoEm: remoto.atualizadoEmISO || null
        });
      }
    });

    return { lista: Array.from(mapa.values()), conflitos };
  }

  /**
   * Executa sincronização idempotente com o backend configurado via Bearer token em memória.
   */
  async function sincronizarComBackend({
    endpointUrl,
    tokenSessao,
    mutationId,
    fetchImpl,
    userIdOverride
  } = {}) {
    const valUrl = validarUrlBackendSegura(endpointUrl);
    if (!valUrl.ok) return { ok: false, erro: valUrl.erro };
    if (!tokenSessao || typeof tokenSessao !== 'string') {
      return { ok: false, erro: 'Token de sessão obrigatório para sincronização autenticada.' };
    }

    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!doFetch) {
      return { ok: false, erro: 'Cliente HTTP fetch indisponível neste ambiente.' };
    }

    const snapshotLocal =
      typeof gerarBackupCompletoV3 === 'function'
        ? gerarBackupCompletoV3(userIdOverride)
        : { versaoSchema: 3, dados: {} };

    const idMutacao =
      mutationId ||
      (typeof gerarIdDominio === 'function' ? gerarIdDominio('sync') : `sync_${Date.now()}`);

    try {
      const resp = await doFetch(`${valUrl.urlBase}/api/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenSessao}`,
          'X-Idempotency-Key': idMutacao
        },
        body: JSON.stringify({
          mutationId: idMutacao,
          versaoSchema: snapshotLocal.versaoSchema,
          dados: snapshotLocal.dados
        })
      });

      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return { ok: false, status: resp.status, erro: body.erro || 'Falha ao sincronizar com o servidor.' };
      }

      if (body.dadosMesclados && typeof restaurarBackupCompletoV3 === 'function') {
        const pacote = {
          app: 'compensa-rodar',
          versaoBackup: 3,
          versaoSchema: 3,
          exportadoEmISO: new Date().toISOString(),
          integridade: {
            algoritmo: 'FNV-1a-32',
            checksum:
              typeof calcularChecksumSimples === 'function'
                ? calcularChecksumSimples(body.dadosMesclados)
                : ''
          },
          dados: body.dadosMesclados
        };
        const rest = restaurarBackupCompletoV3(pacote, userIdOverride);
        if (!rest.ok) return rest;
      }

      if (typeof salvarConfigPlataformaV3 === 'function') {
        salvarConfigPlataformaV3(
          { ultimoSyncISO: new Date().toISOString(), syncEndpointUrl: valUrl.urlBase },
          userIdOverride
        );
      }

      return {
        ok: true,
        idempotente: Boolean(body.idempotente),
        conflitos: Array.isArray(body.conflitos) ? body.conflitos : [],
        sincronizadoEmISO: body.sincronizadoEmISO || new Date().toISOString()
      };
    } catch (erro) {
      return {
        ok: false,
        erro: `Servidor de sincronização inacessível (${erro.message || 'offline'}). Modo local preservado.`
      };
    }
  }

  const SyncClient = {
    validarUrlBackendSegura,
    mesclarColecaoSemDuplicidade,
    sincronizarComBackend
  };

  if (root) {
    root.SyncClient = SyncClient;
    Object.assign(root, SyncClient);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SyncClient;
  }
})(typeof window !== 'undefined' ? window : globalThis);
