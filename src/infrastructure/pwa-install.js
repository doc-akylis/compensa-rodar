/* ==========================================================================
   SRC/INFRASTRUCTURE/PWA-INSTALL.JS — INSTALAÇÃO NATIVA PWA (CHROME / CHROMIUM)
   ========================================================================== */

(function (root) {
  let eventoInstallPendente = null;
  let jaInstalado = false;
  let ultimoResultadoPrompt = null;
  const ouvintesEstadoInstall = new Set();

  /**
   * Detecta se o aplicativo já está rodando em modo standalone / instalado.
   * @param {Window} [win]
   * @returns {boolean}
   */
  function detectarAppInstalado(win) {
    const w = win || (typeof window !== 'undefined' ? window : null);
    if (!w) return false;
    try {
      if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches) {
        return true;
      }
      if (w.navigator && w.navigator.standalone === true) {
        return true;
      }
      if (w.document && w.document.referrer && w.document.referrer.startsWith('android-app://')) {
        return true;
      }
    } catch (_) {
      return false;
    }
    return false;
  }

  /**
   * Detecta instruções honestas de instalação conforme o navegador atual
   * quando o evento beforeinstallprompt não estiver disponível.
   * @param {string} [userAgent]
   * @returns {{ navegador: string, titulo: string, passos: string[] }}
   */
  function obterInstrucoesInstalacaoNavegador(userAgent) {
    const ua = String(
      userAgent !== undefined
        ? userAgent
        : typeof navigator !== 'undefined' && navigator.userAgent
          ? navigator.userAgent
          : ''
    ).toLowerCase();

    const ehIOS = /iphone|ipad|ipod/.test(ua);
    const ehAndroid = /android/.test(ua);
    const ehSamsung = /samsungbrowser/.test(ua);
    const ehEdge = /edg\//.test(ua);
    const ehChrome = /chrome|crios/.test(ua) && !ehEdge && !ehSamsung;

    if (ehIOS) {
      return {
        navegador: 'iOS Safari',
        titulo: 'Como instalar no iPhone / iPad',
        passos: [
          'Abra o Compensa Rodar? no Safari.',
          'Toque no botão Compartilhar na barra inferior.',
          'Selecione "Adicionar à Tela de Início" e confirme.'
        ]
      };
    }

    if (ehSamsung) {
      return {
        navegador: 'Samsung Internet',
        titulo: 'Como instalar no Samsung Internet',
        passos: [
          'Toque no menu (três linhas) ou no ícone de download na barra de endereços.',
          'Escolha "Adicionar página a" → "Tela inicial".',
          'Confirme para abrir em tela cheia sem barra do navegador.'
        ]
      };
    }

    if (ehAndroid && ehChrome) {
      return {
        navegador: 'Chrome Android',
        titulo: 'Como instalar no Chrome Android',
        passos: [
          'Toque no menu (⋮) no canto superior direito do Chrome.',
          'Toque em "Instalar aplicativo" ou "Adicionar à tela inicial".',
          'Confirme para instalar o ícone oficial na tela inicial.'
        ]
      };
    }

    if (ehChrome || ehEdge) {
      return {
        navegador: ehEdge ? 'Microsoft Edge' : 'Chrome Desktop',
        titulo: 'Como instalar no computador',
        passos: [
          'Clique no ícone de instalação na lateral direita da barra de endereços.',
          'Ou abra o menu (⋮) → "Salvar e compartilhar" → "Instalar Compensa Rodar?".',
          'O aplicativo abrirá em janela própria e funcionará offline.'
        ]
      };
    }

    return {
      navegador: 'Navegador compatível',
      titulo: 'Como instalar o aplicativo',
      passos: [
        'Use Google Chrome (Android ou Desktop) para instalação direta em 1 toque.',
        'No menu do navegador, procure "Instalar aplicativo" ou "Adicionar à tela inicial".'
      ]
    };
  }

  function obterEstadoInstalacaoPWA() {
    const instaladoAgora = jaInstalado || detectarAppInstalado();
    const disponivel = !instaladoAgora && Boolean(eventoInstallPendente);
    return {
      instalado: instaladoAgora,
      promptDisponivel: disponivel,
      ultimoResultado: ultimoResultadoPrompt,
      instrucoes: obterInstrucoesInstalacaoNavegador()
    };
  }

  function notificarOuvintesInstall() {
    const estado = obterEstadoInstalacaoPWA();
    ouvintesEstadoInstall.forEach((fn) => {
      try {
        fn(estado);
      } catch (_) {
        // Isola falhas de UI
      }
    });
  }

  function registrarOuvinteInstalacaoPWA(fn) {
    if (typeof fn !== 'function') return () => {};
    ouvintesEstadoInstall.add(fn);
    return () => ouvintesEstadoInstall.delete(fn);
  }

  /**
   * Registra beforeinstallprompt e appinstalled sem simular diálogos falsos.
   * @param {Window} [win]
   */
  function inicializarInstalacaoPWA(win) {
    const w = win || (typeof window !== 'undefined' ? window : null);
    if (!w || typeof w.addEventListener !== 'function') return;

    jaInstalado = detectarAppInstalado(w);

    w.addEventListener('beforeinstallprompt', (evento) => {
      if (evento && typeof evento.preventDefault === 'function') {
        evento.preventDefault();
      }
      eventoInstallPendente = evento;
      ultimoResultadoPrompt = null;
      notificarOuvintesInstall();
    });

    w.addEventListener('appinstalled', () => {
      jaInstalado = true;
      eventoInstallPendente = null;
      ultimoResultadoPrompt = 'installed';
      notificarOuvintesInstall();
    });

    if (w.matchMedia) {
      try {
        const mq = w.matchMedia('(display-mode: standalone)');
        if (mq && typeof mq.addEventListener === 'function') {
          mq.addEventListener('change', (ev) => {
            if (ev && ev.matches) {
              jaInstalado = true;
              eventoInstallPendente = null;
              notificarOuvintesInstall();
            }
          });
        }
      } catch (_) {
        // Navegadores sem addEventListener em MediaQueryList
      }
    }

    notificarOuvintesInstall();
  }

  /**
   * Dispara exclusivamente o diálogo oficial do navegador quando beforeinstallprompt existir.
   * Nunca simula um diálogo falso do Chrome.
   * @returns {Promise<{ ok: boolean, outcome: 'accepted' | 'dismissed' | 'installed' | 'unavailable', mensagem: string }>}
   */
  async function acionarInstalacaoPWA() {
    if (jaInstalado || detectarAppInstalado()) {
      jaInstalado = true;
      eventoInstallPendente = null;
      notificarOuvintesInstall();
      return {
        ok: true,
        outcome: 'installed',
        mensagem: 'O Compensa Rodar? já está instalado neste dispositivo.'
      };
    }

    if (!eventoInstallPendente || typeof eventoInstallPendente.prompt !== 'function') {
      return {
        ok: false,
        outcome: 'unavailable',
        mensagem: 'O prompt automático não está disponível agora. Siga as instruções do seu navegador abaixo.'
      };
    }

    const promptRef = eventoInstallPendente;
    eventoInstallPendente = null;

    try {
      await promptRef.prompt();
      const escolha = promptRef.userChoice ? await promptRef.userChoice : { outcome: 'dismissed' };
      const outcome = escolha && escolha.outcome === 'accepted' ? 'accepted' : 'dismissed';
      ultimoResultadoPrompt = outcome;
      if (outcome === 'accepted') {
        jaInstalado = true;
      }
      notificarOuvintesInstall();
      return {
        ok: outcome === 'accepted',
        outcome,
        mensagem:
          outcome === 'accepted'
            ? 'Instalação confirmada! O Compensa Rodar? aparecerá na tela inicial.'
            : 'Instalação cancelada. Você pode instalar depois na aba Perfil.'
      };
    } catch (erro) {
      ultimoResultadoPrompt = 'dismissed';
      notificarOuvintesInstall();
      return {
        ok: false,
        outcome: 'dismissed',
        mensagem: (erro && erro.message) || 'Não foi possível concluir o diálogo de instalação.'
      };
    }
  }

  function resetarEstadoInstalacaoParaTeste() {
    eventoInstallPendente = null;
    jaInstalado = false;
    ultimoResultadoPrompt = null;
    ouvintesEstadoInstall.clear();
  }

  const PwaInstall = {
    detectarAppInstalado,
    obterInstrucoesInstalacaoNavegador,
    obterEstadoInstalacaoPWA,
    registrarOuvinteInstalacaoPWA,
    inicializarInstalacaoPWA,
    acionarInstalacaoPWA,
    resetarEstadoInstalacaoParaTeste
  };

  if (root) {
    root.PwaInstall = PwaInstall;
    Object.assign(root, PwaInstall);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PwaInstall;
  }
})(typeof window !== 'undefined' ? window : globalThis);
