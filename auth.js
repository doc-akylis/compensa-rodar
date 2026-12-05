/* ==========================================================================
   AUTH.JS — PERFIS LOCAIS SEM SENHAS EM TEXTO PURO E INTERFACE DE PROVEDOR
   ========================================================================== */

const CHAVE_USUARIOS = 'compensa_rodar_usuarios';
const CHAVE_SESSAO = 'compensa_rodar_usuario_logado';
const IMAGEM_PERFIL_PADRAO = './assets/icon.svg';

/**
 * Remove qualquer campo de senha herdado de versões antigas.
 * @param {Object} usuario
 * @returns {{ perfil: Object, tinhaSenha: boolean }}
 */
function sanitizarPerfilUsuario(usuario) {
  if (!usuario || typeof usuario !== 'object') {
    return { perfil: null, tinhaSenha: false };
  }
  const tinhaSenha = Object.prototype.hasOwnProperty.call(usuario, 'senha');
  const copia = { ...usuario };
  delete copia.senha;
  if (!copia.modoConta) {
    copia.modoConta = 'local';
  }
  return { perfil: copia, tinhaSenha };
}

/**
 * Grava com segurança usando storage.js quando disponível.
 * @param {string} chave
 * @param {*} valor
 * @returns {{ ok: boolean, erro?: string }}
 */
function gravarAuthSeguro(chave, valor) {
  if (typeof gravarStorageSeguro === 'function') {
    return gravarStorageSeguro(chave, valor);
  }
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
    return { ok: true };
  } catch (erro) {
    return {
      ok: false,
      erro: 'Não foi possível salvar os dados do perfil no armazenamento local.'
    };
  }
}

/**
 * Lê lista de perfis ou objeto de sessão com proteção contra JSON corrompido.
 * @template T
 * @param {string} chave
 * @param {T} padrao
 * @returns {T}
 */
