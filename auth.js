/* ==========================================================================
   AUTH.JS — AUTENTICAÇÃO LOCAL, CADASTRO INICIAL E PERFIL DO USUÁRIO
   ========================================================================== */

const CHAVE_USUARIOS = 'compensa_rodar_usuarios';
const CHAVE_SESSAO = 'compensa_rodar_usuario_logado';
const IMAGEM_PERFIL_PADRAO = './assets/icon.svg';

/**
 * Carrega a lista de usuários cadastrados no localStorage.
 * @returns {Array<Object>}
 */
function carregarUsuarios() {
  try {
    const dadosSalvos = localStorage.getItem(CHAVE_USUARIOS);
    if (dadosSalvos === null) return [];
    const lista = JSON.parse(dadosSalvos);
    return Array.isArray(lista) ? lista : [];
  } catch (erro) {
    console.warn('Erro ao ler usuários salvos:', erro);
    return [];
  }
}

/**
 * Salva a lista de usuários cadastrados no localStorage.
 * @param {Array<Object>} lista
 */
function salvarUsuarios(lista) {
  try {
    localStorage.setItem(CHAVE_USUARIOS, JSON.stringify(lista));
  } catch (erro) {
    console.error('Erro ao salvar usuários:', erro);
  }
}

/**
 * Retorna o usuário atualmente logado.
 * @returns {Object | null}
 */
function obterUsuarioLogado() {
  try {
    const sessao = localStorage.getItem(CHAVE_SESSAO);
    return sessao ? JSON.parse(sessao) : null;
  } catch (erro) {
    console.warn('Erro ao ler sessão do usuário:', erro);
    return null;
  }
}

/**
 * Grava os dados do usuário logado na sessão local.
 * @param {Object} usuario
 */
function salvarUsuarioLogado(usuario) {
  try {
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify(usuario));
  } catch (erro) {
    console.error('Erro ao salvar sessão:', erro);
  }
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
 * Alterna entre as abas "Criar Conta" (cadastro) e "Entrar" (login).
 * @param {'registro' | 'login'} aba
 */
function alternarAbaAuth(aba) {
  const formLogin = document.getElementById('form-login');
  const formRegistro = document.getElementById('form-registro');
  const tabLogin = document.getElementById('tab-login');
  const tabRegistro = document.getElementById('tab-registro');

  if (!formLogin || !formRegistro || !tabLogin || !tabRegistro) return;

  if (aba === 'registro') {
    formLogin.classList.add('hidden');
    formRegistro.classList.remove('hidden');

    tabRegistro.className =
      'py-2.5 rounded-xl text-xs font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
    tabLogin.className =
      'py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 transition-all';
  } else {
    formRegistro.classList.add('hidden');
    formLogin.classList.remove('hidden');

    tabLogin.className =
      'py-2.5 rounded-xl text-xs font-bold bg-[#0A2623] text-[#3CE393] shadow-sm transition-all';
    tabRegistro.className =
      'py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 transition-all';
  }
}

/**
 * Verifica se há usuário autenticado e alterna entre #tela-auth e #app-logado.
 */
function verificarAutenticacao() {
  const telaAuth = document.getElementById('tela-auth');
  const appLogado = document.getElementById('app-logado');
  const usuario = obterUsuarioLogado();

  if (!telaAuth || !appLogado) return;

  if (usuario) {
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
    renderizarPerfil();
    if (typeof mostrarTela === 'function') {
      mostrarTela('simulador');
    }
  } else {
    appLogado.classList.add('hidden');
    telaAuth.classList.remove('hidden');
    // Cadastro é a primeira página exibida por padrão
    alternarAbaAuth('registro');
  }

  if (typeof atualizarIcones === 'function') {
    atualizarIcones();
  }
}

/**
 * Cadastra uma nova conta no localStorage e entra automaticamente no aplicativo.
 * @param {SubmitEvent} evento
 */
function registrarUsuario(evento) {
  evento.preventDefault();

  const nome = (document.getElementById('RegistroNome')?.value || '').trim();
  const email = (document.getElementById('RegistroEmail')?.value || '').trim().toLowerCase();
  const senha = document.getElementById('RegistroSenha')?.value || '';
  const bio = (document.getElementById('RegistroBio')?.value || '').trim();
  const foto = (document.getElementById('RegistroFoto')?.value || '').trim();

  if (!nome || !email || !senha) {
    mostrarSnackBar('Preencha nome, e-mail e senha para criar sua conta.');
    return;
  }

  if (!email.includes('@')) {
    mostrarSnackBar('Informe um endereço de e-mail válido.');
    return;
  }

  if (senha.length < 4) {
    mostrarSnackBar('A senha precisa ter pelo menos 4 caracteres.');
    return;
  }

  const usuarios = carregarUsuarios();
  const jaExiste = usuarios.some((u) => (u.email || '').toLowerCase() === email);

  if (jaExiste) {
    mostrarSnackBar('Já existe uma conta cadastrada com este e-mail.');
    return;
  }

  const dataHoje = new Date().toLocaleDateString('pt-BR');
  const novoUsuario = {
    id: gerarId('user'),
    nome,
    email,
    senha,
    bio: bio || 'Motorista de aplicativo • Compensa Rodar?',
    foto,
    criadoEm: `Membro desde ${dataHoje}`
  };

  usuarios.push(novoUsuario);
  salvarUsuarios(usuarios);
  salvarUsuarioLogado(novoUsuario);

  document.getElementById('form-registro')?.reset();
  verificarAutenticacao();

  const primeiroNome = nome.split(' ')[0];
  mostrarSnackBar(`Bem-vindo(a), ${primeiroNome}! Conta criada.`);
}

