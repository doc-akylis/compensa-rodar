/* ==========================================================================
   SRC/INFRASTRUCTURE/SUPABASE-AUTH.JS — PROVEDOR DE AUTENTICAÇÃO SUPABASE
   - Cadastro, Login, Logout, Recuperação de Senha, Renovação e Expiração.
   - Separação estrita entre Perfil Local (sem conta) e Conta Supabase.
   - Jamais migra dados locais automaticamente por igualdade de e-mail.
   ========================================================================== */

(function (root) {
  let estadoAuthSupabase = {
    configurado: false,
    carregando: false,
    autenticado: false,
    sessaoExpirada: false,
    usuario: null, // { id, supabaseUserId, nome, email, modoConta: 'supabase', autenticadoEmNuvem: true }
    session: null,
    ultimoErro: ''
  };

  const ouvintesAuth = new Set();
  let subscriptionAuth = null;

  function notificarOuvintesAuth() {
    const snap = obterEstadoAuthSupabase();
    ouvintesAuth.forEach((fn) => {
      try {
        fn(snap);
      } catch (_) {
        // Isola falhas de ouvintes de UI
      }
    });
  }

  function mapearUsuarioSupabase(sbUser) {
    if (!sbUser || !sbUser.id) return null;
    const meta = sbUser.user_metadata || {};
    const email = String(sbUser.email || '').trim().toLowerCase();
    const nome =
      String(meta.full_name || meta.name || '').trim() ||
      (email ? email.split('@')[0] : 'Motorista');

    return {
      id: String(sbUser.id),
      supabaseUserId: String(sbUser.id),
      nome: nome.slice(0, 80),
      email,
      bio: String(meta.bio || 'Conta sincronizada • Compensa Rodar?').slice(0, 160),
      foto: String(meta.avatar_url || '').trim(),
      criadoEm: sbUser.created_at
        ? `Conta Supabase desde ${new Date(sbUser.created_at).toLocaleDateString('pt-BR')}`
        : 'Conta Supabase ativa',
      modoConta: 'supabase',
      autenticadoEmNuvem: true
    };
  }

  function sessaoEstaExpirada(session) {
    if (!session || !session.expires_at) return false;
    // expires_at em Supabase vem em segundos Unix
    return Date.now() >= Number(session.expires_at) * 1000;
  }

  function obterEstadoAuthSupabase() {
    const configurado =
      typeof supabaseEstaConfigurado === 'function' ? supabaseEstaConfigurado() : false;
    return {
      ...estadoAuthSupabase,
      configurado
    };
  }

  function registrarOuvinteAuthSupabase(callback) {
    if (typeof callback !== 'function') return () => {};
    ouvintesAuth.add(callback);
    return () => ouvintesAuth.delete(callback);
  }

  function atualizarEstadoInterno(parcial) {
    estadoAuthSupabase = {
      ...estadoAuthSupabase,
      ...parcial,
      configurado:
        typeof supabaseEstaConfigurado === 'function' ? supabaseEstaConfigurado() : false
    };
    notificarOuvintesAuth();
  }

  /**
   * Restaura sessão Supabase existente e assina eventos de renovação/expiração.
   */
  async function inicializarSessaoSupabase(opcoes = {}) {
    const client =
      opcoes.client ||
      (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);

    if (!client) {
      atualizarEstadoInterno({
        carregando: false,
        autenticado: false,
        sessaoExpirada: false,
        usuario: null,
        session: null,
        ultimoErro: ''
      });
      return { ok: true, configurado: false, autenticado: false };
    }

    atualizarEstadoInterno({ carregando: true, ultimoErro: '' });
    try {
      const { data, error } = await client.auth.getSession();
      if (error) {
        atualizarEstadoInterno({
          carregando: false,
          autenticado: false,
          usuario: null,
          session: null,
          ultimoErro: error.message || 'Falha ao recuperar sessão Supabase.'
        });
        return { ok: false, erro: error.message };
      }

      const session = data && data.session ? data.session : null;
      if (session && sessaoEstaExpirada(session)) {
        // Tenta renovar a sessão automaticamente antes de marcar como expirada
        if (typeof client.auth.refreshSession === 'function') {
          const refreshed = await client.auth.refreshSession();
          if (refreshed && refreshed.data && refreshed.data.session && !refreshed.error) {
            const usuarioRenovado = mapearUsuarioSupabase(refreshed.data.session.user);
            atualizarEstadoInterno({
              carregando: false,
              autenticado: Boolean(usuarioRenovado),
              sessaoExpirada: false,
              usuario: usuarioRenovado,
              session: refreshed.data.session,
              ultimoErro: ''
            });
          } else {
            atualizarEstadoInterno({
              carregando: false,
              autenticado: false,
              sessaoExpirada: true,
              usuario: null,
              session: null,
              ultimoErro: 'Sessão Supabase expirada. Faça login novamente para sincronizar.'
            });
          }
        } else {
          atualizarEstadoInterno({
            carregando: false,
            autenticado: false,
            sessaoExpirada: true,
            usuario: null,
            session: null,
            ultimoErro: 'Sessão Supabase expirada. Faça login novamente.'
          });
        }
      } else if (session && session.user) {
        const usuario = mapearUsuarioSupabase(session.user);
        atualizarEstadoInterno({
          carregando: false,
          autenticado: true,
          sessaoExpirada: false,
          usuario,
          session,
          ultimoErro: ''
        });
      } else {
        atualizarEstadoInterno({
          carregando: false,
          autenticado: false,
          sessaoExpirada: false,
          usuario: null,
          session: null,
          ultimoErro: ''
        });
      }

      if (subscriptionAuth && typeof subscriptionAuth.unsubscribe === 'function') {
        subscriptionAuth.unsubscribe();
      }
      if (typeof client.auth.onAuthStateChange === 'function') {
        const sub = client.auth.onAuthStateChange((evento, novaSessao) => {
          if (evento === 'SIGNED_OUT' || !novaSessao) {
            const expirou = evento === 'TOKEN_REFRESH_FAILED';
            atualizarEstadoInterno({
              autenticado: false,
              sessaoExpirada: expirou,
              usuario: null,
              session: null,
              ultimoErro: expirou
                ? 'Sessão expirada. Entre novamente para retomar a sincronização.'
                : ''
            });
            return;
          }
          const usuario = mapearUsuarioSupabase(novaSessao.user);
          atualizarEstadoInterno({
            autenticado: Boolean(usuario),
            sessaoExpirada: false,
            usuario,
            session: novaSessao,
            ultimoErro: ''
          });
        });
        subscriptionAuth = sub && sub.data && sub.data.subscription ? sub.data.subscription : null;
      }

      return { ok: true, configurado: true, ...obterEstadoAuthSupabase() };
    } catch (erro) {
      atualizarEstadoInterno({
        carregando: false,
        autenticado: false,
        ultimoErro: erro.message || 'Erro de comunicação com Supabase Auth.'
      });
      return { ok: false, erro: erro.message || 'Erro ao inicializar Supabase Auth.' };
    }
  }

  /**
   * Cadastro de nova conta no Supabase Auth (exige senha forte >= 8 caracteres).
   */
  async function cadastrarContaSupabase({ nome, email, senha, bio = '' } = {}, opcoes = {}) {
    const client =
      opcoes.client ||
      (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);
    if (!client) {
      return {
        ok: false,
        erro: 'Supabase não está configurado neste ambiente. Continue no modo local ou informe URL e Publishable Key.'
      };
    }

    const nomeLimpo = String(nome || '').trim();
    const emailLimpo = String(email || '').trim().toLowerCase();
    const senhaStr = String(senha || '');

    if (!nomeLimpo) return { ok: false, erro: 'Informe seu nome completo.' };
    if (!emailLimpo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
      return { ok: false, erro: 'Informe um endereço de e-mail válido.' };
    }
    if (senhaStr.length < 8) {
      return { ok: false, erro: 'A senha da conta Supabase deve ter pelo menos 8 caracteres.' };
    }

    try {
      const { data, error } = await client.auth.signUp({
        email: emailLimpo,
        password: senhaStr,
        options: {
          data: {
            full_name: nomeLimpo.slice(0, 80),
            bio: String(bio || '').trim().slice(0, 160)
          }
        }
      });

      if (error) {
        atualizarEstadoInterno({ ultimoErro: error.message });
        return { ok: false, erro: error.message || 'Não foi possível criar a conta Supabase.' };
      }

      const session = data && data.session ? data.session : null;
      const sbUser = (session && session.user) || (data && data.user) || null;
      const usuario = mapearUsuarioSupabase(sbUser);
      const aguardaConfirmacaoEmail = Boolean(sbUser && !session);

      if (session && usuario) {
        atualizarEstadoInterno({
          autenticado: true,
          sessaoExpirada: false,
          usuario,
          session,
          ultimoErro: ''
        });
      }

      return {
        ok: true,
        usuario,
        session,
        aguardaConfirmacaoEmail,
        mensagem: aguardaConfirmacaoEmail
          ? 'Conta criada! Confirme o link enviado ao seu e-mail antes de fazer login.'
          : 'Conta Supabase criada e autenticada com sucesso!'
      };
    } catch (erro) {
      return { ok: false, erro: erro.message || 'Falha de rede ao cadastrar conta Supabase.' };
    }
  }

  /**
   * Login autenticado no Supabase Auth.
   */
  async function entrarContaSupabase({ email, senha } = {}, opcoes = {}) {
    const client =
      opcoes.client ||
      (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);
    if (!client) {
      return {
        ok: false,
        erro: 'Supabase não configurado. Configure URL e Publishable Key ou utilize o modo local.'
      };
    }

    const emailLimpo = String(email || '').trim().toLowerCase();
    const senhaStr = String(senha || '');
    if (!emailLimpo || !emailLimpo.includes('@') || !senhaStr) {
      return { ok: false, erro: 'Informe e-mail e senha para entrar na sua conta Supabase.' };
    }

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: emailLimpo,
        password: senhaStr
      });

      if (error) {
        atualizarEstadoInterno({ ultimoErro: error.message });
        return { ok: false, erro: error.message || 'Credenciais inválidas no Supabase.' };
      }

      const session = data && data.session ? data.session : null;
      const usuario = mapearUsuarioSupabase((session && session.user) || (data && data.user));
      if (!session || !usuario) {
        return { ok: false, erro: 'Sessão não retornada pelo Supabase Auth.' };
      }

      atualizarEstadoInterno({
        autenticado: true,
        sessaoExpirada: false,
        usuario,
        session,
        ultimoErro: ''
      });

      return { ok: true, usuario, session };
    } catch (erro) {
      return { ok: false, erro: erro.message || 'Falha de conexão com Supabase Auth.' };
    }
  }

  /**
   * Solicita envio de link de recuperação de senha via Supabase Auth.
   */
  async function solicitarRecuperacaoSenhaSupabase(email, opcoes = {}) {
    const client =
      opcoes.client ||
      (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);
    if (!client) {
      return { ok: false, erro: 'Supabase não está configurado neste ambiente.' };
    }
    const emailLimpo = String(email || '').trim().toLowerCase();
    if (!emailLimpo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
      return { ok: false, erro: 'Informe um e-mail válido para recuperação de senha.' };
    }

    try {
      const redirectTo =
        opcoes.redirectTo ||
        (typeof window !== 'undefined' && window.location
          ? `${window.location.origin}${window.location.pathname}`
          : undefined);
      const { error } = await client.auth.resetPasswordForEmail(emailLimpo, { redirectTo });
      if (error) {
        return { ok: false, erro: error.message || 'Não foi possível enviar o e-mail de recuperação.' };
      }
      return {
        ok: true,
        mensagem: 'Se o e-mail estiver cadastrado, enviamos instruções de recuperação de senha.'
      };
    } catch (erro) {
      return { ok: false, erro: erro.message || 'Falha de conexão ao solicitar recuperação.' };
    }
  }

  /**
   * Encerra sessão Supabase sem apagar dados locais.
   */
  async function sairContaSupabase(opcoes = {}) {
    const client =
      opcoes.client ||
      (typeof obterClienteSupabase === 'function' ? obterClienteSupabase() : null);
    try {
      if (client && client.auth && typeof client.auth.signOut === 'function') {
        await client.auth.signOut();
      }
    } catch (_) {
      // Sempre limpa o estado local da sessão cloud mesmo se offline
    }
    atualizarEstadoInterno({
      autenticado: false,
      sessaoExpirada: false,
      usuario: null,
      session: null,
      ultimoErro: ''
    });
    return { ok: true };
  }

  /**
   * Exige sessão Supabase autenticada e não expirada antes de qualquer operação privada em nuvem.
   */
  function exigirSessaoSupabaseValida() {
    if (!estadoAuthSupabase.autenticado || !estadoAuthSupabase.session || !estadoAuthSupabase.usuario) {
      return {
        ok: false,
        erro: 'Autenticação Supabase obrigatória para acessar ou sincronizar dados em nuvem.'
      };
    }
    if (sessaoEstaExpirada(estadoAuthSupabase.session)) {
      atualizarEstadoInterno({
        autenticado: false,
        sessaoExpirada: true,
        usuario: null,
        session: null,
        ultimoErro: 'Sessão Supabase expirada. Entre novamente.'
      });
      return {
        ok: false,
        expirada: true,
        erro: 'Sua sessão Supabase expirou. Faça login novamente.'
      };
    }
    return {
      ok: true,
      usuario: estadoAuthSupabase.usuario,
      session: estadoAuthSupabase.session
    };
  }

  function resetarEstadoAuthSupabaseParaTeste() {
    estadoAuthSupabase = {
      configurado: false,
      carregando: false,
      autenticado: false,
      sessaoExpirada: false,
      usuario: null,
      session: null,
      ultimoErro: ''
    };
  }

  const SupabaseAuthInfra = {
    mapearUsuarioSupabase,
    sessaoEstaExpirada,
    obterEstadoAuthSupabase,
    registrarOuvinteAuthSupabase,
    inicializarSessaoSupabase,
    cadastrarContaSupabase,
    entrarContaSupabase,
    solicitarRecuperacaoSenhaSupabase,
    sairContaSupabase,
    exigirSessaoSupabaseValida,
    resetarEstadoAuthSupabaseParaTeste
  };

  if (root) {
    root.SupabaseAuthInfra = SupabaseAuthInfra;
    Object.assign(root, SupabaseAuthInfra);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SupabaseAuthInfra;
  }
})(typeof window !== 'undefined' ? window : globalThis);