function lerAuthSeguro(chave, padrao) {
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

/**
 * Provedor padrão de perfis locais (sem armazenamento de senhas).
 * A interface permite substituição futura por um provedor de backend real.
 */
const AuthProviderLocal = {
  modo: 'local',

  listarPerfis() {
    const lista = lerAuthSeguro(CHAVE_USUARIOS, []);
    if (!Array.isArray(lista)) return [];
    return lista.map((u) => sanitizarPerfilUsuario(u).perfil).filter(Boolean);
  },

  obterSessao() {
    const sessao = lerAuthSeguro(CHAVE_SESSAO, null);
    if (!sessao || typeof sessao !== 'object') return null;
    return sanitizarPerfilUsuario(sessao).perfil;
  },

  migrarPerfisLegados() {
    let removidos = 0;

    const listaBruta = lerAuthSeguro(CHAVE_USUARIOS, []);
    if (Array.isArray(listaBruta)) {
      let alterouLista = false;
      const listaLimpa = listaBruta
        .map((u) => {
          const { perfil, tinhaSenha } = sanitizarPerfilUsuario(u);
          if (tinhaSenha) {
            alterouLista = true;
            removidos += 1;
          }
          return perfil;
        })
        .filter(Boolean);

      if (alterouLista) {
        gravarAuthSeguro(CHAVE_USUARIOS, listaLimpa);
      }
    }

    const sessaoBruta = lerAuthSeguro(CHAVE_SESSAO, null);
    if (sessaoBruta && typeof sessaoBruta === 'object') {
      const { perfil, tinhaSenha } = sanitizarPerfilUsuario(sessaoBruta);
      if (tinhaSenha && perfil) {
        gravarAuthSeguro(CHAVE_SESSAO, perfil);
        removidos += 1;
      }
    }

    return removidos;
  },

  criarPerfil({ nome, email, bio, foto }) {
    const emailLimpo = String(email || '').trim().toLowerCase();
    const nomeLimpo = String(nome || '').trim();
    const bioLimpa = String(bio || '').trim();
    const fotoLimpa = String(foto || '').trim();

    if (!nomeLimpo || !emailLimpo || !emailLimpo.includes('@')) {
      return { ok: false, erro: 'Informe um nome e um endereço de e-mail válido.' };
    }

    const perfis = this.listarPerfis();
    const jaExiste = perfis.some((u) => (u.email || '').toLowerCase() === emailLimpo);
    if (jaExiste) {
      return { ok: false, erro: 'Já existe um perfil local cadastrado com este e-mail.' };
    }

    const dataHoje = new Date().toLocaleDateString('pt-BR');
    const novoPerfil = {
      id: typeof gerarId === 'function' ? gerarId('user') : `user_${Date.now()}`,
      nome: nomeLimpo,
      email: emailLimpo,
      bio: bioLimpa || 'Motorista de aplicativo • Compensa Rodar?',
      foto: fotoLimpa,
      criadoEm: `Perfil local desde ${dataHoje}`,
      modoConta: 'local'
    };

    const novaLista = [...perfis, novoPerfil];
    const resLista = gravarAuthSeguro(CHAVE_USUARIOS, novaLista);
    if (!resLista.ok) {
      return { ok: false, erro: resLista.erro };
    }

    const resSessao = gravarAuthSeguro(CHAVE_SESSAO, novoPerfil);
    if (!resSessao.ok) {
      return { ok: false, erro: resSessao.erro };
    }

    return { ok: true, usuario: novoPerfil };
  },

  entrarPerfilPorEmail(email) {
    const emailLimpo = String(email || '').trim().toLowerCase();
    if (!emailLimpo || !emailLimpo.includes('@')) {
      return { ok: false, erro: 'Informe um e-mail válido para acessar seu perfil local.' };
    }

    const perfis = this.listarPerfis();
    const encontrado = perfis.find((u) => (u.email || '').toLowerCase() === emailLimpo);
    if (!encontrado) {
      return {
        ok: false,
        erro: 'Nenhum perfil local encontrado com este e-mail neste dispositivo.'
      };
    }

    const resSessao = gravarAuthSeguro(CHAVE_SESSAO, encontrado);
    if (!resSessao.ok) {
      return { ok: false, erro: resSessao.erro };
    }

    return { ok: true, usuario: encontrado };
  },

  entrarPerfilPorId(id) {
    const perfis = this.listarPerfis();
    const encontrado = perfis.find((u) => u.id === id);
    if (!encontrado) {
      return { ok: false, erro: 'Perfil local não encontrado.' };
    }

    const resSessao = gravarAuthSeguro(CHAVE_SESSAO, encontrado);
    if (!resSessao.ok) {
      return { ok: false, erro: resSessao.erro };
    }

    return { ok: true, usuario: encontrado };
  },

  atualizarPerfil({ nome, bio, foto }) {
    const atual = this.obterSessao();
    if (!atual) {
      return { ok: false, erro: 'Nenhum perfil ativo na sessão.' };
    }

    const nomeLimpo = String(nome || '').trim();
    if (!nomeLimpo) {
      return { ok: false, erro: 'O nome não pode ficar em branco.' };
    }

    const atualizado = sanitizarPerfilUsuario({
      ...atual,
      nome: nomeLimpo,
      bio: String(bio || '').trim() || 'Motorista de aplicativo • Compensa Rodar?',
      foto: String(foto || '').trim(),
      modoConta: 'local'
    }).perfil;

    const perfis = this.listarPerfis().map((u) =>
      u.id === atualizado.id ? atualizado : u
    );

    const resLista = gravarAuthSeguro(CHAVE_USUARIOS, perfis);
    if (!resLista.ok) {
      return { ok: false, erro: resLista.erro };
    }

    const resSessao = gravarAuthSeguro(CHAVE_SESSAO, atualizado);
    if (!resSessao.ok) {
      return { ok: false, erro: resSessao.erro };
    }

    return { ok: true, usuario: atualizado };
  },

  encerrarSessao() {
    try {
      localStorage.removeItem(CHAVE_SESSAO);
      return { ok: true };
    } catch (_) {
      return { ok: false, erro: 'Erro ao encerrar a sessão local.' };
    }
  }
};

let authProviderAtivo = AuthProviderLocal;

/**
 * Permite injetar um provedor de autenticação futuro (ex.: backend real).
 * @param {Object} provider
 */
function definirAuthProvider(provider) {
  if (provider && typeof provider === 'object') {
    authProviderAtivo = provider;
  }
}

/**
 * Carrega a lista de perfis locais cadastrados (sem senhas).
 * @returns {Array<Object>}
 */
function carregarUsuarios() {
  return authProviderAtivo.listarPerfis();
}

/**
 * Salva a lista de usuários cadastrados removendo qualquer campo de senha.
 * @param {Array<Object>} lista
 * @returns {{ ok: boolean, erro?: string }}
 */
function salvarUsuarios(lista) {
  const limpa = Array.isArray(lista)
    ? lista.map((u) => sanitizarPerfilUsuario(u).perfil).filter(Boolean)
    : [];
  return gravarAuthSeguro(CHAVE_USUARIOS, limpa);
}

/**
 * Retorna o perfil atualmente ativo na sessão.
 * @returns {Object | null}
 */
function obterUsuarioLogado() {
  return authProviderAtivo.obterSessao();
}

/**
 * Grava o perfil ativo na sessão local (sem senha).
 * @param {Object} usuario
 * @returns {{ ok: boolean, erro?: string }}
 */
function salvarUsuarioLogado(usuario) {
  const { perfil } = sanitizarPerfilUsuario(usuario);
  return gravarAuthSeguro(CHAVE_SESSAO, perfil);
}

/**
 * Remove senhas em texto puro eventualmente herdadas de versões anteriores.
 * @returns {number}
 */
function migrarPerfisLegados() {
  if (typeof authProviderAtivo.migrarPerfisLegados === 'function') {
    return authProviderAtivo.migrarPerfisLegados();
  }
  return 0;
}

/**
 * Valida a URL da foto para aceitar apenas http, https ou caminho relativo seguro.
 * @param {string} url
 * @returns {string}
 */
function obterFotoPerfilSegura(url) {
  if (!url || typeof url !== 'string') return IMAGEM_PERFIL_PADRAO;
  const limpa = url.trim();
  if (
    limpa.startsWith('https://') ||
    limpa.startsWith('http://') ||
    limpa.startsWith('./')
  ) {
    return limpa;
  }
  return IMAGEM_PERFIL_PADRAO;
}

/**
 * Alterna entre as abas "Criar Perfil" e "Acessar Perfil".
 * @param {'registro' | 'login'} aba
 */
function alternarAbaAuth(aba) {
  const formLogin = document.getElementById('form-login');
  const formRegistro = document.getElementById('form-registro');
  const painelSupabase = document.getElementById('painel-supabase-auth');
  const tabLogin = document.getElementById('tab-login');
  const tabRegistro = document.getElementById('tab-registro');
  const tabSupabase = document.getElementById('tab-supabase');

  if (!formLogin || !formRegistro || !tabLogin || !tabRegistro) return;

  const ativo =
    'py-2 rounded-xl text-[11px] font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
  const inativo =
    'py-2 rounded-xl text-[11px] font-semibold text-slate-500 hover:text-slate-700 transition-all';

  formRegistro.classList.add('hidden');
  formLogin.classList.add('hidden');
  if (painelSupabase) painelSupabase.classList.add('hidden');

  tabRegistro.className = inativo;
  tabLogin.className = inativo;
  if (tabSupabase) tabSupabase.className = inativo;

  if (aba === 'registro') {
    formRegistro.classList.remove('hidden');
    tabRegistro.className = ativo;
  } else if (aba === 'supabase' && painelSupabase && tabSupabase) {
    painelSupabase.classList.remove('hidden');
    tabSupabase.className = ativo;
    if (typeof renderizarEstadoSupabaseUI === 'function') {
      renderizarEstadoSupabaseUI();
    }
  } else {
    formLogin.classList.remove('hidden');
    tabLogin.className = ativo;
    renderizarListaPerfisLocais();
  }
}

/**
 * Renderiza a lista de perfis locais salvos no dispositivo para acesso rápido.
 */
function renderizarListaPerfisLocais() {
  const container = document.getElementById('lista-perfis-locais');
  if (!container) return;

  const perfis = carregarUsuarios();
  if (perfis.length === 0) {
    container.innerHTML = '';
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');
  const esc = typeof escaparHTML === 'function' ? escaparHTML : (v) => String(v || '');

  container.innerHTML = `
    <p class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
      Perfis salvos neste aparelho
    </p>
    <div class="space-y-2 mb-3">
      ${perfis
        .map(
          (p) => `
          <button
            type="button"
            onclick="entrarPerfilLocal('${esc(p.id)}')"
            class="w-full text-left bg-slate-50 hover:bg-emerald-50/70 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 transition-colors"
          >
            <div class="min-w-0">
              <strong class="block text-xs font-bold text-slate-800 truncate">${esc(p.nome)}</strong>
              <span class="block text-[11px] text-slate-500 truncate">${esc(p.email)}</span>
            </div>
            <span class="text-[11px] font-bold text-[#0A2623] bg-[#3CE393]/30 px-2.5 py-1 rounded-lg shrink-0">
              Entrar
            </span>
          </button>
        `
        )
        .join('')}
    </div>
  `;
}

/**
 * Verifica se há perfil ativo, executa migrações seguras e alterna as telas.
 */
function verificarAutenticacao() {
  migrarPerfisLegados();

  const telaAuth = document.getElementById('tela-auth');
  const appLogado = document.getElementById('app-logado');
  const usuario = obterUsuarioLogado();

  if (!telaAuth || !appLogado) return;

  if (usuario) {
    if (typeof executarMigracoesUsuario === 'function') {
      const migracao = executarMigracoesUsuario(usuario.id);
      if (migracao && !migracao.ok && typeof mostrarSnackBar === 'function') {
        mostrarSnackBar(migracao.erro || 'Aviso ao atualizar dados locais.');
      }
    }
    if (typeof executarMigracaoV3 === 'function') {
      executarMigracaoV3(usuario.id);
    }

    telaAuth.classList.add('hidden');
    appLogado.classList.remove('hidden');

    if (typeof atualizarCabecalho === 'function') {
      atualizarCabecalho();
    }
    if (typeof renderizarDashboard === 'function') {
      renderizarDashboard();
    }
    if (typeof renderizarDespesas === 'function') {
      renderizarDespesas();
    }
    if (typeof preencherFormularioVeiculo === 'function') {
      preencherFormularioVeiculo();
    }
    if (typeof renderizarConfigPlataforma === 'function') {
      renderizarConfigPlataforma();
    }
    renderizarPerfil();
    if (typeof mostrarTela === 'function') {
      mostrarTela('simulador');
    }
    if (typeof consumirOfertaPendenteDeepLink === 'function') {
      consumirOfertaPendenteDeepLink();
    }
  } else {
    appLogado.classList.add('hidden');
    telaAuth.classList.remove('hidden');
    const perfisExistentes = carregarUsuarios();
    alternarAbaAuth(perfisExistentes.length > 0 ? 'login' : 'registro');
  }

  if (typeof atualizarIcones === 'function') {
    atualizarIcones();
  }
}

/**
 * Cadastra um novo perfil local (sem senha) e entra automaticamente no aplicativo.
 * @param {SubmitEvent} evento
 */
function registrarUsuario(evento) {
  evento.preventDefault();

  const nome = (document.getElementById('RegistroNome')?.value || '').trim();
  const email = (document.getElementById('RegistroEmail')?.value || '').trim().toLowerCase();
  const bio = (document.getElementById('RegistroBio')?.value || '').trim();
  const foto = (document.getElementById('RegistroFoto')?.value || '').trim();

  const res = authProviderAtivo.criarPerfil({ nome, email, bio, foto });
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível criar o perfil local.');
    return;
  }

  document.getElementById('form-registro')?.reset();
  verificarAutenticacao();

  const primeiroNome = nome.split(' ')[0];
  mostrarSnackBar(`Bem-vindo(a), ${primeiroNome}! Perfil local criado.`);
}

/**
 * Acessa um perfil local existente pelo e-mail cadastrado.
 * @param {SubmitEvent} evento
 */
function fazerLogin(evento) {
  evento.preventDefault();

  const email = (document.getElementById('LoginEmail')?.value || '').trim().toLowerCase();
  const res = authProviderAtivo.entrarPerfilPorEmail(email);

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Não foi possível acessar este perfil.');
    return;
  }

  document.getElementById('form-login')?.reset();
  verificarAutenticacao();

  const primeiroNome = (res.usuario.nome || 'Motorista').trim().split(' ')[0];
  mostrarSnackBar(`Bem-vindo(a) de volta, ${primeiroNome}!`);
}