/**
 * Valida e-mail e senha no localStorage e inicia a sessão.
 * @param {SubmitEvent} evento
 */
function fazerLogin(evento) {
  evento.preventDefault();

  const email = (document.getElementById('LoginEmail')?.value || '').trim().toLowerCase();
  const senha = document.getElementById('LoginSenha')?.value || '';

  if (!email || !senha) {
    mostrarSnackBar('Preencha seu e-mail e sua senha para entrar.');
    return;
  }

  const usuarios = carregarUsuarios();
  const encontrado = usuarios.find(
    (u) => (u.email || '').toLowerCase() === email && u.senha === senha
  );

  if (!encontrado) {
    mostrarSnackBar('E-mail ou senha incorretos.');
    return;
  }

  salvarUsuarioLogado(encontrado);
  document.getElementById('form-login')?.reset();
  verificarAutenticacao();

  const primeiroNome = (encontrado.nome || 'Motorista').trim().split(' ')[0];
  mostrarSnackBar(`Bem-vindo(a) de volta, ${primeiroNome}!`);
}

/**
 * Preenche a tela de Perfil com os dados do usuário autenticado.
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
  if (dataEl) dataEl.textContent = usuario.criadoEm || 'Conta ativa';

  if (totalCorridasEl && typeof carregarCorridas === 'function') {
    const total = carregarCorridas().length;
    totalCorridasEl.textContent =
      total === 1 ? '1 corrida simulada' : `${total} corridas simuladas`;
  }

  const inputNome = document.getElementById('PerfilNome');
  const inputBio = document.getElementById('PerfilBio');
  const inputFoto = document.getElementById('PerfilFoto');

  if (inputNome) inputNome.value = usuario.nome || '';
  if (inputBio) inputBio.value = usuario.bio || '';
  if (inputFoto) inputFoto.value = usuario.foto || '';
}

/**
 * Salva as alterações do perfil do usuário no localStorage.
 * @param {SubmitEvent} evento
 */
function atualizarPerfil(evento) {
  evento.preventDefault();

  const usuarioAtual = obterUsuarioLogado();
  if (!usuarioAtual) return;

  const novoNome = (document.getElementById('PerfilNome')?.value || '').trim();
  const novaBio = (document.getElementById('PerfilBio')?.value || '').trim();
  const novaFoto = (document.getElementById('PerfilFoto')?.value || '').trim();

  if (!novoNome) {
    mostrarSnackBar('O nome não pode ficar em branco.');
    return;
  }

  const usuarioAtualizado = {
    ...usuarioAtual,
    nome: novoNome,
    bio: novaBio || 'Motorista de aplicativo • Compensa Rodar?',
    foto: novaFoto
  };

  salvarUsuarioLogado(usuarioAtualizado);

  const usuarios = carregarUsuarios().map((u) =>
    u.id === usuarioAtualizado.id ? usuarioAtualizado : u
  );
  salvarUsuarios(usuarios);

  renderizarPerfil();
  mostrarSnackBar('Perfil atualizado com sucesso!');
}

/**
 * Encerra a sessão atual e retorna para a tela de cadastro/login.
 */
function fazerLogout() {
  const confirmou = window.confirm('Deseja sair da sua conta?');
  if (!confirmou) return;

  localStorage.removeItem(CHAVE_SESSAO);
  if (typeof limparCamposSimulador === 'function') {
    limparCamposSimulador();
  }
  verificarAutenticacao();
  mostrarSnackBar('Você saiu da conta.');
}

/**
 * Conecta os formulários de autenticação e perfil.
 */
function inicializarAuth() {
  const formRegistro = document.getElementById('form-registro');
  if (formRegistro) formRegistro.addEventListener('submit', registrarUsuario);

  const formLogin = document.getElementById('form-login');
  if (formLogin) formLogin.addEventListener('submit', fazerLogin);

  const formPerfil = document.getElementById('form-perfil');
  if (formPerfil) formPerfil.addEventListener('submit', atualizarPerfil);
}
