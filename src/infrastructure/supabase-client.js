/* ==========================================================================
   SRC/INFRASTRUCTURE/SUPABASE-CLIENT.JS — CONFIGURAÇÃO SEGURA E CLIENTE SDK
   - Opera 100% desabilitado e seguro quando SUPABASE_URL / KEY não existem.
   - Rejeita terminantemente service_role ou sb_secret_* no frontend.
   - Consome o SDK oficial @supabase/supabase-js empacotado localmente (sem CDN).
   ========================================================================== */

(function (root) {
  const CHAVE_SUPABASE_CONFIG_RUNTIME = 'compensa_rodar_supabase_runtime_cfg_v1';

  let clienteSingleton = null;
  let chaveSingleton = '';
  let clienteInjetadoTeste = null;

  /**
   * Decodifica payload JWT (Base64URL) apenas para inspeção defensiva de segurança
   * (impedir acidentalmente uma chave service_role no frontend).
   * @param {string} token
   * @returns {Object | null}
   */
  function decodificarBase64UrlPuro(b64url) {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    if (typeof atob === 'function') return atob(padded);
    if (typeof Buffer !== 'undefined') return Buffer.from(padded, 'base64').toString('utf8');
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    for (let i = 0; i < padded.length; i += 4) {
      const a = chars.indexOf(padded[i]);
      const b = chars.indexOf(padded[i + 1]);
      const c = padded[i + 2] === '=' ? -1 : chars.indexOf(padded[i + 2]);
      const d = padded[i + 3] === '=' ? -1 : chars.indexOf(padded[i + 3]);
      if (a < 0 || b < 0) return '';
      out += String.fromCharCode((a << 2) | (b >> 4));
      if (c >= 0) out += String.fromCharCode(((b & 15) << 4) | (c >> 2));
      if (d >= 0) out += String.fromCharCode(((c & 3) << 6) | d);
    }
    return out;
  }

  function inspecionarPayloadJWTSeguro(token) {
    if (typeof token !== 'string') return null;
    const partes = token.trim().split('.');
    if (partes.length !== 3) return null;
    try {
      const jsonStr = decodificarBase64UrlPuro(partes[1]);
      return jsonStr ? JSON.parse(jsonStr) : null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Valida URL e Publishable/Anon Key do Supabase garantindo que nenhuma chave
   * privilegiada (service_role / sb_secret_) seja aceita no cliente.
   * @param {{ url?: string, publishableKey?: string }} cfg
   * @returns {{ ok: boolean, configurado: boolean, erro?: string, url?: string, publishableKey?: string }}
   */
  function validarConfigSupabase(cfg = {}) {
    const url = String(cfg.url || '').trim().replace(/\/+$/, '');
    const key = String(cfg.publishableKey || cfg.anonKey || '').trim();

    if (!url && !key) {
      return {
        ok: true,
        configurado: false,
        url: '',
        publishableKey: ''
      };
    }

    if (!url || !key) {
      return {
        ok: false,
        configurado: false,
        erro: 'Informe tanto SUPABASE_URL quanto SUPABASE_PUBLISHABLE_KEY (ou deixe ambos vazios para modo local).'
      };
    }

    // Bloqueia chaves secretas/administrativas no frontend
    if (/^sb_secret_/i.test(key) || /service_role/i.test(key)) {
      return {
        ok: false,
        configurado: false,
        erro: 'BLOQUEIO DE SEGURANÇA: nunca utilize chaves secretas ou service_role no frontend. Use somente a Publishable Key protegida por RLS.'
      };
    }

    const jwtPayload = inspecionarPayloadJWTSeguro(key);
    if (jwtPayload && String(jwtPayload.role || '').toLowerCase() === 'service_role') {
      return {
        ok: false,
        configurado: false,
        erro: 'BLOQUEIO DE SEGURANÇA: token JWT com role "service_role" rejeitado no cliente.'
      };
    }

    if (/SUBSTITUA|SEU-PROJETO/i.test(url) || /SUBSTITUA/i.test(key)) {
      return {
        ok: false,
        configurado: false,
        erro: 'Configuração de exemplo detectada; informe as credenciais reais do projeto Supabase ou mantenha o modo local.'
      };
    }

    try {
      const parsed = new URL(url);
      const segura =
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
      if (!segura) {
        return {
          ok: false,
          configurado: false,
          erro: 'SUPABASE_URL deve usar HTTPS (HTTP permitido apenas em localhost/127.0.0.1).'
        };
      }
      return {
        ok: true,
        configurado: true,
        url: parsed.origin + parsed.pathname.replace(/\/+$/, ''),
        publishableKey: key
      };
    } catch (_) {
      return {
        ok: false,
        configurado: false,
        erro: 'SUPABASE_URL inválida.'
      };
    }
  }

  /**
   * Lê configuração runtime (env injetado em window.__COMPENSA_SUPABASE_CONFIG__ ou salvo pelo usuário).
   * Nunca contém credenciais fixas no código-fonte.
   */
  function obterConfigSupabaseAtiva() {
    const injetada =
      root && root.__COMPENSA_SUPABASE_CONFIG__ && typeof root.__COMPENSA_SUPABASE_CONFIG__ === 'object'
        ? root.__COMPENSA_SUPABASE_CONFIG__
        : null;

    if (injetada && (injetada.url || injetada.publishableKey || injetada.anonKey)) {
      const val = validarConfigSupabase(injetada);
      return { ...val, origem: 'env_runtime' };
    }

    try {
      const raw =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem(CHAVE_SUPABASE_CONFIG_RUNTIME)
          : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const val = validarConfigSupabase(parsed);
        return { ...val, origem: 'config_usuario' };
      }
    } catch (_) {
      // Ignora erro de leitura e mantém modo local seguro
    }

    return {
      ok: true,
      configurado: false,
      url: '',
      publishableKey: '',
      origem: 'desabilitado'
    };
  }

  /**
   * Salva (ou limpa) configuração pública de projeto Supabase no navegador.
   */
  function salvarConfigSupabaseRuntime({ url = '', publishableKey = '' } = {}) {
    const val = validarConfigSupabase({ url, publishableKey });
    if (!val.ok) return val;

    try {
      if (!val.configurado) {
        localStorage.removeItem(CHAVE_SUPABASE_CONFIG_RUNTIME);
        clienteSingleton = null;
        chaveSingleton = '';
        return { ok: true, configurado: false, url: '', publishableKey: '' };
      }
      localStorage.setItem(
        CHAVE_SUPABASE_CONFIG_RUNTIME,
        JSON.stringify({ url: val.url, publishableKey: val.publishableKey })
      );
      clienteSingleton = null;
      chaveSingleton = '';
      return val;
    } catch (_) {
      return {
        ok: false,
        configurado: false,
        erro: 'Não foi possível salvar a configuração Supabase no armazenamento local.'
      };
    }
  }

  function supabaseEstaConfigurado() {
    if (clienteInjetadoTeste) return true;
    const cfg = obterConfigSupabaseAtiva();
    return Boolean(cfg.ok && cfg.configurado);
  }

  function sdkSupabaseLocalDisponivel() {
    return Boolean(
      (root && root.supabase && typeof root.supabase.createClient === 'function') ||
        clienteInjetadoTeste
    );
  }

  /**
   * Retorna o cliente oficial @supabase/supabase-js (empacotado localmente) ou null quando
   * o modo cloud está explicitamente desabilitado.
   */
  function obterClienteSupabase() {
    if (clienteInjetadoTeste) return clienteInjetadoTeste;

    const cfg = obterConfigSupabaseAtiva();
    if (!cfg.ok || !cfg.configurado) return null;

    const assinatura = `${cfg.url}|${cfg.publishableKey}`;
    if (clienteSingleton && chaveSingleton === assinatura) {
      return clienteSingleton;
    }

    if (!root || !root.supabase || typeof root.supabase.createClient !== 'function') {
      return null;
    }

    clienteSingleton = root.supabase.createClient(cfg.url, cfg.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'compensa_rodar_supabase_auth_token'
      }
    });
    chaveSingleton = assinatura;
    return clienteSingleton;
  }

  /**
   * Apenas para testes automatizados (injeção de cliente mock/local controlado).
   */
  function injetarClienteSupabaseParaTeste(mockClient) {
    clienteInjetadoTeste = mockClient || null;
    if (!mockClient) {
      clienteSingleton = null;
      chaveSingleton = '';
    }
  }

  const SupabaseClientInfra = {
    CHAVE_SUPABASE_CONFIG_RUNTIME,
    inspecionarPayloadJWTSeguro,
    validarConfigSupabase,
    obterConfigSupabaseAtiva,
    salvarConfigSupabaseRuntime,
    supabaseEstaConfigurado,
    sdkSupabaseLocalDisponivel,
    obterClienteSupabase,
    injetarClienteSupabaseParaTeste
  };

  if (root) {
    root.SupabaseClientInfra = SupabaseClientInfra;
    Object.assign(root, SupabaseClientInfra);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SupabaseClientInfra;
  }
})(typeof window !== 'undefined' ? window : globalThis);