/**
 * Acessa rapidamente um perfil local listado pelo ID.
 * @param {string} id
 */
function entrarPerfilLocal(id) {
  const res = authProviderAtivo.entrarPerfilPorId(id);
  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Perfil não encontrado.');
    return;
  }
  verificarAutenticacao();
  const primeiroNome = (res.usuario.nome || 'Motorista').trim().split(' ')[0];
  mostrarSnackBar(`Sessão iniciada como ${primeiroNome}.`);
}

/**
 * Preenche a tela de Perfil com os dados do usuário autenticado e status de backup.
 */
function renderizarPerfil() {
  const usuario = obterUsuarioLogado();
  if (!usuario) return;

  const fotoEl = document.getElementById('perfil-foto');
  const nomeEl = document.getElementById('perfil-nome');
  const emailEl = document.getElementById('perfil-email');
  const bioEl = document.getElementById('perfil-bio');
  const dataEl = document.getElementById('perfil-data');
  const totalCorridasEl = document.getElementById('perfil-total-corridas');
  const ultimoBackupEl = document.getElementById('perfil-ultimo-backup');

  if (fotoEl) {
    fotoEl.onerror = function () {
      this.onerror = null;
      this.src = IMAGEM_PERFIL_PADRAO;
    };
    fotoEl.src = obterFotoPerfilSegura(usuario.foto);
  }

  if (nomeEl) nomeEl.textContent = usuario.nome || 'Motorista';
  if (emailEl) emailEl.textContent = usuario.email || '';
  if (bioEl) bioEl.textContent = usuario.bio || 'Motorista de aplicativo';
  if (dataEl) dataEl.textContent = usuario.criadoEm || 'Perfil local ativo';

  if (totalCorridasEl && typeof carregarCorridas === 'function') {
    const corridas = carregarCorridas();
    const concluidas = corridas.filter((c) => c.status === 'concluida').length;
    totalCorridasEl.textContent = `${corridas.length} reg. (${concluidas} concluída${concluidas === 1 ? '' : 's'})`;
  }

  if (ultimoBackupEl && typeof carregarPreferencias === 'function') {
    const prefs = carregarPreferencias();
    if (prefs.ultimoBackupISO) {
      const dt = new Date(prefs.ultimoBackupISO);
      ultimoBackupEl.textContent = Number.isNaN(dt.getTime())
        ? 'Backup registrado'
        : `Último backup: ${dt.toLocaleString('pt-BR')}`;
    } else {
      ultimoBackupEl.textContent = 'Nenhum backup exportado neste perfil ainda.';
    }
  }

  const inputNome = document.getElementById('PerfilNome');
  const inputBio = document.getElementById('PerfilBio');
  const inputFoto = document.getElementById('PerfilFoto');

  if (inputNome) inputNome.value = usuario.nome || '';
  if (inputBio) inputBio.value = usuario.bio || '';
  if (inputFoto) inputFoto.value = usuario.foto || '';
}

/**
 * Salva as alterações do perfil do usuário no localStorage com verificação real de gravação.
 * @param {SubmitEvent} evento
 */
function atualizarPerfil(evento) {
  evento.preventDefault();

  const novoNome = (document.getElementById('PerfilNome')?.value || '').trim();
  const novaBio = (document.getElementById('PerfilBio')?.value || '').trim();
  const novaFoto = (document.getElementById('PerfilFoto')?.value || '').trim();

  const res = authProviderAtivo.atualizarPerfil({
    nome: novoNome,
    bio: novaBio,
    foto: novaFoto
  });

  if (!res.ok) {
    mostrarSnackBar(res.erro || 'Erro ao salvar alterações do perfil.');
    return;
  }

  renderizarPerfil();
  mostrarSnackBar('Perfil atualizado localmente com sucesso!');
}

/**
 * Encerra a sessão atual e retorna para a tela de perfis locais.
 */
function fazerLogout() {
  const confirmou = window.confirm('Deseja sair deste perfil?');
  if (!confirmou) return;

  const atual = obterUsuarioLogado();
  if (atual && atual.modoConta === 'supabase' && typeof sairContaSupabase === 'function') {
    sairContaSupabase();
  }
  authProviderAtivo.encerrarSessao();
  if (typeof limparCamposSimulador === 'function') {
    limparCamposSimulador();
  }
  verificarAutenticacao();
  mostrarSnackBar('Você saiu do perfil ativo.');
}

/**
 * Conecta os formulários de perfil local.
 */
function inicializarAuth() {
  migrarPerfisLegados();

  const formRegistro = document.getElementById('form-registro');
  if (formRegistro) formRegistro.addEventListener('submit', registrarUsuario);

  const formLogin = document.getElementById('form-login');
  if (formLogin) formLogin.addEventListener('submit', fazerLogin);

  const formPerfil = document.getElementById('form-perfil');
  if (formPerfil) formPerfil.addEventListener('submit', atualizarPerfil);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CHAVE_USUARIOS,
    CHAVE_SESSAO,
    IMAGEM_PERFIL_PADRAO,
    AuthProviderLocal,
    definirAuthProvider,
    sanitizarPerfilUsuario,
    carregarUsuarios,
    salvarUsuarios,
    obterUsuarioLogado,
    salvarUsuarioLogado,
    migrarPerfisLegados,
    obterFotoPerfilSegura,
    alternarAbaAuth,
    renderizarListaPerfisLocais,
    verificarAutenticacao,
    registrarUsuario,
    fazerLogin,
    entrarPerfilLocal,
    renderizarPerfil,
    atualizarPerfil,
    fazerLogout,
    inicializarAuth
  };
}
